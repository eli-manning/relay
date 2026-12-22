// Pair an iPad (or any second screen) with the room's whiteboard.
import qrcode from 'qrcode-generator'
import { h, modal, copyText, toast } from './core.js'

function qr(text) { const q = qrcode(0, 'M'); q.addData(text); q.make(); return h('div.qr', { html: q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }) }) }

export async function padDialog() {
  let info
  try { info = await (await fetch('/api/pad-info')).json() } catch { return toast('The board server is not running.', 'warn') }
  if (!info.listening || !info.urls.length) return modal('iPad board unavailable', h('p', `Relay couldn’t open port ${info.port} for the iPad, or this computer has no network. Check that nothing else uses that port and that Wi-Fi or Tailscale is on.`), [{ label: 'OK' }])
  const list = h('div.padurls', info.urls.map(u => h('div.padurl', qr(u.url), h('div', h('b', u.name), h('code', u.url.replace(/k=.*/, 'k=…')), h('button', { onclick: () => copyText(u.url).then(() => toast('Link copied')) }, 'Copy link')))))
  modal('Draw from your iPad', h('div',
    h('p', 'Scan with the iPad camera (same Wi-Fi, or Tailscale anywhere). The board, timer and interviewer appear on the iPad, and everything you draw shows up here and for the interviewer.'),
    list,
    h('ol.small', h('li', 'Open the link in Safari.'), h('li', 'Share → Add to Home Screen, so it opens full screen like an app.'), h('li', 'Draw with Apple Pencil; use two fingers to pan and pinch to zoom. Fingers never draw once the Pencil is used.')),
    h('p.small', 'The link carries a private key. Anyone with it on your network can see and draw on the board, so don’t share it.')),
    [{ label: 'Done', kind: 'primary' }])
}
