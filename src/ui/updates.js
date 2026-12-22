// Updates: the app checks GitHub for a newer release and downloads it in the background. This is the part you see:
// a quiet button in the sidebar when one is ready, and a line in Settings. It never interrupts an interview.
import { h, data, saveData, mac, isNative, isMac, bus, toast, toggle, store } from './core.js'
import { line, go } from './shell.js'

export const RELEASES = 'https://github.com/eli-manning/relay/releases'
const openUrl = url => isMac ? mac('openUrl', url) : window.open(url, '_blank', 'noopener')
export const update = { state: 'idle', current: '', version: '', message: '' }     // idle, checking, none, downloading, ready, installing, manual, error, off
const on = () => data.settings.autoUpdate !== false
const install = () => { mac('updateInstall') }

const badge = h('button.updateready', { hidden: true, onclick: install })
export const updateBadge = () => badge
bus.on('native:update', async t => {
  const was = update.state; Object.assign(update, { version: '', message: '' }, JSON.parse(t))
  badge.hidden = !['ready', 'installing'].includes(update.state)
  badge.replaceChildren(h('b', update.state === 'installing' ? 'Restarting…' : 'Update ready'), h('small', `Restart to get ${update.version}`))
  if (update.state === 'idle' && was === 'idle' && update.current) {
    const last = await store.get('version'); if (last !== update.current) store.put('version', update.current)
    if (last && last !== update.current) toast(`Relay is now version ${update.current}.`, '', { label: 'What’s new', run: () => openUrl(`${RELEASES}/tag/v${update.current}`) })
  }
  bus.emit('update')
})
export const startUpdates = () => { if (isNative) mac('updateStart', on() ? 'on' : 'off') }

export function updateRow() {
  if (!isNative) return h('p', 'The Relay app updates itself. In a browser, reload the page after updating the code.')
  const says = () => ({ idle: 'Relay checks when it opens and every few hours.', checking: 'Checking…', none: 'You have the latest version.', downloading: `Downloading ${update.version}…`, ready: `Version ${update.version} is ready. It also installs the next time you quit.`, installing: 'Restarting…', manual: update.message, error: update.message, off: 'This copy can’t update itself. New versions are on GitHub.' })[update.state]
  const text = h('small'), act = h('span.row'), draw = () => {
    text.textContent = says()
    act.replaceChildren(update.state === 'ready' ? h('button.primary', { onclick: install }, 'Restart now') : update.state === 'manual' ? h('button', { onclick: () => openUrl(RELEASES + '/latest') }, 'Get it') : update.state === 'off' ? h('button', { onclick: () => openUrl(RELEASES) }, 'See releases')
      : h('button', { disabled: ['checking', 'downloading', 'installing'].includes(update.state), onclick: () => mac('updateCheck') }, 'Check now'))
  }
  draw(); const el = h('div', h('div.line.updateline', h('span', `Version ${update.current || ''}`, text), act), update.state === 'off' ? null : line('Update automatically', toggle(on(), v => { data.settings.autoUpdate = v; saveData(); mac('updateAuto', v ? 'on' : 'off') }), 'Downloads from GitHub in the background. Your jobs and interviews stay as they are.'))
  const off = bus.on('update', () => { if (!el.isConnected) return off(); draw() }); return el
}

bus.on('native:showUpdates', () => { if (!document.body.classList.contains('inroom')) { go('settings'); document.querySelector('.updateline')?.scrollIntoView({ block: 'center' }) } })
