// Runs the Windows/Linux desktop app (Electron) end to end on whatever OS this is, with throwaway data.
// - storage goes through the desktop host into RELAY_DATA
// - "Open ChatGPT" opens Relay's voice window (a local page playing an interviewer clip here)
// - Link audio captures that window's sound; the face hears speech
// - Transcribe runs Whisper locally on the mic (a fake device playing a clip) and on the interviewer
// - session folder: files written, reply.txt verified, snippet and draw.txt arrive
// - Settings → Connect your AI → "Connect Codex" writes CODEX_HOME/config.toml
const { _electron: electron } = require('playwright-core'), os = require('os'), path = require('path'), fs = require('fs')
const root = path.join(__dirname, '..')
;(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-desktop-'))
  const env = { ...process.env, RELAY_DATA: path.join(tmp, 'data'), RELAY_SESSIONS: path.join(tmp, 'sessions'), CODEX_HOME: path.join(tmp, 'codex'), RELAY_PAD_PORT: '47813', RELAY_HIDDEN: '1', RELAY_TEST_MIC: path.join(__dirname, 'speech.wav'),
    RELAY_VOICE_URL: 'data:text/html,<title>voice</title><audio src="{base}/test-voice.wav" autoplay onended="setTimeout(()=>this.play(),9000)"></audio>' }
  fs.copyFileSync(path.join(__dirname, 'interviewer.wav'), path.join(root, 'web', 'test-voice.wav'))
  // Reuse an already downloaded speech model instead of fetching it again.
  const models = process.env.RELAY_MODELS || path.join(require('./paths.cjs').support, 'models')
  fs.mkdirSync(env.CODEX_HOME, { recursive: true })   // so ChatGPT counts as installed
  fs.mkdirSync(env.RELAY_DATA, { recursive: true }); if (fs.existsSync(models)) fs.symlinkSync(models, path.join(env.RELAY_DATA, 'models'), 'junction')
  const app = await electron.launch({ args: [root, ...(process.platform === 'linux' && process.env.CI ? ['--no-sandbox'] : [])], env, timeout: process.env.CI ? 120000 : 30000 })
  const result = {}, errors = []
  try {
    const p = await app.firstWindow()
    p.on('pageerror', e => process.env.CI && /creating WebGL context/.test(e.message) || errors.push(e.message))   // build machines have no graphics card
    p.on('dialog', d => d.accept())
    if (process.env.DEBUG) p.on('console', m => console.log('console:', m.text().slice(0, 600)))
    await p.waitForSelector('[data-go=new]', { timeout: 20000 })
    await p.waitForTimeout(500); result.welcome = await p.locator('dialog.welcome').count(); await p.keyboard.press('Escape'); await p.waitForTimeout(300)
    result.host = await p.evaluate(() => !!window.relayHost)
    if (process.env.DEBUG) await p.evaluate(() => { const ce = console.error; console.error = (...a) => ce(...a.map(x => x?.stack || x)) })
    await p.click('[data-go=new]'); await p.click('[data-value=technical]'); await p.click('[data-track=system]'); await p.click('[data-enter]'); await p.waitForTimeout(1500)
    // Voice window + link
    await p.click('#connect details summary')
    await p.click('#openProv'); await p.waitForTimeout(1500)
    result.windows = app.windows().length
    await p.click('#linkBtn')
    await p.waitForFunction(() => /Hearing the interviewer/.test(document.querySelector('#linkState').textContent), null, { timeout: 25000 })
    result.linked = await p.textContent('#linkState')
    // Session folder
    await p.click('#filesBtn'); await p.waitForTimeout(1200)
    const dir = fs.readdirSync(env.RELAY_SESSIONS).filter(d => !d.startsWith('.')).map(d => path.join(env.RELAY_SESSIONS, d))[0]
    const check = fs.readFileSync(path.join(dir, 'check.txt'), 'utf8')
    fs.writeFileSync(path.join(dir, 'reply.txt'), check)
    fs.writeFileSync(path.join(dir, 'snippet.txt'), 'class TokenBucket: pass')
    fs.appendFileSync(path.join(dir, 'draw.txt'), 'box lb "Load balancer" at 200,200\n')
    await p.waitForSelector('dialog >> text=TokenBucket', { timeout: 8000 }); result.snippet = 'shown'
    await p.click('dialog >> text=Close')
    // Transcribe both sides
    await p.evaluate(d => { globalThis.RELAY_DEBUG = d }, !!process.env.DEBUG)
    await p.click('#startBtn'); await p.click('#transBtn')
    let caps = ''
    for (let i = 0; i < 150 && !(/public API|take a minute/i.test(caps) && /clarifying/i.test(caps)); i++) { await p.waitForTimeout(1000); caps = await p.evaluate(() => (window.__relayCaps ||= new Set(), [...document.querySelectorAll('#captions *')].forEach(e => e.textContent && window.__relayCaps.add(e.textContent)), [...window.__relayCaps].join(' | '))) }
    result.captions = caps
    await p.waitForFunction(() => /can read and write/.test(document.querySelector('#filesState').textContent), null, { timeout: 8000 })
    await p.click('[data-tab=board]').catch(() => { }); await p.waitForTimeout(2500)
    result.files = fs.readdirSync(dir).sort().join(' ')
    result.boardItems = await p.evaluate(() => window.__relayBoard?.state.pages.reduce((n, pg) => n + pg.items.length, 0))
    result.transcriptFile = fs.existsSync(path.join(dir, 'transcript.md')) && fs.readFileSync(path.join(dir, 'transcript.md'), 'utf8').slice(0, 160)
    // End and check storage went through the host, and that the review of it opens
    await p.click('#startBtn'); await p.waitForTimeout(1500); result.review = await p.evaluate(() => /interview is gone/i.test(document.querySelector('#view').textContent) ? 'GONE' : document.querySelector('#view').dataset.page)
    result.dataFiles = fs.readdirSync(env.RELAY_DATA).sort().join(' ')
    const saved = JSON.parse(fs.readFileSync(path.join(env.RELAY_DATA, 'data.json'), 'utf8'))
    result.sessions = saved.sessions.length
    // Connect your AI
    await p.click('[data-go=settings]'); await p.waitForTimeout(800)
    await p.waitForSelector('.aiapp'); result.cli = (await p.textContent('.connectrow pre')).slice(0, 200)
    await p.click('[data-ai=ChatGPT] button'); await p.waitForSelector('[data-ai=ChatGPT] .connected')
    result.codex = fs.readFileSync(path.join(env.CODEX_HOME, 'config.toml'), 'utf8')
    await p.screenshot({ path: path.join(tmp, 'settings.png') }).catch(() => { })   // only for looking at; a hidden window can't always be captured
  } catch (e) { result.error = e.message.split('\n')[0]; try { await app.windows()[0].screenshot({ path: path.join(tmp, 'fail.png') }); result.state = await app.windows()[0].evaluate(() => document.querySelector('#linkState')?.textContent + ' / ' + document.querySelector('#transBtn')?.textContent); result.voice = await Promise.all(app.windows().map(w => w.evaluate(() => { const a = document.querySelector('audio'); return a ? `audio paused=${a.paused} t=${a.currentTime} err=${a.error?.code}` : location.href.slice(0, 40) }))) } catch { } } finally { await app.close().catch(() => { }); fs.rmSync(path.join(root, 'web', 'test-voice.wav'), { force: true }) }
  for (const [k, v] of Object.entries(result)) console.log(k + ':', typeof v === 'string' ? v.replace(/\n/g, ' ⏎ ') : v)
  const ok = result.host && result.windows >= 2 && /Hearing/.test(result.linked || '') && /public API|take a minute/i.test(result.captions || '') && /clarifying/i.test(result.captions || '') &&
    /board\.png/.test(result.files || '') && /doc\.md/.test(result.files || '') && result.boardItems >= 1 && result.sessions === 1 && result.review === 'review' && result.welcome === 1 && /mcp_servers\.relay/.test(result.codex || '') && !result.error
  console.log(errors.length ? errors.join('\n') : 'NO ERRORS'); console.log(ok ? 'DESKTOP PASS' : 'DESKTOP FAIL')
  console.log('tmp', tmp)
  process.exit(ok ? 0 : 1)
})()
