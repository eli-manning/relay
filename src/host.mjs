// The desktop side of Relay for Windows and Linux (the Mac app does the same in Swift).
// Storage, the shared session folder, the interviewer's replies, the CLI and "Add for me".
// The page talks to it with the same ops as the Mac bridge: host.op(name, text) and emit(name, text).
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { supportDir, sessionsDir, claudeConfig, codexConfig, platform } from './paths.mjs'

const KEY = /^[\w:-]{1,80}$/
const NAME = /^[\w.-]{1,64}$/
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}` }

function findNode() {
  try {
    const out = execFileSync(platform === 'win32' ? 'where' : 'which', ['node'], { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/)[0].trim()
    if (out && fs.existsSync(out)) {
      const major = +execFileSync(out, ['-p', 'process.versions.node.split(".")[0]'], { encoding: 'utf8', timeout: 5000 }).trim()
      if (major >= 18) return out
    }
  } catch { }
  return ''
}

/**
 * @param {object} o
 * @param {(name: string, text?: string) => void} o.emit       send an event to the page
 * @param {(dir: string) => void} o.reveal                    show a folder in the file manager
 * @param {(text: string) => void} o.copy                     put text on the clipboard
 * @param {(name: string, text: string) => Promise<void>} o.save  ask where to save a file
 * @param {string} o.cliSource      path of the bundled relay-cli.mjs
 * @param {string} o.runtime        an executable that runs Node scripts (Electron with ELECTRON_RUN_AS_NODE)
 */
export function createHost({ emit, reveal, copy, save, cliSource, runtime }) {
  const support = supportDir
  fs.mkdirSync(support, { recursive: true })
  let folder = '', feedbackDir = '', challenge = '', verified = false, lastSnippet = '', lastFeedback = '', lastData = ''

  // ---- CLI / MCP ----
  const cliPath = path.join(support, 'relay-cli.mjs')
  const shimPath = path.join(support, platform === 'win32' ? 'relay.cmd' : 'relay')
  const systemNode = findNode()
  // Prefer a real Node install; otherwise run the CLI with Relay's own runtime.
  const node = systemNode || runtime
  const env = systemNode ? {} : { ELECTRON_RUN_AS_NODE: '1' }
  try {
    fs.copyFileSync(cliSource, cliPath)
    if (platform === 'win32') fs.writeFileSync(shimPath, `@echo off\r\n${systemNode ? '' : 'set ELECTRON_RUN_AS_NODE=1\r\n'}"${node}" "${cliPath}" %*\r\n`)
    else { fs.writeFileSync(shimPath, `#!/bin/sh\n${systemNode ? '' : 'ELECTRON_RUN_AS_NODE=1 '}exec "${node}" "${cliPath}" "$@"\n`); fs.chmodSync(shimPath, 0o755) }
  } catch (e) { console.error('cli install', e) }

  function installMcp(app) {
    try {
      if (app === 'claude') {
        let config = {}
        try { config = JSON.parse(fs.readFileSync(claudeConfig, 'utf8')) } catch { }
        if (fs.existsSync(claudeConfig)) fs.copyFileSync(claudeConfig, claudeConfig.replace(/\.json$/, `.backup-${Math.floor(Date.now() / 1000)}.json`))
        config.mcpServers = { ...(config.mcpServers || {}), relay: { command: node, args: [cliPath, 'mcp'], ...(Object.keys(env).length ? { env } : {}) } }
        fs.mkdirSync(path.dirname(claudeConfig), { recursive: true })
        fs.writeFileSync(claudeConfig, JSON.stringify(config, null, 2))
        emit('mcpInstalled', 'Added to Claude. Quit and reopen Claude to use it.')
      } else if (app === 'codex') {
        let text = ''
        try { text = fs.readFileSync(codexConfig, 'utf8') } catch { }
        if (text.includes('[mcp_servers.relay]')) return emit('mcpInstalled', 'Codex already has Relay.')
        const q = s => JSON.stringify(s)   // TOML basic strings use the same escapes as JSON
        text += (text === '' || text.endsWith('\n') ? '' : '\n') + `\n[mcp_servers.relay]\ncommand = ${q(node)}\nargs = [${q(cliPath)}, "mcp"]\n` + (Object.keys(env).length ? `env = { ELECTRON_RUN_AS_NODE = "1" }\n` : '')
        fs.mkdirSync(path.dirname(codexConfig), { recursive: true })
        fs.writeFileSync(codexConfig, text)
        emit('mcpInstalled', 'Added to Codex. Restart Codex to use it.')
      }
    } catch (e) { emit('error', 'Couldn’t update the settings: ' + e.message) }
  }

  // ---- session folder ----
  function makeFolder(rawTitle) {
    const quiet = String(rawTitle).startsWith('quiet\n')
    const title = quiet ? String(rawTitle).slice(6) : String(rawTitle)
    try {
      const clean = title.replace(/[^\w &-]/g, '')
      const dir = path.join(sessionsDir(), stamp() + ' ' + clean)
      fs.mkdirSync(dir, { recursive: true })
      challenge = randomUUID().toUpperCase(); verified = false
      fs.writeFileSync(path.join(dir, 'check.txt'), challenge)
      for (const f of ['snippet.txt', 'draw.txt']) fs.writeFileSync(path.join(dir, f), '')
      fs.writeFileSync(path.join(dir, 'README.md'), `# Relay interview session
Files the candidate shares: solution.* (code), doc.md (written design), board.png + board.txt (whiteboard), transcript.md.
Files you may write: reply.txt (access check), snippet.txt (small examples on request), draw.txt (append drawing commands), feedback.json (only when asked).
Never edit the candidate's files.
`)
      folder = dir; lastSnippet = ''
      emit('folder', dir); if (!quiet) reveal(dir)
    } catch (e) { emit('error', e.message) }
  }

  function small(file) {
    try {
      const st = fs.lstatSync(file)
      if (!st.isFile() || st.size >= 200000) return null
      return fs.readFileSync(file, 'utf8')
    } catch { return null }
  }

  // Watch for the interviewer's replies and for outside changes to the data (from the CLI / MCP).
  const timer = setInterval(() => {
    if (lastData) { const now = small(path.join(support, 'data.json')); if (now != null && now !== lastData) { lastData = now; emit('dataChanged') } }
    if (folder) {
      const answer = !verified && small(path.join(folder, 'reply.txt'))
      if (answer && answer.trim() === challenge) { verified = true; emit('verified') }
      for (const name of ['snippet.txt', 'snippet.py']) { const s = small(path.join(folder, name)); if (s && s !== lastSnippet) { lastSnippet = s; emit('snippet', s) } }
    }
    for (const dir of [feedbackDir, folder].filter(Boolean)) { const s = small(path.join(dir, 'feedback.json')); if (s && s !== lastFeedback) { lastFeedback = s; emit('feedback', s) } }
  }, 700)

  const json = t => { try { return JSON.parse(t) } catch { return {} } }
  const keyFile = key => path.join(support, key.replace(/:/g, '-') + '.json')

  async function op(name, text = '') {
    switch (name) {
      case 'get': {
        if (!KEY.test(text)) return
        let got = ''
        try { got = await fsp.readFile(keyFile(text), 'utf8') } catch { }
        if (text === 'data') lastData = got
        return emit('got', text + '\n' + got)
      }
      case 'put': {
        const nl = text.indexOf('\n'); if (nl < 0) return
        const key = text.slice(0, nl), body = text.slice(nl + 1)
        if (!KEY.test(key)) return
        if (key === 'data') lastData = body
        try {
          if (body === 'null') await fsp.rm(keyFile(key), { force: true })
          else { const f = keyFile(key); await fsp.writeFile(f + '.tmp', body); await fsp.rename(f + '.tmp', f) }
        } catch (e) { emit('error', e.message) }
        return
      }
      case 'reveal': { const dir = folder || feedbackDir; if (dir) reveal(dir); return }
      case 'copy': return copy(text)
      case 'save': { const o = json(text); return save(o.name || 'Relay.txt', o.text || '') }
      case 'cliInfo': return emit('cliInfo', JSON.stringify({ node, cli: cliPath, shim: shimPath, env, platform }))
      case 'installMcp': return installMcp(text)
      case 'folder': return makeFolder(text)
      case 'write': {
        const o = json(text)
        if (folder && NAME.test(o.name || '') && !o.name.startsWith('.') && typeof o.text === 'string') await fsp.writeFile(path.join(folder, o.name), o.text).catch(() => { })
        return
      }
      case 'writeb64': {
        const o = json(text)
        if (folder && NAME.test(o.name || '') && !o.name.startsWith('.') && typeof o.b64 === 'string') await fsp.writeFile(path.join(folder, o.name), Buffer.from(o.b64, 'base64')).catch(() => { })
        return
      }
      case 'off': folder = ''; return
      case 'feedbackFile':
        try {
          const dir = path.join(sessionsDir(), 'Feedback ' + stamp())
          fs.mkdirSync(dir, { recursive: true })
          fs.writeFileSync(path.join(dir, 'feedback-request.md'), text)
          feedbackDir = dir; lastFeedback = ''; reveal(dir)
        } catch (e) { emit('error', e.message) }
        return
    }
  }
  return { op, dispose: () => clearInterval(timer), get folder() { return folder } }
}
