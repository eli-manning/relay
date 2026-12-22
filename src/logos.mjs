// Finds a company's logo once and keeps it in the support folder. Asks everywhere at once and keeps the sharpest:
// 1. The square icon the company's own site offers for phones and bookmarks, when it is large.
// 2. The logo on Wikidata (usually an SVG, sharp at any size), only when the entry lists the same website, so "Stripe" is never a band.
// 3. Any other large icon on the site. Nothing under 128 pixels: a letter looks better than a blurry favicon.
import { mkdir, readFile, writeFile, readdir, unlink } from 'node:fs/promises'
import path from 'node:path'

// Company sites get a browser's name; Wikimedia turns those away (429) and asks apps to say who they are.
const WIKI = { 'User-Agent': 'Relay/1.0 (mock interview Mac app; company logo lookup)' }
const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15' }
// Postings usually live on these, which say nothing about the company's own site.
const BOARDS = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|workday\.com|smartrecruiters\.com|icims\.com|jobvite\.com|workable\.com|linkedin\.com|indeed\.com|glassdoor\.com|ziprecruiter\.com|joinhandshake\.com|google\.com|simplify\.jobs|wellfound\.com|oraclecloud\.com|taleo\.net|ultipro\.com|bamboohr\.com|rippling\.com)$/i
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'image/x-icon': 'ico', 'image/webp': 'webp' }
export const LOGO_TYPES = Object.fromEntries(Object.entries(EXT).map(([k, v]) => [v, k]))

export const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
const publicHost = h => /^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(h) && !/\.(local|localhost|internal|lan|home|test)$/i.test(h)
/** palantir.com from www.palantir.com; good enough for comparing two sites. */
const base = h => h.toLowerCase().split('.').slice(-2).join('.')

async function get(url, max = 3e6, wait = 8000) {
  const u = new URL(url)
  if (u.protocol !== 'https:' || !publicHost(u.hostname)) throw Error('not a public site')
  const res = await fetch(u, { headers: /(^|\.)(wikidata|wikimedia)\.org$/.test(u.hostname) ? WIKI : UA, signal: AbortSignal.timeout(wait) })
  if (!res.ok || !publicHost(new URL(res.url).hostname)) throw Error('HTTP ' + res.status)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length > max) throw Error('too big')
  return { bytes, url: res.url }
}

/** The real type and pixel size, read from the file itself. */
export function sniff(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { type: 'image/png', size: Math.min(b.readUInt32BE(16), b.readUInt32BE(20)) }
  if (b[0] === 0xff && b[1] === 0xd8) return { type: 'image/jpeg', size: 180 }
  if (b.length > 22 && b.readUInt32LE(0) === 0x00010000) { let size = 0; for (let i = 0; i < b.readUInt16LE(4) && 6 + i * 16 < b.length; i++) size = Math.max(size, b[6 + i * 16] || 256); return { type: 'image/x-icon', size } }
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { type: 'image/webp', size: 180 }
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(b.toString('utf8', 0, 2000))) return { type: 'image/svg+xml', size: 512 }
  return null
}
async function image(url) { const { bytes } = await get(url); const kind = sniff(bytes); return kind && { bytes, ...kind } }

function iconLinks(html, from) {
  const out = []
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const at = k => (tag.match(new RegExp(`\\b${k}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')) || []).slice(2).find(Boolean) || ''
    const rel = at('rel').toLowerCase(), href = at('href').replace(/&amp;/g, '&')
    if (!href || !/icon/.test(rel) || /mask-icon/.test(rel)) continue
    const px = +(at('sizes').match(/\d+/) || [0])[0]
    out.push({ url: new URL(href, from).href, rank: /apple-touch/.test(rel) ? 1000 + px : /svg/.test(at('type') + href) ? 900 : px })
  }
  return out.sort((a, b) => b.rank - a.rank).slice(0, 4)
}
async function fromSite(host) {
  let page
  for (const h of [host, 'www.' + host]) { try { page = await get('https://' + h + '/'); break } catch { } }
  const home = page?.url || `https://${host}/`, links = page ? iconLinks(page.bytes.toString('utf8'), home) : []
  const tries = [...links.map(l => l.url), new URL('/apple-touch-icon.png', home).href, new URL('/favicon.ico', home).href]
  const found = (await Promise.all([...new Set(tries)].map(u => image(u).catch(() => null)))).filter(Boolean)
  return found.sort((a, b) => b.size - a.size)[0] || null
}
async function fromWikidata(name, host) {
  const api = q => get('https://www.wikidata.org/w/api.php?format=json&' + new URLSearchParams(q)).then(r => JSON.parse(r.bytes))
  const hits = (await api({ action: 'query', list: 'search', srsearch: `${name} haswbstatement:P154`, srlimit: 5 })).query?.search?.map(x => x.title) || []
  if (!hits.length) return null
  const { entities } = await api({ action: 'wbgetentities', ids: hits.join('|'), props: 'claims' })
  for (const id of hits) {
    const claims = entities[id]?.claims || {}, value = p => { const now = (claims[p] || []).filter(c => c.rank !== 'deprecated' && !c.qualifiers?.P582), best = now.filter(c => c.rank === 'preferred'); return (best.length ? best : now).map(c => c.mainsnak?.datavalue?.value).filter(Boolean) }
    if (!value('P856').some(u => { try { return base(new URL(u).hostname) === base(host) } catch { return false } })) continue
    const file = value('P154').at(-1)
    if (!file) continue
    const at = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(file)
    return image(at).catch(() => null).then(x => x || image(at + '?width=500'))
  }
  return null
}

/** The company's site: the one typed in, else the posting's own site, else name.com. */
export function siteOf(name, hint = '') {
  try { const h = new URL(/^https?:/.test(hint) ? hint : 'https://' + hint).hostname.replace(/^www\./, ''); if (publicHost(h) && !BOARDS.test(h)) return h.replace(/^(jobs|careers|career|boards|apply|join)\./, '') } catch { }
  const word = String(name || '').toLowerCase().normalize('NFKD').replace(/\b(inc|llc|corp|corporation|co|ltd|technologies|the)\b\.?/g, '').replace(/[^a-z0-9]/g, '')
  return word ? word + '.com' : ''
}

const SHARP = 128, busy = new Map(), missed = new Map()
/** @returns {Promise<{bytes:Buffer,type:string}|null>} */
export async function logo(dir, name, hint) {
  const host = siteOf(name, hint); if (!host) return null
  const key = slug(host), saved = (await readdir(dir).catch(() => [])).find(f => f.startsWith(key + '.'))
  const old = saved && { bytes: await readFile(path.join(dir, saved)), type: LOGO_TYPES[saved.split('.').pop()] }
  // A small one saved by an earlier version is looked for again, at most once an hour; it stays until a sharper one turns up.
  if (old && (sniff(old.bytes)?.size || 0) >= SHARP) return old
  if (Date.now() - (missed.get(key) || 0) < 36e5) return old || null
  if (!busy.has(key)) busy.set(key, (async () => {
    const [own, wiki] = await Promise.all([fromSite(host).catch(() => null), fromWikidata(name, host).catch(() => null)])
    // The site's square icon reads best in a tile; Wikidata's logo when the site has nothing that large.
    const best = [own?.size >= 180 && own, wiki?.size >= SHARP && wiki, own?.size >= SHARP && own].find(Boolean)
    if (!best) { missed.set(key, Date.now()); return old || null }
    await mkdir(dir, { recursive: true })
    for (const f of await readdir(dir)) if (f.startsWith(key + '.')) await unlink(path.join(dir, f)).catch(() => { })
    await writeFile(path.join(dir, `${key}.${EXT[best.type]}`), best.bytes)
    return best
  })().finally(() => busy.delete(key)))
  return busy.get(key)
}
