const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const paths = require('./paths.cjs')
;(async () => {
  const b = await chromium.launch({ executablePath: paths.chromium })
  try {
    const p = await b.newPage({viewport:{width:1440,height:1000}}), errors = []
    p.setDefaultTimeout(30000)
    p.on('pageerror', e => errors.push(e.message))
    await paths.returning(p)
    await p.goto('http://127.0.0.1:8742/')
    for (const s of ['[data-go=new]','[data-value=technical]','[data-track=coding]']) await p.click(s)
    const choose = async (selector,name) => {
      await p.click(selector)
      await p.locator('.ddopt').filter({hasText:name}).first().click()
    }
    await choose('[aria-label="Coding language"]','TypeScript')
    await choose('.ddbtn:has-text("choose")','Longest repeat-free stretch')
    for (const s of ['[data-enter]','text=Start without linking','#startBtn']) await p.click(s)
    const edit = async text => {
      await p.click('#editor .cm-content')
      await p.keyboard.press(process.platform === 'darwin' ? 'Meta+a' : 'Control+a')
      await p.keyboard.insertText(text)
    }
    const test = async expected => {
      await p.click('#testBtn')
      await p.waitForFunction(() => !document.querySelector('#testBtn').disabled,null,{timeout:30000})
      const output = await p.innerText('#out')
      assert.ok(output.includes(expected),output)
    }
    assert.match(await p.innerText('#editor'),/string\[\]/)
    await edit('function solve(ids: string[]): number { let seen = new Set<string>(), start = 0, best = 0; for (const id of ids) { while (seen.has(id)) seen.delete(ids[start++]); seen.add(id); best = Math.max(best, seen.size) } return best }')
    await test('5 of 5 passed')
    const switchTo = lang => choose('#lang button',lang)
    await switchTo('JavaScript')
    await test('1 of 5 passed')
    await switchTo('Lua')
    await test('1 of 5 passed')
    await switchTo('Python')
    await test('0 of 5 passed')
    await switchTo('Kotlin')
    assert.equal(await p.isVisible('#runBtn'),false)
    assert.match(await p.innerText('#editor'),/fun solve/)
    await switchTo('TypeScript')
    assert.match(await p.innerText('#editor'),/new Set/)
    await test('5 of 5 passed')
    const bundle = require('esbuild').buildSync({stdin:{contents:
      "import {run,stop} from './src/ui/runners.js'; import {program,stub,TESTS,testResult} from './src/ui/problems.js'; window.runner = {run,stop,program,stub,TESTS,testResult}",
      resolveDir:process.cwd()},bundle:true,write:false})
    await p.addScriptTag({content:bundle.outputFiles[0].text})
    const failures = await p.evaluate(async () => {
      const {run,stop,program,stub,TESTS,testResult} = window.runner, failed = []
      for (const lang of ['python','javascript','typescript','lua']) {
        for (const title of Object.keys(TESTS)) {
          const out = await run(lang,program(stub(title,lang),title,lang,true))
          if (testResult(out,title).scores?.total !== TESTS[title].cases.length) failed.push({lang,title,out})
        }
        stop(lang)
      }
      const sql = await run('sql','SELECT COUNT(*) FROM users')
      if (!sql.includes('20')) failed.push({sql})
      stop('sql')
      return failed
    })
    assert.deepEqual(failures,[])
    assert.deepEqual(errors,[])
    console.log('Coding language setup, switching, drafts and worker tests passed')
  } finally { await b.close() }
})()
