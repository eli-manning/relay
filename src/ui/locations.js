// Where a job is. One application can cover several places: the first is your favorite. Pure, shared with the CLI.
const REGIONS = new Set(('al ak az ar ca co ct de fl ga hi id il in ia ks ky me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc ' +
  'uk us usa on bc qc ab nsw vic qld').split(' '))
const NAMES = new Set(['alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire', 'new jersey', 'new mexico', 'north carolina', 'north dakota', 'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota', 'tennessee', 'texas', 'utah', 'vermont', 'virginia', 'west virginia', 'wisconsin', 'wyoming',
  'united states', 'united kingdom', 'england', 'scotland', 'wales', 'ireland', 'france', 'germany', 'spain', 'portugal', 'italy', 'netherlands', 'belgium', 'switzerland', 'austria', 'sweden', 'norway', 'denmark', 'finland', 'poland', 'israel', 'india', 'japan', 'south korea', 'korea', 'china', 'taiwan', 'australia', 'new zealand', 'canada', 'ontario', 'quebec', 'british columbia', 'alberta', 'mexico', 'brazil', 'argentina', 'south africa', 'kenya', 'nigeria', 'uae', 'united arab emirates', 'u.s.', 'u.k.', 'u.s.a.'])
/** Whether `part` finishes the place before it ("Austin, TX") rather than starting another ("Austin, Boston"). */
function finishes(part, before) {
  const t = part.toLowerCase().replace(/\s+\d{5}$/, '').replace(/\s*\(.*\)$/, ''), prev = before.toLowerCase()
  if (t === 'dc' || t === 'd.c.') return /washington$/.test(prev)
  if (t === 'la') return /new orleans|baton rouge|lafayette|shreveport/.test(prev)     // otherwise it is Los Angeles
  if (t === 'washington') return /seattle|bellevue|redmond|kirkland|tacoma|spokane/.test(prev)
  if (/^remote\b/.test(prev)) return t === 'us' || t === 'usa' || NAMES.has(t)
  return REGIONS.has(t) || NAMES.has(t)
}
/** "New York, Seattle or Remote" → three places. "Austin, TX" stays one. */
export function parseLocations(text) {
  const out = []
  for (const chunk of String(text || '').split(/[;|·•\n]|\s*\/\s*|\s+or\s+|\s+and\s+|\s+&\s+/i)) {
    let from = out.length
    for (const part of chunk.split(',').map(s => s.trim()).filter(Boolean)) {
      if (out.length > from && finishes(part, out.at(-1))) out[out.length - 1] += ', ' + part; else out.push(part)
    }
  }
  const seen = new Set()
  return out.map(s => s.replace(/^(or|and)\s+/i, '')).filter(s => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()))
}
/** Sets both fields together: `location` stays the first place, so older data, search and tools keep working. */
export function setLocations(p, list) {
  p.locations = (Array.isArray(list) ? list : parseLocations(list)).map(s => String(s).trim()).filter(Boolean)
  p.location = p.locations[0] || ''
  return p
}
/** Jobs saved before there could be several, or changed since by a tool that only knows `location`. */
export function fixLocations(p) {
  if (!Array.isArray(p.locations) || (p.location || '') !== (p.locations[0] || '')) setLocations(p, p.location || '')
  return p
}
export const locationsOf = p => p?.locations?.length ? p.locations : p?.location ? [p.location] : []
/** One line for a card: "New York", "New York or Seattle", "New York and 3 more". */
export function locationText(p) { const l = locationsOf(p); return l.length > 2 ? `${l[0]} and ${l.length - 1} more` : l.join(' or ') }
export const isRemote = s => /^\s*(fully\s+)?remote\b/i.test(s || '')
