// Home: one message, one button, one globe. It works the same with interviews booked, with only applications, and with nothing yet.
import { h, $, $$, data, store } from './core.js'
import { jobsGlobe } from './globe.js'
import { view, go, kbd, roundBar, jobLogo, settle, many } from './shell.js'
import { dated, focusJob, nextRound, practiceFor, lastGraded, skills, weekMinutes, chooseJob } from './next.js'
import { normalizeStage } from './stages.js'
import { PLAIN } from './tracks.js'
import { cap, daysAgo, daysTo, fmt, inDays } from './dates.js'
import { positionOf, showCalendar } from './positions.js'
import { addSamples } from './settings.js'

let focus = null                       // the job picked on the globe; kept while Relay is open. Prepare opens on it too
const start = (label, to) => h('div.acts', h('button.primary.big', { 'data-enter': '', onclick: () => go('new', to) }, label, kbd('⏎')))
const link = (label, run) => h('button.link', { onclick: run }, label)
const lower = s => /^[A-Z]{2}/.test(s) ? s : s.replace(/^./, c => c.toLowerCase())

function words(p) {
  if (!p) {
    const n = data.positions.filter(x => normalizeStage(x.stage) === 'applied').length
    if (n) return [h('h1', 'Be ready when they call'), h('p', `You’ve applied to ${many(n, 'job')}. Most start with a recruiter call, so start there.`), start('Practice a recruiter call', { track: 'screen' })]
    if (data.sessions.length) { const low = skills()[0]; return [h('h1', low ? `Work on ${lower(low.name)}` : 'Keep your answers warm'), h('p', low ? `It’s your lowest score so far, ${low.avg.toFixed(1)} out of 4 in ${lower(PLAIN[low.track][0])}.` : 'A short practice every couple of days is enough.'), start(low ? 'Practice it' : 'Practice your opener', { track: low?.track || 'pitch' }), h('p.note', link('Add a job you’re applying to', () => go('positions', 'add')))] }
    return [h('h1', 'Get good at interviews'), h('p', 'Practice out loud with someone who talks back.'), start('Try a short warm-up', { track: 'pitch' }), h('p.note', link('Look around with sample data', () => { addSamples(); go('home') }))]
  }
  const st = normalizeStage(p.stage), { i, r, all } = nextRound(p), n = daysTo(p.nextDate), to = practiceFor(p)
  const top = h('button.where', { onclick: () => go('job', p.id), title: 'Open this job' }, jobLogo(p, 'm'), h('span', h('b', p.company), h('small', p.role)))
  if (st === 'rejected') { const low = skills()[0]; return [top, h('h1', 'Not this time'), h('p', low ? `It happens to everyone. ${low.name} is your lowest score so far, so that’s a good place to put the next half hour.` : 'It happens to everyone. A short practice now makes the next one easier.'), start(low ? `Practice ${lower(PLAIN[low.track][0])}` : 'Practice a behavioral round', { track: low?.track || 'behavioral' })] }
  if (st === 'offer') return [top, h('h1', `${p.company} said yes`), roundBar(p), h('p', (n != null && n >= 0 ? `They want an answer by ${fmt(p.nextDate, { month: 'long', day: 'numeric' })}. ` : '') + 'Practice asking for more first.'), start('Practice the offer call', to)]
  if (st === 'applied' && (n == null || n < 0)) { const ago = p.appliedAt ? daysAgo(p.appliedAt + 'T12:00') : null
    return [top, h('h1', `Waiting on ${p.company}`), h('p', `${ago > 0 ? `You applied ${many(ago, 'day')} ago.` : 'You just applied.'} If they call, it usually starts with a ${lower(r?.title || 'recruiter call')}.`), start('Get ready for it', to)] }
  const last = r && lastGraded(r.track)
  return [top, h('h1', n != null && n >= 0 ? `${p.company} is ${inDays(n)}` : `Get ready for ${p.company}`), roundBar(p),
    h('p', !r ? 'No rounds set up yet. Most companies start with a recruiter call.' : all ? `You’ve practiced every round. Go over ${lower(r.title)} once more.` : `Round ${i + 1} of ${p.rounds.length}, ${lower(r.title)}, ${r.minutes} minutes.`),
    start(r ? `Practice round ${i + 1}` : 'Practice a recruiter call', to),
    r ? h('p.note', last ? [`Last time you scored ${last.overall.toFixed(1)}. `, link('See what to fix', () => go('review', last.id))] : 'You haven’t practiced this one yet.') : null]
}
/** Only what has a date, and only when something does. */
function dock(current, pick) {
  const list = dated(); if (!list.length) return null
  return h('div.dock', { role: 'group', 'aria-label': 'Coming up' },
    list.slice(0, 5).map(({ p, n, kind }) => h('button', { 'data-job': p.id, 'aria-pressed': String(p === current), onclick: () => pick(p) }, jobLogo(p, 's'), h('span', h('b', p.company), h('small', kind === 'due' ? `Answer by ${fmt(p.nextDate)}` : cap(inDays(n)))))),
    h('button.tocal', { onclick: () => { showCalendar(); go('positions') } }, h('span', h('b', 'Calendar'), h('small', 'Dates and prep'))))
}

export function home() {
  const jobs = data.positions
  let p = positionOf(focus) || focusJob()
  const text = h('div.hometext', { 'aria-live': 'polite' }, words(p))
  const pick = x => {
    p = x; focus = x.id; chooseJob(x.id); text.replaceChildren(...words(x).filter(Boolean)); globe.show(x); settle(text, 300, 6)
    for (const b of $$('.dock [data-job]')) b.setAttribute('aria-pressed', String(b.dataset.job === x.id))
  }
  const globe = jobsGlobe(jobs, { lead: 4, drift: !p, over: !p, zoom: p ? 1 : jobs.length ? 1.3 : 1, from: p ? null : [70, -24], pick })
  const goal = data.settings.weeklyGoal || 120, done = weekMinutes()
  const unfinished = h('div.resume', { hidden: true })
  view().replaceChildren(h('div.homewrap', unfinished, h('div.homein', text, globe, dock(p, pick)), data.sessions.length ? h('p.weekline', done >= goal ? `${done} minutes this week. That’s your goal.` : `${done} of ${goal} minutes this week`) : null))
  if (p) globe.show(p, 0)
  store.get('live').then(live => { if (!live?.rec || !unfinished.isConnected) return; unfinished.append(h('span', 'You left an interview unfinished.'), h('button.link', { onclick: () => go('room', { setup: live.setup, rec: live.rec }) }, 'Pick up where you left off')); unfinished.hidden = false })
  // ← and → go through the jobs, dated ones first.
  home.key = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' || !jobs.length) return
    const order = [...new Set([...dated().map(x => x.p), ...jobs])], at = order.indexOf(p)
    e.preventDefault(); document.activeElement?.closest?.('.dock') && document.activeElement.blur(); pick(order[(at < 0 ? (e.key === 'ArrowRight' ? 0 : -1) : at + (e.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length] || order.at(-1))
  }
}
