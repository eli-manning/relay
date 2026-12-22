// Draws the 3D interviewers. Runs in a worker on an OffscreenCanvas (see worker.js), so loading a model,
// building its face shapes and compiling its shaders never freeze the window. Falls back to the page
// when the browser can't hand a canvas to a worker. Models are prepared once by tools/cast/optimize.mjs.
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { styleHair } from './vendor.js'

const loader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const ARMS_DOWN = ['sample', 'avaturn']
const META = ['ada', 'taro']

// ───────────── loading (once per model, shared by every view) ─────────────
const cache = new Map()
export const load = (model) => {
  if (!cache.has(model)) cache.set(model, (META.includes(model) ? loadMeta(model) : loadBasic(model)).catch((e) => { cache.delete(model); throw e }))
  return cache.get(model)
}

async function loadBasic(id) {
  const { scene: root } = await loader().loadAsync('/cast/' + id + '.glb')
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(22, 1, 0.01, 10)
  scene.add(root)
  const head = root.getObjectByName('Head'), meshes = []
  root.traverse((m) => { if (m.morphTargetDictionary) meshes.push(m) })
  root.updateMatrixWorld(true)
  const pos = head.getWorldPosition(new T.Vector3())
  camera.position.set(pos.x + 0.018, pos.y + 0.068, pos.z + 1.13)
  camera.lookAt(pos.x, pos.y + 0.025, pos.z)
  scene.add(new T.HemisphereLight(0xe2ebff, 0xffdbbe, 0.93))
  for (const [x, y, z, p, c] of [[-3, 2, 3, 2.55, 0xffefe1], [2, 2, -2, 2.4, 0xffe3be], [2, 1, 3, 0.38, 0xdcecff]]) {
    const l = new T.DirectionalLight(c, p); l.position.set(x, y, z); scene.add(l)
  }
  const eyes = ['LeftEye', 'RightEye'].map((k) => root.getObjectByName(k)).filter(Boolean)
  if (ARMS_DOWN.includes(id)) {
    for (const side of ['Left', 'Right']) {
      const arm = root.getObjectByName(side + 'Arm'), fore = root.getObjectByName(side + 'ForeArm')
      if (!arm || !fore) continue
      const dir = fore.getWorldPosition(new T.Vector3()).sub(arm.getWorldPosition(new T.Vector3())).normalize()
      const local = arm.parent.getWorldQuaternion(new T.Quaternion()).invert()
      const target = new T.Vector3(side === 'Left' ? 0.19 : -0.19, -1, 0.03).normalize()
      arm.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(dir.applyQuaternion(local), target.applyQuaternion(local)))
    }
    root.traverse((o) => { if (o.isMesh && o.material.name === 'outfit') o.material.color.set(0x36536a) })
  }
  const shirt = root.getObjectByName('outfit_top')
  if (shirt && id === 'sdk') shirt.material.color.set(0x755563)
  return { id, scene, camera, meshes, head, rest: head.quaternion.clone(), root, eyes, rests: eyes.map((e) => e.quaternion.clone()), tone: T.NoToneMapping }
}

async function loadMeta(name) {
  const base = new URL('/cast/' + name + '/', self.location.href)
  const [{ scene: model }, mapping] = await Promise.all([
    loader().loadAsync(new URL(name + '.glb', base).href),
    fetch(new URL('mh_materials.json', base)).then((x) => x.json()),
  ])
  for (const m of mapping.materials)
    if (m.kind === 'cloth' && m.material_name.includes('_top_')) {
      const color = name === 'ada' ? [0.075, 0.21, 0.23, 1] : [0.032, 0.07, 0.13, 1]
      Object.assign(m.params, { diffuse_color_1: color, diffuse_color_2: color, roughness: 0.84, metallic: 0 })
    }
  const textures = styleHair(model, mapping, new URL('mh_materials.json', base))
  const meshes = []
  model.traverse((o) => {
    if (!o.isMesh) return
    const m = o.material
    if (/Pants|Shoes|^M_Hide|__blend/.test(m.name)) o.visible = false
    if (/Jacket/.test(m.name)) { m.map = null; m.color.set(0x2e404d) }
    if (/Shirt/.test(m.name)) m.color.set(0x244860)
    if (/Face_Skin/.test(m.name)) m.roughness = 0.88
    if (/Eye[LR]_Baked/.test(m.name)) { m.roughness = 0.22; m.metalness = 0; m.color.multiplyScalar(1.18) }
    if (o.morphTargetDictionary) meshes.push(o)
  })
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(22, 1, 0.01, 100), pivot = new T.Group()
  scene.add(pivot); pivot.add(model)
  const box = new T.Box3().setFromObject(model), size = box.getSize(new T.Vector3()), center = box.getCenter(new T.Vector3())
  const unit = size.y / 1.8
  pivot.position.set(center.x, box.max.y - 0.25 * unit, center.z)
  model.position.sub(pivot.position)
  camera.position.set(center.x, box.max.y - 0.18 * unit, center.z + (name === 'ada' ? 1.1 : 1.19) * unit)
  for (const [x, y, z, p, c] of [[-3, 2, 3, 1.65, 0xffede0], [2, 2, -2, 2.3, 0xffdfb3], [2, 1, 3, 0.32, 0xdcecff]]) {
    const l = new T.DirectionalLight(c, p); l.position.set(x, y, z); scene.add(l)
  }
  scene.environmentIntensity = 0.7
  await textures // hair and skin complete before anyone sees them
  return { id: name, scene, camera, meshes, pivot, meta: true, tone: T.NeutralToneMapping }
}

// ───────────── a view: one canvas showing one interviewer at a time ─────────────
const VIS = 'sil PP FF TH DD kk CH SS nn RR aa E I O U'.split(' ')
const pulse = (x, w) => Math.exp(-((x / w) ** 2))

export class View {
  constructor(canvas) {
    this.canvas = canvas
    this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.renderer.setClearColor(0, 0)
    this.size = [canvas.width || 300, canvas.height || 360]
    this.nodAt = -5000; this.state = 'listening'; this.open = 0
    this.a = { opening: 0, slow: 0, accent: 0, lastBeat: -2 }
    this.turn = 0
  }
  resize(width, height, dpr) {
    if (!width || !height) return
    const scale = Math.min(dpr || 1, 720 / Math.max(width, height))
    this.renderer.setSize(Math.round(width * scale), Math.round(height * scale), false)
    this.size = [width, height]
    if (this.model) this.aim(this.model.camera)
    this.redraw()
  }
  aim(camera) {
    camera.aspect = this.size[0] / this.size[1]
    camera.zoom = Math.min(1, camera.aspect * 1.28)
    camera.updateProjectionMatrix()
  }
  env() {
    if (!this.envTarget) {
      const pm = new T.PMREMGenerator(this.renderer), room = new RoomEnvironment()
      this.envTarget = pm.fromScene(room, 0.04); room.dispose(); pm.dispose()
    }
    return this.envTarget.texture
  }
  /** Loads (or takes from the cache) and compiles a model off screen, then swaps it in. Old one stays up meanwhile. */
  async show(model) {
    const turn = ++this.turn
    const m = await load(model)
    if (turn !== this.turn || this.dead) return false
    if (m.meta) m.scene.environment = this.env()
    this.renderer.toneMapping = m.tone
    this.aim(m.camera)
    await this.renderer.compileAsync(m.scene, m.camera)
    if (turn !== this.turn || this.dead) return false
    this.model = m
    this.draw({ visemes: new Float32Array(15), energy: 0, jawOpen: 0 }, performance.now())
    return true
  }
  /** Compile a loaded model's shaders now, while nothing is waiting on it. */
  async warm(m) {
    if (this.dead || this.warmed?.has(m.id)) return
    ;(this.warmed ||= new Set()).add(m.id)
    if (m.meta) m.scene.environment = this.env()
    const tone = this.renderer.toneMapping
    this.renderer.toneMapping = m.tone
    await this.renderer.compileAsync(m.scene, m.camera)
    this.renderer.toneMapping = this.model?.tone ?? tone
  }
  redraw() { if (this.model) this.renderer.render(this.model.scene, this.model.camera) }
  nod() { this.nodAt = performance.now() }
  dispose() {
    this.dead = true
    this.envTarget?.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  draw(f, now) {
    const m = this.model
    if (!m) return
    const v = f.visemes, energy = f.energy || 0, t = now / 1000, s = Math.sin, a = this.a
    const jaw = Math.min(0.82, (f.jawOpen || 0) * 1.05 + energy * 0.14) * (1 - v[1])
    const round = v[13] + v[14], wide = v[11] + v[12]
    a.opening += 0.64 * (jaw - a.opening)
    a.slow += 0.11 * (energy - a.slow)
    a.accent += 0.24 * (Math.max(0, energy - a.slow) - a.accent)
    if (energy - a.slow > 0.24 && t - a.lastBeat > 0.95) a.lastBeat = t
    const { opening, slow, accent } = a
    const beat = pulse(t - a.lastBeat - 0.15, 0.13) - 0.45 * pulse(t - a.lastBeat - 0.37, 0.17)
    const phase = t % 15.4
    const close = Math.max(...[1.8, 5.4, 5.73, 10.5, 13.9].map((x) => pulse(phase - x, phase < x ? 0.059 : 0.097)))
    const yaw = 0.035 * s(0.84 * t) + 0.022 * s(1.71 * t) + 0.025
    const pitch = 0.085 * pulse((now - this.nodAt - 170) / 132, 1) + (this.state === 'thinking' ? -0.035 : 0) + 0.014 * s(t * 1.78) + 0.051 * beat - 0.022
    if (m.pivot) m.pivot.rotation.set(pitch * 0.66, yaw * 0.82, 0.018 * s(t * 0.84) - 0.009)
    else {
      m.head.quaternion.copy(m.rest).multiply(new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, 0.024 * s(t * 0.84) + 0.013 * s(t * 1.95) - 0.018)))
      m.root.position.set(0.005 * s(t * 0.8), 0.0022 * s(t * 1.56), 0)
    }
    const glance = 0.12 * pulse(phase - 5.48, 0.31) - 0.08 * pulse(phase - 10.65, 0.42) + 0.009 * Math.tanh(5 * s(3.1 * t))
    m.eyes?.forEach((e, i) => e.quaternion.copy(m.rests[i]).multiply(new T.Quaternion().setFromEuler(new T.Euler(-pitch + 0.045 * pulse(phase - 5.56, 0.38), 0.016 - yaw + glance, 0))))
    const press = v[1], soft = 0.12 - 0.075 * slow
    const face = {
      jawOpen: opening * 0.34 * (1 - press), mouthClose: 0.28 * press, mouthFunnel: 0.16 * round, mouthPucker: 0.19 * v[14],
      browInnerUp: 0.08 + 0.42 * accent + 0.095 * pulse(phase - 3, 0.7),
    }
    VIS.forEach((name, i) => { if (i) face['viseme_' + name] = v[i] * (i === 3 ? 0.64 : i < 10 ? 0.95 : 0.76) })
    for (const side of ['Left', 'Right']) {
      const left = side === 'Left'
      face['eyeBlink' + side] = close
      face['eyeSquint' + side] = 0.09 + 0.07 * slow
      face['cheekSquint' + side] = soft + 0.07 * wide
      face['mouthSmile' + side] = soft * (left ? 1 : 0.7) + wide * 0.12
      face['browOuterUp' + side] = 0.025 + accent * (left ? 0.52 : 0.32)
      face['mouthPress' + side] = press * 0.2
    }
    if (m.meta) {
      const smile = ((m.id === 'ada' ? 0.85 : 0.73) - 0.26 * slow + 0.055 * s(0.93 * t)) * (1 - 0.58 * round) * (1 - 0.5 * press)
      const drive = {
        ...face, jawOpen: Math.min(0.68, opening * 1.12 + 0.045 * energy) * 0.78 + 0.04 * smile, mouthClose: press * 0.63, mouthFunnel: 0.53 * round,
        mouthPucker: 0.44 * v[14] + 0.21 * v[6], mouthRollLower: 0.5 * v[2], browInnerUp: 0.076 + 0.18 * accent,
      }
      for (const side of ['Left', 'Right']) {
        drive['mouthStretch' + side] = 0.36 * wide + 0.14 * v[7]
        drive['mouthLowerDown' + side] = 0.28 * opening
        drive['mouthUpperUp' + side] = 0.13 * wide + 0.1 * v[2]
        drive['eyeLookIn' + side] = Math.max(0, (side === 'Left' ? 1 : -1) * (glance - yaw) * 2)
        drive['eyeLookOut' + side] = Math.max(0, (side === 'Left' ? -1 : 1) * (glance - yaw) * 2)
        drive['mouthSmile' + side] = smile * (side === 'Left' ? 1 : 0.94)
        drive['cheekSquint' + side] = smile * 0.54
        drive['eyeSquint' + side] = 0.13 + smile * 0.24
        drive['browOuterUp' + side] = 0.11 + 0.24 * accent
      }
      put(drive, m.meshes)
    } else {
      if (m.id !== 'sdk')
        for (const side of ['Left', 'Right']) {
          face['mouthSmile' + side] += ((m.id === 'avaturn' ? 0.43 : 0.27) - 0.1 * slow) * (1 - round)
          face['cheekSquint' + side] += 0.08
        }
      put(face, m.meshes)
    }
    this.renderer.render(m.scene, m.camera)
    this.open = opening
  }
}

function put(vals, list) {
  for (const mesh of list) {
    const inf = mesh.morphTargetInfluences, dict = mesh.morphTargetDictionary
    inf.fill(0)
    for (const k in vals) { const i = dict[k]; if (i != null) inf[i] = Math.min(1, Math.max(0, vals[k])) }
  }
}
