// Loads every main view headless and fails on console errors. Run with the dev server on 8742.
const { chromium } = require('playwright-core')
const out = process.argv[2] || '.'
;(async () => {
  const b = await chromium.launch({executablePath: require('./paths.cjs').chromium}), p = await b.newPage({ viewport: { width: 1440, height: 900 } }); await require('./paths.cjs').returning(p)
  const errors = []
  p.on('pageerror', e => errors.push('pageerror: ' + e.message))
  p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  await p.goto('http://127.0.0.1:8742/'); await p.waitForTimeout(800)
  await p.screenshot({ path: out + '/home.png' })
  for (const v of ['library', 'settings', 'history']) { await p.click(`[data-go=${v}]`); await p.waitForTimeout(300) }
  await p.click('[data-go=new]'); await p.click('[data-value=technical]'); await p.click('[data-track=learning]'); await p.waitForTimeout(500); await p.screenshot({ path: out + '/setup.png' })
  await p.click('[data-enter]'); await p.waitForTimeout(2500)
  await p.screenshot({ path: out + '/room.png' })
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS')
  await b.close()
})()
