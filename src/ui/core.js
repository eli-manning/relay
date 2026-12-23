// Shared helpers: DOM building, storage, the native bridge and a tiny event bus.
import { personId } from '../people.js'
import { fixLocations } from './locations.js'

export const $ = (sel, root = document) => root.querySelector(sel)
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]

/** h('div.card#id', {onclick}, children...) builds an element. Strings become text nodes. */
export function h(tag, props, ...kids) {
  const [, name = 'div', rest = ''] = tag.match(/^([a-z0-9-]*)(.*)$/i)
  const el = document.createElement(name || 'div')
  for (const part of rest.match(/[.#][\w-]+/g) || []) {
    if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1)
  }
  if (props != null && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, x); else el.style[p] = x }
    else if (k === 'html') el.innerHTML = v
    else if (k in el && k !== 'list' && k !== 'form') el[k] = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid))
  return el
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
export const mmss = s => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') }
export const day = d => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
export const sleep = ms => new Promise(r => setTimeout(r, ms))

// ---- event bus ----
const listeners = {}
export const bus = {
  on(name, fn) { (listeners[name] ||= new Set()).add(fn); return () => listeners[name].delete(fn) },
  emit(name, data) { for (const fn of listeners[name] || []) try { fn(data) } catch (e) { console.error(e) } },
}

// ---- native bridge ----
const win = typeof window === 'undefined' ? {} : window   // also loaded by the Node CLI
// Mac: WKWebView message handler. Windows / Linux: the Electron preload (desktop/preload.cjs).
const bridge = win.webkit?.messageHandlers?.relay || win.relayHost
export const isNative = !!bridge
/** 'mac' (Swift app), 'desktop' (Electron app on Windows / Linux) or 'web' (a browser tab). */
export const host = win.webkit?.messageHandlers?.relay ? 'mac' : win.relayHost ? 'desktop' : 'web'
export const isMac = host === 'mac'
export const os = win.relayHost?.platform || (isMac ? 'darwin' : /Win/.test(win.navigator?.platform || '') ? 'win32' : /Mac/.test(win.navigator?.platform || '') ? 'darwin' : 'linux')
export function mac(op, text = '') { bridge?.postMessage({ op, text: typeof text === 'string' ? text : JSON.stringify(text) }) }
const waiting = {}
win.nativeEvent = (op, text) => {
  if (op === 'got') { const i = text.indexOf('\n'); const key = text.slice(0, i); waiting[key]?.(text.slice(i + 1)); delete waiting[key]; return }
  bus.emit('native', { op, text })
  bus.emit('native:' + op, text)
}
win.relayHost?.onEvent((op, text) => win.nativeEvent(op, text))

// ---- storage: files in Relay's support folder in the apps, localStorage in a browser ----
export const store = {
  async get(key, fallback = null) {
    let raw
    if (isNative) raw = await new Promise(r => { waiting[key] = r; mac('get', key); setTimeout(() => { if (waiting[key]) { delete waiting[key]; r('') } }, 4000) })
    else raw = localStorage.getItem('relay:' + key)
    if (!raw) return fallback
    try { return JSON.parse(raw) } catch { return fallback }
  },
  put(key, value) {
    const text = JSON.stringify(value)
    if (isNative) mac('put', key + '\n' + text); else localStorage.setItem('relay:' + key, text)
  },
}

/** Persisted app data: profile, sessions index, stories, question progress. */
export const data = {
  profile: { name: '', target: '', targetDate: '', role: '', resume: '', job: '' },
  sessions: [],      // summaries; full records under session:<id>
  positions: [],     // jobs with their interview rounds
  stories: [],
  progress: {},      // question id -> {n, ease, got, last, due}
  ready: {},         // job id (or 'any') -> { checklist item: true }
  picked: {},        // job id (or 'any') -> [questions to bring]
  asks: [],          // questions to ask interviewers
  settings: { provider: 'chat', person: 'owen', voicePairs: {}, coach: true, captions: true, sounds: true, theme: 'system', prepDays: true },
}
/** Relay used to offer made-up jobs and interviews to look around with. They're gone, so take out any that are still there. */
function dropSamples() {
  const mine = x => x.sample !== true, old = data.sessions.filter(x => !mine(x))
  if (!old.length && data.positions.every(mine)) return
  for (const x of old) store.put('session:' + x.id, null)
  data.sessions = data.sessions.filter(mine); data.positions = data.positions.filter(mine)
  saveData()
}
export async function loadData() {
  data.positions = []
  const saved = await store.get('data', {})
  for (const k of Object.keys(data)) if (saved[k] != null) data[k] = Array.isArray(data[k]) ? saved[k] : (typeof data[k] === 'object' ? { ...data[k], ...saved[k] } : saved[k])
  data.settings.person = personId(data.settings.person)
  data.positions.forEach(fixLocations)
  dropSamples()
  return data
}
let saveTimer
export function saveData() { clearTimeout(saveTimer); saveTimer = setTimeout(() => store.put('data', data), 150) }

// ---- light and dark ----
const night = win.matchMedia?.('(prefers-color-scheme: dark)')
export const isDark = () => document.documentElement.dataset.theme === 'dark'
/** Follows the computer unless Settings says otherwise. index.html reads the same key, so the first paint is already right. */
export function applyTheme() {
  const want = data.settings.theme || 'system', now = want === 'system' ? (night?.matches ? 'dark' : 'light') : want
  try { localStorage.setItem('relay-theme', want) } catch { }
  mac('theme', want)
  if (document.documentElement.dataset.theme === now) return
  document.documentElement.dataset.theme = now; bus.emit('theme', now)
}
night?.addEventListener('change', () => { if ((data.settings.theme || 'system') === 'system') applyTheme() })

export async function copyText(text) {
  if (isNative) { mac('copy', text); return true }
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}

/** A short message at the bottom. With an action (`{ label, run }`) it stays longer so there is time to press it. */
export function toast(text, kind = '', action = null) {
  document.querySelectorAll('.toast').forEach(t => t.remove())
  const t = h('div.toast' + (kind ? '.' + kind : '') + (action ? '.act' : ''), { role: 'status' }, text, action ? h('button.link', { onclick: () => { action.run(); t.remove() } }, action.label) : null)
  document.body.append(t)
  requestAnimationFrame(() => t.classList.add('show'))
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400) }, action ? 7000 : 2600)
}

export function modal(title, body, actions = []) {
  const d = h('dialog.modal', h('h2', title), body, h('div.actions', actions.map(a => h('button' + (a.kind ? '.' + a.kind : ''), { onclick: async () => { if ((await a.run?.()) !== false) d.close() } }, a.label))))
  d.addEventListener('close', () => d.remove())
  document.body.append(d); d.showModal(); return d
}

// ---- small controls shared by every screen ----
/** Many wide logos are a symbol, a gap, then the name. In a small square the symbol alone reads better, so cut it out. */
function symbolOf(img) {
  try {
    const H = 160, W = Math.round(H * img.naturalWidth / img.naturalHeight), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })
    c.width = W; c.height = H; g.drawImage(img, 0, 0, W, H)
    const px = g.getImageData(0, 0, W, H).data, inked = x => { for (let y = 0; y < H; y += 2) if (px[(y * W + x) * 4 + 3] > 60) return true; return false }
    const runs = []; for (let x = 0, from = -1; x <= W; x++) { const on = x < W && inked(x); if (on && from < 0) from = x; if (!on && from >= 0) { runs.push([from, x]); from = -1 } }
    if (runs.length < 3) return ''
    const gaps = runs.slice(1).map((r, i) => r[0] - runs[i][1]), rest = Math.max(...gaps.slice(1)), [a, b] = runs[0], w = b - a
    if (gaps[0] < rest * 1.4 || w < H * .4 || w > H * 1.5) return ''
    const out = document.createElement('canvas'); out.width = w; out.height = H; out.getContext('2d').drawImage(c, a, 0, w, H, 0, 0, w, H)
    return out.toDataURL()
  } catch { return '' }
}
/** A company's logo on a tile, or its first letter while there is none. Light logos get a dark tile. */
export function companyLogo(name, site = '', size = '') {
  const el = h('span.logo' + (size ? '.' + size : ''), { 'aria-hidden': 'true' }, h('span', (String(name || '').trim()[0] || '?').toUpperCase()))
  if (!name) return el
  const img = new Image()
  img.alt = ''
  img.onload = () => {
    const wide = img.naturalWidth > img.naturalHeight * 1.6, mark = wide && symbolOf(img)
    if (mark) { el.classList.add('has'); img.onload = null; img.src = mark; el.replaceChildren(img); return }
    try {
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 32; g.drawImage(img, 0, 0, 32, 32)
      const px = g.getImageData(0, 0, 32, 32).data; let light = 0, solid = 0
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 128) { solid++; if (px[i] + px[i + 1] + px[i + 2] > 660) light++ }
      if (solid > 1000) el.classList.add('full')                       // fills its square: no padding needed
      else if (light > solid * .8) el.classList.add('ondark')
    } catch { }
    if (wide) el.classList.add('wide')
    el.classList.add('has'); el.replaceChildren(img)
  }
  img.src = '/api/logo?' + new URLSearchParams({ name, site })
  return el
}
/** Two to five choices side by side. The thumb slides to the pick. */
export function segmented(options, value, set, label) {
  const el = h('div.segmented', { role: 'radiogroup', 'aria-label': label || null }, h('i.thumb')), n = options.length
  const paint = v => { const i = Math.max(0, options.findIndex(o => o[0] === v)); el.style.setProperty('--i', i); [...el.querySelectorAll('button')].forEach((b, k) => { b.setAttribute('aria-checked', String(k === i)); b.classList.toggle('on', k === i) }) }
  el.style.setProperty('--n', n); el.append(...options.map(([v, text], k) => h('button', { role: 'radio', type: 'button', 'data-value': v, onclick: () => { paint(v); set(v) } }, text)))
  paint(value); return el
}
export const toggle = (on, set) => h('input.switch', { type: 'checkbox', role: 'switch', checked: !!on, onchange: e => set(e.target.checked) })
