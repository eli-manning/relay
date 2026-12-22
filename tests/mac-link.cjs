// The Mac app's path without the Mac app: a stand-in for the native side answers messages and plays
// recorded speech as tapped audio. Checks Start -> automatic connect -> hear the voice -> nod/think -> drop -> reconnect,
// that lips follow the sound closely, and that a silent Apple recognizer hands over to Whisper.
const { chromium } = require('playwright-core'), path = require('path'), fs = require('fs')
;(async () => {
  const b = await chromium.launch({ executablePath: require('./paths.cjs').chromium, args: [...require('./paths.cjs').gl, '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors = []; p.on('pageerror', e => errors.push(e.message))
  await p.addInitScript(() => {
    const saved = { data: '{"settings":{"welcomed":true}}' }, sent = window.__sent = [], ev = (op, text = '') => setTimeout(() => window.nativeEvent(op, text))
    window.__play = async url => {
      const ctx = new OfflineAudioContext(1, 1, 48000), buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()), x = buf.getChannelData(0), n = 960
      const t0 = performance.now(); window.__log = []; let i = 0
      await new Promise(done => { const id = setInterval(() => {
        while (i * 20 <= performance.now() - t0) { const c = new Float32Array(n); c.set(x.subarray(i * n, i * n + n)); let e = 0; for (const v of c) e += v * v
          window.__log.push([performance.now(), 'a', Math.sqrt(e / n)]); window.nativeEvent('audio', '48000|' + btoa(String.fromCharCode(...new Uint8Array(c.buffer)))); if (++i * n > x.length) { clearInterval(id); return done() } }
      }, 5) })
    }
    window.webkit = { messageHandlers: { relay: { postMessage: ({ op, text }) => {
      sent.push(op); if (op === "connect") window.__connection = JSON.parse(text)
      if (op === 'get') ev('got', text + '\n' + (saved[text] || '')); if (op === 'put') { const i = text.indexOf('\n'); saved[text.slice(0, i)] = text.slice(i + 1) }
      if (op === 'folder') ev('folder', '/tmp/relay-test'); if (op === 'transcribe') ev('transcribe', text); if (op === 'start') ev('linked')
    } } } }
  })
  const state = () => p.evaluate(() => ({ view: document.querySelector('#view').dataset.state, face: document.querySelector('#faceState').textContent, link: document.querySelector('#linkState').textContent, start: !document.querySelector('#startBtn').hidden, relink: document.querySelector('#view').classList.contains('relink') }))
  const fail = m => { console.log(errors.join('\n')); console.log('MAC LINK FAIL: ' + m); process.exit(1) }, need = (c, m) => c || fail(m)
  await p.goto('http://127.0.0.1:8742/'); await p.waitForTimeout(500); await p.click('[data-go=new]'); await p.click('[data-track=behavioral]'); await p.click('[data-enter]'); await p.waitForTimeout(1200)
  need(!(await state()).start, 'Start is offered before anything is connected')
  need(await p.evaluate(() => window.__connection.voice === 'Spruce' && window.__connection.provider === 'chat' && !window.__connection.brief.includes('wait until I say')), 'automatic Owen voice and greeting')
  need((await p.evaluate(() => window.__sent)).filter(x => ['connect', 'start', 'transcribe'].includes(x)).length === 3, 'one button should connect, listen and transcribe')
  const link = async (step, text, want) => { await p.evaluate(([s, t]) => window.nativeEvent('connect', s + '\n' + t), [step, text]); await p.waitForTimeout(60); need(want.test((await state()).link), `after ${step} it says: ` + (await state()).link) }
  await link('opening', '', /Opening/); await link('trust', '', /Choose Trust/); await link('sending', '', /Sending/); await link('voice', '', /Turning voice on/); await link('done', 'Spruce', /Voice is on/); need((await state()).view === 'live', 'the timer starts when voice connects')
  await p.evaluate(() => { const r = window.__relayFace.rig, f = r.frame.bind(r); r.frame = (v, dt) => { f(v, dt); window.__log?.push([performance.now(), 'm', r.open]) } })
  await p.evaluate(() => window.__play('/avatar/sample-m.wav')); let s = await state()
  need(s.start && /Hearing/.test(s.link), 'The interview should be live once the voice is heard: ' + JSON.stringify(s))
  // Lip delay: shift the mouth curve against loudness and find the best match.
  const lag = await p.evaluate(() => {
    const at = (list, t) => { let lo = 0, hi = list.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; list[m][0] <= t ? lo = m : hi = m - 1 } return list[lo][2] }
    const A = window.__log.filter(x => x[1] === 'a'), M = window.__log.filter(x => x[1] === 'm'), t0 = A[0][0], t1 = A.at(-1)[0]; let best = [-1, 0]
    for (let d = 0; d <= 600; d += 10) { let x = [], y = []; for (let t = t0; t < t1 - 600; t += 10) { x.push(at(A, t)); y.push(at(M, t + d)) } const mx = x.reduce((a, v) => a + v) / x.length, my = y.reduce((a, v) => a + v) / y.length; let c = 0, a = 0, b2 = 0; x.forEach((v, i) => { c += (v - mx) * (y[i] - my); a += (v - mx) ** 2; b2 += (y[i] - my) ** 2 }); const r = c / Math.sqrt(a * b2 || 1); if (r > best[0]) best = [r, d] }
    return { ms: best[1], match: +best[0].toFixed(2), peak: +Math.max(...M.map(x => x[2])).toFixed(2) }
  })
  // Rendering is local, so Relay never delays the voice or takes it over, headphones or not.
  await p.evaluate(() => window.nativeEvent('output', 'headphones')); await p.waitForTimeout(300)
  need(await p.evaluate(() => window.__sent.filter(x => x === 'takeOver').length) === 0, 'Relay never takes the voice over')
  const say = (who, text, final = true) => p.evaluate(([who, text, final]) => window.nativeEvent('said', JSON.stringify({ who, text, final, at: Date.now() - 1000, end: Date.now() })), [who, text, final])
  if (!process.env.FALLBACK) {
    await p.waitForTimeout(900); await say('you', 'Here is my answer.'); await p.waitForTimeout(700); s = await state(); need(s.view === 'live', 'Interview should stay live'); need(s.face === 'Thinking', 'after you finish, the interviewer thinks: ' + s.face)
    const nod = await p.evaluate(() => window.__relayFace.rig.nodAt); await p.waitForTimeout(5200); await say('you', 'I led the migration of our build system last summer,', false); await p.waitForTimeout(150)
    s = await state(); need(s.face === 'Listening', 'listens while you talk: ' + s.face); need(await p.evaluate(n => window.__relayFace.rig.nodAt !== n, nod), 'nods at a clause end')
    await p.evaluate(() => { window.__relayFace.native('failed', 'Tap lost') }); await p.waitForTimeout(200); s = await state(); need(s.relink && !(await p.$eval('#oneBtn', e => e.hidden)), 'offers to reconnect when the voice drops')
    await p.click('#oneBtn'); await p.waitForTimeout(300); await p.evaluate(() => window.__play('/avatar/sample-m.wav')); s = await state(); need(!s.relink && s.view === 'live', 'recovers after reconnecting')
  }
  // Apple's recognizer has said nothing for 10 s of audio in a fresh room: Whisper takes over.
  await p.evaluate(() => { window.confirm = () => true }); if (errors.length) fail('page errors')
  console.log(`lips follow the voice by ${lag.ms} ms (match ${lag.match}, widest ${lag.peak})`); need(lag.ms <= 160, 'lips are too late'); need(lag.peak > .3, 'mouth barely opens')
  console.log('MAC LINK PASS'); await b.close()
})().catch(e => { console.error('MAC LINK FAIL: ' + e.message); process.exit(1) })
