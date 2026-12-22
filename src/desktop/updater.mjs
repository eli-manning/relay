// Updates for Windows and Linux, from Relay's GitHub releases. The Mac app has its own (native/Updater.swift); the page sees the same states.
import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import updaterPkg from 'electron-updater'
const { autoUpdater } = updaterPkg

export function createUpdater(emit) {
  const current = app.getVersion(), say = (state, version = '', message = '') => emit('update', JSON.stringify({ state, current, version, message }))
  // A copy run from source, or an unpacked folder, has nothing to replace.
  const able = app.isPackaged && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml')) && (process.platform === 'win32' || !!process.env.APPIMAGE || fs.existsSync(path.join(process.resourcesPath, 'package-type')))
  // Installing a .deb asks for a password, so that only happens when someone presses the button.
  const quiet = process.platform === 'win32' || !!process.env.APPIMAGE
  let auto = true, asked = false, ready = '', timer = null, busy = false
  if (able) {
    autoUpdater.autoDownload = true; autoUpdater.autoInstallOnAppQuit = quiet; autoUpdater.logger = process.env.RELAY_LOG ? console : null
    // Tests offer their own releases from this computer.
    if (process.env.RELAY_UPDATE_URL) autoUpdater.setFeedURL({ provider: 'generic', url: process.env.RELAY_UPDATE_URL })
    autoUpdater.on('update-available', i => say('downloading', i.version))
    autoUpdater.on('update-not-available', () => { busy = false; say('none') })
    autoUpdater.on('update-downloaded', i => { busy = false; ready = i.version; say('ready', ready); if (process.env.RELAY_UPDATE_TEST) install() })
    autoUpdater.on('error', e => { busy = false; asked ? say('error', '', /net::|ENOTFOUND|ECONN|ETIMEDOUT|404/.test(e.message) ? 'GitHub didn’t answer. Try again later.' : 'The update didn’t work. You can download it from GitHub instead.') : say('idle') })
  }
  function check(byHand) {
    if (!able) return say('off')
    if (ready) return say('ready', ready)
    if (busy) return
    busy = true; asked = byHand; if (byHand) say('checking')
    autoUpdater.checkForUpdates().catch(() => { })   // also reported through 'error'
  }
  function install() { if (!ready) return; say('installing', ready); setTimeout(() => autoUpdater.quitAndInstall(true, true), 300) }
  return {
    start(on) { auto = on; autoUpdater.autoInstallOnAppQuit = quiet && on; if (!able) return say('off'); say('idle'); if (ready) return say('ready', ready); if (auto) check(false); clearInterval(timer); timer = setInterval(() => auto && check(false), 4 * 36e5) },
    setAuto(on) { auto = on; autoUpdater.autoInstallOnAppQuit = quiet && on; if (on) check(false) },
    check: () => check(true), install,
  }
}
