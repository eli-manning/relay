// First run: the walkthrough and tour, the month calendar, the AI apps and the update button, with a stand-in for the native side.
const { chromium } = require('playwright-core')
;(async () => {
  const b = await chromium.launch({ executablePath: require('./paths.cjs').chromium }), bad = [], check = (n, ok) => { if (!ok) bad.push(n) }
  const open = async (data = '', size = { width: 1280, height: 800 }) => {
    const p = await (await b.newContext({ viewport: size })).newPage(); p.on('pageerror', e => bad.push('pageerror ' + e.message))
    await p.addInitScript(first => {
      const apps = [['claude', 'no'], ['claude-code', 'old'], ['codex', 'yes'], ['antigravity', 'no', 0], ['gemini', 'no', 0]].map(([id, connected, found = 1]) => ({ id, name: id, found, connected }))
      window.__sent = []; const say = (k, v) => setTimeout(() => window.nativeEvent(k, typeof v === 'string' ? v : JSON.stringify(v)), 15)
      if (first && !localStorage.data) localStorage.data = first
      window.__update = (state, version = '') => window.nativeEvent('update', JSON.stringify({ state, version, current: '1.3.0' }))
      window.relayHost = { platform: 'win32', onEvent() { }, postMessage: ({ op, text }) => { window.__sent.push(op + ' ' + text)
        if (op === 'get') say('got', text + '\n' + (localStorage[text] || '')); if (op === 'put') { const i = text.indexOf('\n'); localStorage[text.slice(0, i)] = text.slice(i + 1) }
        if (op === 'aiConnect') for (const a of apps) if (text.split(' ').includes(a.id)) a.connected = 'yes'
        if (op === 'aiStatus' || op === 'aiConnect') say('aiStatus', { apps, server: { command: '/x/relay', args: ['mcp'] }, shim: '/x/relay', platform: 'darwin' })
        if (op === 'updateStart') say('update', { state: 'idle', current: '1.3.0' }) } }
    }, data)
    await p.goto('http://127.0.0.1:8742/'); await p.waitForTimeout(700); return p
  }
  const saved = p => p.evaluate(() => JSON.parse(localStorage.data || '{}'))
  await Promise.all([
    (async () => {
      const p = await open(); check('new people are welcomed', await p.locator('dialog.welcome').count() === 1)
      await p.keyboard.type('Sam'); await p.keyboard.press('Enter'); await p.click('.welfoot [type=submit]'); await p.waitForSelector('[data-ai=Claude] button')
      await p.click('[data-ai=Claude] button'); await p.waitForSelector('[data-ai=Claude] .connected'); check('connects both Claude apps', (await p.evaluate(() => window.__sent)).includes('aiConnect claude claude-code'))
      await p.click('.welfoot [type=submit]'); await p.fill('.welmain input >> nth=0', 'Acme'); await p.fill('.welmain input >> nth=1', 'Financial analyst'); await p.click('.welfoot [type=submit]')
      await p.waitForSelector('.tourcard'); for (const page of ['new', 'positions', 'library', 'history', 'home']) { check('tour shows ' + page, await p.getAttribute('#view', 'data-page') === page); await p.keyboard.press('Enter'); await p.waitForTimeout(60) }
      check('the tour ends on Home', await p.locator('.tour').count() === 0 && await p.getAttribute('#view', 'data-page') === 'home'); await p.waitForTimeout(250)
      const d = await saved(p); check('answers are kept', d.profile.name === 'Sam' && d.positions[0]?.company === 'Acme' && d.positions[0].rounds.length > 1); await p.reload(); await p.waitForTimeout(600); check('only once', await p.locator('dialog.welcome').count() === 0)
    })(),
    (async () => { const p = await open(); await p.keyboard.press('Escape'); await p.waitForTimeout(300); check('can be skipped', await p.locator('dialog.welcome').count() === 0 && (await saved(p)).settings.welcomed) })(),
    (async () => { const p = await open(JSON.stringify({ positions: [{ id: 'a', company: 'A', role: 'B', stage: 'applied', rounds: [] }] })); check('people with jobs aren’t', await p.locator('dialog.welcome').count() === 0) })(),
    (async () => {
      const soon = new Date(); soon.setDate(soon.getDate() + 40); const iso = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`
      const p = await open(JSON.stringify({ settings: { welcomed: true }, positions: [{ id: 'a', company: 'Acme', role: 'B', stage: 'interviewing', nextDate: iso, rounds: [] }] }), { width: 1280, height: 700 })
      await p.click('[data-go=positions]'); await p.click('[data-value=calendar]'); await p.waitForTimeout(300)
      const title = () => p.innerText('.calnav h2'), month = (n, x = new Date()) => new Date(x.getFullYear(), x.getMonth() + n, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      const inBox = sel => p.evaluate(s => { const a = document.querySelector(s).getBoundingClientRect(), m = document.querySelector('.months').getBoundingClientRect(); return a.top >= m.top - 2 && a.bottom <= m.bottom + 2 }, sel)
      check('opens on this month', await title() === month(0)); check('today is in view', await inBox('.calday.now'))
      await p.click('[aria-label="Next month"]'); await p.waitForTimeout(800); check('next month', await title() === month(1))
      await p.locator('.months').hover(); await p.evaluate(() => { const m = document.querySelector('.months'); m.scrollTop = document.querySelector('[data-month="3"]').offsetTop }); await p.waitForTimeout(300); check('scrolling changes the month', await title() === month(3))
      await p.click('.calnav >> text=Today'); await p.waitForTimeout(900); check('Today goes back', await title() === month(0))
      check('the interview is on its day', await p.locator('[data-day="40"] .event.interview').count() === 1); check('every day once', await p.evaluate(() => { const d = [...document.querySelectorAll('[data-day]')].map(x => +x.dataset.day); return new Set(d).size === d.length && d.every((n, i) => !i || n === d[i - 1] + 1) }))
      // updates: quiet until ready, then one button; never over an interview
      check('no update button yet', !await p.isVisible('.updateready')); await p.evaluate(() => window.__update('ready', '1.4.0')); check('update button', /1\.4\.0/.test(await p.innerText('.updateready')))
      await p.click('.updateready'); check('asks to install', (await p.evaluate(() => window.__sent)).some(x => x.startsWith('updateInstall')))
      await p.click('[data-go=settings]'); check('settings says so too', /1\.4\.0 is ready/.test(await p.innerText('.updateline')))
    })(),
  ])
  console.log(bad.length ? 'WELCOME FAIL ' + bad.join('; ') : 'WELCOME PASS'); await b.close(); process.exit(bad.length ? 1 : 0)
})().catch(e => { console.log('WELCOME FAIL', e.message); process.exit(1) })
