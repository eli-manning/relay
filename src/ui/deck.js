// Five quick questions. Three steps with one button each: read it, say it, check it.
// You never grade yourself. How many points you covered decides when the question comes back.
import { h, data, saveData, mmss } from './core.js'
import { icon } from './icons.js'
import { view, go, kbd, settle } from './shell.js'
import { QUICK } from './questions.js'
import { EVERYDAY, PLAIN, track, TRACKS } from './tracks.js'
import { active, currentJob } from './next.js'
import { daysAgo, dayFrom, inDays } from './dates.js'

const BACK = [1, 1, 3, 14]                              // days until it returns, by points covered
const when = n => n === 14 ? 'in 2 weeks' : inDays(n)
const all = Object.entries(QUICK).flatMap(([id, qs]) => qs.map(([title, q, points]) => ({ id, title, q, points, key: id + ':' + title })))
/** Ones that are due, then new ones, starting with the kinds your own interviews use. */
function pickFive() {
  const mine = new Set((currentJob() ? [currentJob()] : active()).flatMap(p => (p.rounds || []).map(r => r.track))), now = Date.now(), seen = c => data.progress[c.key]
  const worth = c => (mine.has(c.id) ? 0 : 2) + (EVERYDAY.includes(c.id) ? 0 : 1)
  const due = all.filter(c => seen(c)?.due <= now).sort((a, b) => seen(a).ease - seen(b).ease || seen(a).due - seen(b).due)
  // Take new ones a kind at a time, so five questions are not five of the same.
  const fresh = [], left = Object.values(Object.groupBy ? Object.groupBy(all.filter(c => !seen(c)), c => c.id) : all.filter(c => !seen(c)).reduce((m, c) => ((m[c.id] ||= []).push(c), m), {})).sort((a, b) => worth(a[0]) - worth(b[0]))
  while (fresh.length < 5 && left.some(l => l.length)) for (const l of left) if (l.length && fresh.length < 5) fresh.push(l.shift())
  const five = [...due, ...fresh].slice(0, 5)
  return five.length === 5 ? five : [...five, ...all.filter(c => !five.includes(c)).sort((a, b) => (seen(a)?.due || 0) - (seen(b)?.due || 0))].slice(0, 5)
}
let run = null, forJob
const fresh = () => ({ cards: pickFive(), i: 0, step: 0, sec: 0, got: [], results: [] })

export function deck() {
  const id = currentJob()?.id; if (id !== forJob) { forJob = id; run = null }      // another job, another five
  run ||= fresh()
  let timer = 0
  const el = h('section.deck'), stop = () => clearInterval(timer)
  const next = () => {
    const c = run.cards[run.i]; stop(); if (!c) return
    if (run.step === 0) { run.step = 1; run.sec = 0 }
    else if (run.step === 1) { run.step = 2; run.got = [] }
    else {
      const n = run.got.filter(Boolean).length, was = data.progress[c.key]
      data.progress[c.key] = { ease: Math.max(1, n), n: (was?.n || 0) + 1, got: n, last: Date.now(), due: +dayFrom(BACK[n]) }; saveData()
      run.results.push(n); run.i++; run.step = 0; run.got = []
    }
    draw(); settle(run.step ? el.querySelector('.do') : el, 280, 10)
  }
  const draw = () => {
    const c = run.cards[run.i]; el.className = 'deck s' + run.step + (c ? '' : ' done')
    if (!c) { const soon = run.results.filter(n => n < 2).length; el.replaceChildren(h('h2', 'That’s five'), h('p', soon ? `${soon} ${soon === 1 ? 'comes' : 'come'} back tomorrow. The rest can wait.` : 'Nothing comes back for a few days.'), h('button', { onclick: () => { run = fresh(); draw() } }, 'Do five more')); return }
    const go1 = (label) => h('button.primary.big', { onclick: next }, label, kbd('space'))
    const clock = h('p.tick', { role: 'timer' }, mmss(run.sec).replace(/^0/, ''))
    if (run.step === 1) timer = setInterval(() => { if (!clock.isConnected) return stop(); run.sec++; clock.textContent = mmss(run.sec).replace(/^0/, '') }, 1000)
    const back = h('p.hint'), say = () => { back.textContent = `You’ll see this again ${when(BACK[run.got.filter(Boolean).length])}.` }; say()
    el.replaceChildren(h('div.fivebar', { role: 'img', 'aria-label': `Question ${run.i + 1} of 5` }, run.cards.map((_, i) => h('i' + (i < run.i ? '.yes' : i === run.i ? '.now' : '')))),
      h('p.q', c.q), h('div.do', ...[
        [h('p.hint', 'Answer out loud, as if they just asked you.'), go1('Start answering')],
        [clock, h('p.hint', 'Aim for about a minute.'), go1('I’m done')],
        [h('div.covered', h('p', 'Tap what you covered'), c.points.map((t, i) => h('button', { role: 'checkbox', 'aria-checked': String(!!run.got[i]), onclick: e => { run.got[i] = !run.got[i]; e.currentTarget.setAttribute('aria-checked', String(run.got[i])); say() } }, h('i'), t))), back, go1(run.i === 4 ? 'Finish' : 'Next question')],
      ][run.step]))
  }
  deck.key = e => {
    if (!el.isConnected || !run.cards[run.i]) return
    if (e.key === ' ' && !e.target.closest('button:not(.primary),input,textarea,summary')) { e.preventDefault(); next() }
    if (run.step === 2 && '123'.includes(e.key)) el.querySelectorAll('.covered button')[e.key - 1]?.click()
  }
  draw(); return h('div.solo', el, browse())
}
/** Every question, to look through or take into a full interview. */
function browse() {
  const status = key => { const p = data.progress[key]; return !p ? 'Not tried yet' : p.due <= Date.now() ? 'Ready to try again' : `Back ${when(-daysAgo(p.due))}` }
  const kinds = [...TRACKS].sort((a, b) => EVERYDAY.includes(b.id) - EVERYDAY.includes(a.id)).filter(t => t.bank.length || QUICK[t.id])
  return h('details.fold.browse', h('summary', 'All questions', icon('chevron-right', 15)), kinds.map(t => h('details.fold.bank', h('summary', h('b', PLAIN[t.id][0]), h('small', String(QUICK[t.id]?.length || t.bank.length)), icon('chevron-right', 15)),
    h('ul', (QUICK[t.id] || t.bank).map(([title, q]) => { const inBank = track(t.id).bank.some(b => b[0] === title); return h('li', h('span', h('b.say', q), h('small', status(t.id + ':' + title))), h('button.small', { onclick: () => go('new', { track: t.id, question: inBank ? title : undefined }) }, inBank ? 'Practice this' : 'Practice')) })))))
}
