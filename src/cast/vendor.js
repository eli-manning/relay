// Adapted from creategamecharacters/metahuman-to-glb. See web/cast/MH-LICENSE.txt.
import * as THREE from 'three';
// Per-character hair-param overrides, layered on top of the shared hair
// defaults in applyHair / addHairInnerPass. Values dialled in via ?tune=1
// and pasted here. Add a character whenever its live-tuned sweet spot
// diverges noticeably from the shared defaults.
// Per-character hair settings.  Two formats supported:
//   Legacy flat: { hair_roughness_floor: 0.63, ... }  (merged into all hair params)
//   Full:        { global: { ... }, materials: { hair: { mode, color, ... }, ... } }
const HAIR_OVERRIDES = {
  taro: {
    global: {
      hair_roughness_floor:    0.63,
      root_darkening:          0.00,
      seed_variation:          0.25,
      hair_roughness_seed_amp: 0.08,
      anisotropy:              0.63,
      anisotropy_rotation:    -1.52,
    },
  },
  bo: {
    global: {
      hair_roughness_floor:    0.56,
      root_darkening:          0.00,
      seed_variation:          0.36,
      hair_roughness_seed_amp: 0.08,
      anisotropy:              0.09,
      anisotropy_rotation:     0.798,
    },
    materials: {
      brows: { mode: 'blend', color: '#090603', hair_density: 4.0 },
      hair:  { mode: 'both',  color: '#090603', hair_density: 4.0, blend_opacity: 0.1 },
    },
  },
  bruce: {
    global: {
      hair_roughness_floor:    0.55,
      root_darkening:          0.00,
      seed_variation:          0.36,
      hair_roughness_seed_amp: 0.08,
      anisotropy:              0.09,
      anisotropy_rotation:    -0.662,
    },
    materials: {
      beard:    { mode: 'blend', color: '#1f1914', hair_density: 1.7 },
      brows:    { mode: 'blend', color: '#0c0805', hair_density: 1.0 },
      hair:     { mode: 'both',  color: '#1c1007', hair_density: 5.0, blend_opacity: 0.1 },
      mustache: { mode: 'blend', color: '#473c33', hair_density: 1.3 },
    },
  },
};

// Module-level holders set at mount() time.
let _activeHairOverrides = null;   // global params merged into all hair specs
let _activeHairMaterials = null;   // per-material overrides keyed by label
let _useAlphaToCoverage = false;
// -------------------------------------------------------------------- applySkin

// Baked skin settings, dialled in via the live panel then frozen here.
//   roughness floor  = 0.42   (max() against roughnessMap.g * roughness)
//   roughness bias   = 0.00
//   roughness mul    = 1.00   (material.roughness)
//   specularIntensity= 0.65
//   clearcoat        = 0.00
//   sheen            = 0.00
//   envMapIntensity  = 1.00   (default, left alone)
//   exposure         = 1.00   (default, left alone on renderer)
function applySkin(mat) {
  if ('metalness' in mat)          mat.metalness = 0;
  if ('roughness' in mat)          mat.roughness = 1.0;
  if ('specularIntensity' in mat)  mat.specularIntensity = 0.65;
  // Inject roughness-floor override: roughnessMap's scalar multiplier can only
  // darken below the baked value — `uRoughMin` clamps roughness up to a floor
  // so the baked-in oily hotspots on forehead/nose blur into matte.
  uniqueCacheKey(mat);
  const prevOBC = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader) => {
    if (prevOBC) prevOBC(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      float roughnessFactor = roughness;
      #ifdef USE_ROUGHNESSMAP
        vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
        roughnessFactor *= texelRoughness.g;
      #endif
      roughnessFactor = max( roughnessFactor, 0.42 );
      `
    );
  };
  mat.needsUpdate = true;
}

// --------------------------------------------------------------- material patch

let pending = [];
function patchMaterials(root, mapping, baseUrl) {
  const specByName = new Map();
  for (const m of mapping.materials || []) {
    if (m.material_name) specByName.set(m.material_name, m);
  }

  // Images are decoded off the page (createImageBitmap), so this also runs in a worker.
  // Every load is collected so the caller can wait until the hair and skin are complete.
  const texCache = new Map();
  const loadTex = (relUrl, { srgb = false, flipY = false } = {}) => {
    if (!relUrl) return null;
    const key = `${relUrl}|${srgb}|${flipY}`;
    if (texCache.has(key)) return texCache.get(key);
    const url = new URL(relUrl, baseUrl).href;
    const tex = new THREE.Texture();
    pending.push(fetch(url).then((res) => res.blob())
      .then((blob) => createImageBitmap(blob, { imageOrientation: flipY ? 'flipY' : 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
      .then((bitmap) => { tex.image = bitmap; tex.needsUpdate = true; }, (e) => { console.warn('texture ' + relUrl + ': ' + e.message); }));
    tex.flipY = false;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    texCache.set(key, tex);
    return tex;
  };

  const counts = { matched: 0, skipped: 0, byKind: {} };
  // Hair gets a render-time two-pass treatment (inner opaque alpha-clip +
  // outer translucent alpha-blend). Collect candidates in the traverse and
  // clone them after, so we don't mutate the scene graph while walking it.
  const hairTwoPass = [];
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    materials.forEach((mat, i) => {
      if (!mat?.name) return;
      const spec = specByName.get(mat.name);
      if (!spec) { counts.skipped += 1; return; }
      counts.matched += 1;
      const key = spec.face_slot ? `${spec.kind}:${spec.face_slot}` : spec.kind;
      counts.byKind[key] = (counts.byKind[key] || 0) + 1;

      // Upgrade hair + skin to MeshPhysicalMaterial BEFORE applySpec, so
      // applyHair can set .anisotropy / .anisotropyMap and applySkin can use
      // .specularIntensity. (glTF materials usually import as Standard, which
      // doesn't expose those properties.)
      let workMat = mat;
      if (spec.kind === 'hair' || spec.kind === 'skin') {
        if (!workMat.isMeshPhysicalMaterial && workMat.isMeshStandardMaterial) {
          const phys = new THREE.MeshPhysicalMaterial();
          phys.copy(workMat);
          phys.name = workMat.name;
          workMat = phys;
          if (Array.isArray(obj.material)) obj.material[i] = phys;
          else obj.material = phys;
        }
      }

      const patched = applySpec(workMat, spec, loadTex);
      if (patched && patched !== workMat) {
        if (Array.isArray(obj.material)) obj.material[i] = patched;
        else obj.material = patched;
      }
      if (spec.kind === 'hair') {
        hairTwoPass.push({ mesh: obj, slot: i, outerMat: patched || workMat, spec });
      }
      if (spec.kind === 'skin') {
        applySkin(patched || workMat);
      }
    });
  });
  const hairMats = [];
  for (const { outerMat } of hairTwoPass) {
    outerMat.userData.hairPass = outerMat.alphaToCoverage ? 'a2c' : 'outer';
    hairMats.push(outerMat);
  }
  // For A2C hair: create a hidden blend-pass clone (same mesh, transparent
  // material) so the tuning panel can enable "both" mode (A2C base + blend
  // fringe on top). Clone shares BufferGeometry = zero extra VRAM.
  for (const { mesh, outerMat } of hairTwoPass) {
    if (outerMat.alphaToCoverage) {
      const blendMat = outerMat.clone();
      blendMat.name = (outerMat.name || 'hair') + '__blend';
      blendMat.alphaToCoverage = false;
      blendMat.transparent = true;
      blendMat.depthWrite = false;
      blendMat.alphaTest = 0.0;
      // Per-material blend_opacity from saved settings, or low default.
      const _blendLabel = ((outerMat.name || '').split('_')[0].toLowerCase());
      const _blLabel = _blendLabel === 'eyebrows' ? 'brows' : (_blendLabel || 'hair');
      const _blendPerMat = _activeHairMaterials?.[_blLabel] || null;
      blendMat.opacity = _blendPerMat?.blend_opacity ?? 0.4;
      uniqueCacheKey(blendMat);
      blendMat.userData = { ...blendMat.userData, hairPass: 'blend' };
      // The cloned onBeforeCompile closure captures the original mat variable,
      // so it would overwrite the A2C material's hairUniforms when compiled.
      // Wrap it to redirect the write to this clone instead.
      const _origCompile = blendMat.onBeforeCompile;
      if (_origCompile) {
        blendMat.onBeforeCompile = (shader) => {
          const saved = outerMat.userData.hairUniforms;
          _origCompile(shader);
          outerMat.userData.hairUniforms = saved;
          blendMat.userData.hairUniforms = shader.uniforms;
        };
      }
      const blendMesh = mesh.clone();
      blendMesh.material = blendMat;
      blendMesh.name = mesh.name + '__blend';
      blendMesh.visible = outerMat.userData._savedHairMode === 'both';
      mesh.parent?.add(blendMesh);
      outerMat.userData.blendClone = { mesh: blendMesh, mat: blendMat };
      hairMats.push(blendMat);
    }
  }
  if (!_useAlphaToCoverage) {
    // Fallback: add inner opaque-clip pass for each hair mesh.
    for (const { mesh, outerMat, spec } of hairTwoPass) {
      const innerMat = addHairInnerPass(mesh, outerMat, spec);
      if (innerMat) {
        innerMat.userData.hairPass = 'inner';
        hairMats.push(innerMat);
      }
    }
  }
  // Force DoubleSide on every mesh material. GLBs exported from Blender default
  // to backface-culling-on; hair cards, eyelashes, and face accessories all need
  // both faces visible.
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) { if (m) m.side = THREE.DoubleSide; }
  });
  return { hairMats };
}

function applySpec(mat, spec, loadTex) {
  const p = spec.params || {};
  const t = spec.textures || {};
  switch (spec.kind) {
    case 'cloth':
      applyCloth(mat, p, t, loadTex);
      break;
    case 'hair':
      applyHair(mat, p, t, loadTex);
      break;
    case 'face_accessory':
      if (spec.face_slot === 'eye_refractive') {
        applyEyeRefractive(mat, p, t, loadTex);
      } else if (spec.face_slot === 'eyelashes') {
        applyEyelashes(mat, p, t, loadTex);
      } else {
        applyFaceAccessory(mat, spec, p, t, loadTex);
      }
      break;
    case 'skin':
    case 'generic':
    default:
      break;
  }
  mat.needsUpdate = true;
  return mat;
}

// Each onBeforeCompile hook needs a unique program cache key so three.js
// doesn't share one compiled shader across all patched materials (uniforms
// would collide — last one written wins).
function uniqueCacheKey(mat) {
  mat.customProgramCacheKey = () => mat.uuid;
}

// ---------------- cloth

function applyCloth(mat, p, t, loadTex) {
  const color1 = vecToColor(p.diffuse_color_1, 1, 1, 1);
  const color2 = vecToColor(p.diffuse_color_2, color1.r, color1.g, color1.b);

  const maskTex   = loadTex(t.mask,           { srgb: false });
  const detailTex = loadTex(t.detail_diffuse, { srgb: true  });
  const macroTex  = loadTex(t.macro_overlay,  { srgb: true  });
  const aoTex     = loadTex(t.ao,             { srgb: false });

  if (typeof p.roughness === 'number') mat.roughness = p.roughness;
  if (typeof p.metallic === 'number')  mat.metalness = p.metallic;

  // Force USE_MAP so three.js emits vMapUv; we override map sampling below.
  mat.map = maskTex || detailTex || aoTex || macroTex || mat.map;
  if (mat.map) mat.map.colorSpace = THREE.NoColorSpace;

  const uniforms = {
    uClothColor1:    { value: color1 },
    uClothColor2:    { value: color2 },
    uMaskTex:        { value: maskTex || null },
    uMaskOn:         { value: maskTex ? 1.0 : 0.0 },
    uMaskChannel:    { value: channelIndex(p.mask_channel) },
    uAoTex:          { value: aoTex || null },
    uAoOn:           { value: aoTex ? 1.0 : 0.0 },
    uAoAmount:       { value: p.ao_amount ?? 0.85 },
    uDetailTex:      { value: detailTex || null },
    uDetailOn:       { value: detailTex ? 1.0 : 0.0 },
    uDetailTiling:   { value: clamp(p.detail_tiling ?? 80.0, 1, 400) },
    uDetailStrength: { value: p.detail_strength ?? 0.6 },
    uMacroTex:       { value: macroTex || null },
    uMacroOn:        { value: macroTex ? 1.0 : 0.0 },
    uMacroTiling:    { value: clamp(p.macro_tiling ?? 3.0, 0.1, 20) },
    uMacroStrength:  { value: p.macro_strength ?? 0.5 },
  };

  uniqueCacheKey(mat);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = `
      uniform vec3  uClothColor1;
      uniform vec3  uClothColor2;
      uniform sampler2D uMaskTex;
      uniform float uMaskOn;
      uniform int   uMaskChannel;
      uniform sampler2D uAoTex;
      uniform float uAoOn;
      uniform float uAoAmount;
      uniform sampler2D uDetailTex;
      uniform float uDetailOn;
      uniform float uDetailTiling;
      uniform float uDetailStrength;
      uniform sampler2D uMacroTex;
      uniform float uMacroOn;
      uniform float uMacroTiling;
      uniform float uMacroStrength;
      float pickChannel(vec4 v, int c) {
        if (c == 1) return v.g;
        if (c == 2) return v.b;
        if (c == 3) return v.a;
        return v.r;
      }
    ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec2 clothUv = vMapUv;
      float maskV = 0.0;
      if (uMaskOn > 0.5) maskV = pickChannel(texture2D(uMaskTex, clothUv), uMaskChannel);
      vec3 clothBase = mix(uClothColor1, uClothColor2, maskV);
      if (uDetailOn > 0.5) {
        vec3 detail = texture2D(uDetailTex, clothUv * uDetailTiling).rgb;
        clothBase *= mix(vec3(1.0), detail * 2.0, uDetailStrength);
      }
      if (uMacroOn > 0.5) {
        vec3 macro = texture2D(uMacroTex, clothUv * uMacroTiling).rgb;
        vec3 ov = mix(
          vec3(1.0) - 2.0 * (vec3(1.0) - clothBase) * (vec3(1.0) - macro),
          2.0 * clothBase * macro,
          step(clothBase, vec3(0.5))
        );
        clothBase = mix(clothBase, ov, uMacroStrength);
      }
      if (uAoOn > 0.5) {
        float ao = texture2D(uAoTex, clothUv).r;
        clothBase *= mix(1.0, ao, uAoAmount);
      }
      diffuseColor.rgb = clothBase;
      `
    );
  };
}

// ---------------- hair

function applyHair(mat, p, t, loadTex) {
  // Layer per-character overrides on top of the spec params. Overrides win
  // over spec (stage 02 doesn't emit these tuning scalars, but if it ever
  // does, the hand-dialled per-char value should take precedence).
  if (_activeHairOverrides) p = { ...p, ..._activeHairOverrides };

  // Per-material overrides from saved settings (mode, color, density).
  const _matLabel = (name) => {
    const w = (name || '').split('_')[0].toLowerCase();
    return w === 'eyebrows' ? 'brows' : (w || 'hair');
  };
  const matPerOverride = _activeHairMaterials?.[_matLabel(mat.name)] || null;
  if (matPerOverride) {
    // Merge per-material scalar params into p so density etc. are picked up.
    if (typeof matPerOverride.hair_density === 'number') p = { ...p, hair_density: matPerOverride.hair_density };
  }

  // The glTF-carried map is the data-packed hair card atlas (R=strand mask on
  // compact atlases, A=legacy) — NOT albedo. Drop it; color comes from params.
  if (p.ignore_gltf_map) mat.map = null;
  // Per-material color override wins over spec base_color.
  if (matPerOverride?.color) {
    mat.color.set(matPerOverride.color);
  } else if (p.base_color) {
    mat.color.setRGB(p.base_color[0], p.base_color[1], p.base_color[2]).convertSRGBToLinear();
  }
  if (typeof p.roughness === 'number') mat.roughness = p.roughness;

  // Try sidecar atlas first (via stem in params), then fall back to whatever
  // stage 03 rewrote into the textures dict (full relative URL).
  const atlasUrl = p.alpha_stem ? `textures/${p.alpha_stem}.webp`
                 : (t.alpha_r || t.alpha || null);
  const atlas = atlasUrl ? loadTex(atlasUrl, { srgb: false }) : null;
  if (!atlas) {
    if (p.alpha_clip) { mat.alphaTest = 0.5; mat.side = THREE.DoubleSide; }
    console.warn('[viewer][hair]', mat.name, 'no atlas — using hard cutoff');
    return;
  }

  // Determine rendering mode. Per-material saved mode wins, then auto-detect:
  // facial hair defaults to blend, head hair defaults to A2C.
  const isFacialHair = /brow|beard|mustache/i.test(mat.name);
  const savedMode = matPerOverride?.mode;  // 'a2c' | 'blend' | 'both' | undefined
  const useA2C = savedMode
    ? (savedMode === 'a2c' || savedMode === 'both')
    : (_useAlphaToCoverage && !isFacialHair);

  mat.alphaMap = atlas;
  mat.alphaHash = false;
  mat.side = THREE.DoubleSide;
  if (useA2C) {
    mat.alphaToCoverage = true;
    mat.transparent = false;
    mat.depthWrite = true;
    mat.alphaTest = 0.0;
  } else {
    mat.transparent = true;
    mat.alphaTest = 0.0;
    mat.depthWrite = false;
  }
  // Tag the saved mode so patchMaterials can set "both" clone visibility.
  mat.userData._savedHairMode = savedMode || null;
  // Hair cards sit flush against the face mesh; export-time depth
  // clearance is sometimes <1 mm, causing cards to clip behind the face
  // on one side. Polygon offset biases hair toward the camera so
  // borderline fragments win the depth test against the skin surface.
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -4;
  mat.polygonOffsetUnits  = -16;

  // Anisotropic specular along strand tangent — this is the "proper" MH hair
  // spec treatment. _CardsAtlas_Tangent packs the tangent direction in RG
  // (0.5/0.5-centered, matches KHR_materials_anisotropy), which aligns the
  // GGX highlight along each card's strand direction instead of a round
  // isotropic hotspot. Requires MeshPhysicalMaterial (upgraded in patchMats).
  const tangentUrl = p.tangent_stem ? `textures/${p.tangent_stem}.webp` : null;
  const tangent = tangentUrl ? loadTex(tangentUrl, { srgb: false }) : null;
  if (tangent && 'anisotropy' in mat) {
    mat.anisotropyMap = tangent;
    // Dialled-in defaults: 0.44 strength is enough streak without crushing
    // the base spec, -1.09 rad rotation aligns the highlight with MH strand
    // direction (the tangent atlas RG convention is 90° off three.js').
    mat.anisotropy = typeof p.anisotropy === 'number' ? p.anisotropy : 0.44;
    mat.anisotropyRotation = typeof p.anisotropy_rotation === 'number'
                             ? p.anisotropy_rotation : -1.09;
  }

  const alphaChan = (p.alpha_channel || 'r').toLowerCase();
  const alphaSwz  = ({ r: 'r', g: 'g', b: 'b', a: 'a' }[alphaChan]) || 'r';

  // MH hair atlases pack three data channels beyond coverage:
  //   _CardsAtlas_Attribute (compact, 5.6): R=coverage, G=root→tip, B=seed
  //   _RootUVSeedCoverage   (legacy):       R=root→tip, G=uv.v,  B=seed, A=coverage
  // Derive root + seed channels from which channel is alpha.
  // alpha=R  → atlas is compact          → root=G, seed=B
  // alpha=A  → atlas is legacy           → root=R, seed=B
  const rootChan = alphaChan === 'a' ? 'r' : 'g';
  const seedChan = 'b';
  // Baked defaults, dialled in via the live hair panel.
  //   root dark   = 0.00   (flat tone; MH's baked root shadow already reads
  //                         in the synth color, extra darkening looked muddy)
  //   seed tint   = 0.36   (strong per-strand brightness variance)
  //   rough floor = 0.55   (below skin's 0.42 but high enough to kill the
  //                         pinpoint hotspots from MI roughness=0.37)
  //   seed rough  = 0.08
  const rootDark = typeof p.root_darkening === 'number' ? p.root_darkening : 0.0;
  const seedAmp  = typeof p.seed_variation === 'number' ? p.seed_variation : 0.36;
  const roughFloor = typeof p.hair_roughness_floor === 'number' ? p.hair_roughness_floor : 0.55;
  const roughSeedAmp = typeof p.hair_roughness_seed_amp === 'number' ? p.hair_roughness_seed_amp : 0.08;

  uniqueCacheKey(mat);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHairRootDark  = { value: rootDark };
    shader.uniforms.uHairSeedAmp   = { value: seedAmp  };
    shader.uniforms.uHairRoughFlr  = { value: roughFloor };
    shader.uniforms.uHairRoughSeed = { value: roughSeedAmp };
    const densityDefault = typeof p.hair_density === 'number' ? p.hair_density
                         : (_useAlphaToCoverage && !isFacialHair ? 2.5 : 1.0);
    shader.uniforms.uHairDensity   = { value: densityDefault };
    mat.userData.hairUniforms = shader.uniforms;

    // Sample the atlas once at the top of the fragment main and derive the
    // hair-lookup values we'll reuse in both color and alpha replacements.
    shader.fragmentShader = `
      uniform float uHairRootDark;
      uniform float uHairSeedAmp;
      uniform float uHairRoughFlr;
      uniform float uHairRoughSeed;
      uniform float uHairDensity;
    ` + shader.fragmentShader;

    // Modulate diffuseColor with root→tip darkening + per-strand tint
    // variance. Runs after the normal map_fragment (which already applied
    // the flat base color).
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      #include <map_fragment>
      #ifdef USE_ALPHAMAP
        vec4 hairAtlas = texture2D( alphaMap, vAlphaMapUv );
        float rootT = hairAtlas.${rootChan};        // 0 at root, 1 at tip
        float seed  = hairAtlas.${seedChan};        // per-strand random
        float toneMul   = mix( uHairRootDark, 1.0, rootT );
        float strandMul = 1.0 + (seed - 0.5) * 2.0 * uHairSeedAmp;
        // Normal-based self-AO: cards edge-on or facing away from camera
        // are deeper in the hair volume and should appear darker.
        float ndv = abs( dot( normalize(vNormal), normalize(vViewPosition) ) );
        float hairAO = mix( 0.3, 1.0, smoothstep( 0.05, 0.55, ndv ) );
        diffuseColor.rgb *= toneMul * strandMul * hairAO;
      #endif
      `
    );

    // Roughness floor + per-strand seed modulation. Tips end up slightly
    // rougher than roots (broken cuticle), and each strand card has its own
    // random offset so the whole head isn't a uniform mirror.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      float roughnessFactor = roughness;
      #ifdef USE_ROUGHNESSMAP
        vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
        roughnessFactor *= texelRoughness.g;
      #endif
      #ifdef USE_ALPHAMAP
        float hairRootT = texture2D( alphaMap, vAlphaMapUv ).${rootChan};
        float hairSeed  = texture2D( alphaMap, vAlphaMapUv ).${seedChan};
        float roughSeedMod = (hairSeed - 0.5) * 2.0 * uHairRoughSeed;
        float roughTipMod  = (1.0 - hairRootT) * 0.06;
        roughnessFactor = max( roughnessFactor + roughSeedMod + roughTipMod, uHairRoughFlr );
      #endif
      roughnessFactor = clamp( roughnessFactor, 0.0, 1.0 );
      `
    );

    // Replace the default alphaMap sampler (which uses .g) with the declared
    // channel so MH compact-atlas R gets picked up, not the dense G gradient.
    // Apply density gain so low atlas alpha values (designed for alpha-blend)
    // map to enough MSAA coverage in alpha-to-coverage mode.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphamap_fragment>',
      `
      #ifdef USE_ALPHAMAP
        float hairAlpha = texture2D( alphaMap, vAlphaMapUv ).${alphaSwz};
        diffuseColor.a *= clamp(hairAlpha * uHairDensity, 0.0, 1.0);
      #endif
      `
    );
  };
  console.log('[viewer][hair]', mat.name,
              `→ alpha=${alphaChan}, root=${rootChan}, seed=${seedChan}, roughFloor=${roughFloor}, atlas=${atlasUrl}, tangent=${tangentUrl || 'none'}`);
}

// Build the inner opaque-alpha-clip sibling for a hair mesh.
// Shares BufferGeometry and the alphaMap Texture with the outer pass — no
// extra VRAM for geometry or textures. Only the material is cloned.
function addHairInnerPass(mesh, outerMat, spec) {
  if (!outerMat?.alphaMap) return;         // nothing to clip against
  if (Array.isArray(mesh.material)) return; // multi-slot hair meshes: skip for now
  let p = spec.params || {};
  if (_activeHairOverrides) p = { ...p, ..._activeHairOverrides };
  const alphaChan = (p.alpha_channel || 'r').toLowerCase();
  const alphaSwz  = ({ r: 'r', g: 'g', b: 'b', a: 'a' }[alphaChan]) || 'r';
  const rootChan = alphaChan === 'a' ? 'r' : 'g';
  const seedChan = 'b';
  const rootDark = typeof p.root_darkening === 'number' ? p.root_darkening : 0.0;
  const seedAmp  = typeof p.seed_variation === 'number' ? p.seed_variation : 0.36;
  const roughFloor   = typeof p.hair_roughness_floor === 'number' ? p.hair_roughness_floor : 0.55;
  const roughSeedAmp = typeof p.hair_roughness_seed_amp === 'number' ? p.hair_roughness_seed_amp : 0.08;
  const threshold = typeof p.inner_alpha_threshold === 'number'
                    ? p.inner_alpha_threshold : 0.5;

  const innerMat = outerMat.clone();
  innerMat.name = (outerMat.name || 'hair') + '__inner';
  // Alpha-clip core: opaque bucket, depth-writes, sharp threshold on R.
  innerMat.alphaHash = false;
  innerMat.transparent = false;
  innerMat.depthWrite = true;
  innerMat.alphaTest = threshold;
  innerMat.side = THREE.DoubleSide;
  innerMat.polygonOffset = true;
  innerMat.polygonOffsetFactor = -4;
  innerMat.polygonOffsetUnits  = -16;

  uniqueCacheKey(innerMat);
  innerMat.onBeforeCompile = (shader) => {
    shader.uniforms.uHairRootDark  = { value: rootDark };
    shader.uniforms.uHairSeedAmp   = { value: seedAmp  };
    shader.uniforms.uHairRoughFlr  = { value: roughFloor };
    shader.uniforms.uHairRoughSeed = { value: roughSeedAmp };
    innerMat.userData.hairUniforms = shader.uniforms;
    shader.fragmentShader = `
      uniform float uHairRootDark;
      uniform float uHairSeedAmp;
      uniform float uHairRoughFlr;
      uniform float uHairRoughSeed;
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      #include <map_fragment>
      #ifdef USE_ALPHAMAP
        vec4 hairAtlas = texture2D( alphaMap, vAlphaMapUv );
        float rootT = hairAtlas.${rootChan};
        float seed  = hairAtlas.${seedChan};
        float toneMul   = mix( uHairRootDark, 1.0, rootT );
        float strandMul = 1.0 + (seed - 0.5) * 2.0 * uHairSeedAmp;
        // Normal-based self-AO: cards edge-on or facing away from camera
        // are deeper in the hair volume and should appear darker.
        float ndv = abs( dot( normalize(vNormal), normalize(vViewPosition) ) );
        float hairAO = mix( 0.3, 1.0, smoothstep( 0.05, 0.55, ndv ) );
        diffuseColor.rgb *= toneMul * strandMul * hairAO;
      #endif
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      float roughnessFactor = roughness;
      #ifdef USE_ROUGHNESSMAP
        vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
        roughnessFactor *= texelRoughness.g;
      #endif
      #ifdef USE_ALPHAMAP
        float hairRootT = texture2D( alphaMap, vAlphaMapUv ).${rootChan};
        float hairSeed  = texture2D( alphaMap, vAlphaMapUv ).${seedChan};
        float roughSeedMod = (hairSeed - 0.5) * 2.0 * uHairRoughSeed;
        float roughTipMod  = (1.0 - hairRootT) * 0.06;
        roughnessFactor = max( roughnessFactor + roughSeedMod + roughTipMod, uHairRoughFlr );
      #endif
      roughnessFactor = clamp( roughnessFactor, 0.0, 1.0 );
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphamap_fragment>',
      `
      #ifdef USE_ALPHAMAP
        diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).${alphaSwz};
      #endif
      `
    );
  };
  innerMat.needsUpdate = true;

  // mesh.clone() shares BufferGeometry (no VRAM cost) and correctly copies
  // skeleton binding for SkinnedMesh so the clone deforms with the rig.
  const inner = mesh.clone();
  inner.material = innerMat;
  inner.name = mesh.name + '__inner';
  mesh.parent?.add(inner);
  console.log('[viewer][hair] +inner pass for', mesh.name, 'alphaTest=' + threshold);
  return innerMat;
}

function applyEyeRefractive(mat, p, t, loadTex) {
  // t.basecolor is already a sidecar-relative URL ("textures/X.png") because
  // stage 03 rewrites the textures dict values. Don't prefix again.
  const atlas = t.basecolor ? loadTex(t.basecolor, { srgb: false }) : null;
  if (!atlas) {
    // No iris atlas — just set sclera-ish.
    if (p.sclera_color) mat.color.setRGB(p.sclera_color[0], p.sclera_color[1], p.sclera_color[2]).convertSRGBToLinear();
    mat.roughness = 0.25;
    return;
  }
  atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping;  // EXTEND equivalent

  const [pu, pv] = p.eye_pole_uv || [0.5, 0.5];

  // Ensure mat.map is populated so vMapUv is emitted by the shader.
  mat.map = atlas;
  mat.map.colorSpace = THREE.NoColorSpace;
  // MH eyes are wet — almost mirror roughness + clearcoat layer for specular
  // highlights over the iris/sclera. (MeshPhysicalMaterial supports these.)
  mat.roughness = 0.05;
  mat.metalness = 0.0;
  if ('clearcoat' in mat) {
    mat.clearcoat = 1.0;
    mat.clearcoatRoughness = 0.03;
  }

  const uniforms = {
    uIrisAtlas:       { value: atlas },
    uPole:            { value: new THREE.Vector2(pu, pv) },
    uUvScale:         { value: p.uv_scale ?? 4.0 },
    uIrisColor:       { value: vecToColor(p.iris_color,   0.176, 0.077, 0.045) },
    uIrisDark:        { value: vecToColor(p.iris_dark,    0.036, 0.015, 0.000) },
    uScleraColor:     { value: vecToColor(p.sclera_color, 0.92,  0.90,  0.86 ) },
    uPupilColor:      { value: vecToColor(p.pupil_color,  0.005, 0.005, 0.005) },
    uVeinColor:       { value: vecToColor(p.vein_color,   0.62,  0.18,  0.15 ) },
    uVeinsPower:      { value: p.veins_power ?? 0.5 },
    uLimbusStart:     { value: p.limbus_start ?? 0.095 },
    uIrisRadIn:       { value: p.iris_radius_in ?? 0.131 },
    uIrisRadOut:      { value: p.iris_radius_out ?? 0.146 },
    uPupilRadIn:      { value: p.pupil_radius_in ?? 0.022 },
    uPupilRadOut:     { value: p.pupil_radius_out ?? 0.046 },
    uFibrilInMin:     { value: p.fibril_from_min ?? 0.25 },
    uFibrilInMax:     { value: p.fibril_from_max ?? 0.75 },
    uFibrilOutMin:    { value: p.fibril_to_min ?? 0.65 },
    uFibrilOutMax:    { value: p.fibril_to_max ?? 1.15 },
  };

  uniqueCacheKey(mat);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.fragmentShader = `
      uniform sampler2D uIrisAtlas;
      uniform vec2  uPole;
      uniform float uUvScale;
      uniform vec3  uIrisColor;
      uniform vec3  uIrisDark;
      uniform vec3  uScleraColor;
      uniform vec3  uPupilColor;
      uniform vec3  uVeinColor;
      uniform float uVeinsPower;
      uniform float uLimbusStart;
      uniform float uIrisRadIn;
      uniform float uIrisRadOut;
      uniform float uPupilRadIn;
      uniform float uPupilRadOut;
      uniform float uFibrilInMin;
      uniform float uFibrilInMax;
      uniform float uFibrilOutMin;
      uniform float uFibrilOutMax;

      float mhRemap(float x, float a, float b, float c, float d) {
        float t = clamp((x - a) / max(b - a, 1e-6), 0.0, 1.0);
        return mix(c, d, t);
      }
      // Inverted ramp — fac=1 inside pupil, 0 outside.
      float mhPupilRamp(float r, float a, float b) {
        return 1.0 - smoothstep(a, b, r);
      }
      float mhLimbusRamp(float b) {
        // 0.095 → 0.0 ... 1.0 → 1.0
        return clamp((b - uLimbusStart) / max(1.0 - uLimbusStart, 1e-6), 0.0, 1.0);
      }
      // Cheap pseudo-voronoi-distance-to-edge for sclera veins. Cellular noise
      // approximated with a hash; distance to the nearest cell boundary reads
      // as a branching web. Not pixel-perfect but visually in family.
      vec2  mhHash2(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }
      float mhVoronoiEdge(vec2 p) {
        vec2 n = floor(p);
        vec2 f = fract(p);
        float md = 1.0;
        vec2  mr;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = mhHash2(n + g);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < md) { md = d; mr = r; }
          }
        }
        // distance to edge approximation
        md = 8.0;
        for (int j = -2; j <= 2; j++) {
          for (int i = -2; i <= 2; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = mhHash2(n + g);
            vec2 r = g + o - f;
            if (dot(mr - r, mr - r) > 1e-5) {
              md = min(md, dot(0.5 * (mr + r) - mr, normalize(r - mr)));
            }
          }
        }
        return md;
      }
    ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      // ---- MH eye reconstruction ----
      vec2 meshUv = vMapUv;
      // Iris texture sampled with UV_SCALE zoom centered at pole UV → (0.5, 0.5).
      vec2 atlasUv = vec2(0.5) + (meshUv - uPole) * uUvScale;
      vec4 irisTex = texture2D(uIrisAtlas, clamp(atlasUv, vec2(0.001), vec2(0.999)));

      // Fibril detail from R channel (mapRange 0.25..0.75 → 0.65..1.15).
      float fib = mhRemap(irisTex.r, uFibrilInMin, uFibrilInMax, uFibrilOutMin, uFibrilOutMax);
      vec3 irisFibril = uIrisColor * vec3(fib);

      // Limbus darkening from B channel.
      float limbusFac = mhLimbusRamp(irisTex.b);
      vec3 irisCol = mix(irisFibril, uIrisDark, limbusFac);

      // Radial distance in mesh-UV space from pole.
      float rd = length(meshUv - uPole);

      // Iris vs sclera ramp (hard boundary).
      float irisMask = smoothstep(uIrisRadIn, uIrisRadOut, rd);  // 0 inside iris, 1 outside

      // Sclera veins (procedural voronoi-edge, masked to sclera, scaled by power).
      float vEdge = 1.0 - smoothstep(0.0, 0.04, mhVoronoiEdge(meshUv * 35.0));
      float veinMask = clamp(vEdge * irisMask * clamp(uVeinsPower, 0.0, 1.0), 0.0, 1.0);
      vec3 scleraCol = mix(uScleraColor, uVeinColor, veinMask);

      // Iris inside, sclera outside.
      vec3 irisOrSclera = mix(irisCol, scleraCol, irisMask);

      // Pupil at center.
      float pupilFac = mhPupilRamp(rd, uPupilRadIn, uPupilRadOut);
      vec3 eyeCol = mix(irisOrSclera, uPupilColor, pupilFac);

      diffuseColor.rgb = eyeCol;
      `
    );
  };
}

// ---------------- eyelashes

function applyEyelashes(mat, p, t, loadTex) {
  if (p.base_color) mat.color.setRGB(p.base_color[0], p.base_color[1], p.base_color[2]).convertSRGBToLinear();
  if (typeof p.roughness === 'number') mat.roughness = p.roughness;
  mat.side = THREE.DoubleSide;
  // Drop any glTF-carried map — eyelash coverage is alpha-only, not color.
  mat.map = null;

  // t.alpha is already a sidecar-relative URL ("textures/X.png").
  const alpha = t.alpha ? loadTex(t.alpha, { srgb: false }) : null;
  if (!alpha) {
    console.warn('[viewer][lash]', mat.name, 'no coverage texture');
    if (p.alpha_clip) mat.alphaTest = 0.5;
    return;
  }

  // Eyelash coverage PNGs are grayscale (R=G=B=A). Default alphaMap .g works.
  // Regular alpha blend (not alphaHash) for smooth edges — tested against MH
  // compact lashes where the dithered hash look was very visible. depthWrite
  // off so lashes blend over eyes cleanly; no sorting issues in practice
  // because lashes are the closest surface to the camera around the eye.
  mat.alphaMap = alpha;
  mat.alphaHash = false;
  mat.transparent = true;
  mat.alphaTest = 0.0;
  mat.depthWrite = false;
  console.log('[viewer][lash]', mat.name, '→ alpha-blend .g, coverage=' + t.alpha);
}

// ---------------- face accessory (teeth / saliva / eyeshell / eyeEdge / cartilage)

// Procedural alpha map for the eye_occlusion slot. MH's MI_EyeOcclusion is
// shader-procedural in UE (no texture assets), so we synthesise a radial
// gradient in a canvas: center=transparent, rim=opaque. Cached across all
// characters so we only allocate once per session.
let _eyeOccAlphaTexCache = null;
function _eyeOcclusionAlphaMap() {
  if (_eyeOccAlphaTexCache) return _eyeOccAlphaTexCache;
  const size = 256;
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';                       // baseline: no darkening
  ctx.fillRect(0, 0, size, size);
  // Radial gradient — transparent core, opaque rim. Three.js samples alphaMap
  // as (r+g+b)/3 so we paint in greyscale.
  const grad = ctx.createRadialGradient(
    size / 2, size / 2, size * 0.10,            // inner radius: pure black (alpha=0 → no darkening)
    size / 2, size / 2, size * 0.55,            // outer radius: white (alpha=1 → full darkening)
  );
  grad.addColorStop(0.0, '#000');
  grad.addColorStop(0.55, '#555');              // ramp up gradually
  grad.addColorStop(1.0, '#fff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  _eyeOccAlphaTexCache = tex;
  return tex;
}

function applyFaceAccessory(mat, spec, p, t, loadTex) {
  const slot = spec.face_slot;

  // Slots we can't credibly reproduce without UE refraction/caustics/SSS:
  //   wet      — saliva film + eyeEdge waterline
  //   cartilage — tear-duct caruncle (pink inner-rim tissue)
  // Suppress rendering entirely. three.js Material has no .visible, so blank
  // out both color and depth writes.
  if (slot === 'wet' || slot === 'cartilage') {
    mat.transparent = true;
    mat.opacity = 0;
    mat.colorWrite = false;
    mat.depthWrite = false;
    mat.side = THREE.DoubleSide;
    return;
  }

  // Teeth: sample MH's LOD-friendly Simplified bake set — one atlas packs
  // teeth + gums + tongue, a shared normal, a specular/gloss map, and a
  // mouth-occlusion mask for the inside-mouth darkening. The teeth slot's
  // mesh covers both the teeth proper and the tongue geometry in MH's
  // layout, so the whole inner-mouth gets textured from this one material.
  if (slot === 'teeth') {
    applyTeeth(mat, p, t, loadTex);
    return;
  }

  if (p.base_color) mat.color.setRGB(p.base_color[0], p.base_color[1], p.base_color[2]).convertSRGBToLinear();
  if (typeof p.roughness === 'number') mat.roughness = p.roughness;
  if (p.alpha_clip) { mat.alphaTest = 0.5; mat.side = THREE.DoubleSide; }

  if (slot === 'eye_occlusion') {
    // Dark ring under the lid that sells socket depth.
    // MH's MI_EyeOcclusion has zero textures (UE does the fade procedurally
    // via the shader graph, not round-trippable through glTF). We synthesise
    // a radial alpha map in-viewer: transparent at UV center, opaque at rim.
    // This fixes the mid-blink dark streak that the old flat 40% alpha caused
    // when the upper+lower lid halves of the skirt overlapped in screen space
    // (the overlap now happens where both layers are near-zero alpha).
    mat.color.setRGB(0.02, 0.015, 0.01);
    mat.transparent = true;
    mat.opacity = 1.0;                  // alpha driven by map, not flat
    mat.alphaMap = _eyeOcclusionAlphaMap();
    mat.roughness = 0.8;
    mat.depthWrite = false;
  }
  if (slot === 'cartilage') {
    mat.roughness = 0.6;
  }
}

// ---------------- teeth + inner-mouth
//
// Samples MH's Simplified teeth bake set:
//   T_Teeth_BaseColor_Baked — full color atlas (teeth + gums + tongue)
//   T_Teeth_Normal_Baked    — tangent-space normal
//   T_Teeth_Specular_Baked  — specular (greyscale, used to derive roughness)
//   T_Teeth_mouthOcc        — mouth-interior darkening mask
//
// The teeth mesh slot in MH covers both the teeth proper AND the tongue in
// one mesh/UV atlas, so texturing this material fixes both at once.

function applyTeeth(mat, p, t, loadTex) {
  const base = t.basecolor       ? loadTex(t.basecolor,       { srgb: true })  : null;
  const norm = t.normal          ? loadTex(t.normal,          { srgb: false }) : null;
  const spec = t.specular        ? loadTex(t.specular,        { srgb: false }) : null;
  const occ  = t.mouth_occlusion ? loadTex(t.mouth_occlusion, { srgb: false }) : null;

  if (!base) {
    // Fallback to the old flat ivory if the bake textures didn't make it in.
    mat.color.setRGB(0.85, 0.80, 0.72);
    mat.roughness = 0.35;
    console.warn('[viewer][teeth]', mat.name, 'no basecolor — using flat ivory');
    return;
  }

  mat.map = base;
  mat.map.colorSpace = THREE.SRGBColorSpace;
  if (norm) {
    mat.normalMap = norm;
    mat.normalScale = new THREE.Vector2(0.6, 0.6);
  }
  mat.color.setRGB(1, 1, 1);         // let the basecolor texture drive color entirely
  mat.roughness = 1.0;                // multiplied by the derived map below
  mat.metalness = 0.0;

  uniqueCacheKey(mat);
  const prevOBC = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader) => {
    if (prevOBC) prevOBC(shader);
    shader.uniforms.uTeethSpec  = { value: spec || null };
    shader.uniforms.uTeethSpecOn= { value: spec ? 1.0 : 0.0 };
    shader.uniforms.uTeethOcc   = { value: occ  || null };
    shader.uniforms.uTeethOccOn = { value: occ  ? 1.0 : 0.0 };

    shader.fragmentShader = `
      uniform sampler2D uTeethSpec;
      uniform float uTeethSpecOn;
      uniform sampler2D uTeethOcc;
      uniform float uTeethOccOn;
    ` + shader.fragmentShader;

    // Multiply basecolor by mouth-occlusion so the inside of the mouth and
    // the back of the tongue/throat darken naturally. Subtle — the map is
    // authored dark in shadow regions, near white everywhere else.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      #include <map_fragment>
      if (uTeethOccOn > 0.5) {
        float occ = texture2D(uTeethOcc, vMapUv).r;
        // Ease the darkening: 1.0 at mask=1 (no occ), ~0.35 at mask=0 (deep shadow)
        float occFac = mix(0.35, 1.0, occ);
        diffuseColor.rgb *= occFac;
      }
      `
    );

    // Derive roughness from specular map (higher spec = lower roughness).
    // The Simplified spec map is greyscale; 0 = matte gums/tongue, 1 = glossy
    // enamel tips. Invert into a plausible roughness range.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      float roughnessFactor = roughness;
      if (uTeethSpecOn > 0.5) {
        float s = texture2D(uTeethSpec, vMapUv).r;
        // spec 0 → rough 0.80 (gums/tongue, matte wet tissue)
        // spec 1 → rough 0.20 (tooth enamel, glossy)
        roughnessFactor = mix(0.80, 0.20, clamp(s, 0.0, 1.0));
      } else {
        roughnessFactor = 0.45;
      }
      `
    );
  };
  console.log('[viewer][teeth]', mat.name,
              `→ base=${!!base}, normal=${!!norm}, spec=${!!spec}, mouthOcc=${!!occ}`);
}

// ---------------- helpers

function vecToColor(vec, fr, fg, fb) {
  if (vec && vec.length >= 3) return new THREE.Color(vec[0], vec[1], vec[2]);
  return new THREE.Color(fr, fg, fb);
}
function channelIndex(name) {
  switch ((name || 'r').toLowerCase()) {
    case 'g': return 1;
    case 'b': return 2;
    case 'a': return 3;
    default: return 0;
  }
}
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

/** Styles a MetaHuman's hair, skin, eyes and clothes. Resolves once every texture they use has arrived. */
export function styleHair(root,mapping,url){
 pending = [];
 const overrides=HAIR_OVERRIDES[url.pathname.split("/")[2]]||{}; _activeHairOverrides=overrides.global; _activeHairMaterials=overrides.materials;
 _useAlphaToCoverage=true;
 patchMaterials(root,mapping,url)
 return Promise.all(pending)
}
