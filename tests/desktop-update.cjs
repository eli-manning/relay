// A real update of the packaged app on Windows and Linux: install this version, offer it version 99, and see it replace itself.
//   node tests/desktop-update.cjs <folder with this version> <folder with version 99>
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http')
const [now, next] = process.argv.slice(2).map(d => path.resolve(d)), win = process.platform === 'win32', tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-update-')), sleep = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const asked = []; const srv = http.createServer((q, r) => { const f = path.join(next, path.basename(decodeURIComponent(q.url.split('?')[0]))); asked.push(path.basename(f)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end() } r.writeHead(200, { 'Content-Length': fs.statSync(f).size }); fs.createReadStream(f).pipe(r) })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const file = fs.readdirSync(now).find(f => win ? /Windows-x64\.exe$/.test(f) : /\.AppImage$/.test(f)); let exe, done
  if (win) {
    const dir = path.join(tmp, 'Relay'); spawnSync(path.join(now, file), ['/S', '/D=' + dir], { timeout: 120000, windowsVerbatimArguments: true }); exe = path.join(dir, 'Relay.exe')
    const version = () => spawnSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Item '${exe}').VersionInfo.ProductVersion`], { encoding: 'utf8' }).stdout.trim()
    console.log('installed', version()); done = () => fs.existsSync(exe) && version().startsWith('99.')
  } else {
    exe = path.join(tmp, file); fs.copyFileSync(path.join(now, file), exe); fs.chmodSync(exe, 0o755)
    done = () => fs.readdirSync(tmp).some(f => f.includes('99.0.0') && f.endsWith('.AppImage') && fs.statSync(path.join(tmp, f)).size === fs.statSync(path.join(next, f)).size)
  }
  const p = spawn(exe, win ? [] : ['--no-sandbox'], { env: { ...process.env, RELAY_HIDDEN: '1', RELAY_LOG: '1', RELAY_DATA: path.join(tmp, 'data'), RELAY_PAD_PORT: '47941', RELAY_UPDATE_TEST: '1', RELAY_UPDATE_URL: `http://127.0.0.1:${srv.address().port}/` }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''; p.stdout.on('data', d => { log += d }); p.stderr.on('data', d => { log += d })
  let ok = false; for (let i = 0; i < 90 && !ok; i++) { await sleep(1000); try { ok = done() } catch { } }
  console.log('asked for', [...new Set(asked)].join(', ')); if (!ok) console.log(log.slice(-3000))
  console.log(ok ? 'DESKTOP UPDATE PASS' : 'DESKTOP UPDATE FAIL'); process.exit(ok ? 0 : 1)
})()
