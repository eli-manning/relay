// `relay connect` against a pretend home folder: adds Relay without disturbing what's there, notices old entries, and can be repeated.
const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-connect-')), data = path.join(home, 'data'), win = process.platform === 'win32', cli = path.join(__dirname, '../web/relay-cli.mjs')
const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData'), XDG_CONFIG_HOME: path.join(home, '.config'), RELAY_DATA: data, CODEX_HOME: path.join(home, '.codex'), PATH: win ? process.env.PATH : '/usr/bin:/bin' }
const run = (...a) => { const r = spawnSync(process.execPath, [cli, ...a], { env, encoding: 'utf8' }); return { ...r, json: () => JSON.parse(r.stdout) } }
const bad = [], check = (name, ok) => { if (!ok) bad.push(name) }, read = f => fs.readFileSync(f, 'utf8'), put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t) }
const claude = process.platform === 'darwin' ? path.join(home, 'Library/Application Support/Claude/claude_desktop_config.json') : path.join(win ? env.APPDATA : env.XDG_CONFIG_HOME, 'Claude/claude_desktop_config.json')
const codex = path.join(home, '.codex/config.toml'), gem = path.join(home, '.gemini/settings.json'), shim = path.join(data, win ? 'relay.cmd' : 'relay')
put(shim, win ? '@echo off' : `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`); if (!win) fs.chmodSync(shim, 0o755); fs.copyFileSync(cli, path.join(data, 'relay-cli.mjs'))
put(claude, JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' } } }))
put(codex, 'model = "o"\n\n[mcp_servers.relay]\ncommand = "/old/node"\nargs = ["/old/relay-cli.mjs", "mcp"]\n\n[mcp_servers.other]\ncommand = "y"\n')
put(gem, '{ broken')
let st = run('connect', '--status', '--json').json().apps, of = id => st.find(a => a.id === id)
check('finds Claude', of('claude').found && of('claude').connected === 'no'); check('notices an old entry', of('codex').connected === 'old'); check('Antigravity is missing', !of('antigravity').found)
const out = run('connect', 'claude', 'codex', 'gemini', 'antigravity', '--json').json(), got = id => out.find(r => r.id === id)
const c = JSON.parse(read(claude)); check('Claude has it', got('claude').ok && c.mcpServers.relay.args.at(-1) === 'mcp'); check('keeps the rest', c.theme === 'dark' && c.mcpServers.other.command === 'x')
const t = read(codex); check('Codex is updated in place', got('codex').ok && !t.includes('/old/') && t.split('[mcp_servers.relay]').length === 2 && /\[mcp_servers\.other\]\ncommand = "y"/.test(t) && t.startsWith('model = "o"'))
check('a broken file is left alone', !got('gemini').ok && read(gem) === '{ broken'); check('a missing app says so', got('antigravity').missing)
run('connect', 'claude', 'codex'); st = run('connect', '--status', '--json').json().apps; check('connected, and stays so', of('claude').connected === 'yes' && of('codex').connected === 'yes' && read(codex) === t)
// What was written has to start: speak to it the way the AI app will.
const s = c.mcpServers.relay, hi = spawnSync(s.command, s.args, { env: { ...env, ...s.env }, input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n', encoding: 'utf8', timeout: 15000 })
check('the entry starts and answers', /relay_overview/.test(hi.stdout || ''))
if (!win) { const local = path.join(home, '.local/bin/relay'), dirs = ['/opt/homebrew/bin', '/usr/local/bin'].some(d => { try { fs.accessSync(d, fs.constants.W_OK); return true } catch { return false } }); if (!dirs) { run('install-command'); check('the terminal command', fs.readlinkSync(local) === shim) } }
console.log(bad.length ? 'CONNECT FAIL ' + bad.join('; ') : 'CONNECT PASS'); fs.rmSync(home, { recursive: true, force: true }); process.exit(bad.length ? 1 : 0)
