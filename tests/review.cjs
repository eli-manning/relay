// Runs a short scripted session in the browser build, ends it, pastes graded feedback and checks the review.
const { chromium } = require('playwright-core'), os = require('os')
const exe = require('./paths.cjs').chromium
;(async () => {
  const b = await chromium.launch({ executablePath: exe }), p = await b.newPage({ viewport: { width: 1440, height: 1000 } }), errors = []; await require('./paths.cjs').returning(p)
  p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept())
  await p.goto('http://127.0.0.1:8742/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(400)
  await p.click('[data-go=new]'); await p.click('[data-value=technical]'); await p.click('[data-track=coding]'); await p.click('[data-enter]'); await p.waitForTimeout(1500)
  await p.click('text=Start without linking'); await p.click('#startBtn'); await p.waitForTimeout(300)
  // Simulate the native transcript events.
  const t0 = Date.now()
  await p.evaluate(t0 => {
    const say = (who, text, a, e) => window.nativeEvent('said', JSON.stringify({ who, text, final: true, at: t0 + a * 1000, end: t0 + e * 1000 }))
    say('them', 'Given a list of device IDs, return the longest stretch with no repeats.', 0, 5)
    say('you', 'So if I understand, um, we want the longest contiguous window with unique IDs?', 6, 11)
    say('you', 'Can I assume the list can be empty? Like, what about duplicates at the start?', 12, 17)
    say('them', 'Yes, it can be empty.', 18, 19)
    say('you', 'My approach is a sliding window with a hash map, which is O(n) time.', 20, 26)
  }, t0)
  await p.evaluate(() => { const ed = document.querySelector('.cm-content'); ed.focus() })
  await p.keyboard.type('def solve(ids):\n    return 0\n')
  await p.click('#runBtn'); await p.waitForFunction(() => !/Running/.test(document.querySelector('#out').textContent), null, { timeout: 30000 })
  const checks = await p.$$eval('#checklist li.done', l => l.map(x => x.textContent))
  await p.click('#startBtn'); await p.waitForTimeout(800)   // End & review (confirm auto-accepted)
  await p.click('text=Paste feedback')
  const fb = { overall: 3, verdict: 'Leaning hire', summary: 'Clear and structured.', scores: { problem: { score: 3, evidence: 'sliding window', improve: 'state invariants' }, code: { score: 2, evidence: 'stub only', improve: 'finish code' }, verify: { score: 2, evidence: 'no tests', improve: 'trace example' }, comms: { score: 4, evidence: 'restated', improve: 'fewer ums' } }, strengths: ['Restated well'], fixes: ['Finish the code'], moments: [{ at: '00:20', note: 'good plan' }], betterAnswer: 'Track last index of each id.', drills: ['Two sliding-window problems'] }
  await p.fill('dialog textarea', 'Here you go:\n```json\n' + JSON.stringify(fb) + '\n```')
  await p.click('dialog >> text=Save'); await p.waitForTimeout(500)
  let text = await p.textContent('#view'); for (const t of ['Delivery', 'Transcript']) { await p.click(`[data-value=${t}]`); text += await p.textContent('#view') }
  await p.screenshot({ path: process.argv[2] + '/review.png', fullPage: true })
  const ok = checks.length >= 3 && text.includes('Leaning hire') && text.includes('Finish the code') && /fillers|filler/.test(text) && text.includes('sliding window')
  console.log('checks ticked:', checks.join(', '))
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS'); console.log(ok ? 'REVIEW PASS' : 'REVIEW FAIL')
  await b.close(); process.exit(ok ? 0 : 1)
})()
