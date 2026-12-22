// iPad / second-screen page: the shared whiteboard, the interviewer and the clock.
import { h, mmss } from './core.js'
import { Board, toolbar } from './board.js'
import { connect } from './sync.js'
import { Interviewer } from '../cast/rig.js'
import { graphicsCard } from '../gpu.js'

const app = document.getElementById('pad')
const canvas = h('canvas.board')
let faceCanvas = h('canvas.facecanvas')
const clock = h('time', '--:--'), phase = h('small', 'Waiting for your computer…'), caption = h('p.caption'), status = h('span.dot')
const face = h('div.padface', faceCanvas, h('div.facelabel', status, h('b.name', ''), phase))
let hub
const board = new Board(canvas, { me: 'you', onOp: op => hub.op(op) }); window.__padBoard = board
const bar = toolbar(board, h)
app.append(h('header.padbar', bar, h('div.padclock', clock)), h('div.padmain', canvas, face, caption))

let rig = null, person = '', faceFrame = null, lastFrameAt = 0
async function setPerson(id) {
  if (!id || id === person || /^([A-Z]|glb:)/.test(id)) return
  person = id; rig?.dispose(); const next = h('canvas.facecanvas'); faceCanvas.replaceWith(next); faceCanvas = next
  if (!graphicsCard()) return
  rig = new Interviewer(); rig.mount(next); await rig.setAvatar(id).catch(() => {})
}
const idle = { visemes: new Float32Array(15), jawOpen: 0, energy: 0, speaking: false }
let last = performance.now()
function loop(t) {
  requestAnimationFrame(loop)
  const dt = Math.min(.1, (t - last) / 1000); last = t
  const f = faceFrame && performance.now() - lastFrameAt < 400 ? faceFrame : idle
  rig?.frame(f, dt)
}
requestAnimationFrame(loop)

let left = null, running = false, synced = performance.now()
setInterval(() => { if (left == null) return; const l = running ? left - (performance.now() - synced) / 1000 : left; clock.textContent = (l < 0 ? '+' : '') + mmss(Math.abs(l)); clock.className = l < 180 ? 'low' : '' }, 250)

hub = connect({
  status: ok => status.classList.toggle('off', !ok),
  hello: m => { board.load(m.board); bar.refresh(); room(m.room || {}) },
  op: m => { if (m.op.type === 'laser') board.showLaser(m.op.author, m.op.x, m.op.y); else { board.remote(m.op); bar.refresh() } },
  room: m => room(m.room),
  face: m => { faceFrame = { visemes: Float32Array.from(m.f.v), jawOpen: m.f.j, energy: m.f.e, speaking: m.f.s }; lastFrameAt = performance.now() },
})
function room(r) {
  if (r.person) setPerson(r.person)
  if (r.personName) face.querySelector('.name').textContent = r.personName
  if (r.phase) phase.textContent = r.track ? `${r.track} · ${r.phase}` : r.phase
  if (r.left != null) { left = r.left; running = !!r.running; synced = performance.now() }
  if (r.caption != null) caption.textContent = r.caption
}
// Let the face be dragged out of the way.
let drag = null
face.addEventListener('pointerdown', e => { drag = { x: e.clientX - face.offsetLeft, y: e.clientY - face.offsetTop }; face.setPointerCapture(e.pointerId) })
face.addEventListener('pointermove', e => { if (drag) { face.style.left = e.clientX - drag.x + 'px'; face.style.top = e.clientY - drag.y + 'px'; face.style.right = 'auto' } })
face.addEventListener('pointerup', () => drag = null)
face.addEventListener('dblclick', () => face.classList.toggle('small'))
document.addEventListener('gesturestart', e => e.preventDefault())
