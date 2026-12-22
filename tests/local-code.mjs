// Run on a Mac with the toolchains listed in README.md.
import { execFile } from 'node:child_process'
import { strict as assert } from 'node:assert'
import { buildSync } from 'esbuild'
const js = buildSync({entryPoints:['src/ui/problems.js'],bundle:true,write:false,format:'esm'}).outputFiles[0].text
const { TESTS, stub, program, testResult } = await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
function run(lang, code) {
  return new Promise((resolve,reject) => {
    const child = execFile(process.execPath,['native/runner.mjs',lang],(err,out) => err ? reject(err) : resolve(out))
    child.stdin.end(code)
  })
}
const langs = process.argv.slice(2)
await Promise.all((langs.length ? langs : ['cpp','java','ruby','swift','rust','go','kotlin','c','csharp','fsharp','perl','objectivec','bash']).map(async lang => {
  for (const title of Object.keys(TESTS)) {
    const out = await run(lang,program(stub(title,lang),title,lang,true))
    const result = testResult(out,title)
    assert.equal(result.scores?.total,TESTS[title].cases.length,lang+' '+title+' '+out)
    assert.equal(result.scores.pass,TESTS[title].cases.filter(c=>c[1]===0).length)
  }
  console.log(lang,'passed all four problems')
}))
