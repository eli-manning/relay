// Relay's shell: the sidebar, moving between pages, the keyboard, and starting up.
import { $, $$, h, data, loadData, saveData, isMac, os, toast, bus, applyTheme } from './core.js'
import { view, go, setMover, kbd } from './shell.js'
import { home } from './home.js'
import { practice } from './practice.js'
import { setup, closePreview } from './setup.js'
import { positionsPage, jobPage, recordPractice } from './positions.js'
import { history } from './progress.js'
import { review } from './review.js'
import { library } from './prepare.js'
import { deck } from './deck.js'
import { settings } from './settings.js'
import { command, PAGES } from './command.js'
import { openRoom, roomActive } from './room.js'
import { welcome, tour, isNew } from './welcome.js'
import { startUpdates, updateBadge } from './updates.js'

// Five slanted bars, like a voice; the peak is yellow. The app icons are the same five lines (tools/icons.mjs).
const BARS = ['M138 211 118 301', 'M211 168 172 343', 'M285 123 226 388', 'M335 183 303 328', 'M391 221 375 291']
const BRAND_MARK = `<svg viewBox="96 101 318 309" aria-hidden="true" fill="none" stroke-width="40" stroke-linecap="round">${BARS.map((d, i) => `<path d="${d}" stroke="var(--${i === 2 ? 'mark2' : 'ink'})"/>`).join('')}</svg>`
const nav = h('nav.side', { 'aria-label': 'Main' },
  h('button.brand', { onclick: () => go('home'), 'aria-label': 'Relay, home' }, h('span.brandmark', { html: BRAND_MARK }), h('b', 'Relay')),
  PAGES.map(([id, label]) => h('button.navbtn', { 'data-go': id, onclick: () => go(id) }, label)),
  h('button.navbtn.find', { onclick: command }, 'Search', kbd(os === 'darwin' ? '⌘K' : 'Ctrl K')), updateBadge())

/** Where we are. The trail lets Back return to the page you came from, at the same scroll position. */
let here = 'home', hereArg
const trail = [], LIT = { setup: 'new', job: 'positions', review: 'history' }
const pages = { home, new: practice, setup, positions: positionsPage, job: jobPage, history, library, settings, review }
function show(where, arg, top = 0) {
  if (where === 'new' && arg) where = 'setup'
  if (!pages[where]) where = 'home'
  here = where; hereArg = arg
  for (const b of $$('.navbtn[data-go]')) { const on = b.dataset.go === (LIT[where] || where); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current') }
  document.body.classList.remove('inroom'); closePreview()
  const v = view(); v.className = 'page'; v.dataset.page = where; delete v.dataset.state; delete v.dataset.coach
  const done = pages[where](arg); v.scrollTop = top
  if (nav.contains(document.activeElement)) { v.tabIndex = -1; v.focus({ preventScroll: true }) }      // so Enter acts on the page, not the sidebar again
  if (done?.then) done.then(() => { if (here === where) v.scrollTop = top })
}
setMover((where, arg, { keep = false } = {}) => {
  if (where === 'room') return enterRoom(arg.setup, arg.rec)
  if (where === 'back') { const last = trail.pop() || { where: LIT[here] || 'home' }; return show(last.where, last.arg, last.top) }
  const top = view().scrollTop
  if (!keep && (where !== here || arg !== hereArg)) { trail.push({ where: here, arg: hereArg, top }); if (trail.length > 30) trail.shift() }
  show(where, arg, keep ? top : 0)
})

function enterRoom(setup, rec) {
  closePreview(); document.body.classList.add('inroom'); here = 'room'
  openRoom(setup, { resume: rec, onEnd: id => { document.body.classList.remove('inroom'); trail.length = 0; if (id && setup.positionId && setup.roundId) recordPractice(setup.positionId, setup.roundId, id); if (id) { trail.push({ where: 'home' }); show('review', id) } else show('home') } })
}

// Enter starts the thing this page is for: Home, then setup, then the interview. ⌘K searches.
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && here !== 'room') { e.preventDefault(); return command() }
  if (e.metaKey || e.ctrlKey || e.altKey || here === 'room' || document.querySelector('dialog[open]') || $('.ddmenu:popover-open')) return
  if (e.target.closest?.('input,textarea,select,[contenteditable=true]')) return
  if (e.key === 'Enter' && !e.repeat && !e.defaultPrevented && (!e.target.closest?.('button,summary,a') || e.target.matches('.dock [aria-pressed=true]'))) {   // already where that button leads: go on
    const b = $('#view [data-enter]'); if (b) { e.preventDefault(); b.click() } }
  if (here === 'home') home.key?.(e)
  if (here === 'library') deck.key?.(e)
})

// ───────────── boot ─────────────
bus.on('native:dataChanged', async () => { if (roomActive()) return; const typing = $('#view')?.contains(document.activeElement) && document.activeElement.matches('input,textarea'); await loadData(); applyTheme(); if (!['review', 'setup'].includes(here) && !typing && !$('dialog[open]')) go(here, hereArg, { keep: true }); toast('Updated from your AI') })
async function boot() {
  await loadData(); applyTheme()
  // The interview date used to live in Settings. It belongs on the job it is for.
  const pr = data.profile, owner = pr.targetDate && data.positions.find(x => x.company && x.company.toLowerCase() === (pr.target || '').toLowerCase())
  if (owner && !owner.nextDate) { owner.nextDate = pr.targetDate; saveData() }
  document.documentElement.classList.toggle('mac', isMac); document.body.prepend(nav)
  show('home'); startUpdates(); if (isNew()) welcome()
}
bus.on('tour', tour)
boot()
