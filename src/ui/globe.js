// The jobs globe. A small shader lights a sphere: glossy water, raised matte land, a soft shadow off each coast and a
// thin atmosphere. Company logos are ordinary buttons placed on top, so they stay sharp and clickable.
// The land comes from two images drawn ahead of time (tools/globe/land.mjs), so nothing is computed on launch.
import { graphicsCard } from '../gpu.js'
import { geoCentroid, geoDistance, geoInterpolate, geoRotation } from 'd3-geo'
import { h, $$, bus, companyLogo } from './core.js'
import { normalizeStage, stageMeta, stageTag } from './stages.js'
import { locationsOf, isRemote } from './locations.js'

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D M, S; uniform vec2 R, C; uniform float rad, zoom; uniform vec3 deep, shelf, land, air; out vec4 o;
vec2 at(vec3 v) {
  float w = acos(clamp(v.z, -1., 1.)), k = w < 1e-4 ? 1. / zoom : sin(w / zoom) / sin(w); v = vec3(v.xy * k, cos(w / zoom));
  float y = v.y * cos(C.y) + v.z * sin(C.y), z = -v.y * sin(C.y) + v.z * cos(C.y);
  return vec2((atan(v.x, z) - C.x) / 6.2831853 + .5, .5 - asin(clamp(y, -1., 1.)) / 3.1415927);
}
float mask(vec3 v) { vec2 t = at(v), a = dFdx(t), b = dFdy(t); a.x -= round(a.x); b.x -= round(b.x); return textureGrad(M, t, a, b).r; }
float soft(vec3 v) { return textureLod(S, at(normalize(v)), 0.).r; }
void main() {
  vec2 p = (gl_FragCoord.xy - R * .5) / rad; float r = length(p), px = 1.3 / rad;
  vec2 q = r > .9995 ? p / r * .9995 : p; vec3 n = vec3(q, sqrt(1. - dot(q, q)));
  vec3 L = normalize(vec3(-.52, .62, .66)), V = vec3(0, 0, 1);
  float m = smoothstep(.5 - .18 / zoom, .5 + .18 / zoom, mask(n)), s = soft(n), e = .008;
  vec2 g = vec2(soft(n + vec3(e, 0, 0)) - soft(n - vec3(e, 0, 0)), soft(n + vec3(0, e, 0)) - soft(n - vec3(0, e, 0)));
  vec3 N = normalize(n - vec3(g, 0.) * 1.5 * m);
  float d = clamp(dot(N, L) * .56 + .44, 0., 1.), dn = clamp(dot(n, L) * .56 + .44, 0., 1.), rim = pow(1. - n.z, 2.6);
  float shade = (1. - m) * smoothstep(.3, .7, mask(normalize(n + vec3(L.xy, 0.) * .011)));
  float coast = smoothstep(.0, .62, s);
  vec3 H = normalize(L + V); float hl = max(dot(n, H), 0.);
  vec3 sea = mix(deep, shelf, coast * coast * .9) * (.34 + .9 * dn);
  sea += vec3(1.) * (pow(hl, 90.) * .34 + pow(hl, 14.) * .13);
  sea *= 1. - shade * .42;
  vec3 ground = land * (.4 + .66 * d) * (1. - .07 * (1. - smoothstep(.5, 1., s)));
  vec3 c = mix(sea, ground, m);
  c = mix(c, air, rim * (.28 + .5 * dn));
  c *= 1. - .3 * smoothstep(.72, 1., r) * (1. - dn);
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.;
  float body = 1. - smoothstep(1. - px, 1. + px, r), lit = clamp(dot(p / max(r, .001), L.xy) * .6 + .55, 0., 1.);
  float halo = (1. - body) * exp(-max(r - 1., 0.) * 26.) * .34 * lit * smoothstep(1.054, 1.004, r);
  o = vec4(c * body + air * halo, body + halo);
}`

const RAD = Math.PI / 180, ZMAX = 9
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const hex = v => [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16) / 255)
const COLORS = ['deep', 'shelf', 'land', 'air']
const palette = () => { const css = getComputedStyle(document.documentElement); return COLORS.map(n => hex(css.getPropertyValue('--g-' + n).trim() || '#888888')) }
const bitmap = async (url, width) => createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', ...(width ? { resizeWidth: width, resizeHeight: width / 2, resizeQuality: 'high' } : {}) })

/** One lit sphere, made once and moved to whichever globe is on screen. */
let earth = null
const getEarth = () => earth ||= lit().catch(e => { console.warn('Globe is drawn flat:', e.message); return flat() }).catch(e => { earth = null; throw e })
async function lit() {
  if (!graphicsCard()) throw Error('no graphics card')
  const cv = h('canvas.globeball', { 'aria-hidden': 'true' }), gl = cv.getContext('webgl2', { premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true })
  if (!gl) throw Error('no WebGL 2')
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  const maps = await Promise.all([bitmap('/land.png', max < 8192 ? 4096 : 0), bitmap('/land-soft.png')])
  const shader = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x) || 'shader'); return x }
  const pr = gl.createProgram()
  gl.attachShader(pr, shader(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}'))
  gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); gl.useProgram(pr)
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr) || 'link')
  const u = n => gl.getUniformLocation(pr, n), aniso = gl.getExtension('EXT_texture_filter_anisotropic')
  maps.forEach((map, i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, map); map.close(); gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8)
  })
  gl.uniform1i(u('M'), 0); gl.uniform1i(u('S'), 1)
  const uR = u('R'), uC = u('C'), ur = u('rad'), uz = u('zoom'), uc = COLORS.map(u)
  cv.addEventListener('webglcontextlost', () => { earth = null })          // the next globe makes a new one
  return { cv, paint(w, hh, r, rot, zoom) {
    if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh }
    gl.viewport(0, 0, w, hh); gl.uniform2f(uR, w, hh); gl.uniform1f(ur, r); gl.uniform1f(uz, zoom); gl.uniform2f(uC, rot[0] * RAD, -rot[1] * RAD)
    palette().forEach((c, i) => gl.uniform3fv(uc[i], c)); gl.drawArrays(gl.TRIANGLES, 0, 3)
  } }
}
/** Without WebGL: the same ball and the same lens, worked out pixel by pixel at a lower resolution. */
async function flat() {
  const map = await bitmap('/land-soft.png'), mw = 1024, mh = 512, mc = document.createElement('canvas'); mc.width = mw; mc.height = mh
  const mg = mc.getContext('2d', { willReadFrequently: true }); mg.drawImage(map, 0, 0); const land = mg.getImageData(0, 0, mw, mh).data
  const cv = h('canvas.globeball', { 'aria-hidden': 'true' }), g = cv.getContext('2d')
  return { cv, paint(w, hh, r, rot, zoom) {
    const k = Math.max(1, w / 420), W = Math.round(w / k), H = Math.round(hh / k), rr = r / k
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
    const out = g.createImageData(W, H), px = out.data, [deep, shelf, ground] = palette(), lat = -rot[1] * RAD, cy = Math.cos(lat), sy = Math.sin(lat), lon = rot[0] * RAD
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = (i - W / 2) / rr, y = (H / 2 - j) / rr, d = x * x + y * y; if (d >= 1) continue
      const z = Math.sqrt(1 - d), t = Math.acos(z), f = t < 1e-4 ? 1 / zoom : Math.sin(t / zoom) / Math.sin(t), X = x * f, Y = y * f, Z = Math.cos(t / zoom)
      const v = Math.asin(Math.max(-1, Math.min(1, Y * cy + Z * sy))), l = Math.atan2(X, -Y * sy + Z * cy) - lon
      const u = ((l / 6.2831853 + .5) % 1 + 1) % 1, m = land[(Math.min(mh - 1, Math.floor((.5 - v / Math.PI) * mh)) * mw + Math.floor(u * mw)) * 4] / 255
      const c = m > .5 ? ground : deep.map((a, n) => a + (shelf[n] - a) * m), s = .62 + .38 * Math.max(0, -x * .52 + y * .62 + z * .66), o = (j * W + i) * 4
      px[o] = c[0] * 255 * s; px[o + 1] = c[1] * 255 * s; px[o + 2] = c[2] * 255 * s; px[o + 3] = Math.min(255, (1 - Math.sqrt(d)) * rr * 255)
    }
    g.putImageData(out, 0, 0)
  } }
}

/** Where each of a job's locations is: [{ label, ll: [lon, lat] }]. Remote is no place on the map. */
const looked = new Map()
const lookup = (p, location) => {
  const key = [location, location ? '' : p.company + (p.site || p.url || '')].join('|')
  if (!looked.has(key)) looked.set(key, fetch('/api/place?' + new URLSearchParams({ name: p.company || '', site: p.site || p.url || '', location })).then(r => r.json()).catch(() => { looked.delete(key); return null }))
  return looked.get(key)
}
async function placesOf(p) {
  const list = locationsOf(p), found = await Promise.all((list.length ? list : ['']).filter(l => !isRemote(l)).map(l => lookup(p, l)))
  const out = []
  found.forEach((at, i) => { if (!at || at.remote || at.lat == null || (i && at.hq) || out.some(o => o.label === at.label)) return; out.push({ label: at.label || p.company, ll: [at.lon, at.lat] }) })
  return out
}

const RANK = ['interviewing', 'offer', 'applied', 'rejected']
/** jobs: saved positions. opts: pick(job) when a logo is clicked; drift turns it slowly while nothing is chosen;
 *  zoom and from set the first view; over starts above the busiest place; lead moves the chosen city left.
 *  Returns the element, with show(job, ms), zoom(+1 | -1 | 0) and state(). */
export function jobsGlobe(jobs, opts = {}) {
  const top = h('canvas.globetop', { role: 'img', 'aria-label': 'Globe with a logo everywhere you’ve applied' }), g = top.getContext('2d')
  const step = (d, text, name) => h('button', { type: 'button', 'aria-label': name, title: name, onclick: () => el.zoom(d) }, text)
  const el = h('div.globe', top, h('div.zoomer', { role: 'group', 'aria-label': 'Zoom the globe' }, step(1, '+', 'Zoom in'), step(-1, '−', 'Zoom out'), step(0, h('i'), 'Reset the view')))
  let ball = null, rot = opts.from || [62, -34], zoom = opts.zoom || 1, vel = [0, 0], par = [0, 0], aim = [0, 0], tween, sel, arc = 1, raf = 0, ready = false, drift = opts.drift ?? false, R = 1, W2 = 0, H2 = 0
  const at = new Map(), spots = j => at.get(j?.id) || []
  const now = () => [rot[0] + par[0] / zoom, rot[1] + par[1] / zoom]
  /* Zoom works like a lens: the ball keeps its size and the map inside it grows, so the page never moves.
     Angles from the center are multiplied by the zoom. The shader's at() is this step backwards: change both together. */
  const lens = (rt, q, lift = 1) => {
    const [lo, la] = rt(q).map(v => v * RAD), x = Math.cos(la) * Math.sin(lo), y = Math.sin(la), z = Math.cos(la) * Math.cos(lo), t = Math.acos(Math.max(-1, Math.min(1, z))), f = t * zoom, k = t < 1e-5 ? zoom : Math.sin(Math.min(f, Math.PI / 2)) / Math.sin(t)
    return { x: W2 + x * k * R * lift, y: H2 - y * k * R * lift, z: f > 1.6 ? -1 : Math.cos(f) }
  }

  /* ---- grouping: depends only on zoom and choice, so logos never regroup while it turns ---- */
  let pins = [], made = ''
  const one = (j, city, cls) => h('button' + cls, { type: 'button', 'data-job': j.id, 'aria-label': `${j.company}, ${city}, ${stageMeta(j.stage).label}`, onclick: () => opts.pick?.(j) }, companyLogo(j.company, j.site || j.url, 's'))
  const group = () => {
    const by = {}
    jobs.forEach(j => spots(j).forEach((c, i) => { if (i === 0 || j === sel) (by[c.label] ||= { city: c.label, ll: c.ll, js: [] }).js.push(j) }))
    const out = []
    Object.values(by).sort((a, b) => b.js.includes(sel) - a.js.includes(sel) || b.js.length - a.js.length).forEach(c => {
      const near = out.find(o => geoDistance(o.ll, c.ll) * zoom * R < 25 + 9 * Math.min(3, o.js.length + c.js.length) && !(o.js.includes(sel) && c.js.includes(sel)))
      if (near) { near.cities.push(c); near.js.push(...c.js.filter(j => !near.js.includes(j))) } else out.push({ ll: c.ll, city: c.city, cities: [c], js: [...c.js] })
    })
    const rank = j => RANK.indexOf(normalizeStage(j.stage))
    out.forEach(o => o.js.sort((a, b) => (b === sel) - (a === sel) || rank(a) - rank(b)))
    const key = out.map(o => o.city + o.js.map(j => j.id)).join('|') + sel?.id; if (key === made) return; made = key
    const had = new Map(pins.map(p => [p.key, p.el]))
    pins = out.map(o => {
      const mine = o.js[0] === sel && sel, main = mine && spots(sel)[0]?.label === o.city, rest = mine ? o.js.slice(1) : o.js, folder = rest.length > (mine ? 2 : 3)
      const p = { ...o, key: [o.city, o.js.map(j => j.id), !!mine, main].join(':'), w: (mine ? 44 : 0) + (folder ? 48 : rest.length * 37), h: mine || folder ? 46 : 32 }
      const old = had.get(p.key); if (old) { had.delete(p.key); p.el = old; return p }
      const open = () => {
        if (o.cities.length > 1 && zoom < ZMAX * .95) { const far = Math.max(...o.cities.map(c => geoDistance(c.ll, o.ll))); fly(geoCentroid({ type: 'MultiPoint', coordinates: o.cities.map(c => c.ll) }), Math.min(ZMAX, Math.max(zoom * 1.9, Math.min(zoom * 4, .55 / far))), 900) }
        else p.el.classList.toggle('open')
      }
      const pop = h('div.pop', h('b', o.cities.length > 1 ? `${o.city} area` : o.city), o.js.map(j => h('button.poprow', { type: 'button', tabIndex: -1, 'data-job': j.id, onclick: () => opts.pick?.(j) }, companyLogo(j.company, j.site || j.url, 's'), h('span', h('b', j.company), stageTag(j.stage)))))
      p.el = h('div.pin' + (mine ? '.on' : '') + (main ? '.main' : ''), {
        onpointerenter: () => { pop.style.marginLeft = ''; const b = pop.getBoundingClientRect(), over = b.right + 12 - innerWidth; if (over > 0) pop.style.marginLeft = -over + 'px' },
      }, mine ? one(sel, o.city, '.sel') : null,
        folder ? h('button.many', { type: 'button', 'aria-label': `${rest.length} jobs near ${o.city}. Zoom in.`, onclick: open }, h('span', rest.slice(0, 4).map(j => companyLogo(j.company, j.site || j.url, 'xs'))), h('em', rest.length)) : rest.map(j => one(j, o.city, '')), pop)
      el.append(p.el); if (!calm && ready) p.el.animate([{ opacity: 0 }, {}], 220); return p
    })
    had.forEach(e => e.remove())
  }

  const draw = () => {
    if (!top.isConnected || !ready) return
    const w = top.clientWidth, hh = top.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!w) return
    R = Math.min(w, hh) / 2 * .945; W2 = w / 2; H2 = hh / 2
    const W = Math.round(w * d), H = Math.round(hh * d), view = now(), rt = geoRotation(view)
    if (top.width !== W || top.height !== H) { top.width = W; top.height = H }
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, hh)
    if (ball.cv.parentNode !== el) el.prepend(ball.cv)
    ball.paint(W, H, R * d, view, zoom)
    const s = spots(sel).map(x => x.ll)
    s.slice(1).forEach(b => {
      const ip = geoInterpolate(s[0], b), far = geoDistance(s[0], b) * zoom, pts = []
      for (let i = 0; i <= 56 * arc; i++) { const p = lens(rt, ip(i / 56), 1 + Math.min(.13, far * .11) * Math.min(1, 1.5 / zoom ** 2) * Math.sin(Math.PI * i / 56)); pts.push(p.z > .1 ? p : null) }
      for (const [c, lw] of [['#0b1c224d', 5], ['#ffd84a', 2.4]]) { g.strokeStyle = c; g.lineWidth = lw; g.lineCap = g.lineJoin = 'round'; g.beginPath(); let up = true; pts.forEach(p => { if (!p) { up = true; return } g[up ? 'moveTo' : 'lineTo'](p.x, p.y); up = false }); g.stroke() }
    })
    group()
    const vis = pins.filter(p => { Object.assign(p, lens(rt, p.ll)); return p.z > .12 })
    for (let k = 0; k < 6; k++) vis.forEach((a, i) => vis.slice(i + 1).forEach(b => {        // nudge neighbors apart so each can be clicked
      const ox = (a.w + b.w) / 2 + 4 - Math.abs(a.x - b.x), oy = (a.h + b.h) / 2 + 4 - Math.abs(a.y - b.y); if (ox <= 0 || oy <= 0) return
      const ax = ox < oy ? 'x' : 'y', o = Math.min(ox, oy) / 2, sg = a[ax] < b[ax] ? -1 : 1; a[ax] += sg * o; b[ax] -= sg * o }))
    pins.forEach(p => { const o = Math.max(0, Math.min(1, (p.z - .12) * 5)), st = p.el.style; st.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-50%)`; st.opacity = o; st.visibility = o ? 'visible' : 'hidden'; p.el.classList.toggle('low', p.y < hh * .45) })
  }

  /* ---- one loop, awake only while something moves ---- */
  const tick = t => {
    raf = 0; if (!top.isConnected) return; let more = false
    if (tween) { const k = Math.min(1, Math.max(0, (t - tween.t) / tween.ms)), e = 1 - (1 - k) ** 4; rot = [0, 1].map(i => tween.a[i] + (tween.b[i] - tween.a[i]) * e); zoom = Math.exp(Math.log(tween.z) + (Math.log(tween.zb) - Math.log(tween.z)) * e); if (tween.arc) arc = Math.max(0, Math.min(1, (k - .4) / .5)); if (k < 1) more = true; else { tween = null; arc = 1 } }
    else if (!ptr.size && Math.hypot(...vel) > .01 / zoom) { rot = [rot[0] + vel[0], Math.max(-75, Math.min(75, rot[1] + vel[1]))]; vel = vel.map(v => v * .94); more = true }
    else if (drift && !calm && !ptr.size) { rot[0] -= .03; more = true }
    const dx = aim[0] - par[0], dy = aim[1] - par[1]; if (Math.abs(dx) + Math.abs(dy) > .004) { par = [par[0] + dx * .07, par[1] + dy * .07]; more = true }
    draw(); if (more) wake()
  }
  const wake = () => { if (!raf && ready) raf = requestAnimationFrame(tick) }
  const fly = (c, z, ms = 1100, line) => {
    drift = false; vel = [0, 0]; const b = [-c[0] - (line && z < 1.6 ? opts.lead || 0 : 0), -Math.max(-60, Math.min(60, c[1] * Math.min(1, .6 + .2 * z)))]; b[0] = rot[0] + ((b[0] - rot[0]) % 360 + 540) % 360 - 180
    if (calm || document.hidden || !ms || !ready) { rot = b; zoom = z; arc = 1; tween = null; return draw() }
    if (line) arc = 0; tween = { a: [...rot], b, z: zoom, zb: z, t: performance.now(), ms, arc: line }; wake()
  }
  /* keeps the place under the pointer where it is */
  const zoomBy = (f, x = 0, y = 0) => {
    drift = false; tween = null; arc = 1; const z1 = Math.max(1, Math.min(ZMAX, zoom * f)), q = Math.min(.95, Math.hypot(x, y)), a = q ? Math.asin(q) / RAD * (1 / zoom - 1 / z1) / Math.hypot(x, y) : 0
    rot = [rot[0] - x * a / Math.cos(rot[1] * RAD), Math.max(-75, Math.min(75, rot[1] - y * a))]; zoom = z1; wake()
  }
  const fit = list => { const c = list.length > 1 ? geoCentroid({ type: 'MultiPoint', coordinates: list }) : list[0], far = Math.max(...list.map(q => geoDistance(q, c))); return far > .8 ? [list[0], 1.15] : [c, Math.max(1.15, Math.min(2.3, .86 / Math.max(far, .01)))] }
  el.show = (j, ms) => { sel = j; if (!ready) return; const s = spots(j).map(x => x.ll); s.length ? fly(...fit(s), ms, true) : draw() }

  /* ---- drag, flick, pinch, scroll, double-click, buttons ---- */
  const ptr = new Map(), spread = () => { const [a, b] = [...ptr.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) }, rel = e => { const b = top.getBoundingClientRect(); return [(e.clientX - b.x - b.width / 2) / R, -(e.clientY - b.y - b.height / 2) / R] }
  top.onpointerdown = e => { drift = false; tween = null; arc = 1; vel = [0, 0]; ptr.set(e.pointerId, [e.clientX, e.clientY]); top.setPointerCapture(e.pointerId); $$('.pin.open', el).forEach(p => p.classList.remove('open')) }
  top.onpointermove = e => {
    const p = ptr.get(e.pointerId); if (!p) return
    if (ptr.size === 2) { const a = spread(); ptr.set(e.pointerId, [e.clientX, e.clientY]); return zoomBy(spread() / a) }
    const k = 57.3 / R / zoom; vel = [(e.clientX - p[0]) * k, -(e.clientY - p[1]) * k]; rot = [rot[0] + vel[0] / Math.max(.5, Math.cos(rot[1] * RAD)), Math.max(-75, Math.min(75, rot[1] + vel[1]))]; ptr.set(e.pointerId, [e.clientX, e.clientY]); draw()
  }
  top.onpointerup = top.onpointercancel = e => { ptr.delete(e.pointerId); wake() }
  top.ondblclick = e => { const [x, y] = rel(e); if (Math.hypot(x, y) < 1) zoomBy(1.8, x, y) }
  el.addEventListener('wheel', e => {
    const page = el.closest('#view'); if (e.target.closest('.pop') || !e.ctrlKey && page && page.scrollHeight > page.clientHeight + 4) return    // a page that scrolls keeps its scroll; pinch still zooms
    e.preventDefault(); const [x, y] = rel(e); zoomBy(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? .012 : .0045)), x, y)
  }, { passive: false })
  /* the buttons head for the chosen job, or the busiest place in view, not the empty middle of the map */
  const target = () => { const v = pins.filter(p => p.z > .3), m = sel && v.find(p => p.city === spots(sel)[0]?.label); return (m || v.sort((a, b) => b.js.length - a.js.length)[0])?.ll }
  el.zoom = d => d > 0 && target() ? fly(target(), Math.min(ZMAX, (tween ? tween.zb : zoom) * 1.7), 700) : d ? zoomBy(d > 0 ? 1.7 : 1 / 1.7) : spots(sel).length ? el.show(sel, 900) : fly([-rot[0], -rot[1]], 1, 700)
  el.state = () => ({ zoom, rot, pins, ready })
  if (!calm) { el.onpointermove = e => { if (ptr.size || e.pointerType === 'touch') return; const [x, y] = rel(e); aim = [-x * 2.5, -y * 1.5]; wake() }; el.onpointerleave = () => { aim = [0, 0]; wake() } }

  /* ---- start: the ball first, then logos as their places arrive ---- */
  const off = bus.on('theme', () => el.isConnected ? draw() : off())
  Promise.all([getEarth(), Promise.race([Promise.all(jobs.map(async j => at.set(j.id, await placesOf(j)))), new Promise(r => setTimeout(r, 1200))])]).then(([b]) => {
    ball = b; if (!top.isConnected) return
    if (!sel && opts.over) { const by = {}; jobs.forEach(j => { const c = spots(j)[0]; if (c) (by[c.label] ||= { n: 0, ll: c.ll }).n++ }); const c = Object.values(by).sort((a, b) => b.n - a.n)[0]; if (c) rot = [-c.ll[0] - 14, -c.ll[1] * .7] }
    ready = true; new ResizeObserver(() => { made = ''; draw() }).observe(top)
    if (sel && spots(sel).length) { const [lo, la] = spots(sel)[0].ll; if (!opts.from) rot = [-lo - 55, -la * .4]; draw(); el.show(sel, 1700) } else draw()
    el.classList.add('up'); wake()
    Promise.all(jobs.map(async j => at.set(j.id, await placesOf(j)))).then(() => { const had = made; made = ''; draw(); if (sel && !had.includes(sel.id)) el.show(sel, 900) })      // anything that took longer to look up
  }).catch(() => el.append(h('p.globenote', 'The map couldn’t load.')))
  return el
}
