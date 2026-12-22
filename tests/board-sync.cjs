// The Mac room and an iPad page share one board; the interviewer's draw.txt lands on both.
const { chromium } = require('playwright-core'), fs = require('fs'), os = require('os')
const exe = require('./paths.cjs').chromium
const PAD = +(process.env.RELAY_PAD_PORT || 47811)
;(async () => {
  const token = fs.readFileSync(require('path').join(process.env.RELAY_DATA || require('./paths.cjs').support, 'pad-token'), 'utf8').trim()
  const b = await chromium.launch({ executablePath: exe })
  const mac = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors = []
  for (const p of [mac]) p.on('pageerror', e => errors.push(e.message))
  await mac.goto('http://127.0.0.1:8742/'); await mac.waitForTimeout(400)
  await mac.click('[data-go=new]'); await mac.click('[data-value=technical]'); await mac.click('[data-track=system]'); await mac.click('[data-enter]'); await mac.waitForTimeout(1500)
  const info = await mac.evaluate(() => fetch('/api/pad-info').then(r => r.json()))
  if (!info.urls.length) throw Error('no pad urls')
  const ipad = await b.newPage({ viewport: { width: 1180, height: 820 }, hasTouch: true }); ipad.on('pageerror', e => errors.push('ipad: ' + e.message))
  const denied = await ipad.goto(`http://127.0.0.1:${PAD}/pad.html`); if (denied.status() !== 401) throw Error('pad without token should be refused, got ' + denied.status())
  await ipad.goto(`http://127.0.0.1:${PAD}/pad.html?k=${token}`); await ipad.waitForTimeout(1200)
  // draw a stroke on the iPad
  const box = await ipad.locator('canvas.board').boundingBox()
  await ipad.mouse.move(box.x + 200, box.y + 200); await ipad.mouse.down(); for (let i = 0; i < 12; i++) await ipad.mouse.move(box.x + 200 + i * 25, box.y + 200 + Math.sin(i) * 30); await ipad.mouse.up()
  await mac.waitForTimeout(600)
  const macItems = await mac.evaluate(() => document.querySelector('canvas.board') && window.__relayBoard?.page.items.length)
  // interviewer draws through draw.txt
  const dir = fs.mkdtempSync(os.tmpdir() + '/relay-'); fs.writeFileSync(dir + '/draw.txt', '')
  await mac.evaluate(d => fetch('/api/folder', { method: 'POST', body: d }), dir)
  fs.appendFileSync(dir + '/draw.txt', 'box api "API" at 300,200\ndb store "Postgres" at 800,200\narrow api -> store "writes"\nnote "What about caching?" at 300,500\n')
  await mac.waitForTimeout(1800)
  const after = await mac.evaluate(() => window.__relayBoard.page.items.map(i => i.kind + ':' + (i.text || '') + ':' + i.author))
  const padAfter = await ipad.evaluate(() => window.__padBoard.page.items.length)
  await mac.screenshot({ path: process.argv[2] + '/board-mac.png' }); await ipad.screenshot({ path: process.argv[2] + '/board-ipad.png' })
  console.log('mac items after iPad stroke:', macItems)
  console.log('mac items after draw.txt:', after.join(' | '))
  console.log('ipad items:', padAfter)
  const ok = macItems >= 1 && after.filter(x => x.endsWith(':them')).length === 4 && padAfter === after.length
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS'); console.log(ok ? 'BOARD SYNC PASS' : 'BOARD SYNC FAIL')
  await b.close(); process.exit(ok ? 0 : 1)
})()
