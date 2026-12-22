// The Jobs board and a job's own page: dragging, several locations, rounds, adding and deleting.
const { chromium } = require('playwright-core')
const bad = [], check = (name, ok) => { if (!ok) bad.push(name) }
;(async () => {
  const b = await chromium.launch({ executablePath: require('./paths.cjs').chromium }), p = await b.newPage({ viewport: { width: 1440, height: 900 } }); p.on('pageerror', e => bad.push('pageerror ' + e.message))
  const saved = async () => { await p.waitForTimeout(250); return p.evaluate(() => JSON.parse(localStorage['relay:data']).positions) }
  await p.goto('http://127.0.0.1:8742/'); await p.evaluate(() => localStorage.setItem('relay:data', JSON.stringify({ positions: [{ id: 'old', company: 'Oldco', role: 'Engineer', stage: 'onsite', location: 'Austin, TX', rounds: [], history: [] }] }))); await p.reload(); await p.waitForTimeout(400)
  await p.click('[data-go=positions]'); check('an older job lands in Interviewing', await p.locator('[data-stage=interviewing] .jobcard').count() === 1)
  // Add one that hires in three places.
  await p.click('text=Add a job'); const f = p.locator('dialog input'); await f.nth(0).fill('Newco'); await f.nth(1).fill('Data analyst'); await f.nth(2).fill('New York, Seattle or Remote'); check('says how many places it found', /3 places/.test(await p.innerText('dialog'))); await p.click('dialog >> text=Add job')
  let n = (await saved()).find(x => x.company === 'Newco'); check('three places, one application', n.locations.length === 3 && n.location === 'New York'); check('rounds are suggested for the role', n.rounds.some(r => r.track === 'sql'))
  // Drag it to Offer.
  await p.dragAndDrop('[data-stage=applied] .jobcard', '[data-stage=offer]'); n = (await saved()).find(x => x.company === 'Newco'); check('drag moves the stage', n.stage === 'offer'); await p.click('.toast.act .link >> nth=-1'); n = (await saved()).find(x => x.company === 'Newco'); check('and can be undone', n.stage === 'applied')
  await p.fill('.search', 'seattle'); check('search looks at every place', await p.locator('.jobcard').count() === 1); await p.fill('.search', '')
  await p.click('[data-stage=applied] .jobopen'); await p.waitForTimeout(150); check('its own page', await p.innerText('.jobhead h1') === 'Newco')
  await p.click('.places li:nth-child(2) button'); await p.fill('.places input', 'Austin, TX'); await p.keyboard.press('Enter'); n = (await saved()).find(x => x.company === 'Newco'); check('first choice and adding: ' + n.locations, n.location === 'Seattle' && n.locations.join('|') === 'Seattle|New York|Remote|Austin, TX')
  await p.click('[aria-label="Remove Remote"]'); n = (await saved()).find(x => x.company === 'Newco'); check('remove a place', n.locations.length === 3)
  await p.click('text=Add a round'); await p.keyboard.type('Final chat'); await p.keyboard.press('Tab'); n = (await saved()).find(x => x.company === 'Newco'); check('add and name a round', n.rounds.at(-1).title === 'Final chat')
  await p.fill('.jobside textarea', 'Ask for Sam'); n = (await saved()).find(x => x.company === 'Newco'); check('notes save', n.notes === 'Ask for Sam')
  await p.click('text=Edit details'); await p.click('dialog >> text=Save'); n = (await saved()).find(x => x.company === 'Newco'); check('editing keeps places and rounds', n.locations.length === 3 && n.rounds.length > 3)
  await p.click('text=Delete job'); check('delete goes back to the board', await p.locator('.jobcard').count() === 1); await p.click('.toast.act .link'); await p.waitForTimeout(150); check('and can be undone', (await saved()).length === 2)
  await p.click('[data-go=positions]'); await p.click('[data-value=globe]'); await p.waitForSelector('.globe.up', { timeout: 15000 }); check('the globe lists every job', await p.locator('.worldrow').count() === 2)
  console.log(bad.length ? 'FAIL ' + bad.join('; ') : 'JOBS PASS'); await b.close(); process.exit(bad.length ? 1 : 0)
})().catch(e => { console.error('FAIL', bad.join('; '), e.message); process.exit(1) })
