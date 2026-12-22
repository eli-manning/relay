// ⌘K: jump to any page, job, kind of interview or past interview.
import { h, data } from './core.js'
import { go, sessionTitle, relDay } from './shell.js'
import { PLAIN } from './tracks.js'
import { practiceFor } from './next.js'

export const PAGES = [['home', 'Home'], ['new', 'Practice'], ['positions', 'Jobs'], ['history', 'Progress'], ['library', 'Prepare'], ['settings', 'Settings']]
export function command() {
  if (document.querySelector('dialog[open]')) return
  const all = [...PAGES.map(([id, name]) => [name, 'Go to', () => go(id)]), ...data.positions.flatMap(p => [[p.company, p.role || 'Job', () => go('job', p.id)], [`Practice for ${p.company}`, 'Next round', () => go('new', practiceFor(p))]]),
    ...Object.entries(PLAIN).map(([id, [name]]) => [name, 'Practice', () => go('new', { track: id })]), ['Add a job', 'Jobs', () => go('positions', 'add')], ['Stories', 'Prepare', () => go('library', 'stories')], ['Quick questions', 'Prepare', () => go('library', 'questions')], ['Questions to ask', 'Prepare', () => go('library', 'asks')],
    ...data.sessions.slice(0, 40).map(s => [sessionTitle(s), `${relDay(s.date)}${s.overall ? ', ' + s.overall.toFixed(1) : ''}`, () => go('review', s.id)])]
  let hits = [], on = 0
  const list = h('ul', { role: 'listbox', id: 'cmdlist' }), box = h('input', { type: 'text', placeholder: 'Search jobs, interviews and pages', 'aria-label': 'Search Relay', autocomplete: 'off', spellcheck: false, oninput: () => { on = 0; draw() } })
  const run = i => { const x = hits[i]; if (!x) return; d.close(); x[2]() }
  const mark = () => [...list.children].forEach((li, i) => { li.classList.toggle('on', i === on); li.setAttribute('aria-selected', String(i === on)); if (i === on) li.scrollIntoView({ block: 'nearest' }) })
  const draw = () => {
    const q = box.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
    hits = (q.length ? all.filter(([a, b]) => q.every(w => (a + ' ' + b).toLowerCase().includes(w))).sort((a, b) => b[0].toLowerCase().startsWith(q[0]) - a[0].toLowerCase().startsWith(q[0])) : all).slice(0, 9)
    list.replaceChildren(...(hits.length ? hits.map(([a, b], i) => h('li', { role: 'option', onclick: () => run(i), onpointermove: () => { if (on !== i) { on = i; mark() } } }, h('b', a), h('small', b))) : [h('p', 'Nothing by that name.')])); mark()
  }
  const d = h('dialog.modal.command', box, list)
  d.addEventListener('keydown', e => { if (e.key === 'ArrowDown') on = Math.min(hits.length - 1, on + 1); else if (e.key === 'ArrowUp') on = Math.max(0, on - 1); else if (e.key === 'Enter') { e.preventDefault(); return run(on) } else return; e.preventDefault(); mark() })
  d.addEventListener('click', e => { if (e.target === d) d.close() }); d.addEventListener('close', () => d.remove())
  document.body.append(d); draw(); d.showModal(); box.focus()
}
