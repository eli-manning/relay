// On-device transcription (Windows / Linux / browser path): a fake microphone plays tests/speech.wav,
// the room's Transcribe button runs Whisper locally, and the words must show up as captions.
const { chromium } = require('playwright-core'), os = require('os'), path = require('path')
const exe = require('./paths.cjs').chromium
const base = process.env.RELAY_URL || 'http://127.0.0.1:8742'
;(async () => {
  const b = await chromium.launch({ executablePath: exe, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + path.join(__dirname, 'speech.wav')] })
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['microphone'] }), p = await ctx.newPage(), errors = []; await require('./paths.cjs').returning(p)
  p.on('pageerror', e => errors.push(e.message)); if (process.env.DEBUG) { p.on('console', m => console.log('console:', m.text().slice(0, 300))); p.on('worker', w => w.on('console', m => console.log('worker:', m.text().slice(0, 300)))) }; p.on('dialog', d => d.accept())
  const fetched = new Set(); p.on('request', r => { const u = new URL(r.url()); if (/^\/(ort|models)\//.test(u.pathname)) fetched.add(u.pathname) })
  await p.goto(base + '/'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(400)
  await p.click('[data-go=new]'); await p.click('[data-value=technical]'); await p.click('[data-track=coding]'); await p.click('[data-enter]'); await p.waitForTimeout(1200)
  await p.click('text=Start without linking')
  const t = Date.now()
  if (process.env.DEBUG) await p.evaluate(() => { globalThis.RELAY_DEBUG = 1 })
  if (process.env.DEVICE) await p.evaluate(d => { globalThis.RELAY_ASR_DEVICE = d }, process.env.DEVICE)
  // "Begin" is not in the clip, so start manually and wait for transcript lines.
  await p.click('#startBtn'); await p.click('#transBtn')
  let lines = []
  for (let i = 0; i < (+process.env.WAIT || 240) && !(lines.some(l => /clarifying/i.test(l)) && lines.some(l => /longest window|repeated/i.test(l))); i++) {
    await p.waitForTimeout(1000)
    lines.push(...await p.evaluate(() => [...document.querySelectorAll('#captions *')].map(e => e.textContent).filter(Boolean)))
  }
  const btn = await p.textContent('#transBtn')
  console.log('button:', btn, '| seconds:', Math.round((Date.now() - t) / 1000))
  console.log('captions:', [...new Set(lines)].slice(-4).join(' / '))
  console.log('fetched:', [...fetched].join(' '))
  const checks = await p.$$eval('#checklist li.done', l => l.map(x => x.textContent))
  console.log('checks:', checks.join(', '))
  const ok = lines.some(l => /longest window|repeated/i.test(l)) && lines.some(l => /clarifying/i.test(l))
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS'); console.log(ok ? 'TRANSCRIBE PASS' : 'TRANSCRIBE FAIL')
  await b.close(); process.exit(ok ? 0 : 1)
})()
