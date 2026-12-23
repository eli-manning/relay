// Windows and Linux storage: what was just saved can be read straight away, and quick saves never trip over each other.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
process.env.RELAY_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-host-'))
fs.writeFileSync(path.join(process.env.RELAY_DATA, 'none.mjs'), '')
const { createHost } = await import('../src/host.mjs')
const got = [], errors = [], big = 'x'.repeat(3e6), wait = ms => new Promise(r => setTimeout(r, ms)), checks = {}
const host = createHost({ emit: (n, t) => { if (n === 'got') got.push(t); if (n === 'error') errors.push(t) }, reveal() { }, copy() { }, save() { }, cliSource: path.join(process.env.RELAY_DATA, 'none.mjs'), runtime: process.execPath })
// Ending an interview: save it, then open its review at once.
host.op('put', 'session:a\n' + JSON.stringify({ big })); host.op('get', 'session:a'); await wait(400)
checks['a review opens right after saving'] = got[0]?.length > 3e6
for (let i = 0; i < 25; i++) host.op('put', 'data\n' + JSON.stringify({ i, big: big.slice(0, 2e5) }))
host.op('get', 'data'); await wait(600)
checks['the last of many quick saves wins'] = JSON.parse(got[1].slice(5) || '{}').i === 24 && JSON.parse(fs.readFileSync(path.join(process.env.RELAY_DATA, 'data.json'), 'utf8')).i === 24
host.op('put', 'live\n{"a":1}'); host.op('put', 'live\nnull'); host.op('get', 'live'); await wait(200)
checks['removed is removed'] = got[2] === 'live\n'
checks['no errors'] = !errors.length
host.dispose(); for (const [k, v] of Object.entries(checks)) console.log(v ? 'ok  ' : 'FAIL', k); if (errors.length) console.log(errors[0])
const ok = Object.values(checks).every(Boolean); console.log(ok ? 'HOST PASS' : 'HOST FAIL'); process.exit(ok ? 0 : 1)
