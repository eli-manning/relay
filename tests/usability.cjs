// Lists keep your place, deletes can be undone, choices show what is selected, nothing scrolls sideways.
const { chromium } = require('playwright-core')
const D = 864e5, now = Date.now()
const sessions = [...Array(30)].map((_, i) => ({ id: 's' + i, track: 'learning', title: 'Interview ' + i, date: now - i * D, seconds: 900, person: 'elena', wpm: 140, fillers: 3 }))
const data = { profile: { name: 'Sam', target: 'Palantir' }, sessions, positions: [], progress: {}, asks: ['First question?', 'Second question?'], stories: [{ id: 'a', title: 'Flaky deploy', s: '', t: '', a: 'I added retries', r: '', l: '', tags: [] }], settings: { person: 'elena', faces: 3, sounds: false } }
const rec = { id: 's20', track: 'learning', created: now, seconds: 900, setup: { track: 'learning', person: 'elena' }, checks: {}, nudges: [], transcript: [] }
const bad = [], check = (name, ok) => { if (!ok) bad.push(name) }
;(async () => {
  const b = await chromium.launch({ executablePath: require('./paths.cjs').chromium }), p = await b.newPage({ viewport: { width: 1000, height: 660 } })
  p.on('pageerror', e => bad.push('pageerror ' + e.message))
  await p.addInitScript(([d, r]) => { if (localStorage.getItem('relay:data')) return; localStorage.setItem('relay:data', JSON.stringify(d)); localStorage.setItem('relay:session:s20', JSON.stringify(r)) }, [data, rec])
  await p.goto('http://127.0.0.1:8742/'); await p.waitForTimeout(500)
  const go = async v => { await p.click(`[data-go=${v}]`); await p.waitForTimeout(150) }
  const top = () => p.evaluate(() => Math.round(document.querySelector('#view').scrollTop))

  await go('history'); await p.locator('.listrow').nth(20).scrollIntoViewIfNeeded()
  const before = await top(); check('history scrolls', before > 100)
  await p.locator('.listrow').nth(20).click(); await p.waitForTimeout(250)
  check('history stays lit in a review', await p.locator('.navbtn.on').innerText() === 'Progress')
  await p.click('.back'); await p.waitForTimeout(150); check('back returns to the same place', await top() === before)
  await p.locator('.listrow').nth(21).click(); await p.waitForTimeout(250)
  check('missing interview offers a way back', await p.locator('.back').count() === 1)

  await go('library'); await p.click('[data-value=questions]'); await p.click('.browse > summary'); const banks = p.locator('details.bank'); await banks.nth(1).locator('summary').click()
  // Quick questions: read it, say it, tick what you covered. The ticks alone decide when it comes back.
  check('says which are new', await banks.nth(1).getByText('Not tried yet').count() > 0)
  await p.evaluate(() => document.querySelector('#view').scrollTo(0, 0)); const asked = await p.innerText('.deck .q')
  await p.click('.deck .primary'); check('a timer runs', await p.locator('.deck [role=timer]').count() === 1)
  await p.keyboard.press('Space'); const covered = p.locator('.covered [role=checkbox]'); check('three points to tick', await covered.count() === 3)
  await covered.nth(0).click(); await covered.nth(1).click(); check('two of three comes back in 3 days', /in 3 days/.test(await p.innerText('.deck .hint')))
  await p.click('.deck .primary'); check('moves on', await p.innerText('.deck .q') !== asked)
  await p.waitForTimeout(250); const kept = await p.evaluate(() => Object.values(JSON.parse(localStorage['relay:data']).progress)); check('saved for later', kept.length === 1 && kept[0].got === 2 && kept[0].due > Date.now() + 1.9 * 864e5)

  await p.click('[data-value=stories]'); const mine = p.locator('.story:not(.gap)'); await mine.click(); await p.click('text=Delete story'); check('empty story bank teaches', await p.getByText('No stories yet').count() === 1)
  await p.click('.toast .link'); check('story comes back', await mine.count() === 1)
  await mine.click(); await p.click('.tag >> nth=0'); check('tag is marked', await p.locator('.tag[aria-pressed=true]').count() === 1); await p.click('dialog >> text=Done'); await p.waitForTimeout(150); check('its topic is covered now', await p.locator('.story.gap').count() === 11)
  await go('settings'); check('no stray null', !/\bnull\b|undefined/.test(await p.innerText('#view'))); await go('library')
  await p.click('[data-value=asks]'); await p.click('[aria-label="Delete question"] >> nth=0'); check('question removed', await p.locator('.asks li').count() === 1)
  await p.click('.toast .link'); check('question comes back first', await p.locator('.asks textarea >> nth=0').inputValue() === 'First question?')
  await p.fill('.addask input', 'Third?'); await p.keyboard.press('Enter'); check('new question is added', await p.locator('.asks textarea').last().inputValue() === 'Third?')

  for (const v of ['home', 'positions', 'history', 'library', 'settings', 'new']) { await go(v); const wide = await p.evaluate(() => { const v = document.querySelector('#view'), d = document.documentElement; return v.scrollWidth - v.clientWidth + d.scrollWidth - d.clientWidth }); check(`${v} scrolls sideways by ${wide}`, wide <= 0) }
  console.log(bad.length ? 'FAIL ' + bad.join('; ') : 'place kept, deletes undone, choices marked, no sideways scroll'); await b.close(); process.exit(bad.length ? 1 : 0)
})().catch(e => { console.error('FAIL', e.message); process.exit(1) })
