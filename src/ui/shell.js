// The page, how to move between pages, and the small pieces every page is built from.
import { $, h, companyLogo } from './core.js'
import { icon } from './icons.js'
import { PLAIN } from './tracks.js'
import { PEOPLE } from '../face.js'
import { portraitURL } from '../people.js'
import { dropdown } from './dropdown.js'
import { cap, daysAgo, daysTo, fmt, inDays } from './dates.js'
import { jobsInOrder } from './next.js'
import { stageMeta } from './stages.js'

/** The page. Empty children are skipped, so a page can list optional parts inline. */
export const view = () => { const v = $('#view'); v.replaceChildren = (...kids) => Element.prototype.replaceChildren.apply(v, kids.flat().filter(k => k != null && k !== false)); return v }

// main.js supplies the real one. Pages import `go` without importing each other.
let mover = () => { }
export const setMover = fn => { mover = fn }
/** Opens a page: home, new (Practice, or setup when given { track | position, round }), positions, job, history, library, settings, review. */
export const go = (where, arg, opts) => mover(where, arg, opts)

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
export const settle = (el, ms = 280, y = 8) => { if (!calm && el) el.animate([{ opacity: 0, transform: `translateY(${y}px)` }, {}], { duration: ms, easing: 'cubic-bezier(.2,.8,.2,1)' }) }

export const personPlate = (id, size = '') => PEOPLE.some(p => p[0] === id) ? h('span.face' + (size ? '.' + size : ''), { 'data-person': id }, h('img', { src: portraitURL(id), alt: '' })) : null
export const pageHead = (title, sub, ...actions) => h('header.pagehead', h('div', h('h1', title), sub ? h('p', sub) : null), actions.some(Boolean) ? h('div.row.wrap', actions) : null)
export const sectionHead = (title, action) => h('div.sectionhead', h('h2', title), action)
export const row = ({ title, sub, end, onclick, lead }) => h('button.listrow', { onclick }, lead || null, h('div.rowmain', h('b', title), sub ? h('small', sub) : null), end || null, icon('chevron-right', 15))
export const emptyState = (title, text, ...actions) => h('div.empty', h('h2', title), h('p', text), actions.length ? h('div.row.wrap', actions) : null)
export const kbd = text => h('kbd', { 'aria-hidden': 'true' }, text)
/** Four small bars that fill to a score out of 4. */
export const pips = v => h('span.pips', { role: 'img', 'aria-label': `${(+v).toFixed(1)} out of 4` }, [0, 1, 2, 3].map(i => h('i', { style: { '--f': Math.max(0, Math.min(1, v - i)) * 100 + '%' } })))
/** Rounds of a job: practiced, next, still to come. */
export const roundBar = p => { const rs = p.rounds || [], next = rs.findIndex(r => !r.sessions?.length), done = rs.filter(r => r.sessions?.length).length
  return rs.length ? h('div.roundbar', { role: 'img', 'aria-label': `${done} of ${rs.length} rounds practiced`, title: `${done} of ${rs.length} rounds practiced` }, rs.map((r, i) => h('i' + (r.sessions?.length ? '.done' : i === next ? '.next' : '')))) : null }

/** The same name for an interview wherever it appears: "Nike, hiring manager", or the plain name of its type. */
export const sessionTitle = s => s.positionId ? s.title.replace(': ', ', ') : PLAIN[s.track]?.[0] || s.title
export const relDay = t => { const d = daysAgo(t); return d < 2 ? cap(d <= 0 ? 'today' : 'yesterday') : fmt(t) }
export const minutesText = m => m >= 60 ? `${Math.floor(m / 60)} h${Math.round(m % 60) ? ` ${Math.round(m % 60)} min` : ''}` : Math.round(m) + ' min'
export const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`
export const jobLogo = (p, size) => companyLogo(p.company, p.site || p.url, size)

/** Switches between jobs, with their logos. `none` is the choice that isn't a job. */
export const jobPicker = (value, none, pick) => dropdown([{ value: '', label: none }, ...jobsInOrder().map(p => { const n = daysTo(p.nextDate); return { value: p.id, label: p.company, hint: n != null && n >= 0 ? cap(inDays(n)) : stageMeta(p.stage).label, icon: () => jobLogo(p, 's') } })], value, pick, { small: true, label: 'Choose a job', className: 'jobpicker' })

/** One settings-style row: name on the left, control on the right. */
export const line = (label, control, hint) => h('label.line', h('span', label, hint ? h('small', hint) : null), control)
export const labeled = (label, el) => h('label.field', h('span', label), el)
export const select = (opts, val, set, ddOpts) => dropdown(opts, val, set, ddOpts)
export const input = (val, set, ph) => h('input', { value: val || '', placeholder: ph || '', oninput: e => set(e.target.value) })
export const area = (val, set, ph, rows = 4) => h('textarea', { value: val || '', placeholder: ph || '', rows, oninput: e => set(e.target.value) })
