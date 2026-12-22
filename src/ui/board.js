// Shared whiteboard. The same engine runs in the Mac room and on the iPad page.
// State is a list of pages of items; every change is an op so it can be synced and undone.
import { getStroke } from 'perfect-freehand'

export const W = 1600, H = 1000
export const COLORS = ['#e9edf0', '#9ff0c6', '#7cc4ff', '#ffb86b', '#ff7a90', '#c9a7ff', '#ffe66d']
const THEM = '#ffb86b'
const rid = () => Math.random().toString(36).slice(2, 10)

export const TEMPLATES = {
  blank: () => [],
  system: () => [txt(60, 60, 'Client → Load balancer → Services → Data', 22, '#7d8790')],
  tree: () => [box(650, 70, 300, 80, 'Key question'), txt(60, 60, 'Issue tree: branches should be mutually exclusive and cover everything', 20, '#7d8790')],
  matrix: () => [line(800, 120, 800, 900), line(250, 510, 1350, 510), txt(810, 105, 'High impact', 20, '#7d8790'), txt(1230, 540, 'Low effort', 20, '#7d8790'), txt(260, 540, 'High effort', 20, '#7d8790'), txt(810, 925, 'Low impact', 20, '#7d8790')],
  star: () => ['Situation', 'Task', 'Action', 'Result'].flatMap((l, i) => [box(60 + i * 380, 80, 350, 820, ''), txt(80 + i * 380, 120, l, 28, '#9ff0c6')]),
}
function box(x, y, w, h, text) { return { id: rid(), kind: 'rect', x, y, w, h, text, color: '#4b545c', size: 3, author: 'template' } }
function txt(x, y, text, size, color) { return { id: rid(), kind: 'text', x, y, text, size, color, author: 'template' } }
function line(x1, y1, x2, y2) { return { id: rid(), kind: 'line', pts: [[x1, y1], [x2, y2]], color: '#4b545c', size: 3, author: 'template' } }

export function blankState(template = 'blank') { return { pages: [{ id: rid(), items: (TEMPLATES[template] || TEMPLATES.blank)() }], page: 0 } }

/** Apply an op to a state. Pure enough to run on the server too. */
export function apply(state, op) {
  const page = state.pages[op.page ?? state.page] || state.pages[0]
  switch (op.type) {
    case 'add': if (!page.items.some(i => i.id === op.item.id)) page.items.push(op.item); break
    case 'del': page.items = page.items.filter(i => !op.ids.includes(i.id)); break
    case 'update': { const i = page.items.findIndex(x => x.id === op.item.id); if (i >= 0) page.items[i] = op.item; break }
    case 'move': for (const it of page.items) if (op.ids.includes(it.id)) shift(it, op.dx, op.dy); break
    case 'clear': page.items = page.items.filter(i => op.author && i.author !== op.author); break
    case 'newpage': state.pages.push({ id: op.id || rid(), items: (TEMPLATES[op.template] || TEMPLATES.blank)() }); state.page = state.pages.length - 1; break
    case 'page': state.page = Math.max(0, Math.min(state.pages.length - 1, op.index)); break
    case 'reset': return op.state
  }
  return state
}
function shift(it, dx, dy) { if (it.pts) it.pts = it.pts.map(p => [p[0] + dx, p[1] + dy, p[2]]); else { it.x += dx; it.y += dy } }

function bounds(it) {
  if (it.pts) { const xs = it.pts.map(p => p[0]), ys = it.pts.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
  if (it.kind === 'text') return [it.x, it.y - it.size, it.x + it.text.length * it.size * .56, it.y + it.size * .3]
  return [Math.min(it.x, it.x + it.w), Math.min(it.y, it.y + it.h), Math.max(it.x, it.x + it.w), Math.max(it.y, it.y + it.h)]
}
function near(it, x, y, r) {
  if (it.pts) return it.pts.some((p, i) => { const q = it.pts[i + 1]; return q ? segDist(x, y, p, q) < r + it.size : Math.hypot(p[0] - x, p[1] - y) < r + it.size })
  const [a, b, c, d] = bounds(it); return x > a - r && x < c + r && y > b - r && y < d + r
}
function segDist(x, y, p, q) { const dx = q[0] - p[0], dy = q[1] - p[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / l)); return Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy) }

/** Text summary of the board so a voice interviewer can "see" it. */
export function describe(state) {
  const page = state.pages[state.page], lines = []
  const named = page.items.filter(i => i.text && i.author !== 'template' && !i.pts)
  const strokes = page.items.filter(i => i.kind === 'stroke').length
  lines.push(`Whiteboard page ${state.page + 1} of ${state.pages.length} (${W}×${H}, origin top-left).`)
  for (const i of named) { const [a, b] = bounds(i); lines.push(`- ${i.kind === 'note' ? 'sticky note' : i.kind === 'text' ? 'text' : i.kind === 'db' ? 'database' : i.kind === 'rect' ? 'box' : i.kind} at ${Math.round(a)},${Math.round(b)}${i.author === 'them' ? ' (drawn by you, the interviewer)' : ''}: "${i.text}"`) }
  const arrows = page.items.filter(i => i.kind === 'arrow')
  for (const a of arrows) { const from = labelAt(named, a.pts[0]), to = labelAt(named, a.pts.at(-1)); lines.push(`- arrow from ${from || pt(a.pts[0])} to ${to || pt(a.pts.at(-1))}${a.text ? ' labeled "' + a.text + '"' : ''}`) }
  if (strokes) lines.push(`- plus ${strokes} freehand pen strokes (see board.png; handwriting text, if any, is in board-text.txt)`)
  return lines.join('\n')
}
const pt = p => Math.round(p[0]) + ',' + Math.round(p[1])
function boxDist(i, p) {
  const [a, b, c, e] = bounds(i)
  const dx = Math.max(a - p[0], 0, p[0] - c)
  const dy = Math.max(b - p[1], 0, p[1] - e)
  return Math.hypot(dx, dy)
}
function labelAt(items, p) {
  const shapes = items.filter(i => ['rect', 'ellipse', 'db'].includes(i.kind))
  let best, d = 80
  for (const i of shapes) { const dd = boxDist(i, p); if (dd < d) { d = dd; best = i.text } }
  if (best) return best
  d = 40
  for (const i of items) { if (['rect', 'ellipse', 'db'].includes(i.kind)) continue; const dd = boxDist(i, p); if (dd < d) { d = dd; best = i.text } }
  return best
}

/**
 * Parse the interviewer's drawing commands (draw.txt). One command per line:
 *   box KEY "Label" at X,Y [size W,H]      circle KEY "Label" at X,Y      db KEY "Label" at X,Y
 *   note "text" at X,Y      text "text" at X,Y [size N]      arrow KEY -> KEY ["label"]
 *   line X,Y -> X,Y      underline KEY      erase KEY      erase mine      page new
 */
export function parseDrawing(src, known = {}) {
  const ops = [], keys = { ...known }
  for (let raw of src.split('\n')) {
    const lineText = raw.trim(); if (!lineText || lineText.startsWith('#')) continue
    const q = lineText.match(/"([^"]*)"/), label = q ? q[1] : ''
    const rest = lineText.replace(/"[^"]*"/, '').trim().split(/\s+/)
    const cmd = rest[0]?.toLowerCase(), num = s => s?.split(',').map(Number)
    const at = num(rest[rest.indexOf('at') + 1] || ''), size = num(rest[rest.indexOf('size') + 1] || '')
    const center = k => { const i = keys[k]; return i && (i.pts ? i.pts[0] : [i.x + (i.w || 0) / 2, i.y + (i.h || 0) / 2]) }
    const edge = (k, toward) => { const i = keys[k]; if (!i) return null; const [cx, cy] = center(k), w = Math.abs(i.w || 0) / 2 + 6, h = Math.abs(i.h || 0) / 2 + 6, dx = toward[0] - cx, dy = toward[1] - cy, s = Math.min(w / Math.abs(dx || 1e-6), h / Math.abs(dy || 1e-6)); return [cx + dx * s, cy + dy * s] }
    let item
    if (['box', 'circle', 'db', 'rect', 'ellipse'].includes(cmd) && at?.length === 2) {
      const [w, h] = size?.length === 2 ? size : cmd === 'circle' ? [160, 160] : [220, 100]
      item = { id: rid(), kind: cmd === 'circle' || cmd === 'ellipse' ? 'ellipse' : cmd === 'db' ? 'db' : 'rect', x: at[0], y: at[1], w, h, text: label, color: THEM, size: 3, author: 'them' }
      if (rest[1] && rest[1] !== 'at') keys[rest[1]] = item
    } else if ((cmd === 'note' || cmd === 'text') && at?.length === 2) {
      item = cmd === 'note' ? { id: rid(), kind: 'note', x: at[0], y: at[1], w: 220, h: 140, text: label, color: '#ffe66d', author: 'them' } : { id: rid(), kind: 'text', x: at[0], y: at[1], text: label, size: size?.[0] || 26, color: THEM, author: 'them' }
    } else if (cmd === 'arrow' && rest[2] === '->') {
      const a = center(rest[1]), b = center(rest[3]); if (!a || !b) continue
      item = { id: rid(), kind: 'arrow', pts: [edge(rest[1], b), edge(rest[3], a)], text: label, color: THEM, size: 3, author: 'them' }
    } else if (cmd === 'line' && rest[2] === '->') {
      item = { id: rid(), kind: 'line', pts: [num(rest[1]), num(rest[3])], color: THEM, size: 3, author: 'them' }
    } else if (cmd === 'underline' && keys[rest[1]]) {
      const [a, , c, d] = bounds(keys[rest[1]]); item = { id: rid(), kind: 'line', pts: [[a, d + 8], [c, d + 8]], color: THEM, size: 4, author: 'them' }
    } else if (cmd === 'erase') {
      if (rest[1] === 'mine' || rest[1] === 'all') ops.push({ type: 'clear', author: 'them' }); else if (keys[rest[1]]) ops.push({ type: 'del', ids: [keys[rest[1]].id] })
      continue
    } else if (cmd === 'page' && rest[1] === 'new') { ops.push({ type: 'newpage', id: rid() }); continue }
    if (item) { item.born = Date.now(); ops.push({ type: 'add', item }) }
  }
  return { ops, keys }
}

// ───────────── Rendering + input ─────────────
export class Board {
  constructor(canvas, { me = 'you', onOp = () => { }, name = 'Interviewer', theme = 'dark' } = {}) {
    Object.assign(this, { canvas, me, onOp, name })
    this.ctx = canvas.getContext('2d')
    this.state = blankState()
    this.tool = 'pen'; this.color = COLORS[0]; this.size = 4
    this.paper = 'dots'; this.theme = theme
    this.view = { x: 0, y: 0, k: 1 }; this.fit = 1
    this.undoStack = []; this.redoStack = []
    this.draft = null; this.selected = new Set(); this.lasers = {}; this.penSeen = false; this.pointers = new Map()
    this.dirty = true
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.bind(); this.resize()
    const loop = () => { requestAnimationFrame(loop); if (this.dirty || this.animating()) this.draw() }
    loop()
  }
  get page() { return this.state.pages[this.state.page] }
  load(state) { this.state = state; this.selected.clear(); this.dirty = true }
  resize() {
    const r = this.canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1)
    this.canvas.width = Math.max(1, r.width * dpr); this.canvas.height = Math.max(1, r.height * dpr)
    this.fit = Math.min(Math.max(100, r.width - 28) / W, Math.max(100, r.height - 28) / H); this.dpr = dpr
    if (this.view.k === 1 && !this.panned) { this.view.x = (r.width - W * this.fit) / 2; this.view.y = (r.height - H * this.fit) / 2 }
    this.dirty = true
  }
  /** Apply locally and broadcast. */
  commit(op, record = true) {
    op.page ??= this.state.page
    if (record) { this.undoStack.push(this.inverse(op)); this.redoStack = [] }
    this.state = apply(this.state, op) || this.state
    this.onOp(op); this.dirty = true
  }
  /** Apply an op that came from elsewhere. */
  remote(op) { this.state = apply(this.state, op) || this.state; this.dirty = true }
  inverse(op) {
    if (op.type === 'add') return [{ type: 'del', ids: [op.item.id], page: op.page }, op]
    if (op.type === 'del') return [{ type: 'add-many', items: this.page.items.filter(i => op.ids.includes(i.id)), page: op.page }, op]
    if (op.type === 'move') return [{ ...op, dx: -op.dx, dy: -op.dy }, op]
    if (op.type === 'update') return [{ type: 'update', item: structuredClone(this.page.items.find(i => i.id === op.item.id)), page: op.page }, op]
    if (op.type === 'clear') return [{ type: 'add-many', items: this.page.items.filter(i => !op.author || i.author === op.author), page: op.page }, op]
    return null
  }
  undo() { const e = this.undoStack.pop(); if (!e) return; this.redoStack.push(e); this.run(e[0]) }
  redo() { const e = this.redoStack.pop(); if (!e) return; this.undoStack.push(e); this.run(e[1]) }
  run(op) { if (!op) return; if (op.type === 'add-many') for (const item of op.items) this.commit({ type: 'add', item, page: op.page }, false); else this.commit(structuredClone(op), false) }

  toBoard(e) {
    const r = this.canvas.getBoundingClientRect(), k = this.fit * this.view.k
    return [(e.clientX - r.left - this.view.x) / k, (e.clientY - r.top - this.view.y) / k, e.pressure || .5]
  }
  bind() {
    const c = this.canvas
    c.style.touchAction = 'none'
    c.addEventListener('pointerdown', e => this.down(e))
    c.addEventListener('pointermove', e => this.move(e))
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) c.addEventListener(t, e => this.up(e))
    c.addEventListener('wheel', e => {
      e.preventDefault()
      this.panned = true
      if (e.ctrlKey || e.metaKey) this.zoomAt(e, Math.exp(-e.deltaY / 200)); else { this.view.x -= e.deltaX; this.view.y -= e.deltaY }
      this.dirty = true
    }, { passive: false })
    c.addEventListener('dblclick', e => { if (this.tool === 'select' || this.tool === 'text') { const [x, y] = this.toBoard(e); const it = [...this.page.items].reverse().find(i => i.text != null && near(i, x, y, 12)); if (it) this.editText(it) } })
  }
  zoomAt(e, f) {
    const r = this.canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, k = Math.min(6, Math.max(.3, this.view.k * f))
    this.view.x = px - (px - this.view.x) * k / this.view.k; this.view.y = py - (py - this.view.y) * k / this.view.k; this.view.k = k
  }
  down(e) {
    if (e.pointerType === 'pen') this.penSeen = true
    this.pointers.set(e.pointerId, e)
    this.canvas.setPointerCapture?.(e.pointerId)
    // Palm rejection: once a pencil is seen, fingers pan and pinch instead of drawing.
    const fingerPan = e.pointerType === 'touch' && (this.penSeen || this.pointers.size > 1)
    if (fingerPan || this.tool === 'hand' || e.button === 1 || this.spaceDown) { this.pan = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y, pinch: this.pinchDist() }; this.draft = null; return }
    const p = this.toBoard(e), color = this.color, size = this.size
    if (this.tool === 'pen' || this.tool === 'highlight') this.draft = { id: rid(), kind: 'stroke', pts: [p], color, size: this.tool === 'highlight' ? size * 4 : size, alpha: this.tool === 'highlight' ? .35 : 1, author: this.me }
    else if (['line', 'arrow'].includes(this.tool)) this.draft = { id: rid(), kind: this.tool, pts: [p, p], color, size: Math.max(2, size * .8), author: this.me }
    else if (['rect', 'ellipse', 'db'].includes(this.tool)) this.draft = { id: rid(), kind: this.tool, x: p[0], y: p[1], w: 0, h: 0, color, size: Math.max(2, size * .8), text: '', author: this.me }
    else if (this.tool === 'eraser') { this.erasing = true; this.eraseThem = !!e.shiftKey; this.eraseAt(p) }
    else if (this.tool === 'laser') { this.laser(p) }
    else if (this.tool === 'text' || this.tool === 'note') {
      const item = this.tool === 'note' ? { id: rid(), kind: 'note', x: p[0], y: p[1], w: 220, h: 140, text: '', color: '#ffe66d', author: this.me } : { id: rid(), kind: 'text', x: p[0], y: p[1] + 14, text: '', size: 18 + size * 3, color, author: this.me }
      this.editText(item, true)
    } else if (this.tool === 'select') {
      const hit = [...this.page.items].reverse().find(i => i.author !== 'template' && near(i, p[0], p[1], 10))
      if (!hit) { this.selected.clear(); this.marquee = { x: p[0], y: p[1], w: 0, h: 0 } }
      else { if (!this.selected.has(hit.id) && !e.shiftKey) this.selected.clear(); this.selected.add(hit.id); this.dragging = { x: p[0], y: p[1], dx: 0, dy: 0 } }
    }
    this.dirty = true
  }
  pinchDist() { const ps = [...this.pointers.values()]; return ps.length > 1 ? Math.hypot(ps[0].clientX - ps[1].clientX, ps[0].clientY - ps[1].clientY) : 0 }
  move(e) {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, e)
    if (this.pan) {
      this.panned = true
      const d = this.pinchDist()
      if (d && this.pan.pinch) { this.zoomAt(e, d / this.pan.pinch); this.pan.pinch = d }
      else { this.view.x = this.pan.vx + e.clientX - this.pan.x; this.view.y = this.pan.vy + e.clientY - this.pan.y }
      this.dirty = true; return
    }
    const p = this.toBoard(e)
    if (this.tool === 'laser' && (e.buttons || e.pointerType === 'mouse')) { if (e.buttons) this.laser(p); return }
    if (this.erasing) return this.eraseAt(p)
    if (this.draft?.kind === 'stroke') { for (const ev of e.getCoalescedEvents?.() || [e]) this.draft.pts.push(this.toBoard(ev)) }
    else if (this.draft?.pts) this.draft.pts[1] = p
    else if (this.draft) { this.draft.w = p[0] - this.draft.x; this.draft.h = p[1] - this.draft.y }
    else if (this.dragging) { this.dragging.dx = p[0] - this.dragging.x; this.dragging.dy = p[1] - this.dragging.y }
    else if (this.marquee) { this.marquee.w = p[0] - this.marquee.x; this.marquee.h = p[1] - this.marquee.y }
    else return
    this.dirty = true
  }
  up(e) {
    this.pointers.delete(e.pointerId)
    if (this.pan) { if (!this.pointers.size) this.pan = null; return }
    if (this.erasing) { this.erasing = false; return }
    const d = this.draft; this.draft = null
    if (d) {
      const big = d.pts ? d.pts.length > 1 && Math.hypot(d.pts.at(-1)[0] - d.pts[0][0], d.pts.at(-1)[1] - d.pts[0][1]) > 3 || d.kind === 'stroke' : Math.abs(d.w) > 6 && Math.abs(d.h) > 6
      if (big) { if (!d.pts) { if (d.w < 0) { d.x += d.w; d.w = -d.w } if (d.h < 0) { d.y += d.h; d.h = -d.h } } if (d.kind === 'stroke') d.pts = d.pts.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, Math.round((p[2] ?? .5) * 100) / 100]); this.commit({ type: 'add', item: d }) }
    }
    if (this.dragging) { const { dx, dy } = this.dragging; this.dragging = null; if (Math.abs(dx) + Math.abs(dy) > 1) this.commit({ type: 'move', ids: [...this.selected], dx, dy }) }
    if (this.marquee) { const m = this.marquee, a = Math.min(m.x, m.x + m.w), b = Math.min(m.y, m.y + m.h), c = Math.max(m.x, m.x + m.w), dd = Math.max(m.y, m.y + m.h); for (const i of this.page.items) { const [x0, y0, x1, y1] = bounds(i); if (i.author !== 'template' && x0 >= a && y0 >= b && x1 <= c && y1 <= dd) this.selected.add(i.id) } this.marquee = null }
    this.dirty = true
  }
  eraseAt(p) { const hits = this.page.items.filter(i => i.author !== 'template' && (this.eraseThem || i.author !== 'them') && near(i, p[0], p[1], 10)).map(i => i.id); if (hits.length) this.commit({ type: 'del', ids: hits }) }
  deleteSelected() { if (this.selected.size) { this.commit({ type: 'del', ids: [...this.selected] }); this.selected.clear() } }
  laser(p) { this.onOp({ type: 'laser', x: p[0], y: p[1], author: this.me, ephemeral: true }); this.showLaser(this.me, p[0], p[1]) }
  showLaser(who, x, y) { (this.lasers[who] ||= []).push({ x, y, t: performance.now() }); this.dirty = true }
  editText(item, isNew = false) {
    const k = this.fit * this.view.k, r = this.canvas.getBoundingClientRect()
    const ta = document.createElement('textarea')
    ta.className = 'board-text'; ta.value = item.text
    const top = item.kind === 'text' ? item.y - item.size : item.y
    Object.assign(ta.style, { position: 'fixed', left: r.left + this.view.x + item.x * k + 'px', top: r.top + this.view.y + top * k + 'px', width: Math.max(160, (item.w || 360) * k) + 'px', height: Math.max(40, (item.h || item.size * 2.2) * k) + 'px', fontSize: (item.kind === 'note' ? 20 : item.size) * k + 'px', color: item.kind === 'note' ? '#2a2410' : item.color, background: item.kind === 'note' ? '#ffe66d' : '#0008' })
    document.body.append(ta); setTimeout(() => ta.focus(), 0)
    this.editing = item.id
    const done = () => {
      if (!ta.isConnected) return
      const text = ta.value.trim(); ta.remove(); this.editing = null
      if (isNew) { if (text) this.commit({ type: 'add', item: { ...item, text } }) }
      else if (text !== item.text) this.commit({ type: 'update', item: { ...item, text } })
      this.dirty = true
    }
    ta.addEventListener('blur', done); ta.addEventListener('keydown', e => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && item.kind === 'text')) { e.preventDefault(); ta.blur() } })
  }
  animating() { return Object.keys(this.lasers).length || this.page.items.some(i => i.born && Date.now() - i.born < 1400) }

  draw() {
    this.dirty = false
    const { ctx, dpr } = this, k = this.fit * this.view.k
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * this.view.x, dpr * this.view.y)
    // GoodNotes-style page sheet + paper template (dots / grid / ruled / blank)
    const light = this.theme === 'light'
    ctx.save()
    ctx.shadowColor = light ? 'rgba(0,0,0,0.32)' : 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = 28; ctx.shadowOffsetY = 8
    ctx.fillStyle = light ? '#faf9f5' : '#14171b'
    ctx.beginPath(); ctx.roundRect(0, 0, W, H, 14); ctx.fill()
    ctx.restore()
    ctx.save()
    ctx.beginPath(); ctx.roundRect(0, 0, W, H, 14); ctx.clip()
    const paperInk = light ? '#dedbd2' : '#262d35'
    if (this.paper === 'dots') {
      ctx.fillStyle = light ? '#cbc7bc' : '#2a313a'
      for (let x = 40; x < W; x += 40) for (let y = 40; y < H; y += 40) { ctx.beginPath(); ctx.arc(x, y, 1.5, 0, Math.PI * 2); ctx.fill() }
    } else if (this.paper === 'grid') {
      ctx.strokeStyle = paperInk; ctx.lineWidth = 1
      ctx.beginPath()
      for (let x = 40; x < W; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, H) }
      for (let y = 40; y < H; y += 40) { ctx.moveTo(0, y); ctx.lineTo(W, y) }
      ctx.stroke()
    } else if (this.paper === 'ruled') {
      ctx.strokeStyle = paperInk; ctx.lineWidth = 1.2
      ctx.beginPath()
      for (let y = 88; y < H; y += 44) { ctx.moveTo(56, y); ctx.lineTo(W - 56, y) }
      ctx.stroke()
      ctx.strokeStyle = light ? '#eab7b2' : '#4a2c32'; ctx.lineWidth = 1.4
      ctx.beginPath(); ctx.moveTo(96, 0); ctx.lineTo(96, H); ctx.stroke()
    }
    ctx.restore()
    ctx.strokeStyle = light ? '#e2dfd7' : '#252b33'; ctx.lineWidth = 1.2
    ctx.beginPath(); ctx.roundRect(0, 0, W, H, 14); ctx.stroke()
    const moving = this.dragging && this.selected
    for (const it of this.page.items) {
      if (it.id === this.editing) continue
      ctx.save()
      if (moving?.has(it.id)) ctx.translate(this.dragging.dx, this.dragging.dy)
      this.drawItem(it)
      if (this.selected.has(it.id)) { const [a, b, c, d] = bounds(it); ctx.strokeStyle = '#7cc4ff'; ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5; ctx.strokeRect(a - 6, b - 6, c - a + 12, d - b + 12) }
      ctx.restore()
    }
    if (this.draft) this.drawItem(this.draft)
    if (this.marquee) { const m = this.marquee; ctx.strokeStyle = '#7cc4ff'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1; ctx.strokeRect(m.x, m.y, m.w, m.h); ctx.setLineDash([]) }
    const now = performance.now()
    for (const [who, trail] of Object.entries(this.lasers)) {
      while (trail.length && now - trail[0].t > 900) trail.shift()
      if (!trail.length) { delete this.lasers[who]; continue }
      ctx.lineCap = 'round'
      for (let i = 1; i < trail.length; i++) { ctx.strokeStyle = `rgba(255,80,100,${(1 - (now - trail[i].t) / 900) * .9})`; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y); ctx.stroke() }
      const last = trail.at(-1); ctx.fillStyle = '#ff5064'; ctx.beginPath(); ctx.arc(last.x, last.y, 7, 0, 7); ctx.fill()
    }
  }
  drawItem(it) {
    const { ctx } = this, ink = onPaper(it.color, this.theme === 'light')
    let t = 1
    if (it.born) t = Math.min(1, (Date.now() - it.born) / 1100)
    ctx.globalAlpha = it.alpha ?? 1
    ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineWidth = it.size || 3; ctx.lineCap = ctx.lineJoin = 'round'; ctx.setLineDash([])
    if (it.kind === 'stroke') {
      const pts = it.pts.slice(0, Math.max(2, Math.ceil(it.pts.length * t)))
      const outline = getStroke(pts, { size: it.size * 1.6, thinning: it.alpha < 1 ? 0 : .55, smoothing: .5, streamline: .45, simulatePressure: !pts.some(p => p[2] && p[2] !== .5), last: true })
      if (outline.length) { ctx.beginPath(); ctx.moveTo(...outline[0]); for (const p of outline) ctx.lineTo(...p); ctx.closePath(); ctx.fill() }
    } else if (it.kind === 'line' || it.kind === 'arrow') {
      const [a, b] = it.pts, bx = a[0] + (b[0] - a[0]) * t, by = a[1] + (b[1] - a[1]) * t
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(bx, by); ctx.stroke()
      if (it.kind === 'arrow' && t > .9) { const ang = Math.atan2(by - a[1], bx - a[0]), s = 12 + it.size * 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - s * Math.cos(ang - .45), by - s * Math.sin(ang - .45)); ctx.lineTo(bx - s * Math.cos(ang + .45), by - s * Math.sin(ang + .45)); ctx.closePath(); ctx.fill() }
      if (it.text) this.label(it.text, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 12, 18, ink)
    } else if (it.kind === 'rect' || it.kind === 'ellipse' || it.kind === 'db') {
      ctx.globalAlpha = t * (it.alpha ?? 1)
      if (it.kind === 'rect') { ctx.beginPath(); ctx.roundRect(it.x, it.y, it.w, it.h, 10); ctx.stroke() }
      else if (it.kind === 'ellipse') { ctx.beginPath(); ctx.ellipse(it.x + it.w / 2, it.y + it.h / 2, Math.abs(it.w / 2), Math.abs(it.h / 2), 0, 0, 7); ctx.stroke() }
      else { const e = Math.min(24, Math.abs(it.h) / 5); ctx.beginPath(); ctx.ellipse(it.x + it.w / 2, it.y + e, it.w / 2, e, 0, 0, 7); ctx.moveTo(it.x, it.y + e); ctx.lineTo(it.x, it.y + it.h - e); ctx.ellipse(it.x + it.w / 2, it.y + it.h - e, it.w / 2, e, 0, Math.PI, 0, true); ctx.lineTo(it.x + it.w, it.y + e); ctx.stroke() }
      if (it.text) this.label(it.text, it.x + it.w / 2, it.y + it.h / 2, 22, ink, it.w - 16, true)
    } else if (it.kind === 'note') {
      ctx.globalAlpha = t; ctx.fillStyle = it.color; ctx.shadowColor = '#0007'; ctx.shadowBlur = 12; ctx.fillRect(it.x, it.y, it.w, it.h); ctx.shadowBlur = 0
      this.wrap(it.text, it.x + 14, it.y + 32, it.w - 28, 22, '#2a2410', 20)
    } else if (it.kind === 'text') {
      ctx.globalAlpha = t; ctx.font = `500 ${it.size}px -apple-system, "SF Pro Text", sans-serif`; ctx.fillStyle = ink
      it.text.split('\n').forEach((l, i) => ctx.fillText(l, it.x, it.y + i * it.size * 1.25))
    }
    ctx.globalAlpha = 1
  }
  label(text, x, y, size, color, maxW = 600, center = false) {
    const { ctx } = this; ctx.font = `600 ${size}px -apple-system, sans-serif`; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    const lines = this.lines(text, maxW); lines.forEach((l, i) => ctx.fillText(l, x, y + (i - (lines.length - 1) / 2) * size * 1.2))
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'
  }
  lines(text, maxW) { const { ctx } = this, out = []; for (const para of text.split('\n')) { let cur = ''; for (const w of para.split(' ')) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w } else cur = t } out.push(cur) } return out }
  wrap(text, x, y, maxW, lh, color, size) { const { ctx } = this; ctx.font = `500 ${size}px -apple-system, sans-serif`; ctx.fillStyle = color; this.lines(text, maxW).forEach((l, i) => ctx.fillText(l, x, y + i * lh)) }

  /** PNG of the current page at board resolution, for the interviewer. */
  snapshot(scale = 1) {
    const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale
    const saved = { canvas: this.canvas, ctx: this.ctx, dpr: this.dpr, fit: this.fit, view: this.view, sel: this.selected }
    Object.assign(this, { ctx: c.getContext('2d'), dpr: scale, fit: 1, view: { x: 0, y: 0, k: 1 }, selected: new Set() })
    this.draw()
    Object.assign(this, { ctx: saved.ctx, dpr: saved.dpr, fit: saved.fit, view: saved.view, selected: saved.sel }); this.dirty = true
    return c.toDataURL('image/png')
  }
  resetView() { this.view = { x: 0, y: 0, k: 1 }; this.panned = false; this.resize() }
}

/** Crisp SF-Symbols-inspired SVG icon helper (no emojis). */
const svgIcon = d => `<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const ICONS = {
  select: svgIcon('<path d="M5 4.5h2.5M12.5 4.5H15M5 15.5h2.5M12.5 15.5H15M4.5 5v2.5M4.5 12.5V15M15.5 5v2.5M15.5 12.5V15"/>'),
  pen: svgIcon('<path d="M13.8 3.6a1.9 1.9 0 0 1 2.6 2.6L7.3 15.3l-3.8 1 1-3.8Z"/><path d="m12 5.4 2.6 2.6"/>'),
  highlight: svgIcon('<path d="m12.8 3.3 3.9 3.9-7.9 7.9-3.9-3.9Z"/><path d="M4.9 11.2 3.2 15l3.8-.5"/><path d="M10.5 16.7h6.3"/>'),
  eraser: svgIcon('<path d="m8.2 16-4.7-4.7a1.8 1.8 0 0 1 0-2.5l6.8-6.8a1.8 1.8 0 0 1 2.5 0l3.7 3.7a1.8 1.8 0 0 1 0 2.5L9.7 16"/><path d="M4 16h12.5"/><path d="m7.2 6.8 5.2 5.2"/>'),
  line: svgIcon('<path d="M4 16 16 4"/>'),
  arrow: svgIcon('<path d="M4.5 15.5 15.5 4.5"/><path d="M9.5 4.5h6v6"/>'),
  rect: svgIcon('<rect x="3.5" y="4.5" width="13" height="11" rx="2"/>'),
  ellipse: svgIcon('<ellipse cx="10" cy="10" rx="6.5" ry="5.5"/>'),
  db: svgIcon('<ellipse cx="10" cy="5.2" rx="5.8" ry="2.4"/><path d="M4.2 5.2v9.6c0 1.3 2.6 2.4 5.8 2.4s5.8-1.1 5.8-2.4V5.2"/><path d="M4.2 10c0 1.3 2.6 2.4 5.8 2.4s5.8-1.1 5.8-2.4"/>'),
  text: svgIcon('<path d="M4.5 5.2V4h11v1.2"/><path d="M10 4v12"/><path d="M7.8 16h4.4"/>'),
  note: svgIcon('<path d="M4 4.5h12v7.8L12.3 16H4Z"/><path d="M12.3 16v-3.7H16"/>'),
  laser: svgIcon('<circle cx="10" cy="10" r="2.2" fill="currentColor" stroke="none"/><path d="M10 3.2v2.1M10 14.7v2.1M3.2 10h2.1M14.7 10h2.1M5.2 5.2l1.5 1.5M13.3 13.3l1.5 1.5M14.8 5.2l-1.5 1.5M6.7 13.3l-1.5 1.5"/>'),
  hand: svgIcon('<path d="M7.5 10.5V5.2a1.1 1.1 0 1 1 2.2 0v4.1M9.7 9.3V4.1a1.1 1.1 0 1 1 2.2 0v5.2M11.9 9.3V5.4a1.1 1.1 0 1 1 2.2 0v5.3M14.1 10.4V7.6a1.1 1.1 0 1 1 2.2 0v4.2c0 2.9-2.1 5.2-5 5.2-2.2 0-3.8-1.2-5-3.3L4.4 10.7a1.1 1.1 0 0 1 1.8-1.2l1.3 1.7"/>'),
  undo: svgIcon('<path d="M7.2 5.2 3.8 8.6 7.2 12"/><path d="M4.2 8.6h7a4.2 4.2 0 1 1 0 8.4H8.4"/>'),
  redo: svgIcon('<path d="m12.8 5.2 3.4 3.4-3.4 3.4"/><path d="M15.8 8.6h-7a4.2 4.2 0 1 0 0 8.4h2.8"/>'),
  fit: svgIcon('<path d="M3.8 7.5V3.8h3.7M16.2 7.5V3.8h-3.7M3.8 12.5v3.7h3.7M16.2 12.5v3.7h-3.7"/>'),
  prev: svgIcon('<path d="M12.2 5.2 7.4 10l4.8 4.8"/>'),
  next: svgIcon('<path d="M7.8 5.2 12.6 10l-4.8 4.8"/>'),
  plus: svgIcon('<path d="M10 4.5v11M4.5 10h11"/>'),
  clear: svgIcon('<path d="M4.5 6h11"/><path d="M8 6V4.4h4V6"/><path d="M6.2 6l.7 9.6a1.2 1.2 0 0 0 1.2 1.1h3.8a1.2 1.2 0 0 0 1.2-1.1l.7-9.6"/><path d="M8.8 9v4.6M11.2 9v4.6"/>'),
  download: svgIcon('<path d="M10 3.8v8.4"/><path d="m6.5 8.8 3.5 3.4 3.5-3.4"/><path d="M4.2 15.8h11.6"/>'),
  sun: svgIcon('<circle cx="10" cy="10" r="3.2"/><path d="M10 2.8v1.8M10 15.4v1.8M2.8 10h1.8M15.4 10h1.8M4.9 4.9l1.3 1.3M13.8 13.8l1.3 1.3M15.1 4.9l-1.3 1.3M6.2 13.8l-1.3 1.3"/>'),
  moon: svgIcon('<path d="M15.6 11.9A6 6 0 0 1 8.1 4.4a6.2 6.2 0 1 0 7.5 7.5Z"/>'),
}
const DARK_COLORS = ['#e9edf0', '#9ff0c6', '#7cc4ff', '#ffb86b', '#ff7a90', '#c9a7ff', '#ffe66d']
const LIGHT_COLORS = ['#1d232a', '#16805a', '#1f6feb', '#d97706', '#dc2626', '#7c3aed', '#ca8a04']
/** The same ink on the other paper. The Mac and the iPad can show light and dark sheets at once, and white ink must not vanish on white. */
function onPaper(color, light) { const i = (light ? DARK_COLORS : LIGHT_COLORS).indexOf(color); return i < 0 ? color : (light ? LIGHT_COLORS : DARK_COLORS)[i] }
const TOOL_NAMES = { select: 'Select', pen: 'Pen', highlight: 'Highlighter', eraser: 'Eraser (Shift removes interviewer marks)', line: 'Line', arrow: 'Arrow', rect: 'Rectangle', ellipse: 'Ellipse', db: 'Database', text: 'Text', note: 'Sticky note', laser: 'Laser pointer', hand: 'Pan' }

/** GoodNotes-inspired toolbar shared by Mac and iPad. Zero emojis, crisp SVG icons. */
export function toolbar(board, h, { compact = false } = {}) {
  const iconBtn = (icon, title, onclick, extra = {}) => h('button.tool', { title, 'aria-label': title, html: ICONS[icon], onclick, ...extra })
  const bar = h('div.boardbar.gn-bar')
  const primary = h('div.gn-row.gn-main')
  const props = h('div.gn-row.gn-props')
  const hint = h('span.gn-hint')

  const drawTools = [['select', 'Select / move (V)'], ['pen', 'Pen (P)'], ['highlight', 'Highlighter (H)'], ['eraser', 'Eraser (E)']]
  const shapeTools = [['line', 'Line (L)'], ['arrow', 'Arrow (A)'], ['rect', 'Box (R)'], ['ellipse', 'Circle (O)'], ['db', 'Database'], ['text', 'Text (T)'], ['note', 'Sticky note (N)'], ['laser', 'Laser pointer (K)'], ['hand', 'Pan (space)']]

  const set = id => {
    board.tool = id
    for (const b of bar.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === id)
    hint.textContent = TOOL_NAMES[id] || ''
  }

  const gDraw = h('div.gn-group', ...drawTools.map(([id, title]) => iconBtn(id, title, () => set(id), { 'data-tool': id })))
  const gShape = h('div.gn-group', ...shapeTools.map(([id, title]) => iconBtn(id, title, () => set(id), { 'data-tool': id })))

  const pageLabel = h('span.pagecount')
  const refresh = () => { pageLabel.textContent = `${board.state.page + 1} / ${board.state.pages.length}` }
  const gHist = h('div.gn-group',
    iconBtn('undo', 'Undo (⌘Z)', () => board.undo()),
    iconBtn('redo', 'Redo (⇧⌘Z)', () => board.redo()),
    iconBtn('fit', 'Fit page to screen', () => board.resetView()))
  const gPage = h('div.gn-group.gn-pages',
    iconBtn('prev', 'Previous page', () => { board.commit({ type: 'page', index: board.state.page - 1 }, false); refresh() }),
    pageLabel,
    iconBtn('next', 'Next page', () => { board.commit({ type: 'page', index: board.state.page + 1 }, false); refresh() }),
    iconBtn('plus', 'New page', () => { board.commit({ type: 'newpage', id: rid() }, false); refresh() }))

  const exportBtn = iconBtn('download', 'Export page as PNG', () => {
    const a = document.createElement('a')
    a.href = board.snapshot(1.5)
    a.download = `relay-board-page-${board.state.page + 1}.png`
    a.click()
  })
  const clearBtn = iconBtn('clear', 'Clear my marks on this page', () => {
    if (confirm('Clear your drawing on this page? The interviewer’s marks stay.')) board.commit({ type: 'clear', author: board.me })
  })
  const gAct = h('div.gn-group', exportBtn, clearBtn)

  primary.append(gDraw, gShape, h('span.gn-flex'), gHist, gPage, gAct)

  // Secondary properties bar: color wells, stroke weight, paper template & dark/light sheet toggle.
  const swatchRow = h('div.gn-swatches')
  const paintSwatches = () => {
    const palette = board.theme === 'light' ? LIGHT_COLORS : DARK_COLORS
    if (!palette.includes(board.color)) board.color = palette[0]
    swatchRow.replaceChildren(...palette.map(c => h('button.swatch' + (board.color === c ? '.on' : ''), {
      title: 'Ink color',
      'aria-label': 'Ink color',
      style: { background: c },
      onclick: e => {
        board.color = c
        for (const s of swatchRow.querySelectorAll('.swatch')) s.classList.toggle('on', s === e.currentTarget)
        if (['eraser', 'select', 'hand', 'laser'].includes(board.tool)) set('pen')
      },
    })))
  }

  const sizeRow = h('div.gn-group.gn-sizes', ...[2, 4, 8].map((s, idx) => h('button.size' + (idx === 1 ? '.on' : ''), {
    title: ['Fine', 'Medium', 'Bold'][idx],
    'aria-label': ['Fine pen', 'Medium pen', 'Bold pen'][idx],
    onclick: e => {
      board.size = s
      for (const b of sizeRow.querySelectorAll('.size')) b.classList.toggle('on', b === e.currentTarget)
    },
  }, h('i', { style: { width: s * 1.5 + 3 + 'px', height: s * 1.5 + 3 + 'px' } }))))

  const paperRow = h('div.gn-group.gn-paper',
    ...[['dots', 'Dots'], ['grid', 'Grid'], ['ruled', 'Ruled'], ['blank', 'Blank']].map(([id, label]) =>
      h('button.gn-pill' + (board.paper === id ? '.on' : ''), {
        'data-paper': id,
        onclick: () => {
          board.paper = id; board.dirty = true
          for (const b of paperRow.querySelectorAll('[data-paper]')) b.classList.toggle('on', b.dataset.paper === id)
        },
      }, label)))

  const themeBtn = h('button.tool.gn-theme', {
    title: 'Switch dark / light paper',
    'aria-label': 'Switch dark or light paper',
    html: board.theme === 'light' ? ICONS.moon : ICONS.sun,
    onclick: () => {
      board.theme = board.theme === 'light' ? 'dark' : 'light'
      board.dirty = true
      themeBtn.innerHTML = board.theme === 'light' ? ICONS.moon : ICONS.sun
      paintSwatches()
    },
  })

  paintSwatches()
  props.append(swatchRow, h('span.sep'), sizeRow, h('span.sep'), paperRow, themeBtn, h('span.gn-flex'), hint)
  bar.append(primary, props)

  set('pen'); refresh()
  bar.refresh = refresh
  const keys = { v: 'select', p: 'pen', h: 'highlight', e: 'eraser', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text', n: 'note', k: 'laser' }
  window.addEventListener('keydown', e => {
    if (!board.canvas.isConnected || board.canvas.offsetParent === null || /INPUT|TEXTAREA/.test(document.activeElement?.tagName) || document.activeElement?.closest?.('.cm-editor')) return
    if (e.metaKey && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? board.redo() : board.undo(); return }
    if (e.key === 'Backspace' || e.key === 'Delete') { board.deleteSelected(); return }
    if (e.key === ' ') { board.spaceDown = true; return }
    if (!e.metaKey && !e.ctrlKey && keys[e.key]) set(keys[e.key])
  })
  window.addEventListener('keyup', e => { if (e.key === ' ') board.spaceDown = false })
  return bar
}
