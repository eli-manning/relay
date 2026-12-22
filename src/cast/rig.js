// The page's handle on a 3D interviewer. The drawing happens in a worker (cast/worker.js) on an
// OffscreenCanvas, so loading never freezes the window; where a canvas can't be handed over it
// runs on the page instead (engine.js either way). Same calls as before: mount, setAvatar, frame, nod, setState, dispose.
import { PEOPLE, personId } from '../people.js'
export const modelOf = (id) => PEOPLE.find((p) => p[0] === personId(id))[3]
const offscreen = typeof HTMLCanvasElement !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype && typeof OffscreenCanvas !== 'undefined'
let hub = null, seq = 0
const views = new Map()
function worker() {
  if (!hub) {
    hub = new Worker('/js/cast-worker.js', { type: 'module' })
    hub.onmessage = ({ data }) => views.get(data.view)?.got(data)
  }
  return hub
}
/** Parse models ahead of time in the worker, so picking one is instant. */
export function preload(ids) { if (offscreen) worker().postMessage({ type: 'preload', models: [...new Set(ids.map(modelOf))] }) }

export class Interviewer {
  mount(canvas) {
    this.canvas = canvas; this.open = 0; this.last = -100; this.view = ++seq
    const box = () => { const r = canvas.getBoundingClientRect(); return { width: r.width, height: r.height, dpr: devicePixelRatio } }
    if (offscreen) {
      views.set(this.view, this)
      const off = canvas.transferControlToOffscreen()
      worker().postMessage({ type: 'mount', view: this.view, canvas: off, ...box() }, [off])
      this.send = (m) => worker().postMessage({ ...m, view: this.view })
    } else {
      this.local = import('./engine.js').then(({ View }) => { const v = new View(canvas); const b = box(); v.resize(b.width, b.height, b.dpr); return v })
      this.send = (m) => this.local.then((v) => this.onPage(v, m))
    }
    this.ro = new ResizeObserver(() => this.send({ type: 'size', ...box() }))
    this.ro.observe(canvas)
  }
  /** Resolves once the person is on screen (the previous one stays up until then). */
  setAvatar(id) {
    const pid = personId(id)
    this.pending?.reject(Error('replaced'))
    return new Promise((resolve, reject) => {
      this.pending = { id: pid, resolve, reject }
      this.send({ type: 'show', id: pid, model: modelOf(pid) })
    })
  }
  got(d) {
    if (d.type === 'open') this.open = d.open
    else if (this.pending?.id === d.id && (d.type === 'shown' || d.type === 'failed')) {
      const p = this.pending; this.pending = null
      if (d.type === 'shown') { this.canvas.dataset.person = d.id; p.resolve() } else p.reject(Error(d.error))
    }
  }
  async onPage(v, m) {
    if (m.type === 'size') v.resize(m.width, m.height, m.dpr)
    else if (m.type === 'frame') { v.draw(m, m.now); this.open = v.open }
    else if (m.type === 'nod') v.nod()
    else if (m.type === 'state') v.state = m.state
    else if (m.type === 'drop') v.dispose()
    else if (m.type === 'show') {
      try { if (await v.show(m.model)) this.got({ type: 'shown', id: m.id }) } catch (e) { this.got({ type: 'failed', id: m.id, error: e.message }) }
    }
  }
  frame(f) {
    const now = performance.now()
    if (this.dead || now - this.last < 31) return
    this.last = now
    this.send({ type: 'frame', now, visemes: f.visemes, energy: f.energy || 0, jawOpen: f.jawOpen || 0, wantOpen: true })
  }
  nod() { this.nodAt = performance.now(); this.send({ type: 'nod' }) }
  setState(s) { this.send({ type: 'state', state: s }) }
  dispose() {
    if (this.dead) return
    this.dead = true; this.ro?.disconnect(); this.pending?.reject(Error('closed')); this.pending = null
    this.send({ type: 'drop' }); views.delete(this.view)
  }
}
