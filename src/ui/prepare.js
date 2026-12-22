// Prepare: a checklist for the next interview, a wall of stories, quick questions, questions to bring, and a short guide you try.
import { h, data, saveData, uid, toast, modal, segmented } from './core.js'
import { icon } from './icons.js'
import { TRACKS, EVERYDAY, PLAIN, COMPETENCIES, DEFAULT_ASKS } from './tracks.js'
import { view, go, pageHead, sectionHead, jobLogo, jobPicker, settle, calm } from './shell.js'
import { active, currentJob, chooseJob, nextRound, practiceFor } from './next.js'
import { daysAgo, daysTo } from './dates.js'
import { normalizeStage } from './stages.js'
import { deck } from './deck.js'

const TABS = { ready: 'Checklist', stories: 'Stories', questions: 'Quick questions', asks: 'Questions to ask', guide: 'Quick guide' }
const PAGES = { ready, stories, questions: deck, asks, guide }
let tab = 'ready'
export function library(want) {
  if (want in TABS) tab = want
  // Stories and the guide are the same for every job, so the switcher steps aside there.
  const body = h('div.preparebody'), who = active().length ? h('div.forjob', h('span', 'For'), jobPicker(currentJob()?.id || '', 'Any job', id => { chooseJob(id); show(tab) })) : null
  const show = k => { tab = k; stop(); if (who) who.hidden = k === 'stories' || k === 'guide'; body.replaceChildren(PAGES[k]()) }
  view().replaceChildren(pageHead('Prepare', null, who), h('div.pagetabs', segmented(Object.entries(TABS), tab, show, 'Prepare sections')), body); show(tab)
}
const jobKey = () => currentJob()?.id || 'any'
const count = (n, total, label) => h('div.fivebar.wide', { role: 'img', 'aria-label': label }, [...Array(total)].map((_, i) => h('i' + (i < n ? '.yes' : ''))))

// ───────────── Checklist ─────────────
function ready() {
  const el = h('section.solo'), p = currentJob(), n0 = daysTo(p?.nextDate), days = n0 >= 0 ? n0 : null, offer = p && normalizeStage(p.stage) === 'offer', key = jobKey(), ticks = (data.ready[key] ||= {}), { i, r } = nextRound(p)
  const recent = data.sessions.some(s => daysAgo(s.date) <= 3 && (offer ? s.track === 'negotiate' : p ? s.positionId === p.id && (!r || s.roundId === r.id) : s.track === 'screen'))
  const items = [
    ['round', offer ? 'Practice the offer call' : p ? r ? `Practice round ${i + 1}, ${r.title.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}` : 'Practice a recruiter call' : 'Practice a recruiter call', offer ? 15 : r?.minutes || 20, () => go('new', p ? practiceFor(p) : { track: 'screen' }), recent],
    offer ? ['number', 'Pick the one number you’ll ask for', 3, null, false] : ['intro', 'Say your introduction out loud', 8, () => go('new', { track: 'pitch' }), data.sessions.some(s => s.track === 'pitch' && daysAgo(s.date) <= 7)],
    offer ? ['reasons', 'Write down two reasons you’re worth it', 5, null, false] : ['stories', p ? 'Have a story ready for this job' : 'Write one story you’re proud of', 5, () => go('library', 'stories'), false],
    ['asks', 'Pick three questions to ask them', 2, () => go('library', 'asks'), (data.picked[key] || []).length >= 3],
    ['room', 'Quiet spot, light in front of you, camera at eye level', 1, null, false],
  ]
  const draw = () => {
    const done = items.map(([k, , , , auto]) => ticks[k] ?? auto), n = done.filter(Boolean).length
    el.replaceChildren(h('div.readyhead', h('h2.huge', !p ? 'Be ready when they call' : days == null ? `Get ready for ${p.company}` : days === 0 ? `${p.company} is today` : `${days} ${days === 1 ? 'day' : 'days'} to ${offer ? 'answer' : 'get ready for'} ${p.company}`), p ? jobLogo(p, 'xl') : null), count(n, 5, `${n} of 5 done`),
      h('ul.checks', items.map(([k, label, minutes, run], j) => h('li' + (done[j] ? '.done' : ''), h('button', { role: 'checkbox', 'aria-checked': String(!!done[j]), onclick: () => { ticks[k] = !done[j]; saveData(); draw() } }, h('i'), h('span', label)), done[j] || !run ? null : h('button.small', { 'aria-label': 'Start: ' + label, onclick: run }, minutes + ' min')))))
  }
  draw(); return el
}

// ───────────── Stories ─────────────
/** Takes one item out right away and offers to put it back. */
function removeWithUndo(list, i, message, redraw) {
  const [item] = list.splice(i, 1); saveData(); redraw()
  toast(message, '', { label: 'Undo', run: () => { list.splice(i, 0, item); saveData(); redraw() } })
}
/** The number in a result, to lead with: "$2k", "30%", "14 to 5 minutes". */
const headlineOf = s => /(?:[$£€]\s?)?\d[\d,.]*(?:\s?(?:%|percent|k\b|x\b|m\b|million|billion))?(?:\s+to\s+(?:under\s+)?(?:[$£€]\s?)?\d[\d,.]*\s?(?:%|k\b|x\b)?)?(?:\s+(?:seconds?|minutes?|hours?|days?|weeks?|months?|users?|people|customers?))?/i.exec(s.r || '')?.[0]?.replace(/[.,]$/, '').trim() || ''
function stories() {
  const el = h('div')
  const draw = () => {
    if (!el.isConnected && el.childNodes.length) return
    const gaps = COMPETENCIES.filter(c => !data.stories.some(s => s.tags?.includes(c)))
    const make = tag => { const s = { id: uid(), title: '', s: '', t: '', a: '', r: '', l: '', tags: tag ? [tag] : [] }; editStory(s, draw, true) }
    el.replaceChildren(...[
      h('div.sectionhead', h('p.muted', data.stories.length ? 'Write each story once. Interviewers ask about them in behavioral practice.' : 'No stories yet. Start with a time something broke and you fixed it. Five cover most interviews.'), h('button.primary', { onclick: () => make() }, 'Add a story')),
      h('div.wall', data.stories.map((s, i) => { const big = headlineOf(s), unfinished = !(s.a && s.r); return h('button.story.t' + i % 5, { onclick: () => editStory(s, draw) }, big ? h('span.big', big) : null, h('b', s.title || 'Untitled story'), h('small', unfinished ? 'Not finished yet' : s.tags?.length ? s.tags.join(', ') : 'Not tagged yet')) }),
        gaps.map(c => h('button.story.gap', { onclick: () => make(c) }, h('b', c), h('small', 'No story yet'))))].filter(Boolean))
  }
  draw(); return el
}
const PARTS = [['s', 'What was going on', 2], ['t', 'What you had to do', 2], ['a', 'What you did', 5], ['r', 'What changed, with a number', 2], ['l', 'What you learned', 2]]
function editStory(s, redraw, isNew = false) {
  const length = h('small'), measure = () => { const n = ['s', 't', 'a', 'r', 'l'].reduce((a, k) => a + (s[k] || '').split(/\s+/).filter(Boolean).length, 0), sec = Math.round(n / 150 * 60); length.textContent = n ? `About ${sec < 90 ? sec + ' seconds' : (sec / 60).toFixed(1).replace('.0', '') + ' minutes'} out loud${sec > 150 ? '. Aim for two minutes' : ''}` : 'Aim for about two minutes out loud' }
  const keep = () => { if (isNew && !data.stories.includes(s) && ['title', 's', 't', 'a', 'r', 'l'].some(k => s[k]?.trim())) data.stories.push(s); if (data.stories.includes(s)) saveData() }
  const upd = k => e => { s[k] = e.target.value; measure(); keep() }; measure()
  const d = modal(isNew ? 'New story' : 'Your story', h('div.form.storyform',
    h('label.field', h('span', 'Title'), h('input', { value: s.title, placeholder: 'Fixing the flaky deploy', oninput: upd('title') })),
    PARTS.map(([k, label, rows]) => h('label.field', h('span', label), h('textarea.say', { rows, value: s[k] || '', oninput: upd(k) }))), length,
    h('div.field', h('span', 'What it shows'), h('div.tags', COMPETENCIES.map(c => h('button.tag', { type: 'button', 'aria-pressed': String(!!s.tags?.includes(c)), onclick: e => { s.tags = s.tags?.includes(c) ? s.tags.filter(x => x !== c) : [...(s.tags || []), c]; e.target.setAttribute('aria-pressed', String(s.tags.includes(c))); keep() } }, c))))),
    [{ label: 'Done', kind: 'primary' }, isNew ? null : { label: 'Delete story', kind: 'danger', run: () => { d.dataset.gone = 1; removeWithUndo(data.stories, data.stories.indexOf(s), 'Story deleted', redraw) } }].filter(Boolean))
  d.addEventListener('close', () => { keep(); redraw() })
}

// ───────────── Questions to ask ─────────────
function asks() {
  if (!data.asks.length) { data.asks = [...DEFAULT_ASKS]; saveData() }
  data.asks = data.asks.filter(q => q.trim())
  const key = jobKey(), p = currentJob(), el = h('section.solo'), mine = () => (data.picked[key] ||= [])
  const draw = () => {
    data.picked[key] = mine().filter(q => data.asks.includes(q)); const n = mine().length, who = p ? ' for ' + p.company : ''
    el.replaceChildren(sectionHead(n < 3 ? `Pick ${n ? `${3 - n} more` : 'three'}${who}` : `You’re set${who}`, h('span.muted', n + ' picked')),
      h('ul.asks', data.asks.map((q, i) => h('li' + (mine().includes(q) ? '.done' : ''), h('button', { role: 'checkbox', 'aria-checked': String(mine().includes(q)), 'aria-label': 'Bring this question', onclick: () => { data.picked[key] = mine().includes(data.asks[i]) ? mine().filter(x => x !== data.asks[i]) : [...mine(), data.asks[i]]; saveData(); draw() } }, h('i')),
        h('textarea.say', { rows: 1, value: q, 'aria-label': `Question ${i + 1}`, oninput: e => { const was = data.asks[i], now = e.target.value.replace(/\n/g, ' '); data.asks[i] = now; data.picked[key] = mine().map(x => x === was ? now : x); saveData() }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur() } } }),
        h('button.icon', { title: 'Delete question', 'aria-label': 'Delete question', onclick: () => removeWithUndo(data.asks, i, 'Question deleted', draw) }, icon('x', 15))))),
      h('form.addask', { onsubmit: e => { e.preventDefault(); const x = e.target.querySelector('input'); if (!x.value.trim()) return; data.asks.push(x.value.trim()); saveData(); draw(); el.querySelector('form input').focus() } }, h('input', { placeholder: 'Add your own', 'aria-label': 'Add your own question' }), h('button', { type: 'submit' }, 'Add')))
  }
  draw(); return el
}

// ───────────── Quick guide ─────────────
const STAR = [['Situation', 15, 'Where and when'], ['Task', 15, 'What was yours to do'], ['Action', 65, 'What you did, and why. Say “I”, not “we”'], ['Result', 25, 'What changed, in numbers']]
const EXAMPLES = {
  Impact: ['Our team had two weeks to ship checkout before a holiday sale, and tests were failing a third of the time.', 'I owned the release, so I had to make the build reliable without slipping the date.', 'I traced the failures to shared test data, gave each test its own database, and set up a nightly run to catch new ones.', 'Failures dropped from 30% to under 2%, and we launched on time.'],
  Conflict: ['Last spring a teammate and I disagreed about rewriting our search page a month before launch.', 'I was leading that page, so it was my job to settle it.', 'I asked what worried them, listed both plans side by side, and suggested we test the riskiest part for two days first.', 'The test showed we could fix it without a rewrite. We shipped a week early, and we still pair on Fridays.'],
  Failure: ['On my first internship I pushed a change that took our signup form down for an hour.', 'It was my change, so I needed to fix it and tell people.', 'I rolled it back, wrote down exactly what happened, and added a check that would have caught it.', 'That check has stopped four bad releases since. Now I always ask how a change could fail before I ship it.'],
}
const SAY = [['You’re stuck', 'I’ve ruled out sorting. Could I get a small hint on where to look?'], ['You need a moment', 'Can I take a minute to think about this?'], ['You didn’t follow', 'Just to check, do you mean the busiest customer, or every busy one?'], ['You’re rambling', 'The short version is: we shipped it, and it cut the wait in half.'], ['You don’t know', 'I haven’t used it. Here’s how I’d find out this afternoon.']]
const PAIRS = [
  ['Which ending is stronger?', 'It went a lot better after that.', 'Builds dropped from 14 minutes to 5.', 1, 'A number is easy to remember.'],
  ['Which one shows your part?', 'I wrote the test plan and asked two people to try it.', 'We tested it and it worked out.', 0, '“I” tells them what you did.'],
  ['Which opening is better?', 'Let me start coding and see where it goes.', 'Before I start, can the list be empty?', 1, 'One question now can save ten minutes.'],
  ['Which should you ask them?', 'What’s the culture like?', 'What did the team ship recently that you were proud of?', 1, 'Specific questions get real answers.'],
  ['They ask about pay early. Which is better?', 'I’d like to learn more about the role first. What range did you have in mind?', 'I need at least $140,000.', 0, 'Let them name a number first if you can.'],
  ['Which one sounds better to hear?', 'My last manager was impossible to work with.', 'I learned I do my best work with clear goals.', 1, 'Say what you learned, not who was wrong.'],
]
const TIPS = [
  ['Before', ['Match each line of the posting to something you’ve done', 'Know what they sell, who uses it, and one recent piece of news', 'Join five minutes early, or arrive ten minutes early']],
  ['During', ['Answer first, then explain', 'Pause for a few seconds before you start. It looks thoughtful', 'In technical rounds, say your assumptions and test with an example']],
  ['After', ['Send a short thank-you within a day', 'Write down what they asked while it’s fresh', 'If you haven’t heard by the date they gave, follow up once']],
]
let playing = 0
const stop = () => { cancelAnimationFrame(playing); playing = 0 }
function guide() {
  let which = 'Impact', part = 0, saying = 0, pair = 0, answer = null
  const line = h('p.say.big'), hint = h('p.muted'), play = h('button.primary.small', { onclick: () => playing ? (stop(), paint()) : run() }, 'Play')
  const bar = h('div.starbar', { role: 'tablist', 'aria-label': 'Parts of the answer' }, STAR.map(([name, sec], i) => h('button', { role: 'tab', style: { flex: `${sec} 1 0` }, onclick: () => { stop(); part = i; paint() } }, h('b', name), h('small', sec + ' seconds'))))
  const paint = () => { bar.childNodes.forEach((b, i) => { b.setAttribute('aria-selected', String(i === part)); b.style.backgroundSize = '100% 100%' }); if (line.textContent !== EXAMPLES[which][part]) { line.textContent = EXAMPLES[which][part]; settle(line, 260, 4) } hint.textContent = STAR[part][2] + '.'; play.textContent = playing ? 'Stop' : 'Play' }
  // Two minutes, played in twelve seconds, so you can feel how long each part is.
  const run = () => { const t0 = performance.now(); part = 0; const step = t => { if (!bar.isConnected) return stop(); let s = (t - t0) / 100, i = 0; while (i < 4 && s > STAR[i][1]) s -= STAR[i++][1]; if (i > 3) { stop(); return paint() } if (i !== part) { part = i; paint() } if (!calm) bar.childNodes[i].style.backgroundSize = `${s / STAR[i][1] * 100}% 100%`; playing = requestAnimationFrame(step) }; playing = requestAnimationFrame(step); paint() }
  paint()
  const words = h('p.say.big'), pills = h('div.pills'), saywhen = () => { pills.replaceChildren(...SAY.map(([t], i) => h('button', { 'aria-pressed': String(i === saying), onclick: () => { saying = i; saywhen() } }, t))); words.textContent = `“${SAY[saying][1]}”` }; saywhen()
  const game = h('section.block'), draw = () => { const [q, a, b, right, why] = PAIRS[pair]; game.replaceChildren(sectionHead(q, h('span.muted', `${pair + 1} of ${PAIRS.length}`)), h('div.choices', [a, b].map((x, i) => h('button.say' + (answer == null ? '' : i === right ? '.right' : '.other'), { onclick: () => { answer = i; draw() } }, x))), answer == null ? h('p.muted', 'Pick one.') : h('div.sectionhead', h('p', h('b', answer === right ? 'Yes. ' : 'The other one. '), why), h('button.small', { onclick: () => { pair = (pair + 1) % PAIRS.length; answer = null; draw() } }, 'Next'))) }; draw()
  const seen = new Set(), frames = [...TRACKS].sort((a, b) => EVERYDAY.includes(b.id) - EVERYDAY.includes(a.id)).filter(t => !seen.has(t.framework[0]) && seen.add(t.framework[0]))
  return h('div.guide',
    h('section.block', h('div.sectionhead.wrap', h('h2', 'A two minute answer'), h('div.row.wrap', segmented(Object.keys(EXAMPLES).map(k => [k, k]), which, v => { stop(); which = v; part = 0; paint() }, 'Example'), play)), bar, line, hint),
    h('div.pair.ruled', h('section.block', h('h2', 'What to say when'), pills, words), game),
    h('section.block.ruled', h('h2', 'Worth remembering'), h('div.tips', TIPS.map(([t, l]) => h('div', h('b', t), h('ul', l.map(x => h('li', x))))))),
    h('section.block', h('h2', 'A plan for each kind of interview'), h('div.group', frames.map(t => h('details.fold', h('summary', h('b', PLAIN[t.id][0]), h('small', t.framework[0]), icon('chevron-right', 15)), h('div.frame', h('ol', t.framework[1].map(x => h('li', x))), h('div', h('b', 'Say it like this'), t.phrases.slice(0, 3).map(x => h('p.say', x)))))))))
}
