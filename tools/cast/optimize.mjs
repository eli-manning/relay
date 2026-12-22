// Shrinks the interviewer models once, ahead of time, so they load fast and never freeze the app.
// node tools/cast/optimize.mjs <raw folder> <out folder>  (raw: the cast as exported; out: web/cast)
// Keeps only the face shapes the rig drives, drops the parts the camera never sees (legs, shoes),
// compresses meshes with meshopt and turns textures into WebP. Same input gives the same output.
import { NodeIO, PropertyType } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, quantize, meshopt, textureCompress, weld } from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'
import { MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import fs from 'node:fs'
import path from 'node:path'

const [src, out] = process.argv.slice(2)
if (!src || !out) { console.log('usage: node tools/cast/optimize.mjs <raw cast folder> <out folder>'); process.exit(2) }
// Shapes src/cast/rig.js and meta.js drive. Anything else is never seen.
const KEEP = /^(viseme_|jawOpen|mouthClose|mouthFunnel|mouthPucker|mouthRollLower|mouthStretch|mouthLowerDown|mouthUpperUp|mouthSmile|mouthPress|eyeBlink|eyeSquint|eyeLookIn|eyeLookOut|browOuterUp|browInnerUp|cheekSquint)/
const HIDDEN = /outfit_bottom|outfit_shoes|_btm_|_shs_|Pants|Shoes/i
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.encoder': MeshoptEncoder,
})

function pruneShapes(doc) {
  let before = 0, after = 0
  for (const mesh of doc.getRoot().listMeshes()) {
    const names = mesh.getExtras()?.targetNames
    if (!names?.length) continue
    const keep = names.map((n, i) => KEEP.test(n) ? i : -1).filter(i => i >= 0)
    before += names.length; after += keep.length
    for (const prim of mesh.listPrimitives()) {
      const targets = prim.listTargets()
      targets.forEach((t, i) => { if (!keep.includes(i)) prim.removeTarget(t) })
    }
    const w = mesh.getWeights()
    mesh.setWeights(keep.map(i => w[i] || 0))
    mesh.setExtras({ ...mesh.getExtras(), targetNames: keep.map(i => names[i]) })
  }
  return [before, after]
}
function dropHidden(doc) {
  const gone = []
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (mesh && HIDDEN.test(mesh.getName() + ' ' + node.getName())) { gone.push(mesh.getName()); node.setMesh(null) }
  }
  return gone
}

async function model(file, dest) {
  const doc = await io.read(file)
  doc.getRoot().listExtensionsUsed().find(e => e.extensionName === 'KHR_draco_mesh_compression')?.dispose()
  const shapes = process.env.NO_PRUNE ? [0, 0] : pruneShapes(doc), gone = process.env.NO_PRUNE ? [] : dropHidden(doc)
  await doc.transform(
    // Materials stay as they are: the MetaHuman styler finds them by name, and merging look-alikes (left and
    // right eye, eye shell) left the eyes unstyled and dark.
    // keepAttributes: the MetaHuman shaders read vertex colours and second UVs no material lists.
    prune({ keepAttributes: true }), dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE] }), weld(),
    ...(process.env.NO_QUANT ? [] : [quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 })]),
    ...(process.env.NO_TEX ? [] : [textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 88, resize: [1024, 1024] })]),
    ...(process.env.NO_MESHOPT ? [] : [meshopt({ encoder: MeshoptEncoder, level: 'medium' })]),
  )
  await io.write(dest, doc)
  console.log(path.basename(dest), (fs.statSync(file).size / 1e6).toFixed(1), '→', (fs.statSync(dest).size / 1e6).toFixed(1), 'MB; shapes', shapes.join('→'), gone.length ? '; dropped ' + gone.join(', ') : '')
}

// Data maps (normals, masks, hair attributes) stay lossless; colour maps can lose a little.
const DATA = /_N\b|Normal|Tangent|Attribute|Mask|Coverage|Cavity|Roughness|AO\b|_AO|Specular|mouthOcc|cavity|roughness|normal/i
async function images(dir, destDir) {
  fs.mkdirSync(destDir, { recursive: true })
  for (const f of fs.readdirSync(dir).filter(f => /\.png$/i.test(f))) {
    const lossless = DATA.test(f)
    await sharp(path.join(dir, f)).resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
      .webp(lossless ? { lossless: true, effort: 5 } : { quality: 90, effort: 5 }).toFile(path.join(destDir, f.replace(/\.png$/i, '.webp')))
  }
}

fs.mkdirSync(out, { recursive: true })
for (const entry of fs.readdirSync(src)) {
  const p = path.join(src, entry)
  if (entry.endsWith('.glb')) await model(p, path.join(out, entry))
  else if (fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, entry + '.glb'))) {
    // A MetaHuman: its model, the material map the rig styles it with, and the textures that map names.
    const d = path.join(out, entry); fs.mkdirSync(d, { recursive: true })
    await model(path.join(p, entry + '.glb'), path.join(d, entry + '.glb'))
    const map = fs.readFileSync(path.join(p, 'mh_materials.json'), 'utf8').replace(/\.png"/gi, '.webp"')
    fs.writeFileSync(path.join(d, 'mh_materials.json'), map)
    await images(path.join(p, 'textures'), path.join(d, 'textures'))
    console.log(entry, 'textures', (fs.readdirSync(path.join(d, 'textures')).reduce((s, f) => s + fs.statSync(path.join(d, 'textures', f)).size, 0) / 1e6).toFixed(1), 'MB')
  } else if (entry === 'thumbs' || /\.(txt|md)$/.test(entry)) fs.cpSync(p, path.join(out, entry), { recursive: true })
}
