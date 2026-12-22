// What to do next: which job matters now, which round, what is dated, and what your results say to work on.
import { data } from './core.js'
import { daysTo } from './dates.js'
import { normalizeStage } from './stages.js'
import { PLAIN, track } from './tracks.js'

const stage = p => normalizeStage(p.stage)
export const active = () => data.positions.filter(p => stage(p) !== 'rejected')
/** The round to practice next: the first one never practiced, else the one that went worst. */
export function nextRound(p) {
  const rs = p?.rounds || [], fresh = rs.findIndex(r => !r.sessions?.length)
  if (!rs.length || fresh >= 0) return { i: fresh, r: rs[fresh] || null, all: false }
  const best = r => Math.max(0, ...data.sessions.filter(s => s.positionId === p.id && s.roundId === r.id).map(s => s.overall || 0)), low = rs.reduce((a, r) => best(r) < best(a) ? r : a, rs[0])
  return { i: rs.indexOf(low), r: low, all: true }
}
/** Everything with a date still ahead, soonest first: { p, n: days away, kind: 'interview' | 'due' }. */
export const dated = () => active().map(p => ({ p, n: daysTo(p.nextDate), kind: stage(p) === 'offer' ? 'due' : 'interview' })).filter(x => x.n != null && x.n >= 0).sort((a, b) => a.n - b.n)
export const booked = () => dated().filter(x => x.kind === 'interview')
/** Where to send Practice for a job: its next round, or a recruiter call when it has none yet. */
export function practiceFor(p) {
  if (stage(p) === 'offer') return { position: p.id, track: 'negotiate' }
  const { r } = nextRound(p); return r ? { position: p.id, round: r.id } : { position: p.id, track: 'screen' }
}
/** The job picked on Home, Practice or Prepare, shared by all three while Relay is open. '' means no particular job. */
let chosen = null
export const chooseJob = id => { chosen = id }
/** The picked job, else the one that matters most right now. */
export const currentJob = () => chosen === '' ? null : active().find(p => p.id === chosen) || focusJob()
/** Every live job, the ones with a date first, then by how far along they are. */
export const jobsInOrder = () => { const rank = { interviewing: 0, offer: 1, applied: 2 }; return [...new Set([...dated().map(x => x.p), ...active().sort((a, b) => rank[stage(a)] - rank[stage(b)])])] }
/** The job Home opens on. None is fine: most people start out just applying. */
export const focusJob = () => booked()[0]?.p || dated()[0]?.p || active().find(p => stage(p) === 'interviewing') || null
export const lastGraded = id => data.sessions.find(s => s.track === id && s.overall)

/** A full practice two days before an interview and a short review the day before; an offer call three days before an answer
 *  is due. With nothing booked, something light every two or three days instead. Worked out each time, never saved. */
export function prepDays() {
  const list = dated()
  if (!list.length) return !active().length ? [] : [0, 2, 4, 7, 9, 11, 14, 16, 18, 21].map((n, i) => { const id = ['screen', 'pitch', 'behavioral', isTechnical() ? 'coding' : 'custom'][i % 4]; return { n, kind: 'prep', title: PLAIN[id][0], minutes: track(id).minutes, go: { track: id } } })
  return list.flatMap(({ p, n, kind }) => {
    const { i, r } = nextRound(p), to = practiceFor(p)
    if (kind === 'due') return [{ n: n - 3, p, kind: 'prep', title: 'Offer call', minutes: track('negotiate').minutes, go: to }]
    return [{ n: n - 2, p, kind: 'prep', title: r ? `Round ${i + 1}` : 'Recruiter call', minutes: r?.minutes || track('screen').minutes, go: to }, { n: n - 1, p, kind: 'prep', title: 'Review', minutes: 10, go: { review: p.id } }]
  }).filter(x => x.n >= 0)
}

/** Whether the role someone is aiming for is a technical one. Decides what is suggested first. */
export const isTechnical = () => /engineer|developer|programmer|software|\bswe\b|\bdata\b|machine learning|\bml\b/i.test([data.profile.role, ...data.positions.map(p => p.role)].join(' '))
export const weekMinutes = () => { const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - 6); return Math.round(data.sessions.filter(s => s.date >= +from).reduce((a, s) => a + s.seconds, 0) / 60) }
export const practicedOn = () => new Set(data.sessions.map(s => new Date(s.date).toDateString()))
export function streak() { const days = practicedOn(), d = new Date(); let n = 0; if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1); while (days.has(d.toDateString())) { n++; d.setDate(d.getDate() - 1) } return n }
/** The average of each skill you're graded on, weakest first: { name, track, avg, n, first }. */
export function skills() {
  const all = new Map()
  for (const s of [...data.sessions].reverse()) for (const [id, v] of Object.entries(s.scores || {})) {
    const r = track(s.track).rubric.find(x => x.id === id); if (!r || !(+v > 0)) continue
    const key = s.track + id, k = all.get(key) || { name: r.name, track: s.track, n: 0, sum: 0, first: +v }; k.n++; k.sum += +v; k.last = +v; all.set(key, k)
  }
  return [...all.values()].map(k => ({ ...k, avg: k.sum / k.n })).sort((a, b) => a.avg - b.avg)
}
