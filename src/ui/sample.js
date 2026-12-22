// Sample jobs and interviews, to see what Relay looks like with a full season of applications.
// Everything here is marked sample: true, so Settings can take it all out again in one go.
// Pure data, no DOM: the app and Node scripts both use it.
import { TRACKS } from './tracks.js'
import { analyze } from './analyze.js'
import { isoDay } from './dates.js'

const DAY = 864e5
const iso = (now, days) => isoDay(now + days * DAY)
const rid = (k, i) => `sample-${k}-${i}`

const JOBS = [
  ['spotify', 'Spotify', 'Financial analyst', 'applied', 'Stockholm, London or New York', 'spotify.com', -9, null, '$85k–$100k',
    'Help decide where the next euro goes. You will build forecasts, explain what changed each month, and work with teams across marketing, content and product.', [['screen', 'Recruiter call', 20], ['finance', 'Finance questions', 45], ['case', 'Case interview', 45], ['behavioral', 'Hiring manager', 30]]],
  ['canva', 'Canva', 'Marketing associate', 'applied', 'Sydney', 'canva.com', -5, null, 'A$95k + equity',
    'Bring new people to the editor. You will plan campaigns, write for a global audience, and learn from the numbers after every launch.', [['screen', 'Recruiter call', 20], ['metrics', 'Campaign numbers', 45], ['behavioral', 'Values interview', 30]]],
  ['etsy', 'Etsy', 'Seller support specialist', 'applied', 'Brooklyn', 'etsy.com', -2, null, '$62k–$70k',
    'Help small sellers run their shops. You will talk to sellers every day, spot the problems that keep coming back, and help fix them.', []],
  ['stripe', 'Stripe', 'Software engineer, new grad', 'interviewing', 'San Francisco, Seattle or New York', 'stripe.com', -21, 6, '$165k + equity',
    'Join a team building payments infrastructure used by millions of businesses. You will write production Ruby and Java, own services end to end, and review designs with senior engineers.', [['screen', 'Recruiter call', 20, true], ['coding', 'Coding', 45, true], ['debug', 'Bug bash', 45], ['system', 'System design', 45]]],
  ['duolingo', 'Duolingo', 'Learning designer', 'interviewing', 'Pittsburgh', 'duolingo.com', -17, 3, '$88k',
    'Design lessons that keep people coming back every day. You will write and test exercises with linguists, teachers and product teams.', [['screen', 'Recruiter call', 20], ['teaching', 'Teaching demo', 30], ['behavioral', 'Hiring manager', 30]]],
  ['notion', 'Notion', 'Product manager', 'offer', 'New York or San Francisco', 'notion.com', -40, 9, '$140k + equity',
    'Work on the blocks, pages and databases people organize their lives with, from the first customer call to the launch.', [['screen', 'Recruiter call', 20, true], ['product', 'Product sense', 45, true], ['metrics', 'Product metrics', 45, true], ['behavioral', 'Team fit', 30, true]]],
  ['squarespace', 'Squarespace', 'Web engineer', 'rejected', 'New York', 'squarespace.com', -30, null, '',
    'Build the site builder: React, Java services and a design system used by every template.', [['screen', 'Recruiter call', 20, true], ['coding', 'Coding', 45, true]]],
  ['datadog', 'Datadog', 'Account executive', 'interviewing', 'Boston', 'datadoghq.com', -12, 11, '$75k + commission',
    'Help companies see what their systems are doing. You will run your own meetings, learn the product well enough to show it, and close your own deals.', [['screen', 'Recruiter call', 20, true], ['sales', 'Sales role-play', 30], ['behavioral', 'Hiring manager', 30]]],
]

const SESSIONS = [
  // [days ago, track, person, minutes, overall, fillers per min, wpm, job key or null]
  [1, 'behavioral', 'owen', 15, 3.5, 2.1, 141, null],
  [2, 'screen', 'ada', 15, 3.2, 2.6, 148, 'datadog'],
  [4, 'case', 'taro', 35, 3.0, 3.0, 152, null],
  [6, 'coding', 'lena', 40, 2.9, 3.4, 139, 'stripe'],
  [8, 'screen', 'alex', 18, 2.8, 3.9, 158, 'stripe'],
  [11, 'product', 'ada', 30, 2.7, 4.1, 162, 'notion'],
  [13, 'behavioral', 'owen', 22, 2.5, 4.6, 166, null],
  [16, 'coding', 'taro', 45, 2.4, 4.4, 171, 'squarespace'],
  [19, 'pitch', 'lena', 8, 2.2, 5.2, 175, null],
]

const LINES = {
  behavioral: [['them', 'Tell me about a time you disagreed with a teammate.'], ['you', 'Sure. On my last internship, a teammate wanted to send our launch email to everyone on a Friday, and I thought it was too risky.'], ['them', 'What did you do?'], ['you', 'I suggested we send it to a small group on Monday first. They agreed, and we caught a broken sign-up link before 40,000 people saw it.'], ['them', 'What would you do differently?'], ['you', 'I would raise it earlier, in the planning meeting, instead of the day before.']],
  coding: [['them', 'Given a list of meetings, find the fewest rooms you need.'], ['you', 'Let me restate it: each meeting has a start and end, and two overlap if one starts before the other ends.'], ['you', 'I will sort by start time and keep a min-heap of end times, so it is n log n.'], ['them', 'What about meetings that end exactly when another starts?'], ['you', 'Those can share a room, so I pop when the earliest end is less than or equal to the new start.']],
  screen: [['them', 'Walk me through your background.'], ['you', 'I am finishing my degree, I interned on an operations team last summer, and I want work where I can see who it helps.'], ['them', 'Why us?'], ['you', 'I have used your product for years, and the team page says new hires run their own project in the first quarter.']],
}

/** @returns {{ positions: object[], sessions: object[], records: Record<string, object> }} */
export function sampleData(now = Date.now()) {
  const positions = JOBS.map(([key, company, role, stage, location, site, applied, next, comp, job, rounds], k) => ({
    id: 'sample-' + key, sample: true, created: now + applied * DAY, updatedAt: now - k * 6e5, company, role, stage, location, site, url: `https://${site}/careers`, comp, job,
    appliedAt: iso(now, applied), nextDate: next == null ? '' : iso(now, next), contact: '', notes: '',
    rounds: rounds.map(([track, title, minutes, done], i) => ({ id: rid(key, i), track, title, minutes, focus: '', sessions: done ? ['sample-done'] : [] })),
    history: [{ at: now + applied * DAY, stage: 'applied' }, ...(stage !== 'applied' ? [{ at: now + (applied + 5) * DAY, stage }] : [])],
  }))
  const sessions = [], records = {}
  SESSIONS.forEach(([ago, track, person, minutes, overall, fillers, wpm, jobKey], i) => {
    const t = TRACKS.find(x => x.id === track), id = 'sample-s' + i, date = now - ago * DAY - i * 37e5
    const pos = jobKey && positions.find(p => p.id === 'sample-' + jobKey), round = pos?.rounds.find(r => r.track === track)
    const scores = Object.fromEntries(t.rubric.map((r, k) => [r.id, Math.max(1, Math.min(4, Math.round((overall + [0.3, -0.2, 0.1, -0.4, 0.2][k % 5]) * 2) / 2))]))
    sessions.push({ id, sample: true, track, title: pos ? `${pos.company}: ${round?.title || t.name}` : t.name, date, seconds: minutes * 60, person, overall, scores, fillers, wpm, checks: 2, totalChecks: t.checks.length, ...(pos ? { positionId: pos.id, roundId: round?.id } : {}) })
    const lines = LINES[track] || LINES.screen
    // Turns fill the time, the way they would in a real conversation.
    const size = lines.reduce((a, [, x]) => a + x.length, 0); let at = 4
    const transcript = lines.map(([who, text], k) => { const long = text.length / size * (minutes * 60 - lines.length * 6); const x = { who, text, t0: at, t1: at + long }; at += long + 3 + k % 3; return x })
    records[id] = {
      id, sample: true, track, title: t.name, created: date, seconds: minutes * 60, setup: { track, person, provider: 'chat', minutes, company: pos?.company || '', role: pos?.role || '' },
      transcript,
      checks: Object.fromEntries(t.checks.slice(0, 2).map((c, k) => [c.id, { at: 60 + k * 90 }])), nudges: [], events: [],
      metrics: { ...analyze(transcript, minutes * 60), wpm, fillersPerMin: fillers, talkShare: .52 + (i % 4) * .05, longestSilence: 5 + i, longestMonologue: 74 + i * 9, questions: 2 + i % 3 },
      feedback: {
        at: date, overall, gradedBy: 'Sample', verdict: overall >= 3.2 ? 'Strong, with one thing to tighten' : overall >= 2.7 ? 'Solid, but the result got lost' : 'Clear effort, needs more structure',
        summary: 'Your opening was clear and you answered the question that was asked. Say the tradeoff you weighed before you describe what happened, and finish with a number.',
        scores: Object.fromEntries(t.rubric.map(r => [r.id, { score: scores[r.id], evidence: 'You named the situation in one sentence and kept the focus on your own part.', improve: 'Give the result as a number, then say what you learned.' }])),
        fixes: ['End every story with a measurable result', 'Pause instead of saying “um” while you think'], strengths: ['Clear first sentence', 'Kept answers near two minutes'],
      },
    }
  })
  return { positions, sessions, records }
}
