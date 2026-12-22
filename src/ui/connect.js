// Connect your AI: one button per app, or all of them at once. Used in Settings and in the first-run walkthrough.
import { h, mac, isNative, bus, copyText, toast } from './core.js'
import { icon } from './icons.js'

const GROUPS = [['Claude', 'The Claude app and Claude Code', ['claude', 'claude-code']], ['ChatGPT', 'The ChatGPT desktop app and Codex', ['codex']], ['Gemini', 'Antigravity and the Gemini command line', ['antigravity', 'gemini']]]
export const TRY = 'Add this job to Relay and set up my interviews: '

/** @param {{ brief?: boolean }} o  brief leaves out the terminal and by-hand parts */
export function connectAI({ brief = false } = {}) {
  const box = h('div.connectai', h('p.muted', 'Looking for your AI apps…')); let info = null, busy = ''
  const run = (key, ids) => { busy = key; draw(); mac('aiConnect', ids.join(' ')) }
  const draw = () => {
    if (!info) return
    const here = ids => ids.map(id => info.apps.find(a => a.id === id)).filter(a => a?.found)
    const rows = GROUPS.map(([name, about, ids]) => {
      const apps = here(ids), open = apps.filter(a => a.connected !== 'yes'), some = apps.some(a => a.connected !== 'no')
      const end = !apps.length ? h('span.muted', 'Not on this computer') : !open.length ? h('span.connected', icon('check', 15), 'Connected')
        : h('button', { disabled: !!busy, onclick: () => run(name, open.map(a => a.id)) }, busy === name || busy === 'all' ? 'Connecting…' : some ? 'Update' : 'Connect')
      return { open, el: h('div.aiapp', { 'data-ai': name }, h('div', h('b', name), h('small', about)), end) }
    })
    const todo = rows.flatMap(r => r.open.map(a => a.id)), s = info.server, json = JSON.stringify({ mcpServers: { relay: s } }, null, 2), q = JSON.stringify
    const hand = (title, text) => h('div.connectrow', h('div', h('b', title), h('pre.snip', text)), h('button', { onclick: () => copyText(text).then(() => toast('Copied')) }, 'Copy'))
    box.replaceChildren(...[
      h('div.aiapps', rows.map(r => r.el)),
      rows.filter(r => r.open.length).length > 1 ? h('div', h('button.primary', { disabled: !!busy, onclick: () => run('all', todo) }, busy === 'all' ? 'Connecting…' : 'Connect all')) : null,
      brief ? null : h('div.trythis', h('span', 'Restart the app after connecting, then paste a job posting after:', h('q', TRY.trim())), h('button', { onclick: () => copyText(TRY).then(() => toast('Copied')) }, 'Copy')),
      brief ? null : h('div.aiapp', h('div', h('b', 'In the terminal'), h('small', info.command ? 'Type relay to see your jobs, log applications and grade interviews.' : 'Adds a relay command for your jobs, applications and grades.')), info.command ? h('span.connected', icon('check', 15), 'Added') : h('button', { onclick: () => mac('aiCommand') }, 'Add command')),
      brief ? null : h('details.more', h('summary', 'Set it up by hand', icon('chevron-right', 15)),
        hand('Claude app, Antigravity and the Gemini command line', json),
        hand('Claude Code', `claude mcp add -s user relay ${s.env ? '-e ELECTRON_RUN_AS_NODE=1 ' : ''}-- ${q(s.command)} ${s.args.map(a => /^\w+$/.test(a) ? a : q(a)).join(' ')}`),
        hand('ChatGPT and Codex', `[mcp_servers.relay]\ncommand = ${q(s.command)}\nargs = [${s.args.map(a => q(a)).join(', ')}]` + (s.env ? '\nenv = { ELECTRON_RUN_AS_NODE = "1" }' : '')),
        hand('Any other app, from a terminal', `${info.platform === 'win32' ? '& ' : ''}${q(info.shim)} connect`))].filter(Boolean))
  }
  if (!isNative) { box.replaceChildren(h('p.muted', 'Open the Relay app to connect Claude, ChatGPT or Gemini.')); return box }
  const off = bus.on('native:aiStatus', t => { if (info && !box.isConnected) return off(); info = JSON.parse(t); busy = ''; draw() })
  mac('aiStatus'); return box
}
bus.on('native:aiConnected', t => {
  const all = JSON.parse(t), good = all.filter(r => r.ok), bad = all.filter(r => !r.ok && !r.missing)
  toast(bad.length ? `${bad[0].name}: ${bad[0].message}` : good.length === 1 ? `Added to ${good[0].name}. ${good[0].message}` : `Added to ${good.map(r => r.name).join(', ').replace(/, ([^,]*)$/, ' and $1')}. Restart them to use it.`, bad.length ? 'warn' : '')
})
bus.on('native:aiCommand', t => toast(t))
