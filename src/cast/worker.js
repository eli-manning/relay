// The interviewers' renderer, off the page. Messages: mount, size, show, frame, nod, state, preload, drop.
import { View, load } from './engine.js'
const views = new Map()
const say = (m) => self.postMessage(m)
self.onmessage = async ({ data: d }) => {
  const v = views.get(d.view)
  if (d.type === 'mount') { const view = new View(d.canvas); views.set(d.view, view); view.resize(d.width, d.height, d.dpr) }
  else if (d.type === 'size') v?.resize(d.width, d.height, d.dpr)
  else if (d.type === 'frame') { if (v?.model) { v.draw(d, d.now); if (d.wantOpen) say({ type: 'open', view: d.view, open: v.open }) } }
  else if (d.type === 'nod') v?.nod()
  else if (d.type === 'state') { if (v) v.state = d.state }
  else if (d.type === 'drop') { v?.dispose(); views.delete(d.view) }
  else if (d.type === 'show' && v) {
    try { if (await v.show(d.model)) say({ type: 'shown', view: d.view, id: d.id }) }
    catch (e) { say({ type: 'failed', view: d.view, id: d.id, error: String(e?.message || e) }) }
  } else if (d.type === 'preload') {
    // Parse each model, then compile its shaders for every open view, so switching to it is instant.
    for (const m of d.models) {
      const model = await load(m).catch(() => null)
      if (model) for (const view of views.values()) await view.warm(model).catch(() => {})
    }
  }
}
