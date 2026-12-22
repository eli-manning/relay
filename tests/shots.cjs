// Screenshots every screen with realistic data. Usage: node tests/shots.cjs <out dir> [WxH] (dev server on 8742).
const { chromium } = require('playwright-core')
const out = process.argv[2] || '.', [W, H] = (process.argv[3] || '1440x900').split('x').map(Number)
const now = Date.now(), D = 864e5
const sessions = [['learning', 'Learning interview', 2.8, 1], ['behavioral', 'Behavioral', 3.1, 2], ['decomp', 'Decomposition', 2.4, 4], ['coding', 'Coding', 3.4, 6], ['learning', 'Learning interview', 2.2, 9]].map(([track, title, overall, ago], i) => ({ id: 'demo' + i, track, title, overall, date: now - ago * D, seconds: 1500 + i * 300, person: 'elena', wpm: 140 + i * 6, fillers: 3 + i * .6, scores: { [i % 2 ? 'x' : 'y']: overall } }))
const data = {
  profile: { name: 'Sam', target: 'Palantir', targetDate: '2027-01-04', role: 'Software engineer, new grad' },
  sessions,
  positions: [
    { id: 'p1', company: 'Palantir', role: 'Software engineer, new grad', stage: 'onsite', location: 'Denver', nextDate: '2027-01-04', appliedAt: '2026-11-20', created: now, notes: 'HackerRank CodePair, two 60 minute rounds.', rounds: [{ id: 'r1', track: 'learning', title: 'Onsite: Learning', minutes: 60, focus: '', sessions: ['demo0'] }, { id: 'r2', track: 'decomp', title: 'Onsite: Decomposition', minutes: 60, focus: '', sessions: [] }], history: [{ at: now, stage: 'onsite' }] },
    { id: 'p2', company: 'Stripe', role: 'New grad SWE', stage: 'applied', location: 'Seattle', appliedAt: '2026-12-10', created: now - D, rounds: [], history: [] },
    { id: 'p3', company: 'Anduril', role: 'Software engineer', stage: 'technical screen', location: 'Costa Mesa', comp: '$150k', appliedAt: '2026-12-01', nextDate: '2027-01-12', created: now - 2 * D, rounds: [{ id: 'r3', track: 'coding', title: 'Technical screen', minutes: 45, focus: '', sessions: [] }], history: [] },
  ], stories: [], progress: {}, asks: [], settings: { provider: 'gemini', person: process.env.PERSON || 'elena', faceDefaultV2: true, coach: true, captions: true, sounds: false, lastTrack: 'learning' },
}
const rec = { id: 'demo0', track: 'learning', title: 'Learning interview', created: now - D, seconds: 1500, setup: { track: 'learning', person: 'elena', minutes: 30, coach: true, level: 'medium' }, checks: {}, nudges: [{ at: 300, text: 'Restate the rule in your own words.', kind: 'check' }], hints: 1, runs: 3, events: [], codeTimeline: [{ at: 600, code: 'def solve(xs):\n    return sorted(xs)' }], doc: '', transcript: [{ who: 'them', text: 'Here is a small language I made up. What questions do you have?', t0: 10, t1: 16 }, { who: 'you', text: 'Um, so let me restate the first rule to make sure I have it. Is order important?', t0: 18, t1: 26 }],
  feedback: { overall: 2.8, verdict: 'Leaning yes with clearer structure', summary: 'You asked good questions and recovered well after the rule change. Narrate the plan before typing.', scores: {}, strengths: ['Restated rules clearly', 'Caught an edge case unprompted'], fixes: ['Say your plan before typing', 'Test the changed rule first'], drills: ['Explain a new rule in 30 seconds'], moments: [{ at: '12:40', note: 'Started typing before confirming the rule.' }] } }
;(async () => {
  const b = await chromium.launch({ executablePath: require('./paths.cjs').chromium, args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=metal', '--enable-gpu'] }), p = await b.newPage({ viewport: { width: W, height: H } })
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()))
  await p.addInitScript(([d, r]) => { localStorage.setItem('relay:data', JSON.stringify(d)); localStorage.setItem('relay:session:demo0', JSON.stringify(r)) }, [data, rec])
  await p.goto('http://127.0.0.1:8742/'); await p.waitForTimeout(700)
  const only = process.env.ONLY?.split(',')
  const shot = async n => { if (!only || only.includes(n)) await p.screenshot({ path: `${out}/${n}.png` }) }
  await shot('home')
  for (const v of ['positions', 'history', 'library', 'settings']) { await p.click(`[data-go=${v}]`); await p.waitForTimeout(350); await shot(v) }
  await p.click('[data-go=history]'); await p.click('.group .listrow'); await p.waitForTimeout(400); await shot('review')
  await p.click('[data-go=new]'); await p.waitForTimeout(500); await p.click('[data-value=technical]'); await shot('practice'); await p.click(`[data-track=${process.env.TRACK || 'learning'}]`); await p.waitForTimeout(600); await shot('setup')
  await p.click('[data-enter]'); await p.waitForTimeout(+process.env.WAIT || 3000); await shot('lobby')
  if (!only || only.includes('live')) {
    await p.click('text=Start without linking'); await p.click('#startBtn')
    await p.evaluate(() => { const t = Date.now(), say = (who, text, a, final = true) => window.nativeEvent('said', JSON.stringify({ who, text, final, at: t + a * 1000, end: t + a * 1000 + 3000 })); say('them', 'Here is a small language I made up. A program is a list of moves on a number line. What questions do you have?', 0); say('you', 'So if I understand, the order of the moves matters? Can I assume the list can be empty?', 5); say('them', 'Yes to both. Try a tiny example first.', 9); window.__relayFace.demo() }); await p.waitForTimeout(1000); await p.screenshot({ path: `${out}/live.png` })
  }
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS'); await b.close()
})().catch(e => { console.error(e.message); process.exit(1) })
