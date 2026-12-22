// Adds Relay to the AI apps on this computer, so they can use its tools (MCP), and puts the `relay` command in the terminal.
// One copy for everything: the Mac app, the Windows and Linux app, and `relay connect` all come here.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { supportDir, claudeConfig, codexConfig, platform } from './paths.mjs'

const home = os.homedir(), win = platform === 'win32'
const cliPath = path.join(supportDir, 'relay-cli.mjs')
export const shimPath = path.join(supportDir, win ? 'relay.cmd' : 'relay')

/** How an AI app should start Relay's tools. The small `relay` script is rewritten each time Relay opens, so this keeps working
 *  after an update or when the app is moved. Windows apps can't start a .cmd file directly, so there it's the program itself. */
export function server() {
  if (!win && fs.existsSync(shimPath)) return { command: shimPath, args: ['mcp'] }
  const script = fs.existsSync(cliPath) ? cliPath : path.resolve(process.argv[1] || cliPath)
  return { command: process.execPath, args: [script, 'mcp'], ...(process.versions.electron ? { env: { ELECTRON_RUN_AS_NODE: '1' } } : {}) }
}

const PLACES = win ? [path.join(process.env.APPDATA || '', 'npm'), path.join(home, '.local', 'bin')]
  : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', path.join(home, '.local/bin'), path.join(home, '.claude/local'), path.join(home, '.npm-global/bin'), path.join(home, '.volta/bin'), path.join(home, '.bun/bin'), path.join(home, 'bin')]
function find(bin) {
  for (const dir of [...(process.env.PATH || '').split(path.delimiter), ...PLACES]) for (const ext of win ? ['.exe', '.cmd'] : ['']) {
    const file = dir && path.join(dir, bin + ext); try { if (file && fs.statSync(file).isFile()) return file } catch { }
  }
  return ''
}
const readJSON = file => {
  let text; try { text = fs.readFileSync(file, 'utf8') } catch { return {} }
  if (!text.trim()) return {}
  try { return JSON.parse(text) } catch { throw Error(`${file} isn’t valid JSON, so Relay left it alone. Fix it or use “Set it up by hand”.`) }
}
const backup = file => { if (fs.existsSync(file)) fs.copyFileSync(file, file + '.before-relay') }
const same = (a, b) => !!a && a.command === b.command && JSON.stringify(a.args || []) === JSON.stringify(b.args)

/** Apps that keep a list called mcpServers in a JSON file. */
const jsonApp = (name, file, found, again) => ({
  name, found,
  entry: () => { try { return readJSON(file()).mcpServers?.relay } catch { return null } },
  add(s) {
    const f = file(), config = readJSON(f); backup(f)
    config.mcpServers = { ...(config.mcpServers || {}), relay: s }
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(config, null, 2)); return again
  },
})
const gemini = (...p) => () => path.join(home, '.gemini', ...p)
const BLOCK = /^\[mcp_servers\.relay\][^\n]*\n(?:(?!\[)[^\n]*(?:\n|$))*/m
const APPS = {
  claude: jsonApp('the Claude app', () => claudeConfig, () => fs.existsSync(path.dirname(claudeConfig)), 'Quit and reopen Claude to use it.'),
  'claude-code': {
    name: 'Claude Code', found: () => !!find('claude'),
    entry: () => { try { return readJSON(path.join(process.env.CLAUDE_CONFIG_DIR || home, '.claude.json')).mcpServers?.relay } catch { return null } },
    add(s) {
      const bin = find('claude'), run = args => spawnSync(win ? `"${bin}"` : bin, win ? args.map(a => `"${a}"`) : args, { encoding: 'utf8', timeout: 20000, shell: win, windowsHide: true, env: { ...process.env, PATH: [process.env.PATH, ...PLACES, path.dirname(process.execPath)].join(path.delimiter) } })
      run(['mcp', 'remove', '-s', 'user', 'relay'])   // fails harmlessly when it isn't there yet
      const r = run(['mcp', 'add', '-s', 'user', 'relay', ...Object.entries(s.env || {}).flatMap(([k, v]) => ['-e', `${k}=${v}`]), '--', s.command, ...s.args])
      if (r.status !== 0) throw Error((r.stderr || r.stdout || r.error?.message || 'Claude Code did not answer').trim().slice(0, 200))
      return 'Start a new session to use it.'
    },
  },
  codex: {
    name: 'ChatGPT and Codex', found: () => fs.existsSync(path.dirname(codexConfig)) || !!find('codex'),
    entry() {
      let t; try { t = fs.readFileSync(codexConfig, 'utf8').match(BLOCK)?.[0] } catch { } if (!t) return null
      const get = k => { try { return JSON.parse(t.match(new RegExp(`^${k}\\s*=\\s*(.+)$`, 'm'))[1]) } catch { return null } }
      return { command: get('command'), args: get('args') }
    },
    add(s) {
      let t = ''; try { t = fs.readFileSync(codexConfig, 'utf8') } catch { } backup(codexConfig)
      const q = JSON.stringify   // TOML's basic strings use the same escapes as JSON
      const block = `[mcp_servers.relay]\ncommand = ${q(s.command)}\nargs = [${s.args.map(q).join(', ')}]\n` + (s.env ? `env = { ${Object.entries(s.env).map(([k, v]) => `${k} = ${q(v)}`).join(', ')} }\n` : '')
      t = BLOCK.test(t) ? t.replace(BLOCK, () => block + '\n') : t + (t && !t.endsWith('\n') ? '\n' : '') + (t ? '\n' : '') + block
      fs.mkdirSync(path.dirname(codexConfig), { recursive: true }); fs.writeFileSync(codexConfig, t); return 'Quit and reopen it to use Relay.'
    },
  },
  antigravity: jsonApp('Antigravity', gemini('config', 'mcp_config.json'), () => fs.existsSync(gemini('config')()) || fs.existsSync(gemini('antigravity')()), 'Quit and reopen Antigravity to use it.'),
  gemini: jsonApp('the Gemini command line', gemini('settings.json'), () => !!find('gemini') || fs.existsSync(gemini('settings.json')()), 'Start a new Gemini session to use it.'),
}
export const appIds = Object.keys(APPS)

/** Every app: whether it's on this computer, and whether Relay is in it ('yes', 'old' when it points at a copy that moved, or 'no'). */
export function status(s = server()) {
  return appIds.map(id => { const a = APPS[id], e = a.entry(); return { id, name: a.name, found: a.found(), connected: !e ? 'no' : same(e, s) ? 'yes' : 'old' } })
}
/** Connects the given apps, or every app that's here. One that fails doesn't stop the others. */
export function connect(ids, s = server()) {
  const list = ids?.length ? ids : appIds.filter(id => APPS[id].found())
  return list.map(id => {
    const a = APPS[id]; if (!a) return { id, name: id, ok: false, message: `Relay doesn’t know “${id}”. Try: ${appIds.join(', ')}.` }
    if (!a.found()) return { id, name: a.name, ok: false, missing: true, message: 'Not on this computer.' }
    try { return { id, name: a.name, ok: true, message: a.add(s) } } catch (e) { return { id, name: a.name, ok: false, message: e.message } }
  })
}

/** Lets people type `relay` in any terminal. Never replaces somebody else's program of the same name. */
export function addCommand() {
  if (!fs.existsSync(shimPath)) throw Error('Open Relay once first.')
  if (win) {
    const ps = `$d='${supportDir.replace(/'/g, "''")}'; $p=[Environment]::GetEnvironmentVariable('Path','User'); if (($p -split ';') -notcontains $d) { [Environment]::SetEnvironmentVariable('Path', ($p.TrimEnd(';') + ';' + $d).TrimStart(';'), 'User') }`
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', timeout: 20000, windowsHide: true })
    if (r.status !== 0) throw Error((r.stderr || 'Windows did not allow it').trim().slice(0, 200))
    return 'Open a new terminal and type: relay'
  }
  const local = path.join(home, '.local/bin'), dirs = ['/opt/homebrew/bin', '/usr/local/bin', local]
  for (const dir of dirs) {
    if (dir === local) fs.mkdirSync(local, { recursive: true })
    const file = path.join(dir, 'relay')
    try { fs.accessSync(dir, fs.constants.W_OK) } catch { continue }
    let there = ''; try { there = fs.lstatSync(file).isSymbolicLink() ? fs.readlinkSync(file) : 'other' } catch { }
    if (there && there !== shimPath) throw Error(`${file} already exists and isn’t Relay’s, so it was left alone.`)
    if (!there) fs.symlinkSync(shimPath, file)
    return dir === local && !(process.env.PATH || '').split(':').includes(local) ? 'Added to ~/.local/bin. If your terminal can’t find relay, add that folder to your PATH.' : 'Open a terminal and type: relay'
  }
}
export function commandAdded() {
  if (win) return false
  return ['/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.local/bin')].some(d => { try { return fs.readlinkSync(path.join(d, 'relay')) === shimPath } catch { return false } })
}
