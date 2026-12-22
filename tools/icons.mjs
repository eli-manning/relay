// Draws every app icon from the logo. node tools/icons.mjs   (the .icns step needs macOS)
import sharp from 'sharp'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
// Five slanted bars, like a voice. The tallest one, the peak, is yellow. Drawn on a 512 grid; the sidebar uses the same five lines.
const BARS = [[138, 211, 118, 301], [211, 168, 172, 343], [285, 123, 226, 388], [335, 183, 303, 328], [391, 221, 375, 291]]
const mark = BARS.map(([a, b, c, d], i) => `<path d="M${a} ${b} ${c} ${d}" stroke="${i === 2 ? '#ffd84a' : '#fff'}" stroke-width="39.5" stroke-linecap="round"/>`).join('')
/** tile: rounded, with the margin app icons need. Otherwise it fills the square and the phone rounds it. */
const svg = tile => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#2b312e"/><stop offset="1" stop-color="#151817"/></linearGradient></defs>${tile ? '<rect x="38" y="38" width="436" height="436" rx="98" fill="url(#g)"/>' : '<rect width="512" height="512" fill="url(#g)"/>'}${mark}</svg>`)
const png = (tile, px, file) => sharp(svg(tile)).resize(px, px).png().toFile(file)
await Promise.all([png(false, 180, 'web/icon-180.png'), png(true, 512, 'web/icon-512.png'), png(true, 512, 'desktop/icon.png')])
if (process.platform === 'darwin') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-')) + '/Relay.iconset'; fs.mkdirSync(dir)
  await Promise.all([16, 32, 128, 256, 512].flatMap(n => [png(true, n, `${dir}/icon_${n}x${n}.png`), png(true, n * 2, `${dir}/icon_${n}x${n}@2x.png`)]))
  execFileSync('iconutil', ['-c', 'icns', dir, '-o', 'native/bundle/Relay.icns'])
}
