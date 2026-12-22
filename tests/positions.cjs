// A position with two rounds: practicing round 2 must tell the interviewer what round 1 already asked.
const { chromium } = require('playwright-core'), os = require('os')
const exe = require('./paths.cjs').chromium
;(async () => {
  const b = await chromium.launch({ executablePath: exe }), p = await b.newPage({ viewport: { width: 1440, height: 1000 } }), errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.goto('http://127.0.0.1:8742/')
  await p.evaluate(() => {
    localStorage.clear()
    const data = { profile: { target: 'Acme' }, positions: [{ id: 'pos1', company: 'Acme', role: 'SWE', job: 'Graphs at scale', rounds: [{ id: 'r1', track: 'coding', title: 'Tech screen', minutes: 45, focus: '', sessions: ['s1'] }, { id: 'r2', track: 'system', title: 'Onsite design', minutes: 45, focus: 'ingestion pipelines', sessions: [] }] }],
      sessions: [{ id: 's1', track: 'coding', title: 'Acme: Tech screen', date: Date.now() - 864e5, seconds: 1800, positionId: 'pos1', roundId: 'r1', overall: 2.5 }] }
    localStorage.setItem('relay:data', JSON.stringify(data))
    localStorage.setItem('relay:session:s1', JSON.stringify({ id: 's1', track: 'coding', setup: { problem: { title: 'Meeting rooms' } }, transcript: [{ who: 'them', text: 'How would you find the fewest rooms needed for these meetings?', t0: 1, t1: 4 }], feedback: { scores: {}, fixes: ['State complexity earlier'] } }))
  })
  await p.reload(); await p.waitForTimeout(400)
  await p.click('[data-go=positions]'); await p.waitForTimeout(300)
  const page = await p.textContent('#view')
  await p.click('.jobopen'); await p.waitForTimeout(200)
  await p.click('[data-next]'); await p.waitForTimeout(400)
  await p.click('[data-enter]'); await p.waitForTimeout(1500)
  await p.screenshot({ path: require('path').join(os.tmpdir(), 'relay-pos.png') }); await p.click('#connect summary'); await p.click('button:text-is("View")', { timeout: 5000 }); const brief = await p.textContent('pre.brief')
  const ok = /Acme[\s\S]{0,80}SWE/.test(page) && brief.includes('round 2 of 2') && brief.includes('ingestion pipelines') && brief.includes('fewest rooms') && brief.includes('State complexity earlier') && brief.includes('Meeting rooms')
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS'); console.log(ok ? 'POSITIONS PASS' : 'POSITIONS FAIL ' + JSON.stringify({ page: /Acme\s*SWE/.test(page), r2: brief.includes('round 2 of 2'), ing: brief.includes('ingestion pipelines'), rooms: brief.includes('fewest rooms'), fix: brief.includes('State complexity earlier'), mr: brief.includes('Meeting rooms') }) + '\n' + page.slice(0, 300))
  await b.close(); process.exit(ok ? 0 : 1)
})()
