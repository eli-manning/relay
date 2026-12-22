// Calendar: a view inside Jobs. One month at a time; scroll to move through the months. Interviews and answer-by dates come from
// your jobs, and prep days are suggested around them.
import { h, data, saveData, toggle } from './core.js'
import { icon } from './icons.js'
import { calm, go, jobLogo } from './shell.js'
import { dated, prepDays, practicedOn, nextRound, chooseJob } from './next.js'
import { dayFrom, daysTo, fmt, isoDay } from './dates.js'

const BACK = 12, AHEAD = 18            // months either side of this one
let at = 0                             // the month last looked at, counted from this one
export const calendarHome = () => { at = 0 }
/** Weeks start on the user's own first day. */
const firstDay = (() => { try { const l = new Intl.Locale(navigator.language), w = l.getWeekInfo?.() || l.weekInfo; return (w?.firstDay ?? 7) % 7 } catch { return 0 } })()

export function calendar() {
  const now = dayFrom(0), monthOf = m => new Date(now.getFullYear(), now.getMonth() + m, 1), name = m => fmt(monthOf(m), { month: 'long', year: 'numeric' })
  const title = h('h2', { 'aria-live': 'polite' }), months = h('div.months', { tabIndex: 0, role: 'group', 'aria-label': 'Calendar, scroll to change month' }), hint = h('p.muted')
  const today = h('button.small', { onclick: () => show(0) }, 'Today')
  const step = (label, by, glyph) => h('button.small.step', { 'aria-label': label, title: label, onclick: () => show(at + by) }, icon(glyph, 16))
  const prev = step('Previous month', -1, 'chevron-left'), next = step('Next month', 1, 'chevron-right')
  const label = () => { title.textContent = name(at); today.disabled = at === 0; prev.disabled = at <= -BACK; next.disabled = at >= AHEAD }
  const place = m => { const el = months.querySelector(`[data-month="${m}"]`); if (!el) return 0
    // In a short window a month is taller than the box. Opening this month still has to show today.
    const now = m === 0 && el.querySelector('.now'), low = now ? now.offsetTop + now.offsetHeight - months.clientHeight : 0
    return Math.max(el.offsetTop, low) }
  function show(m, smooth = true) { at = Math.max(-BACK, Math.min(AHEAD, m)); label(); going = smooth && !calm; clearTimeout(rest); rest = setTimeout(() => { going = false }, 700); months.scrollTo({ top: place(at), behavior: going ? 'smooth' : 'instant' }) }
  let going = false, rest
  months.onscroll = () => { if (going) return; const mid = months.scrollTop + months.clientHeight * .4; let m = -BACK; for (const el of months.children) if (el.offsetTop <= mid) m = +el.dataset.month; if (m !== at) { at = m; label() } }
  months.onkeydown = e => { const by = { PageDown: 1, PageUp: -1, ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by && e.target === months) { e.preventDefault(); show(at + by) } else if (e.key === 'Home') { e.preventDefault(); show(0) } }

  const item = x => x.kind === 'prep' ? h('button.event.prep', { onclick: () => x.go.review ? (chooseJob(x.go.review), go('library', 'ready')) : go('new', x.go) }, x.p ? jobLogo(x.p, 'xs') : null, h('span', h('b', x.title), h('small', x.minutes + ' min')))
    : h('button.event.' + x.kind, { onclick: () => go('job', x.p.id) }, jobLogo(x.p, 's'), h('span', h('b', x.p.company), h('small', x.kind === 'due' ? 'Answer due' : nextRound(x.p).r?.title || 'Interview')))
  const fill = () => {
    const dates = dated(), all = [...dates, ...(data.settings.prepDays !== false ? prepDays() : [])], done = practicedOn(), by = new Map()
    for (const x of all) by.set(x.n, [...(by.get(x.n) || []), x])
    hint.textContent = dates.length ? '' : 'Nothing booked yet. A little practice every other day keeps you ready.'; hint.hidden = !!dates.length
    months.replaceChildren(...Array.from({ length: BACK + AHEAD + 1 }, (_, i) => {
      const m = i - BACK, first = monthOf(m), lead = (first.getDay() - firstDay + 7) % 7, days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), weeks = Math.ceil((lead + days) / 7); let busy = m === 0
      const cells = Array.from({ length: weeks * 7 }, (_, k) => {
        const d = new Date(first.getFullYear(), first.getMonth(), k - lead + 1)
        if (d.getMonth() !== first.getMonth()) return h('div.calday.other.none', { 'aria-hidden': 'true' })
        const n = daysTo(isoDay(d)), events = (by.get(n) || []).sort((x, y) => (x.kind === 'prep') - (y.kind === 'prep')); if (events.length) busy = true
        return h('div.calday' + (n === 0 ? '.now' : n < 0 ? '.past' : '') + (events.length || n === 0 ? '' : '.none'), { 'data-day': n },
          h('span.calnum', h('span.narrow', fmt(d, { weekday: 'long' }) + ' '), d.getDate() === 1 ? h('span.wide', fmt(d, { month: 'short' })) : null, h('b', d.getDate()), n === 0 ? h('span', 'Today') : done.has(d.toDateString()) ? h('span', 'Practiced') : null), events.map(item))
      })
      return h('section.month-page' + (busy ? '' : '.quiet'), { 'data-month': m, 'aria-label': name(m), style: { '--weeks': weeks } }, h('h3', name(m)), h('div.calgrid', cells))
    }))
  }
  fill(); label()
  const el = h('section.calendar',
    h('div.sectionhead.wrap', h('div.calnav', title, prev, next, today), h('label.row.preptoggle', h('span', 'Suggested prep'), toggle(data.settings.prepDays !== false, on => { data.settings.prepDays = on; saveData(); const top = months.scrollTop; fill(); months.scrollTop = top }))),
    hint, h('div.calbox', h('div.caldays', { 'aria-hidden': 'true' }, Array.from({ length: 7 }, (_, i) => h('span', fmt(new Date(2023, 0, 1 + firstDay + i), { weekday: 'short' })))), months))
  // The box is as tall as the window allows, and each month fills it.
  const size = new ResizeObserver(() => { if (!el.isConnected) return size.disconnect(); const keep = at; months.style.setProperty('--h', months.clientHeight + 'px'); months.classList.toggle('free', months.firstChild.offsetHeight > months.clientHeight + 2); show(keep, false) })
  size.observe(months); return el
}
