// Progress: three measures over time, what to work on, the days you practiced, and every interview.
import { h, data, saveData } from './core.js'
import { view, go, row, personPlate, pageHead, sectionHead, emptyState, pips, sessionTitle, relDay, minutesText, many, settle } from './shell.js'
import { skills, streak, weekMinutes, practicedOn } from './next.js'
import { personName } from './room.js'
import { PLAIN } from './tracks.js'
import { dayFrom, fmt } from './dates.js'

// key: [name, unit, field, decimals, lowest and highest worth showing, the range to aim for]
const MEASURES = {
  score: ['Overall score', 'out of 4', 'overall', 1, [1, 4], [3, 4]],
  fillers: ['Filler words', 'a minute', 'fillers', 1, [0, 6], [0, 3]],
  pace: ['Pace', 'words a minute', 'wpm', 0, [100, 200], [130, 160]],
}
let measure = 'score'
const series = m => [...data.sessions].reverse().filter(s => s[MEASURES[m][2]] > 0 || m === 'fillers' && s.fillers === 0).slice(-20)
/** What the chart says, in a sentence. Honest when things got worse, and never scolding. */
function headline(m) {
  const s = series(m); if (s.length < 2) return m === 'score' && !s.length ? 'Grade an interview to see your score' : 'One more interview and you’ll see a trend'
  const f = MEASURES[m][2], a = +s[0][f], b = +s.at(-1)[f], d = MEASURES[m][3], up = b - a
  if (m === 'score') return Math.abs(up) < .15 ? `Your score is holding at ${b.toFixed(1)}` : up > 0 ? `Your score went from ${a.toFixed(1)} to ${b.toFixed(1)}` : `Your last score was ${b.toFixed(1)}, down from ${a.toFixed(1)}`
  if (m === 'fillers') return b <= a * .55 && a > 0 ? 'You use about half as many filler words as when you started' : Math.abs(up) < .3 ? `You use about ${b.toFixed(1)} filler words a minute` : up < 0 ? 'You’re using fewer filler words' : 'Filler words crept up. Try pausing instead'
  return b >= 130 && b <= 160 ? 'You talk at a pace people can follow' : b > 160 ? 'You talk a little fast. Aim for 130 to 160' : 'You have room to speed up a little'
}
const smooth = pts => pts.map(([x, y], i) => { if (!i) return `M${x} ${y}`; const [p, q] = pts[i - 1], m = (x - p) * .42; return `C${p + m} ${q} ${x - m} ${y} ${x} ${y}` }).join('')
function tinyLine(m) {
  const v = series(m).map(s => +s[MEASURES[m][2]]); if (v.length < 2) return null
  const lo = Math.min(...v), hi = Math.max(...v), pts = v.map((y, i) => `${3 + i * 90 / (v.length - 1)},${30 - (y - lo) / (hi - lo || 1) * 26}`).join(' ')
  return h('span.tiny', { html: `<svg viewBox="0 0 96 34" width="96" height="34" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>` })
}
/** One line. Hover or use the arrow keys to read a point; click it to open that review. */
function chart(m) {
  const [name, unit, f, dec, range, band] = MEASURES[m], s = series(m), el = h('div.trendchart', { tabIndex: s.length ? 0 : -1 })
  if (s.length < 2) { el.classList.add('few'); el.append(h('p', s.length ? 'Two interviews make a line. You have one so far.' : 'Nothing to show yet.')); return el }
  const vals = s.map(x => +x[f]), lo = Math.min(range[0], ...vals), hi = Math.max(range[1], ...vals), step = m === 'score' ? 1 : m === 'fillers' ? (hi > 8 ? 4 : 2) : 20
  const ticks = []; for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-6; t += step) ticks.push(t)
  let pts = [], at = -1
  const tip = h('div.charttip', { hidden: true }), draw = () => {
    const W = el.clientWidth, H = 300, L = 38, Rr = 22, T = 20, B = 34; if (!W) return
    const x = i => L + 14 + i * (W - L - Rr - 14) / (s.length - 1), y = v => T + (hi - v) / (hi - lo) * (H - T - B), every = Math.ceil(s.length / Math.max(2, Math.floor(W / 90)))
    pts = s.map((v, i) => [x(i), y(+v[f])])
    el.replaceChildren(h('div', { html: `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${name} across ${s.length} interviews, from ${vals[0].toFixed(dec)} to ${vals.at(-1).toFixed(dec)} ${unit}"><rect class="band" x="${L}" y="${y(band[1])}" width="${W - L}" height="${y(band[0]) - y(band[1])}" rx="6"/><text class="bandname" x="${L + 12}" y="${y(band[0]) - 10}">Where you want to be</text>${ticks.map(t => `<line class="grid" x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 10}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}<path class="trace" d="${smooth(pts)}"/><line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/>${pts.map(([a, b], i) => `<circle class="${i === pts.length - 1 ? 'last' : ''}" cx="${a}" cy="${b}" r="${i === pts.length - 1 ? 8 : 5}"/>${(pts.length - 1 - i) % every === 0 ? `<text x="${a}" y="${H - 8}" text-anchor="middle">${fmt(s[i].date)}</text>` : ''}`).join('')}</svg>` }), tip)
  }
  const show = i => { at = i; const p = pts[i], v = s[i], ln = el.querySelector('.cross'); tip.replaceChildren(h('b', vals[i].toFixed(dec)), ' ' + unit, h('br'), `${sessionTitle(v)}, ${fmt(v.date)}`); tip.hidden = false; const w = tip.offsetWidth / 2 + 4; tip.style.left = Math.max(w, Math.min(el.clientWidth - w, p[0])) + 'px'; tip.style.top = Math.max(76, p[1]) + 'px'; ln.setAttribute('x1', p[0]); ln.setAttribute('x2', p[0]); ln.setAttribute('visibility', 'visible') }
  const hide = () => { at = -1; tip.hidden = true; el.querySelector('.cross')?.setAttribute('visibility', 'hidden') }
  const near = e => { const x = e.clientX - el.getBoundingClientRect().x; return pts.reduce((b, p, i) => Math.abs(p[0] - x) < Math.abs(pts[b][0] - x) ? i : b, 0) }
  el.onpointermove = e => { if (pts.length) show(near(e)) }; el.onpointerleave = hide; el.onblur = hide
  el.onclick = e => { if (pts.length) go('review', s[near(e)].id) }
  el.onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(Math.max(0, Math.min(s.length - 1, at < 0 ? s.length - 1 : at + (e.key === 'ArrowRight' ? 1 : -1)))) } else if (e.key === 'Enter' && at >= 0) { e.stopPropagation(); go('review', s[at].id) } }
  new ResizeObserver(draw).observe(el); return el
}
/** The last four weeks, a square a day. */
function month() {
  const done = practicedOn(), from = -((dayFrom(0).getDay() + 6) % 7) - 21
  return h('div.month', { role: 'img', 'aria-label': `Practiced on ${[...Array(28)].filter((_, i) => done.has(dayFrom(from + i).toDateString())).length} of the last 28 days` },
    [...Array(7)].map((_, i) => h('i.name', fmt(dayFrom(from + i), { weekday: 'narrow' }))),
    [...Array(28)].map((_, i) => { const n = from + i, d = dayFrom(n), y = done.has(d.toDateString()); return h('i' + (n > 0 ? '.ahead' : '') + (y ? '.yes' : '') + (n === 0 ? '.today' : ''), { title: fmt(d) + (y ? ', practiced' : '') }, d.getDate()) }))
}
export function history() {
  const all = data.sessions
  if (!all.length) return view().replaceChildren(pageHead('Progress'), emptyState('It starts with one interview', 'After each one you’ll see your score, pace and filler words here, and which skill to work on next.', h('button.primary.big', { 'data-enter': '', onclick: () => go('new', { track: 'pitch' }) }, 'Start with a short warm-up')))
  const head = pageHead(headline(measure)), slot = h('div.chartslot', chart(measure)), weak = skills().slice(0, 5), run = streak()
  const pick = m => { measure = m; head.querySelector('h1').textContent = headline(m); slot.replaceChildren(chart(m)); settle(slot, 240, 4); for (const b of cards.children) b.setAttribute('aria-checked', String(b.dataset.measure === m)) }
  const cards = h('div.measures', { role: 'radiogroup', 'aria-label': 'Measure' }, Object.entries(MEASURES).map(([id, [name, unit, f, dec]]) => { const s = series(id), a = s[0]?.[f], b = s.at(-1)?.[f]
    return h('button', { role: 'radio', 'data-measure': id, 'aria-checked': String(id === measure), onclick: () => pick(id) }, h('span', name), h('span.mid', h('span', h('b.bignum', b == null ? '–' : (+b).toFixed(dec)), ' ', h('small', unit)), tinyLine(id)), h('small', s.length > 1 ? (+a).toFixed(dec) === (+b).toFixed(dec) ? 'Same as your first' : `${b > a ? 'Up' : 'Down'} from ${(+a).toFixed(dec)}` : s.length ? 'Your first one' : 'Not graded yet')) }))
  const goal = h('b'), left = h('small'), setGoal = d => { const s = data.settings; s.weeklyGoal = Math.max(15, Math.min(900, (s.weeklyGoal || 120) + d)); if (d) saveData(); goal.textContent = s.weeklyGoal + ' min'; left.textContent = `${weekMinutes()} of ${s.weeklyGoal} minutes in the last seven days` }
  setGoal(0)
  const kinds = new Map(); for (const x of all) { const k = kinds.get(x.track) || { n: 0, min: 0 }; k.n++; k.min += x.seconds / 60; kinds.set(x.track, k) }
  const most = Math.max(1, ...[...kinds.values()].map(k => k.min)), total = all.reduce((a, x) => a + x.seconds / 60, 0)
  view().replaceChildren(head, cards, slot,
    h('div.pair', h('section.block', h('h2', 'Your weakest skills'), weak.length ? h('ul.skilllist', weak.map(k => h('li', h('span', h('b', k.name), h('small', PLAIN[k.track][0] + (k.n > 1 && k.last > k.first ? `, up from ${k.first.toFixed(1)}` : ''))), pips(k.avg), h('b.val', k.avg.toFixed(1)), h('button.small', { 'aria-label': 'Practice ' + k.name.toLowerCase(), onclick: () => go('new', { track: k.track }) }, 'Practice')))) : h('p.muted', 'Grade an interview from its review and your weakest skills show up here.')),
      h('section.block', h('h2', run > 1 ? `${run} days in a row` : run ? 'You practiced today or yesterday' : 'The last four weeks'), month(), h('div.option.goal', h('span', h('b', 'Weekly goal'), left), h('div.row', h('button.small', { 'aria-label': 'Lower goal', onclick: () => setGoal(-15) }, '−'), goal, h('button.small', { 'aria-label': 'Raise goal', onclick: () => setGoal(15) }, '+'))))),
    h('section.block', sectionHead('Practice by kind', h('span.muted', minutesText(total) + ' in all')), h('div.kindbars', [...kinds].sort((a, b) => b[1].min - a[1].min).map(([id, k]) => h('button', { onclick: () => go('new', { track: id }), title: 'Practice this' }, h('span', PLAIN[id]?.[0] || id), h('i', h('em', { style: { width: k.min / most * 100 + '%' } })), h('small', `${many(k.n, 'time')}, ${minutesText(k.min)}`))))),
    h('section.block', sectionHead('Every interview', h('span.muted', String(all.length))), h('div.group.sessions', all.map(s => row({ lead: personPlate(s.person), title: sessionTitle(s), sub: `${relDay(s.date)} with ${personName(s.person)}, ${Math.round(s.seconds / 60)} min`, end: s.overall ? h('span.score', s.overall.toFixed(1)) : h('small', 'Not graded'), onclick: () => go('review', s.id) })))))
}
