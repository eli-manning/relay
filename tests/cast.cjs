const { chromium } = require('playwright-core'), exe = require('./paths.cjs').chromium
const assert = require('node:assert/strict')
// Without a graphics card everyone is a still picture instead.
const soft = process.platform !== 'darwin' || !!process.env.SOFT_GL
;(async () => {
  const browser = await chromium.launch({ executablePath: exe, args: [...require('./paths.cjs').gl] })
  try {
    const p = await browser.newPage({ viewport: { width: 1370, height: 890 } }); await require('./paths.cjs').returning(p)
    p.setDefaultTimeout(20000)
    const errors = []
    p.on('pageerror', (e) => {
      console.log(e)
      errors.push(e)
    })
    p.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 200))
    })
    await p.goto('http://127.0.0.1:8742/')
    await p.click('[data-go=new]')
    await p.click('[data-track=behavioral]')
    assert.equal(await p.locator('.person').count(), 5)
    for (const id of ['owen', 'ada', 'taro', 'alex', 'lena', 'owen']) {
      await p.click('.person[aria-label="' + id[0].toUpperCase() + id.slice(1) + '"]')
      await p.waitForSelector(soft ? '.failed[data-person=' + id + ']' : 'canvas[data-person=' + id + ']')
      console.log(id, await p.locator('#castVoice').textContent())
      await p.waitForTimeout(600)
      if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/setup-' + id + '.png' })
    }
    const pick = async (id, name) => {
      await p.click('#' + id + ' button')
      await p.getByRole('option', { name, exact: false }).first().click()
    }
    await pick('castVoice', 'Cove')
    await p.click('[data-provider=claude]')
    assert.equal(await p.locator('#castVoice').textContent(), 'Mellow')
    await p.click('[data-provider=gemini]')
    assert.equal(await p.locator('#castVoice').textContent(), 'Arlo')
    await p.click('[data-provider=chat]')
    assert.equal(await p.locator('#castVoice').textContent(), 'Cove')
    await p.click('[data-enter]')
    await p.waitForSelector(soft ? '#stage.failed[data-person=owen]' : '#stage canvas[data-person=owen]')
    assert.match(await p.locator('#looknote').textContent(), /Cove/)
    assert.equal(errors.length, 0)
    console.log('Cast test passed')
  } finally {
    await browser.close()
  }
})()
