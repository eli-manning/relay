// Whole calendar days in the user's own time zone. A date typed on a job is that day, wherever they are.
const midnight = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
export const isoDay = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
/** n days from today, at midnight. */
export const dayFrom = n => { const x = midnight(Date.now()); x.setDate(x.getDate() + n); return x }
/** Days until a 'YYYY-MM-DD' date: 0 is today, negative is past, null when there is none. */
export function daysTo(iso) {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso || ''); if (!m) return null
  return Math.round((new Date(+m[1], m[2] - 1, +m[3]) - midnight(Date.now())) / 864e5)
}
export const daysAgo = t => Math.round((midnight(Date.now()) - midnight(t)) / 864e5)
export const inDays = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? `${-n} day${n === -1 ? '' : 's'} ago` : `in ${n} days`
export const cap = s => String(s).replace(/^./, c => c.toUpperCase())
export const fmt = (d, o = { month: 'short', day: 'numeric' }) => new Date(typeof d === 'string' && d.length === 10 ? d + 'T12:00' : d).toLocaleDateString(undefined, o)
