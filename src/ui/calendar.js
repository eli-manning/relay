// Calendar: a view inside Jobs. Interviews and answer-by dates come from your jobs; prep days are suggested around them.
import { h, data, saveData, toggle } from './core.js'
import { go, jobLogo } from './shell.js'
import { dated, prepDays, practicedOn, nextRound, chooseJob } from './next.js'
import { dayFrom, fmt } from './dates.js'

let week = 0
export const calendarHome = () => { week = 0 }
export function calendar() {
  const el = h('section.calendar')
  const draw = () => {
    // Weeks start on the user's own first day, and the first row is the one with today in it.
    const first = (() => { try { const l = new Intl.Locale(navigator.language), w = l.getWeekInfo?.() || l.weekInfo; return (w?.firstDay ?? 7) % 7 } catch { return 0 } })()
    const start = -((dayFrom(0).getDay() - first + 7) % 7) + week * 7, a = dayFrom(start), b = dayFrom(start + 27), month = { month: 'long' }
    const dates = dated(), all = [...dates, ...(data.settings.prepDays !== false ? prepDays() : [])], done = practicedOn()
    const item = x => x.kind === 'prep' ? h('button.event.prep', { onclick: () => x.go.review ? (chooseJob(x.go.review), go('library', 'ready')) : go('new', x.go) }, x.p ? jobLogo(x.p, 'xs') : null, h('span', h('b', x.title), h('small', x.minutes + ' min')))
      : h('button.event.' + x.kind, { onclick: () => go('job', x.p.id) }, jobLogo(x.p, 's'), h('span', h('b', x.p.company), h('small', x.kind === 'due' ? 'Answer due' : nextRound(x.p).r?.title || 'Interview')))
    const move = (label, to) => h('button.small', { onclick: () => { week = to; draw() } }, label)
    el.replaceChildren(
      h('div.sectionhead.wrap', h('h2', a.getMonth() === b.getMonth() ? fmt(a, month) : `${fmt(a, month)} to ${fmt(b, month)}`),
        h('div.row.wrap', h('label.row.preptoggle', h('span', 'Suggested prep'), toggle(data.settings.prepDays !== false, on => { data.settings.prepDays = on; saveData(); draw() })), move('Earlier', week - 1), week ? move('Today', 0) : null, move('Later', week + 1))),
      ...[dates.length ? null : h('p.muted', 'Nothing booked yet. A little practice every other day keeps you ready.'),
      h('div.calgrid', h('div.caldays', { 'aria-hidden': 'true' }, [...Array(7)].map((_, i) => h('span', fmt(dayFrom(start + i), { weekday: 'short' })))),
        [...Array(28)].map((_, i) => {
          const n = start + i, d = dayFrom(n), events = all.filter(x => x.n === n).sort((x, y) => (x.kind === 'prep') - (y.kind === 'prep'))
          return h('div.calday' + (n === 0 ? '.now' : n < 0 ? '.past' : '') + (events.length || n === 0 ? '' : '.none'), { 'data-day': n },
            h('span.calnum', h('span.narrow', fmt(d, { weekday: 'long' }) + ' '), d.getDate() === 1 || i === 0 ? fmt(d, { month: 'short' }) + ' ' : null, h('b', d.getDate()), n === 0 ? h('span', 'Today') : done.has(d.toDateString()) ? h('span', 'Practiced') : null), events.map(item))
        }))].filter(Boolean))
  }
  draw(); return el
}
