// Practice: up to three cards for what's next, or every round of the job you pick, then one plain list. Everything opens setup, which has the detail.
import { h, data, segmented } from './core.js'
import { view, go, jobLogo, jobPicker, pageHead, sectionHead } from './shell.js'
import { booked, nextRound, practiceFor, isTechnical, active, chooseJob } from './next.js'
import { normalizeStage } from './stages.js'
import { EVERYDAY, FIELDS, PLAIN, track } from './tracks.js'
import { inDays } from './dates.js'

let field = 'any', job = ''          // '' shows what's coming up across every job
export function practice() {
  const up = booked().slice(0, 3)
  const card = (top, title, sub, to) => h('button', { onclick: () => go('new', to) }, top, h('span', h('b', title), h('small', sub)))
  const cards = up.length ? up.map(({ p, n }) => card(jobLogo(p, 'm'), nextRound(p).r?.title || PLAIN.screen[0], `${p.company}, ${inDays(n)}`, practiceFor(p)))
    : [['pitch', 'The first two minutes of every interview'], ['screen', 'Usually the first call you’ll get'], isTechnical() ? ['coding', 'The most common technical round'] : ['behavioral', 'Asked at almost every company']].map(([id, why]) => card(h('span.mins', track(id).minutes + ' min'), PLAIN[id][0], why, { track: id }))
  // One job picked: every round it has, not just the next one.
  const p = active().find(x => x.id === job); if (!p) job = ''
  const roundCard = (r, i) => { const best = Math.max(0, ...data.sessions.filter(s => s.positionId === p.id && s.roundId === r.id).map(s => s.overall || 0)), at = nextRound(p)
    return card(h('span.mins', r.minutes + ' min'), r.title, `Round ${i + 1}, ${r.sessions?.length ? best ? `best ${best.toFixed(1)}` : 'practiced' : i === at.i ? 'up next' : 'not practiced yet'}`, { position: p.id, round: r.id }) }
  const mine = p ? [...(normalizeStage(p.stage) === 'offer' ? [card(h('span.mins', track('negotiate').minutes + ' min'), 'The offer call', 'Ask for more before you answer', practiceFor(p))] : []), ...(p.rounds?.length ? p.rounds.map(roundCard) : normalizeStage(p.stage) === 'offer' ? [] : [card(h('span.mins', track('screen').minutes + ' min'), PLAIN.screen[0], 'Usually the first call', practiceFor(p))])] : null
  const list = h('ul.library'), show = f => { field = f; list.replaceChildren(...(f === 'any' ? EVERYDAY : FIELDS.find(x => x[0] === f)[2]).map(id => h('li', h('button.librow', { 'data-track': id, onclick: () => go('new', p ? { track: id, position: p.id } : { track: id }) }, h('b', PLAIN[id][0]), h('span', PLAIN[id][1]), h('small', track(id).minutes + ' min'))))) }
  show(field)
  view().replaceChildren(pageHead('Practice'),
    h('section.block', sectionHead(p ? `Rounds at ${p.company}` : up.length ? 'Coming up' : active().length ? 'Good to know before they call' : 'Good places to start', active().length ? jobPicker(job, 'All jobs', id => { job = id; if (id) chooseJob(id); practice() }) : null), h('div.next3', mine || cards)),
    h('section.block', sectionHead(p ? `Anything else for ${p.company}` : 'All interviews', segmented([['any', 'Any job'], ...['technical', 'business', 'school'].map(id => [id, FIELDS.find(f => f[0] === id)[1]])], field, show, 'Kind of interview')), list))
}
