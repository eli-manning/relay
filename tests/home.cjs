// Home and the globe, with interviews booked, only applications, and a brand new account.
const { chromium } = require('playwright-core')
const bad = [], check = (name, ok) => { if (!ok) bad.push(name) }
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const job = (id, company, stage, locations, extra = {}) => ({ id, company, role: 'Software engineer', stage, locations, location: locations[0], created: 1, appliedAt: iso(-6), rounds: [{ id: id + 'r1', track: 'screen', title: 'Recruiter call', minutes: 20, sessions: [] }, { id: id + 'r2', track: 'coding', title: 'Coding', minutes: 45, sessions: [] }], history: [], ...extra })
const many = [job('a', 'Acme', 'interviewing', ['Pittsburgh'], { nextDate: iso(3) }), job('b', 'Bolt', 'interviewing', ['San Francisco', 'New York', 'Remote'], { nextDate: iso(6) }), job('c', 'Crate', 'offer', ['Boston'], { nextDate: iso(9) }), ...['Dart', 'Ember', 'Flux', 'Grid'].map((n, i) => job('n' + i, n, 'applied', ['New York']))]
;(async () => {
  const b = await chromium.launch({ executablePath: require('./paths.cjs').chromium, args: [...require('./paths.cjs').gl] })
  const open = async (positions, size = { width: 1440, height: 900 }) => {
    const p = await (await b.newContext({ viewport: size })).newPage(); p.on('pageerror', e => bad.push('pageerror ' + e.message))
    await p.addInitScript(d => { if (!localStorage['relay:data']) localStorage['relay:data'] = JSON.stringify(d) }, { positions, sessions: [], profile: {}, settings: { sounds: false, welcomed: true } })
    await p.goto('http://127.0.0.1:8742/'); await p.waitForSelector('.globe.up', { timeout: 15000 }); return p
  }
  const h1 = p => p.innerText('.hometext h1'), state = p => p.evaluate(() => { const s = document.querySelector('.globe').state(); return { zoom: s.zoom, n: s.pins.length, cities: s.pins.map(x => x.city) } })
  await Promise.all([
    (async () => {
      const p = await open(many); await p.waitForTimeout(2000)
      check('opens on the soonest interview', /Acme\s+is in 3 days/.test(await h1(p)))
      check('one main button', await p.locator('#view .primary').count() === 1)
      check('a crowded city becomes a folder', await p.locator('.pin .many').count() >= 1)
      const before = await state(p); await p.click('[aria-label="Zoom in"]'); await p.waitForTimeout(900); check('zoom in', (await state(p)).zoom > before.zoom * 1.4)
      await p.click('[aria-label="Reset the view"]'); await p.waitForTimeout(1100)
      await p.click('.dock [data-job=b]'); await p.waitForTimeout(1500)
      check('picking a job changes the words', /Bolt/.test(await h1(p))); check('every city it covers shows', (await state(p)).cities.includes('San Francisco') && (await state(p)).cities.includes('New York'))
      await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300); check('arrow keys move through jobs', /Crate said yes/.test(await h1(p)))
      await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(300)
      await p.keyboard.press('Enter'); await p.waitForTimeout(500); check('Enter opens setup for it', /for Bolt/.test(await p.innerText('.setuphead h1')))
      await p.click('.setupstage .back'); await p.waitForTimeout(500); check('Back returns Home, on the same job', /Bolt/.test(await h1(p)))
      await p.click('.tocal'); await p.waitForTimeout(300); check('Calendar opens from Home', await p.locator('.calday.now').count() === 1 && await p.locator('.event.interview').count() >= 2 && await p.locator('.event.due').count() === 1)
      const prep = await p.locator('.event.prep').count(); await p.click('.preptoggle .switch'); check('prep can be hidden', prep > 0 && await p.locator('.event.prep').count() === 0)
      await p.keyboard.press('Meta+k'); await p.keyboard.type('crate'); await p.keyboard.press('Enter'); await p.waitForTimeout(300); check('search opens a job', await p.innerText('.jobhead h1') === 'Crate')
      await p.click('[data-go=home]'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(500); await p.keyboard.press('Enter'); await p.waitForTimeout(900); check('Enter twice starts the interview', await p.locator('#view.room').count() === 1)
    })(),
    (async () => {
      const p = await open(many.slice(3)); check('nothing booked: be ready', /Be ready\s+when they call/.test(await h1(p))); check('no dates to show', await p.locator('.dock').count() === 0)
      await p.click('[data-go=new]'); check('practice offers places to start', await p.locator('.next3 button').count() === 3)
      await p.click('[data-go=library]'); check('checklist without a job', /Be ready/.test(await p.innerText('.huge')))
      await p.click('[data-go=positions]'); await p.click('[data-value=calendar]'); check('calendar suggests a light habit', await p.locator('.event.prep').count() > 4)
    })(),
    (async () => {
      const p = await open([]); check('brand new', /Get good/.test(await h1(p))); check('no company is assumed', !/Palantir/.test(await p.innerText('body')))
      for (const g of ['home', 'positions', 'settings']) { await p.click(`[data-go=${g}]`); await p.waitForTimeout(200); check(`no made-up data on offer in ${g}`, !/sample/i.test(await p.innerText('#view'))) }
      await p.click('[data-go=home]'); await p.click('text=Add a job you’re applying to'); await p.waitForTimeout(300); check('a new person can add their first job from Home', await p.locator('dialog[open]').count() === 1); await p.keyboard.press('Escape')
      await p.click('[data-go=settings]'); await p.click('.set [data-value=dark]'); check('dark', await p.evaluate(() => document.documentElement.dataset.theme) === 'dark'); await p.waitForTimeout(300); await p.reload(); await p.waitForTimeout(300); check('dark is remembered', await p.evaluate(() => document.documentElement.dataset.theme) === 'dark')
    })(),
    (async () => {
      // Someone who turned the old samples on: they go, and everything of their own stays.
      const mine = { id: 'mine1', track: 'behavioral', title: 'My own practice', date: Date.now() - 1e6, seconds: 300, positionId: 'sample-x' }
      const p = await open([{ ...many[0] }, { ...many[1], id: 'sample-x', sample: true, company: 'Madeup' }]); await p.evaluate(m => { const d = JSON.parse(localStorage.getItem('relay:data')); d.sessions = [m, { ...m, id: 'sample-s0', sample: true, title: 'Made up practice' }]; localStorage.setItem('relay:data', JSON.stringify(d)); localStorage.setItem('relay:session:sample-s0', '{"id":"sample-s0"}'); localStorage.setItem('relay:session:mine1', '{"id":"mine1"}') }, mine)
      await p.reload(); await p.waitForTimeout(700); const left = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('relay:data')); return { jobs: d.positions.map(x => x.company), done: d.sessions.map(x => x.id), files: Object.keys(localStorage).filter(k => k.startsWith('relay:session:')) .filter(k => localStorage.getItem(k) !== 'null') } })
      check('old samples are cleared', left.jobs.length === 1 && left.jobs[0] === many[0].company && !left.files.includes('relay:session:sample-s0')); check('and their own practice stays', left.done.join() === 'mine1' && left.files.includes('relay:session:mine1'))
      await p.click('[data-go=history]'); await p.waitForTimeout(300); check('it still shows in Progress', /My own practice/.test(await p.innerText('#view')))
    })(),
    (async () => {
      // Any job can be prepared for and practiced, not only the one that is soonest.
      const p = await open(many), choose = async name => { await p.click('.jobpicker .ddbtn'); await p.locator('.ddmenu [role=option]', { hasText: name }).first().click(); await p.waitForTimeout(150) }
      await p.click('[data-go=library]'); check('Prepare opens on the soonest', /3 days to get ready for Acme/.test(await p.innerText('.huge')))
      await p.click('.jobpicker .ddbtn'); const menu = await p.locator('.ddmenu:popover-open').last().boundingBox(); check('the menu stays in the window', menu.x + menu.width <= 1440); check('every job is offered', await p.locator('.ddmenu [role=option]').count() === many.length + 1); await p.keyboard.press('Escape')
      await p.click('.checks li:nth-child(5) button'); await choose('Dart'); check('a job with no date', /Get ready for Dart/.test(await p.innerText('.huge'))); check('its own checklist', await p.locator('.checks .done').count() === 0)
      await p.click('.checks li:first-child .small'); await p.waitForTimeout(400); check('starts that job', /for Dart/.test(await p.innerText('.setuphead h1'))); await p.click('.setupstage .back'); await p.waitForTimeout(200)
      await p.click('[data-value=asks]'); check('questions for it', /for Dart/.test(await p.innerText('.solo h2'))); await choose('Crate'); check('switching works there too', /for Crate/.test(await p.innerText('.solo h2')))
      await p.click('[data-value=ready]'); check('an offer gets offer practice', /answer Crate/.test(await p.innerText('.huge')) && /offer call/.test(await p.innerText('.checks')))
      await choose('Acme'); check('ticks are kept per job', await p.locator('.checks .done').count() === 1); await choose('Any job'); check('or no job at all', /Be ready/.test(await p.innerText('.huge')))
      await p.click('[data-go=new]'); check('Practice starts with what is coming up', await p.locator('.next3 button').count() === 2); await choose('Ember'); check('then every round of the job', await p.locator('.next3 button').count() === 2 && /Rounds at Ember/.test(await p.innerText('#view')))
      await p.click('[data-track=behavioral]'); await p.waitForTimeout(400); check('and any interview for it', /behavioral for Ember/.test(await p.innerText('.setuphead h1')))
    })(),
    (async () => { for (const w of [600, 1000, 1180]) { const p = await open(many, { width: w, height: 660 }); const name = await p.locator('.brand b').boundingBox(); check(`the whole logo shows at ${w}`, name && name.width > 40 && name.x + name.width < w); for (const v of ['home', 'new', 'positions', 'history', 'library', 'settings']) { await p.click(`[data-go=${v}]`); await p.waitForTimeout(150); const o = await p.evaluate(() => { const v = document.querySelector('#view'); return v.scrollWidth - v.clientWidth }); check(`${v} at ${w} overflows by ${o}`, o <= 0) } } })(),
  ])
  console.log(bad.length ? 'FAIL ' + bad.join('; ') : 'HOME PASS'); await b.close(); process.exit(bad.length ? 1 : 0)
})().catch(e => { console.error('FAIL', bad.join('; '), e.message); process.exit(1) })
