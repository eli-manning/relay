// Relay's local server. Bundled into web/server.mjs by build.sh.
// - 127.0.0.1 (random port when launched by the app): the room on this computer.
// - 0.0.0.0:47800, token required: the iPad / second-screen board.
// Board state lives here so every screen sees the same thing; ops fan out over server-sent events.
import http from 'node:http'
import os from 'node:os'
import { readFile, writeFile, mkdir, stat, rename } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { accessSync, constants, existsSync } from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { apply, blankState, parseDrawing } from './ui/board.js'
import { supportDir as support } from './paths.mjs'
import { logo } from './logos.mjs'
import { place } from './places.mjs'

process.chdir(path.dirname(fileURLToPath(import.meta.url)))
const native = process.argv[2] === 'native'
const PAD_PORT = +(process.env.RELAY_PAD_PORT || 47800)

let token = ''
try { token = (await readFile(support + '/pad-token', 'utf8')).trim() } catch { }
if (!/^[a-f0-9]{32}$/.test(token)) { token = randomBytes(16).toString('hex'); await mkdir(support, { recursive: true }); await writeFile(support + '/pad-token', token, { mode: 0o600 }) }

let board = blankState(), room = {}, folder = '', drawSeen = 0, drawKeys = {}
const clients = new Set()
function send(c, msg) { c.res.write('data: ' + JSON.stringify(msg) + '\n\n') }
function broadcast(msg, except) { for (const c of clients) if (c.id !== except) send(c, msg) }

const TYPES = { glb: 'model/gltf-binary', html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', wav: 'audio/wav', wasm: 'application/wasm', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', json: 'application/json', webmanifest: 'application/manifest+json', zip: 'application/zip', bin: 'application/octet-stream', svg: 'image/svg+xml', txt: 'text/plain', woff2: 'font/woff2' }
// What the iPad listener may serve. The local listener serves everything under web/.
const PAD_FILES = /^(cast\/[\w.\/-]+\.(glb|png|jpg|webp|json|wasm|js)|pad\.html|js\/[\w-]+\.js|app\.css|fonts\/[\w-]+\.woff2|view\.html|view\.js|manifest\.webmanifest|icon-\d+\.png)$/

// Speech models for on-device transcription (Windows, Linux, browsers). Downloaded once from
// Hugging Face on first use, then served from the support folder.
const MODELS = /^(onnx-community|Xenova)\/whisper-(tiny|base|small)(\.en)?\/(onnx\/)?[\w.-]+\.(json|onnx|txt)$/
const fetching = new Map()

// ───────────── subscription CLI grading (no API keys) ─────────────
const EXTRA_PATHS = [
  '/opt/homebrew/bin',
  '/usr/local/bin',
  path.join(os.homedir(), '.local', 'bin'),
  path.join(os.homedir(), '.volta', 'bin'),
]
function fullPath() {
  const sep = path.delimiter
  return [...new Set([...(process.env.PATH || '').split(sep), ...EXTRA_PATHS].filter(Boolean))].join(sep)
}
function findBin(name) {
  const exts = process.platform === 'win32' ? ['.cmd', '.exe', ''] : ['']
  for (const dir of fullPath().split(path.delimiter)) {
    for (const ext of exts) {
      const p = path.join(dir, name + ext)
      try { accessSync(p, process.platform === 'win32' ? constants.F_OK : constants.X_OK); return p } catch { }
    }
  }
  return ''
}
const GRADERS = [
  { id: 'claude', name: 'Claude', provider: 'claude', bin: 'claude', args: () => ['-p', '--output-format', 'text'], stdin: true },
  { id: 'codex', name: 'ChatGPT (Codex)', provider: 'chat', bin: 'codex', args: () => ['exec', '--skip-git-repo-check', '--ephemeral', '-'], stdin: true },
  { id: 'agy', name: 'Antigravity', provider: 'gemini', bin: 'agy', args: p => ['--output-format', 'text', '--no-server', '--print-timeout', '110s', '--print=' + p], stdin: false },
  { id: 'gemini', name: 'Gemini CLI', provider: 'gemini', bin: 'gemini', args: () => ['-p', ''], stdin: true },
]

function availableGraders() {
  return GRADERS.map(g => ({ id: g.id, name: g.name, provider: g.provider, ok: !!findBin(g.bin) })).filter(g => g.ok)
}
function runGrader(id, prompt) {
  const g = GRADERS.find(x => x.id === id)
  if (!g) return Promise.reject(Error('Unknown grader: ' + id))
  const bin = findBin(g.bin)
  if (!bin) return Promise.reject(Error(g.name + ' CLI not found on this computer.'))
  // Strip API keys so grading strictly uses the user's logged-in subscription.
  const env = { ...process.env, PATH: fullPath() }
  for (const k of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENAI_API_KEY']) delete env[k]
  return new Promise((resolve, reject) => {
    const child = spawn(bin, g.args(prompt), { cwd: os.tmpdir(), env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    let out = '', err = '', done = false
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); fn(v) }
    const timer = setTimeout(() => { try { child.kill('SIGKILL') } catch { } finish(reject, Error(g.name + ' timed out after 120s.')) }, 120000)
    child.stdout.on('data', d => { out += d; if (out.length > 500000) out = out.slice(-500000) })
    child.stderr.on('data', d => { err += d; if (err.length > 20000) err = err.slice(-20000) })
    child.on('error', e => finish(reject, Error(`Failed to run ${g.name}: ${e.message}`)))
    child.on('close', code => {
      if (code === 0 && out.trim()) finish(resolve, out)
      else finish(reject, Error(`${g.name} failed (${code}): ${(err || out || 'no output').trim().slice(0, 300)}`))
    })
    if (g.stdin) child.stdin.end(prompt)
    else child.stdin.end()
  })
}
async function model(rel) {
  const file = path.join(support, 'models', ...rel.split('/'))
  try { return await readFile(file) } catch { }
  if (!fetching.has(rel)) fetching.set(rel, (async () => {
    const [org, repo, ...rest] = rel.split('/')
    const res = await fetch(`https://huggingface.co/${org}/${repo}/resolve/main/${rest.join('/')}`)
    if (!res.ok) throw Object.assign(Error('model ' + res.status), { code: res.status === 404 ? 'ENOENT' : 'EFETCH' })
    await mkdir(path.dirname(file), { recursive: true })
    await pipeline(Readable.fromWeb(res.body), createWriteStream(file + '.part'))
    await rename(file + '.part', file)
  })().finally(() => fetching.delete(rel)))
  await fetching.get(rel)
  return readFile(file)
}

async function body(q) { let s = ''; for await (const chunk of q) { s += chunk; if (s.length > 4e6) throw Error('too big') } return s }

function handler(isPad) {
  return async (q, r) => {
    const fail = (s, m) => { r.writeHead(s); r.end(m) }
    const url = new URL(q.url, 'http://x')
    if (process.env.RELAY_LOG) r.on('finish', () => console.error(q.method, url.pathname, r.statusCode))
    r.setHeader('Cache-Control', 'no-store')
    r.setHeader('X-Content-Type-Options', 'nosniff')
    if (isPad) {
      const cookie = /relay_k=([a-f0-9]{32})/.exec(q.headers.cookie || '')?.[1]
      const given = url.searchParams.get('k')
      if (given === token) r.setHeader('Set-Cookie', `relay_k=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`)
      else if (cookie !== token) return fail(401, 'Open the link or scan the QR code shown in Relay on your computer.')
    } else {
      if (q.headers.host !== '127.0.0.1:' + local.address().port) return fail(403, 'Invalid host')
      r.setHeader('X-Frame-Options', 'DENY')
    }
    // Only Relay's own pages may change anything. Browsers always say which site a request came from.
    if (q.method !== 'GET' && q.headers.origin && q.headers.origin !== 'http://' + q.headers.host) return fail(403, 'Wrong site')
    try {
      if (url.pathname === '/api/events') {
        r.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' })
        const c = { id: url.searchParams.get('id') || Math.random().toString(36), res: r, pad: isPad }
        clients.add(c); send(c, { type: 'hello', board, room, pads: [...clients].filter(x => x.pad).length })
        broadcast({ type: 'pads', count: [...clients].filter(x => x.pad).length })
        const ping = setInterval(() => r.write(': ping\n\n'), 15000)
        q.on('close', () => { clearInterval(ping); clients.delete(c); broadcast({ type: 'pads', count: [...clients].filter(x => x.pad).length }) })
        return
      }
      if (q.method === 'POST' && url.pathname === '/api/op') {
        const op = JSON.parse(await body(q)), from = q.headers['x-client'] || ''
        if (!op.ephemeral) board = apply(board, op) || board
        if (op.type === 'reset') board = op.state
        broadcast({ type: 'op', op }, from)
        return r.end('ok')
      }
      if (!isPad && q.method === 'POST' && url.pathname === '/api/room') {
        const patch = JSON.parse(await body(q)); Object.assign(room, patch)
        broadcast({ type: 'room', room: patch }); return r.end('ok')
      }
      if (!isPad && q.method === 'POST' && url.pathname === '/api/face') {
        broadcast({ type: 'face', f: JSON.parse(await body(q)) }); return r.end('ok')
      }
      if (!isPad && q.method === 'POST' && url.pathname === '/api/folder') {
        folder = (await body(q)).trim(); drawSeen = 0; drawKeys = {}
        try { drawSeen = (await readFile(folder + '/draw.txt', 'utf8')).length } catch { }
        return r.end('ok')
      }
      if (!isPad && url.pathname === '/api/graders' && q.method === 'GET') {
        r.setHeader('Content-Type', 'application/json')
        return r.end(JSON.stringify({ graders: availableGraders() }))
      }
      if (!isPad && q.method === 'POST' && url.pathname === '/api/grade') {
        const { grader, prompt } = JSON.parse(await body(q))
        if (!prompt || typeof prompt !== 'string') return fail(400, 'Missing prompt')
        try {
          const text = await runGrader(grader, prompt)
          r.setHeader('Content-Type', 'application/json')
          return r.end(JSON.stringify({ ok: true, text }))
        } catch (e) {
          r.writeHead(500, { 'Content-Type': 'application/json' })
          return r.end(JSON.stringify({ ok: false, error: e.message }))
        }
      }
      if (!isPad && url.pathname === '/api/place' && q.method === 'GET') {
        const g = k => (url.searchParams.get(k) || '').slice(0, 200)
        const found = await place(support, { name: g('name'), site: g('site'), location: g('location') }).catch(() => null)
        r.setHeader('Content-Type', 'application/json'); r.setHeader('Cache-Control', 'max-age=3600')
        return r.end(JSON.stringify(found))
      }
      if (!isPad && url.pathname === '/api/logo' && q.method === 'GET') {
        const found = await logo(path.join(support, 'logos'), (url.searchParams.get('name') || '').slice(0, 80), (url.searchParams.get('site') || '').slice(0, 300))
        if (!found) return fail(404, 'No logo')
        r.setHeader('Content-Type', found.type); r.setHeader('Cache-Control', 'max-age=86400')
        r.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")   // an SVG is only ever a picture
        return r.end(found.bytes)
      }
      if (!isPad && url.pathname === '/api/pad-info') {
        const urls = []
        for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) {
          if (a.family !== 'IPv4' && a.family !== 4 || a.internal) continue
          if (/^(docker|br-|veth|virbr|vmnet|vboxnet|utun|llw|awdl|bridge|vEthernet)/i.test(name) && !a.address.startsWith('100.')) continue
          const lan = /^(en|eth|wl|wlan|Wi-?Fi|Ethernet|WLAN)/i.test(name)
          urls.push({ name: /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address) ? 'Tailscale' : lan ? 'Wi-Fi / LAN' : name, url: `http://${a.address}:${PAD_PORT}/pad.html?k=${token}` })
        }
        urls.sort((a, b) => (a.name === 'Wi-Fi / LAN' ? 0 : 1) - (b.name === 'Wi-Fi / LAN' ? 0 : 1))
        r.setHeader('Content-Type', 'application/json'); return r.end(JSON.stringify({ port: PAD_PORT, urls, listening: pad.listening, pads: [...clients].filter(x => x.pad).length }))
      }
      if (!isPad && q.method === 'GET' && url.pathname.startsWith('/models/')) {
        const rel = decodeURIComponent(url.pathname.slice(8))
        if (!MODELS.test(rel) || rel.includes('..')) return fail(404, 'Missing')
        const file = await model(rel)
        r.setHeader('Content-Type', rel.endsWith('.json') ? 'application/json' : 'application/octet-stream')
        return r.end(file)
      }
      if (q.method !== 'GET') return fail(405, 'Read only')
      let fp = url.pathname === '/' ? (isPad ? 'pad.html' : 'index.html') : decodeURIComponent(url.pathname.slice(1))
      if (fp.includes('..') || fp.startsWith('/') || fp.includes('\\') || fp.includes(':') || fp === 'server.mjs') return fail(404, 'Missing')
      if (isPad && !PAD_FILES.test(fp)) return fail(404, 'Missing')
      const file = await readFile(fp)
      r.setHeader('Content-Type', TYPES[fp.split('.').pop()] || 'application/octet-stream')
      if (fp.startsWith('cast/')) r.setHeader('Cache-Control', 'max-age=86400')   // models only change with the app
      r.end(file)
    } catch (e) { fail(e.code === 'ENOENT' ? 404 : 500, e.code === 'ENOENT' ? 'Missing' : 'Server error') }
  }
}

// Watch the interviewer's draw.txt for new lines.
setInterval(async () => {
  if (!folder) return
  try {
    const info = await stat(folder + '/draw.txt'); if (info.size > 200000) return
    const all = await readFile(folder + '/draw.txt', 'utf8')
    if (all.length < drawSeen) drawSeen = 0
    const end = all.lastIndexOf('\n') + 1          // only whole lines
    const fresh = all.slice(drawSeen, end); if (!fresh.trim()) return
    drawSeen = end
    const { ops, keys } = parseDrawing(fresh, drawKeys); drawKeys = keys
    for (const op of ops) { op.page ??= board.page; board = apply(board, op) || board; broadcast({ type: 'op', op }) }
  } catch { }
}, 700)

const local = http.createServer(handler(false))
const pad = http.createServer(handler(true))
pad.on('error', () => { })   // port taken: the iPad board is simply unavailable
local.listen(native ? 0 : 8742, '127.0.0.1', () => {
  console.log(local.address().port)
  pad.listen(PAD_PORT, '0.0.0.0')
})
if (native) process.stdin.on('data', () => { }).on('close', () => process.exit())
