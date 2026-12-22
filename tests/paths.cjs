// Relay's real support folder on this OS (tests only read the speech model cache from it).
const os = require('os'), path = require('path')
exports.support = process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'Relay') : process.platform === 'win32' ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Relay') : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'Relay')
// Chromium for the browser tests: CHROMIUM, the Mac dev copy, or Playwright's own download (CI).
const fs = require('fs'), mac = path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium-1140/chrome-mac/Chromium.app/Contents/MacOS/Chromium')
exports.chromium = process.env.CHROMIUM || (fs.existsSync(mac) ? mac : undefined)
// 3D: the Mac's graphics card, or drawn in software elsewhere, because build machines have no graphics card.
exports.gl = process.platform === 'darwin' && !process.env.SOFT_GL ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
/** Start as someone who has been through the first-run walkthrough. */
exports.returning = p => p.addInitScript(() => { const d = JSON.parse(localStorage['relay:data'] || '{}'); (d.settings ||= {}).welcomed = true; localStorage['relay:data'] = JSON.stringify(d) })
