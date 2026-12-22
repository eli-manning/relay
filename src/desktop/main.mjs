// Relay desktop app for Windows and Linux (Electron). The Mac app is native Swift (native/).
// Starts the same local server, shows the same UI, and provides the desktop side through host.mjs.
// Interviewer audio: the voice site (ChatGPT, Claude, Gemini) opens in Relay's own window and its
// sound is captured directly; on Windows, system audio can be used instead for the desktop apps.
import { app, BrowserWindow, session, ipcMain, shell, clipboard, dialog, desktopCapturer, Menu, nativeTheme } from 'electron'
import { spawn } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import { createHost } from '../host.mjs'
import { supportDir } from '../paths.mjs'
import { createUpdater } from './updater.mjs'

const WEB = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'web')
const PROVIDERS = { chat: 'https://chatgpt.com/', claude: 'https://claude.ai/new', gemini: 'https://gemini.google.com/app' }
const VOICE_HOSTS = /(^|\.)(chatgpt\.com|openai\.com|claude\.ai|anthropic\.com|gemini\.google\.com|google\.com|googleusercontent\.com|gstatic\.com|apple\.com|microsoft(online)?\.com|live\.com|auth0\.com)$/

if (!app.requestSingleInstanceLock()) app.quit()
app.setName('Relay')
// Keep Chromium's own files (cookies for the voice sites, caches) apart from Relay's data.
app.setPath('userData', path.join(supportDir, 'Browser'))
// Keep audio and timers running while Relay is in the background.
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('enable-unsafe-webgpu')
// Tests: a fake microphone that plays a WAV file.
if (process.env.RELAY_TEST_MIC) { app.commandLine.appendSwitch('use-fake-device-for-media-stream'); app.commandLine.appendSwitch('use-file-for-fake-audio-capture', process.env.RELAY_TEST_MIC); app.commandLine.appendSwitch('disable-features', 'AudioServiceSandbox,AudioServiceOutOfProcess') }
// Tests run with RELAY_HIDDEN=1: no window ever appears on screen or takes focus.
const HIDDEN = process.env.RELAY_HIDDEN === '1'
if (HIDDEN && process.platform === 'darwin') app.dock?.hide()

let win = null, voice = null, server = null, base = '', host = null, audioMode = 'window', updater = null

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [path.join(WEB, 'server.mjs'), 'native'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true })
    let out = ''
    const timer = setTimeout(() => reject(Error('The local server did not start')), 10000)
    server.stdout.on('data', d => { out += d; const port = parseInt(out, 10); if (port && out.includes('\n')) { clearTimeout(timer); resolve(port) } })
    server.on('exit', code => { clearTimeout(timer); if (!base) reject(Error('The local server exited (' + code + ')')) })
  })
}

const emit = (name, text = '') => { if (win && !win.isDestroyed()) win.webContents.send('relay:event', name, text) }

function openVoice(provider) {
  // RELAY_VOICE_URL: tests point the voice window at a local page instead of the real site.
  const url = process.env.RELAY_VOICE_URL ? process.env.RELAY_VOICE_URL.replace('{base}', base) : PROVIDERS[provider] || PROVIDERS.chat
  if (voice && !voice.isDestroyed()) { if (voice.provider !== provider) { voice.provider = provider; voice.loadURL(url) } if (!HIDDEN) { voice.show(); voice.focus() } return }
  voice = new BrowserWindow({ width: 520, height: 820, title: 'Interviewer voice', autoHideMenuBar: true, show: !HIDDEN, webPreferences: { partition: 'persist:voice', contextIsolation: true, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } })
  voice.provider = provider
  // Sign-in popups stay inside the voice session; anything else opens in the normal browser.
  voice.webContents.setWindowOpenHandler(({ url }) => {
    try { if (VOICE_HOSTS.test(new URL(url).hostname)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: 'persist:voice' } } } } catch { }
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  voice.on('closed', () => { voice = null; emit('voiceClosed') })
  voice.loadURL(url)
  emit('voiceOpen', provider)
}

async function main() {
  await app.whenReady()
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Relay', submenu: [{ label: 'Check for Updates…', click: () => { emit('showUpdates'); updater?.check() } }, { type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'quit' }] },
    { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
  ]))
  let port
  try { port = await startServer() } catch (e) { dialog.showErrorBox('Relay could not start', e.message); return app.quit() }
  base = `http://127.0.0.1:${port}`
  const origin = base

  // The voice site needs the microphone; Relay's own page needs it for transcription.
  session.fromPartition('persist:voice').setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'clipboard-sanitized-write', 'fullscreen'].includes(perm)))
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((wc, perm, cb, details) => cb((details.requestingUrl || '').startsWith(origin + '/') && ['media', 'display-capture', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen'].includes(perm)))
  ses.setPermissionCheckHandler((wc, perm, requestingOrigin) => requestingOrigin === origin && ['media', 'clipboard-sanitized-write', 'clipboard-read'].includes(perm))
  // "Link audio" (getDisplayMedia): capture the voice window, or the whole computer's sound on Windows.
  ses.setDisplayMediaRequestHandler(async (req, cb) => {
    try {
      if (audioMode === 'window') {
        if (!voice || voice.isDestroyed()) return cb({})
        const frame = voice.webContents.mainFrame
        return cb({ video: frame, audio: frame })
      }
      const [screen] = await desktopCapturer.getSources({ types: ['screen'] })
      if (!screen) return cb({})
      cb(process.platform === 'win32' ? { video: screen, audio: 'loopback' } : { video: screen })
    } catch { cb({}) }
  })

  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1000, minHeight: 640, title: 'Relay', show: false, backgroundColor: nativeTheme.shouldUseDarkColors ? '#191c1b' : '#f0f1ee',
    icon: path.join(WEB, 'icon-512.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  })
  if (!HIDDEN) win.once('ready-to-show', () => win.show())
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(origin + '/')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url) } })
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url) && !url.startsWith(origin)) shell.openExternal(url); return { action: 'deny' } })
  win.on('closed', () => { win = null; app.quit() })

  host = createHost({
    emit,
    reveal: dir => shell.openPath(dir),
    copy: text => clipboard.writeText(text),
    save: async (name, text) => { const r = await dialog.showSaveDialog(win, { defaultPath: name }); if (!r.canceled && r.filePath) fs.writeFileSync(r.filePath, text) },
    cliSource: path.join(WEB, 'relay-cli.mjs'),
    runtime: process.env.APPIMAGE || process.execPath,
  })
  updater = createUpdater(emit)
  ipcMain.on('relay:op', (e, msg) => {
    if (e.senderFrame !== win?.webContents.mainFrame || !e.senderFrame.url.startsWith(origin + '/')) return
    const { op, text = '' } = msg || {}
    if (op === 'open') return openVoice(text)
    if (op === 'audioMode') { audioMode = text === 'system' ? 'system' : 'window'; return }
    if (op === 'theme') { nativeTheme.themeSource = ['light', 'dark'].includes(text) ? text : 'system'; return }
    if (op === 'updateStart') return updater.start(text === 'on')
    if (op === 'updateAuto') return updater.setAuto(text === 'on')
    if (op === 'updateCheck') return updater.check()
    if (op === 'updateInstall') return updater.install()
    if (op === 'voiceState') return emit(voice && !voice.isDestroyed() ? 'voiceOpen' : 'voiceClosed', voice?.provider || '')
    host.op(op, text)
  })
  await win.loadURL(base + '/')
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
app.on('window-all-closed', () => app.quit())
app.on('will-quit', () => { host?.dispose(); try { server?.kill() } catch { } })
main()
