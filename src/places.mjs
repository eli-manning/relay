// Where a job is, for the jobs globe: the location typed on the job, else the company's headquarters
// from Wikidata (the same source as the logos). Answers are kept in places.json so each is looked up once.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { siteOf } from './logos.mjs'

// Cities people most often apply in. [names..., lat, lon]
const CITIES = [
  ['new york', 'nyc', 'manhattan', 'brooklyn', 40.71, -74.01], ['san francisco', 'sf', 'bay area', 37.77, -122.42], ['seattle', 47.61, -122.33],
  ['los angeles', 'la', 'santa monica', 34.05, -118.24], ['boston', 'cambridge, ma', 42.36, -71.06], ['chicago', 41.88, -87.63], ['austin', 30.27, -97.74],
  ['denver', 'boulder', 39.74, -104.99], ['washington', 'dc', 'arlington', 'reston', 'mclean', 38.91, -77.04], ['atlanta', 33.75, -84.39],
  ['dallas', 'fort worth', 32.78, -96.8], ['houston', 29.76, -95.37], ['miami', 25.76, -80.19], ['palo alto', 'menlo park', 'mountain view', 'sunnyvale', 'cupertino', 37.42, -122.12],
  ['san jose', 37.34, -121.89], ['oakland', 'berkeley', 37.8, -122.27], ['san diego', 32.72, -117.16], ['irvine', 'orange county', 33.68, -117.83],
  ['riverside', 33.95, -117.4], ['phoenix', 'scottsdale', 'tempe', 33.45, -112.07], ['salt lake city', 'lehi', 40.76, -111.89], ['portland', 45.52, -122.68],
  ['minneapolis', 44.98, -93.27], ['detroit', 'ann arbor', 42.33, -83.05], ['pittsburgh', 40.44, -80], ['philadelphia', 39.95, -75.17], ['raleigh', 'durham', 'research triangle', 35.78, -78.64],
  ['nashville', 36.16, -86.78], ['charlotte', 35.23, -80.84], ['columbus', 39.96, -83], ['st. louis', 'st louis', 38.63, -90.2], ['kansas city', 39.1, -94.58],
  ['las vegas', 36.17, -115.14], ['sacramento', 38.58, -121.49], ['new jersey', 'jersey city', 'princeton', 40.73, -74.07], ['baltimore', 39.29, -76.61],
  ['toronto', 43.65, -79.38], ['vancouver', 49.28, -123.12], ['montreal', 45.5, -73.57], ['waterloo', 43.46, -80.52], ['mexico city', 19.43, -99.13],
  ['london', 51.51, -0.13], ['dublin', 53.35, -6.26], ['paris', 48.86, 2.35], ['berlin', 52.52, 13.4], ['munich', 48.14, 11.58], ['amsterdam', 52.37, 4.9],
  ['zurich', 47.38, 8.54], ['stockholm', 59.33, 18.07], ['copenhagen', 55.68, 12.57], ['madrid', 40.42, -3.7], ['barcelona', 41.39, 2.17], ['lisbon', 38.72, -9.14],
  ['milan', 45.46, 9.19], ['warsaw', 52.23, 21.01], ['tel aviv', 32.09, 34.78], ['dubai', 25.2, 55.27], ['bangalore', 'bengaluru', 12.97, 77.59], ['hyderabad', 17.39, 78.49],
  ['mumbai', 19.08, 72.88], ['delhi', 'gurgaon', 'gurugram', 'noida', 28.61, 77.21], ['singapore', 1.35, 103.82], ['hong kong', 22.32, 114.17], ['tokyo', 35.68, 139.69],
  ['seoul', 37.57, 126.98], ['shanghai', 31.23, 121.47], ['beijing', 39.9, 116.41], ['shenzhen', 22.54, 114.06], ['taipei', 25.03, 121.57], ['sydney', -33.87, 151.21],
  ['melbourne', -37.81, 144.96], ['auckland', -36.85, 174.76], ['sao paulo', 'são paulo', -23.55, -46.63], ['buenos aires', -34.6, -58.38], ['lagos', 6.52, 3.38],
  ['nairobi', -1.29, 36.82], ['cape town', -33.92, 18.42], ['johannesburg', -26.2, 28.05],
]
const byName = new Map(CITIES.flatMap(c => { const [lat, lon] = c.slice(-2); return c.slice(0, -2).map(n => [n, { lat, lon, label: c[0].replace(/\b\w/g, x => x.toUpperCase()) }]) }))
/** A typed location like "NYC / Remote" or "Austin, TX". Remote alone is no place on the map. */
export function city(location) {
  const text = String(location || '').toLowerCase()
  for (const part of text.split(/[\/;|·]| or |,\s*(?=[a-z ]{4,})/)) {
    const t = part.trim().replace(/\s*\(.*\)$/, '').replace(/,\s*[a-z]{2}$/, '').trim()
    if (byName.has(t)) return byName.get(t)
  }
  for (const [n, v] of byName) if (n.length > 3 && new RegExp(`\\b${n.replace(/\./g, '\\.')}\\b`).test(text)) return v
  return null
}

const WIKI = { 'User-Agent': 'Relay/1.0 (mock interview Mac app; company headquarters lookup)' }
async function api(q) {
  const res = await fetch('https://www.wikidata.org/w/api.php?format=json&' + new URLSearchParams(q), { headers: WIKI, signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw Error('wikidata ' + res.status)
  return res.json()
}
const base = h => h.replace(/^www\./, '').split('.').slice(-2).join('.')
/** The company's headquarters: its Wikidata entry (matched by website), its P159, that place's coordinates. */
async function headquarters(name, host) {
  const hits = (await api({ action: 'query', list: 'search', srsearch: `${name} haswbstatement:P159`, srlimit: 5 })).query?.search?.map(x => x.title) || []
  if (!hits.length) return null
  const { entities } = await api({ action: 'wbgetentities', ids: hits.join('|'), props: 'claims' })
  for (const id of hits) {
    const claims = entities[id]?.claims || {}, values = p => (claims[p] || []).filter(c => c.rank !== 'deprecated' && !c.qualifiers?.P582).map(c => c.mainsnak?.datavalue?.value).filter(Boolean)
    if (!values('P856').some(u => { try { return base(new URL(u).hostname) === base(host) } catch { return false } })) continue
    const hq = values('P159').at(-1)?.id
    if (!hq) continue
    const place = (await api({ action: 'wbgetentities', ids: hq, props: 'claims|labels', languages: 'en' })).entities[hq]
    const at = place?.claims?.P625?.[0]?.mainsnak?.datavalue?.value
    if (at) return { lat: +at.latitude.toFixed(3), lon: +at.longitude.toFixed(3), label: place.labels?.en?.value || '', hq: true }
  }
  return null
}

let cache = null
const busy = new Map()
export async function place(dir, { name = '', site = '', location = '' }) {
  const typed = city(location)
  if (typed) return typed
  if (/^\s*(fully\s+)?remote\b/i.test(location)) return { remote: true }
  const host = siteOf(name, site)
  if (!host) return null
  const file = path.join(dir, 'places.json')
  cache ||= JSON.parse(await readFile(file, 'utf8').catch(() => '{}'))
  if (host in cache && (cache[host] || Date.now() - (cache['~' + host] || 0) < 864e5)) return cache[host]
  if (!busy.has(host)) busy.set(host, headquarters(name, host).catch(() => null).then(async found => {
    cache[host] = found; if (!found) cache['~' + host] = Date.now()
    await mkdir(dir, { recursive: true }); await writeFile(file, JSON.stringify(cache))
    return found
  }).finally(() => busy.delete(host)))
  return busy.get(host)
}
