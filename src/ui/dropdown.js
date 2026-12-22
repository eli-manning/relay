// Relay's own dropdown. Replaces <select> everywhere so menus match the app.
// dropdown([[value, label, hint?], …, '—' or {group:'Name'} or {value, label, hint?, dot?, icon?: () => element}], value, onChange, {placeholder, search, small, className, id, hidden})
// The element behaves like a select: el.value reads/writes, and it fires 'change'.
import { h } from './core.js'

const chevron = () => h('span.ddchev', { html: '<svg viewBox="0 0 12 12" width="12" height="12"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' })

function norm(options) {
  return options.map(o => {
    if (Array.isArray(o)) return { value: String(o[0]), label: String(o[1]), hint: o[2] != null ? String(o[2]) : undefined }
    if (typeof o === 'object' && o) return o.value != null ? { ...o, value: String(o.value), label: String(o.label ?? o.value) } : o
    return { sep: true }
  })
}

export function dropdown(options, value, onChange = () => { }, opts = {}) {
  let items = norm(options)
  let pickable = items.filter(i => i.value != null)
  let current = value == null ? '' : String(value)

  const dot = h('i.dddot', { hidden: true }), pic = h('span.ddpic', { hidden: true })
  const label = h('span.ddlabel')
  const btn = h('button.ddbtn', { type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', disabled: !!opts.disabled, 'aria-label': opts.label || null }, dot, pic, label, chevron())
  const el = h('div.dd' + (opts.small ? '.small' : ''), { id: opts.id || null, hidden: opts.hidden || false }, btn)
  if (opts.className) for (const c of opts.className.split(/\s+/).filter(Boolean)) el.classList.add(c)

  const paint = () => {
    const it = pickable.find(i => i.value === current)
    label.textContent = it ? it.label : (opts.placeholder || 'Choose…')
    label.classList.toggle('ph', !it)
    if (it?.dot) { dot.style.background = it.dot; dot.hidden = false } else { dot.hidden = true }
    pic.replaceChildren(...(it?.icon ? [it.icon()] : [])); pic.hidden = !it?.icon
    btn.title = it?.hint ? `${it.label} — ${it.hint}` : (it?.label || '')
  }

  Object.defineProperty(el, 'value', {
    get: () => current,
    set: v => { current = v == null ? '' : String(v); paint() },
  })
  Object.defineProperty(el, 'disabled', {
    get: () => btn.disabled,
    set: v => { btn.disabled = !!v; if (v) close(false) },
  })
  el.setOptions = list => { items = norm(list); pickable = items.filter(i => i.value != null); paint() }
  el.focus = o => btn.focus(o)
  paint()

  let menu = null, active = -1, query = ''

  const outside = e => { if (menu && !menu.contains(e.target) && !el.contains(e.target)) close(false) }
  const onScroll = e => { if (menu && !menu.contains(e.target)) close(false) }
  const onResize = () => close(false)

  const close = (refocus = false) => {
    if (!menu) return
    document.removeEventListener('pointerdown', outside, true)
    document.removeEventListener('scroll', onScroll, true)
    removeEventListener('resize', onResize)
    try { menu.hidePopover?.() } catch { }
    menu.remove()
    menu = null
    el.classList.remove('open')
    btn.setAttribute('aria-expanded', 'false')
    if (refocus) btn.focus({ preventScroll: true })
  }

  const choose = it => {
    const changed = it.value !== current
    current = it.value
    paint()
    close(true)
    if (changed) {
      onChange(current)
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }

  const open = () => {
    if (btn.disabled) return
    if (menu) return close(true)
    const showSearch = opts.search ?? pickable.length > 9
    const list = h('div.ddlist', { role: 'listbox' })
    const search = showSearch ? h('input.ddsearch', { type: 'text', placeholder: 'Search…', autocomplete: 'off', spellcheck: false, oninput: e => { query = e.target.value.toLowerCase(); draw() } }) : null
    menu = h('div.ddmenu', { popover: 'manual' }, search, list)
    const rows = []
    const setActive = n => {
      active = n
      rows.forEach((r, k) => r.classList.toggle('act', k === n))
      rows[n]?.scrollIntoView({ block: 'nearest' })
    }
    const draw = () => {
      rows.length = 0
      const nodes = []
      for (const i of items) {
        if (i.group) { if (!query) nodes.push(h('div.ddgroup', i.group)); continue }
        if (i.sep) { if (!query) nodes.push(h('div.ddsep')); continue }
        if (query && !(i.label + ' ' + (i.hint || '')).toLowerCase().includes(query)) continue
        const row = h('div.ddopt' + (i.value === current ? '.on' : ''), {
          role: 'option',
          'aria-selected': i.value === current ? 'true' : 'false',
          onmousedown: e => e.preventDefault(),
          onclick: () => choose(i),
          onmousemove: () => setActive(rows.indexOf(row)),
        },
          i.dot ? h('i.dddot', { style: { background: i.dot } }) : null, i.icon ? i.icon() : null,
          h('span.ddtext', i.label),
          i.hint ? h('small.ddhint', i.hint) : null,
          i.value === current ? h('b.ddtick', '✓') : null)
        row._it = i
        rows.push(row)
        nodes.push(row)
      }
      if (!nodes.length) nodes.push(h('div.ddempty', 'No matches'))
      list.replaceChildren(...nodes)
      setActive(rows.length ? Math.max(0, rows.findIndex(r => r._it.value === current)) : -1)
    }
    const key = e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (rows.length) setActive(Math.min(rows.length - 1, active + 1)) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (rows.length) setActive(Math.max(0, active - 1)) }
      else if (e.key === 'Home') { e.preventDefault(); if (rows.length) setActive(0) }
      else if (e.key === 'End') { e.preventDefault(); if (rows.length) setActive(rows.length - 1) }
      else if (e.key === 'Enter') { e.preventDefault(); if (rows[active]) choose(rows[active]._it) }
      else if (e.key === 'Escape') { e.preventDefault(); close(true) }
      else if (e.key === 'Tab') { close(false) }
      else if (!search && e.key.length === 1) {
        const n = rows.findIndex(r => r._it.label.toLowerCase().startsWith(e.key.toLowerCase()))
        if (n >= 0) setActive(n)
      }
    }
    menu.addEventListener('keydown', key)
    query = ''
    draw()
    const host = el.closest('dialog') || document.body
    host.append(menu)
    try { menu.showPopover?.() } catch { }
    place()
    el.classList.add('open')
    btn.setAttribute('aria-expanded', 'true')
    if (search) search.focus({ preventScroll: true })
    else { list.tabIndex = -1; list.focus({ preventScroll: true }) }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('scroll', onScroll, true)
    addEventListener('resize', onResize)
  }

  const place = () => {
    if (!menu) return
    const r = btn.getBoundingClientRect()
    const vh = innerHeight, vw = innerWidth
    const below = vh - r.bottom - 12, above = r.top - 12
    const up = below < 220 && above > below
    const minW = Math.max(r.width, 190)
    const left = Math.max(8, Math.min(r.left, vw - minW - 8))
    Object.assign(menu.style, {
      left: left + 'px',
      minWidth: Math.min(minW, vw - 16) + 'px',
      maxWidth: Math.min(Math.max(r.width, 360), vw - 16) + 'px',
      maxHeight: Math.max(120, Math.min(360, up ? above : below)) + 'px',
      top: up ? '' : (r.bottom + 6) + 'px',
      bottom: up ? (vh - r.top + 6) + 'px' : '',
    })
    if (left + menu.offsetWidth > vw - 8) menu.style.left = Math.max(8, Math.min(r.right, vw - 8) - menu.offsetWidth) + 'px'      // long rows: line up with the button's right edge instead
  }

  btn.addEventListener('click', open)
  btn.addEventListener('keydown', e => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault()
      if (!menu) open()
    }
  })
  return el
}

/** A quiet "more" button. items: [[label, run], …] */
export function menu(items, label = 'More') {
  const pop = h('div.ddmenu.moremenu', { popover: 'auto', role: 'menu' }, items.filter(Boolean).map(([text, run]) => h('button.ddopt', { role: 'menuitem', onclick: () => { pop.hidePopover(); run() } }, text)))
  const btn = h('button.icon', { 'aria-label': label, title: label, html: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>', 'aria-haspopup': 'menu', onclick: () => { pop.showPopover(); const r = btn.getBoundingClientRect(); pop.style.top = Math.min(r.bottom + 4, innerHeight - pop.offsetHeight - 8) + 'px'; pop.style.left = Math.max(8, r.right - pop.offsetWidth) + 'px' } })
  return h('span.more', btn, pop)
}
