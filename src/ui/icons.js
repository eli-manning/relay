// The few icons Relay uses, only where they are controls or navigation. In the Mac app these are Apple's
// SF Symbols, drawn by the app itself (window.__symbols, see main.swift). Elsewhere: Lucide line icons
// (https://lucide.dev), ISC License, Copyright (c) Lucide Contributors.
import { h } from './core.js'
const PATHS = {
  "house": "<path d='M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' /> <path d='M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' />",
  "circle-plus": "<circle cx='12' cy='12' r='10' /> <path d='M8 12h8' /> <path d='M12 8v8' />",
  "briefcase": "<path d='M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16' /> <rect width='20' height='14' x='2' y='6' rx='2' />",
  "clock": "<circle cx='12' cy='12' r='10' /> <path d='M12 6v6l4 2' />",
  "book-open": "<path d='M12 5v16' /> <path d='M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z' />",
  "settings": "<path d='M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915' /> <circle cx='12' cy='12' r='3' />",
  "tablet": "<rect width='16' height='20' x='4' y='2' rx='2' ry='2' /> <line x1='12' x2='12.01' y1='18' y2='18' />",
  "chevron-left": "<path d='m15 18-6-6 6-6' />",
  "chevron-right": "<path d='m9 18 6-6-6-6' />",
  "pause": "<rect x='14' y='3' width='5' height='18' rx='1' /> <rect x='5' y='3' width='5' height='18' rx='1' />",
  "play": "<path d='M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z' />",
  "x": "<path d='M18 6 6 18' /> <path d='m6 6 12 12' />",
  "check": "<path d='M20 6 9 17l-5-5' />"
}

export function icon(name, size = 17) {
  const symbol = globalThis.__symbols?.[name]
  if (symbol) return h('span.ico.sf', { 'aria-hidden': 'true', style: { width: size + 3 + 'px', height: size + 3 + 'px', '--m': `url(${symbol})` } })
  return h('span.ico', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] || ''}</svg>` })
}
