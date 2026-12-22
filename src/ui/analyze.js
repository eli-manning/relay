// Turns the local transcript into communication metrics. Everything here runs on-device.
// A segment is {who:'you'|'them', text, t0, t1} with times in seconds from the session start.

const FILLERS = [/\bum+\b/gi, /\buh+\b/gi, /\berm?\b/gi, /\bhmm+\b/gi, /\byou know\b/gi, /\bbasically\b/gi, /\bliterally\b/gi, /\bi mean\b/gi, /(^|[.,!?]\s*)like,/gi, /,\s*like\s*,/gi, /\bkind of like\b/gi, /\bso yeah\b/gi]
const HEDGES = [/\bi think\b/gi, /\bmaybe\b/gi, /\bprobably\b/gi, /\bi guess\b/gi, /\bkind of\b/gi, /\bsort of\b/gi, /\bi'?m not (sure|certain)\b/gi, /\bi don'?t know\b/gi, /\bmight\b/gi]
const QUESTION = /\?\s*$|^(what|how|why|when|where|who|which|can|could|should|would|is|are|do|does|did)\b/i

export const words = s => (s.match(/[\w']+/g) || []).length
function count(text, patterns) {
  const hits = {}
  let total = 0
  for (const p of patterns) for (const m of text.matchAll(p)) { const k = m[0].replace(/[.,!?]/g, '').trim().toLowerCase(); hits[k] = (hits[k] || 0) + 1; total++ }
  return { total, hits }
}

export function analyze(segments, seconds) {
  const you = segments.filter(s => s.who === 'you'), them = segments.filter(s => s.who === 'them')
  const dur = list => list.reduce((a, s) => a + Math.max(0.3, s.t1 - s.t0), 0)
  const youTalk = dur(you), themTalk = dur(them)
  const youText = you.map(s => s.text).join(' ')
  const youWords = words(youText)
  const fill = count(youText, FILLERS), hedge = count(youText, HEDGES)
  // Monologues: your turns merged across gaps under 4 s.
  let longest = 0, run = null
  for (const s of segments) {
    if (s.who !== 'you') { run = null; continue }
    if (run && s.t0 - run.t1 < 4) run.t1 = s.t1; else run = { t0: s.t0, t1: s.t1 }
    longest = Math.max(longest, run.t1 - run.t0)
  }
  // Silences: gaps with nobody talking.
  const sorted = [...segments].sort((a, b) => a.t0 - b.t0)
  let silence = 0, at = 0, cursor = 0
  for (const s of sorted) { if (s.t0 - cursor > silence) { silence = s.t0 - cursor; at = cursor } cursor = Math.max(cursor, s.t1) }
  const questions = you.filter(s => QUESTION.test(s.text.trim())).length
  const mins = Math.max(1 / 60, youTalk / 60)
  const wpm = youWords ? Math.round(youWords / mins) : 0
  const talkShare = youTalk + themTalk ? youTalk / (youTalk + themTalk) : 0
  const perMin = youWords ? fill.total / (youWords / 150) : 0  // fillers per ~minute of speech
  // Per-minute activity strip for the timeline.
  const minutes = Math.max(1, Math.ceil((seconds || cursor) / 60))
  const strip = Array.from({ length: minutes }, () => ({ you: 0, them: 0 }))
  for (const s of segments) { const m = Math.min(minutes - 1, Math.floor(s.t0 / 60)); strip[m][s.who] += s.t1 - s.t0 }
  return { youTalk, themTalk, talkShare, youWords, wpm, fillers: fill, hedges: hedge, fillersPerMin: +perMin.toFixed(1), longestMonologue: longest, longestSilence: silence, silenceAt: at, questions, strip }
}

/** Gentle, specific observations from the numbers, worded as advice. */
export function observations(m, track) {
  const out = []
  if (!m.youWords) return ['No speech was transcribed. Turn on “Transcribe” in the room so Relay can give you communication feedback.']
  if (m.wpm > 175) out.push(`You averaged ${m.wpm} words a minute. That’s fast for an interview; aim for 130–160 and let pauses do the work.`)
  else if (m.wpm && m.wpm < 105) out.push(`You averaged ${m.wpm} words a minute. A little more momentum (130–160) will sound more confident.`)
  else out.push(`Your pace was ${m.wpm} words a minute, right in the comfortable range.`)
  if (m.fillersPerMin > 4) out.push(`About ${m.fillersPerMin} filler words per minute, mostly ${top(m.fillers.hits)}. Replace them with a short silent pause.`)
  else if (m.fillers.total) out.push(`Fillers were under control (${m.fillers.total} total).`)
  if (m.hedges.total > 8) out.push(`You hedged ${m.hedges.total} times (${top(m.hedges.hits)}). When you’re fairly sure, say it plainly; save hedges for real uncertainty.`)
  const share = Math.round(m.talkShare * 100)
  const solo = ['behavioral', 'screen', 'pitch', 'case', 'product', 'system', 'decomp'].includes(track?.id)
  if (share < 35 && solo) out.push(`You spoke ${share}% of the time. In this format the interviewer expects you to drive; think out loud more.`)
  if (share > 85) out.push(`You spoke ${share}% of the time. Leave room to check in so the interviewer can steer you.`)
  if (m.longestMonologue > 180) out.push(`Your longest stretch without a break was ${Math.round(m.longestMonologue / 60)} minutes. Pause every minute or two to check in.`)
  if (m.longestSilence > 45) out.push(`There was a ${Math.round(m.longestSilence)}-second silence around ${Math.floor(m.silenceAt / 60)}:${String(Math.round(m.silenceAt % 60)).padStart(2, '0')}. When you need to think, say so (“Let me think for a moment”) and narrate as soon as you can.`)
  if (m.questions === 0 && track?.checks?.some(c => c.id === 'clarify')) out.push('You didn’t ask the interviewer a single question. One or two clarifying questions early nearly always help.')
  return out
}
const top = hits => Object.entries(hits).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `“${k}” ×${n}`).join(', ')

/** Wrap filler and hedge words in marks for the transcript view. */
export function highlight(text) {
  let html = text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
  for (const p of FILLERS) html = html.replace(p, m => `<mark class=filler>${m}</mark>`)
  for (const p of HEDGES) html = html.replace(p, m => `<mark class=hedge>${m}</mark>`)
  return html
}
