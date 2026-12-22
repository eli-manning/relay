// Plays the face preview and measures how much the mouth region changes. Needs the dev server on 8742.
const { chromium } = require('playwright-core')
const exe = require('./paths.cjs').chromium
;(async () => {
  const b = await chromium.launch({ executablePath: exe, args: ['--autoplay-policy=no-user-gesture-required'] })
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); await require('./paths.cjs').returning(p)
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()))
  await p.goto('http://127.0.0.1:8742/'); await p.waitForTimeout(500)
  await p.click('[data-go=new]'); await p.click('[data-value=technical]'); await p.click('[data-track=learning]'); await p.click('[data-enter]'); await p.waitForTimeout(2500)
  await p.evaluate(() => window.__relayFace.demo()); await p.waitForTimeout(600)
  const faceInfo = await p.evaluate(async () => {
    const face = window.__relayFace
    const c = document.querySelector('#stage .facecanvas')
    const t = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }), g = c.style.display !== 'none' ? t.getContext('2d', { willReadFrequently: true }) : null
    if (!g) return { mode: '3d', person: face?.person, hasRig: !!face?.rig, state: document.querySelector('#linkState')?.textContent }
    const out = []
    const grab = () => (g.drawImage(c, 0, 0), g).getImageData(c.width * .35, c.height * .55, c.width * .3, c.height * .15).data
    let prev = grab()
    for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 120)); const cur = grab(); let d = 0; for (let k = 0; k < cur.length; k += 4) d += Math.abs(cur[k] - prev[k]); out.push(Math.round(d / (cur.length / 4))); prev = cur }
    return { mode: '2d', person: face?.person, hasRig: !!face?.rig, diffs: out }
  })
  console.log(faceInfo.mode === '2d' ? 'mouth change per 120ms: ' + faceInfo.diffs.join(' ') : `3d head active: ${faceInfo.person} rig=${faceInfo.hasRig}`)
  console.log('state:', await p.textContent('#linkState'))
  await p.screenshot({ path: process.argv[2] + '/face.png', clip: { x: 200, y: 60, width: 500, height: 640 } })
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS')
  await b.close()
})()
