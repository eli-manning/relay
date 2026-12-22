// Fills a folder with a made-up person's Relay: jobs, past interviews with transcripts and grades, stories.
// Usage: node tools/demo/seed.mjs <empty folder>. Refuses to touch a folder that already has data in it.
import { mkdir, writeFile, access } from 'node:fs/promises'
import path from 'node:path'
import { track, DEFAULT_ASKS } from '../../src/ui/tracks.js'
import { analyze } from '../../src/ui/analyze.js'

const dir = process.argv[2]
if (!dir) { console.error('Say which folder to fill.'); process.exit(1) }
if (await access(path.join(dir, 'data.json')).then(() => true, () => false)) { console.error('That folder already has Relay data. Pick an empty one.'); process.exit(1) }

const D = 864e5, now = Date.now()
/** A date n days from now, moved off the weekend. */
const iso = n => { const d = new Date(now + n * D); while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) }
const round = (id, t, title, focus = '') => ({ id, track: t, title, minutes: track(t).minutes, focus, sessions: [] })
const job = (id, company, role, stage, o) => ({ id, company, role, stage, location: '', comp: '', contact: '', notes: '', job: '', url: '', created: now - (o.ago || 10) * D, updatedAt: now - (o.touched ?? 1) * D, appliedAt: iso(-(o.ago || 10)), nextDate: o.next == null ? '' : iso(o.next), rounds: [], history: [{ at: now - (o.ago || 10) * D, stage: 'applied' }, { at: now - D, stage }], ...o.more })
const positions = [
  job('nike', 'Nike', 'Associate product manager', 'onsite', { ago: 31, next: 6, touched: 0, more: { site: 'nike.com', location: 'Beaverton, OR', comp: '$98k', contact: 'Dana Whitfield', notes: 'Three back-to-back conversations. They care a lot about why sport.', rounds: [round('nk1', 'screen', 'Recruiter call'), round('nk2', 'product', 'Product conversation', 'The running app'), round('nk3', 'behavioral', 'Hiring manager', 'Working with designers'), round('nk4', 'metrics', 'Final: a number changed')] } }),
  job('palantir', 'Palantir', 'Software engineer, new grad', 'onsite', { ago: 40, next: 14, more: { location: 'Denver, CO', comp: '$150k', rounds: [round('pl1', 'learning', 'Onsite: Learning'), round('pl2', 'decomp', 'Onsite: Decomposition'), round('pl3', 'behavioral', 'Onsite: Behavioral')] } }),
  job('deloitte', 'Deloitte', 'Business analyst', 'recruiter screen', { ago: 12, next: 3, more: { location: 'Seattle, WA', contact: 'Priya Nair', rounds: [round('de1', 'screen', 'Recruiter call'), round('de2', 'case', 'Business case'), round('de3', 'behavioral', 'Partner conversation')] } }),
  job('stripe', 'Stripe', 'Support operations associate', 'technical screen', { ago: 18, next: 9, more: { location: 'Remote', rounds: [round('st1', 'behavioral', 'Hiring manager'), round('st2', 'custom', 'Written exercise review')] } }),
  job('costco', 'Costco', 'Financial analyst', 'offer', { ago: 55, next: 4, more: { location: 'Issaquah, WA', comp: '$84k + bonus', notes: 'Offer in hand. They want an answer by the end of next week.', rounds: [round('co1', 'finance', 'Finance questions'), round('co2', 'negotiate', 'Offer call')] } }),
  job('spotify', 'Spotify', 'Product operations', 'applied', { ago: 4, more: { location: 'New York, NY' } }),
  job('rei', 'REI', 'Store leadership program', 'applied', { ago: 6, more: { site: 'rei.com', location: 'Seattle, WA' } }),
  job('figma', 'Figma', 'Customer success', 'saved', { ago: 1, more: { location: 'San Francisco, CA' } }),
  job('harbor', 'Harbor & Pine Coffee', 'Shift lead', 'rejected', { ago: 48, more: { site: 'harbor-and-pine.example', location: 'Tacoma, WA', notes: 'Made up, so it has no logo to find.' } }),
]

const talk = {
  behavioral: `them|Tell me about a time you had to change someone's mind.
you|Sure. So last spring I was, um, running the schedule for our campus food pantry, and the director wanted to cut Saturday hours because they looked quiet.
them|What did you do first?
you|I didn't argue. I pulled the sign-in sheets for eight weeks and found that a third of our families only ever came on Saturdays.
them|How did you bring that to them?
you|I asked for fifteen minutes, showed one page, and suggested we shorten Saturday instead of closing it. I also offered to staff the first month myself.
them|And what happened?
you|We kept a three hour window. Visits on Saturday went up by about twenty percent, and, you know, the director started asking for the sheet every month.
them|What would you do differently?
you|I would have talked to the families sooner. I had the numbers, but one of their stories would have made the point faster.`,
  screen: `them|Thanks for making the time. Can you walk me through your background?
you|Of course. I studied business at a small school in Seattle, and I've spent the last two years, um, coordinating a pantry and working part time in a running shop.
them|What made you apply here?
you|I sell your shoes three days a week, so I hear what people love and what they return. I'd like to be on the side that fixes it.
them|What are you looking for in terms of salary?
you|I'd like to understand the full role first, but based on what I've seen, I'm looking for something in the mid nineties.
them|When could you start?
you|I could start four weeks after an offer. Can I ask what the team is working toward this year?
them|They're focused on beginners who stop running after a month.
you|That's great to hear. What does the rest of the process look like from here?`,
  case: `them|Our client runs forty coffee shops, and profit fell ten percent this year. Why?
you|Let me make sure I have it. Forty shops, profit down ten percent, and we want the cause and a plan. Is that right?
them|That's right.
you|I'd split it into revenue and cost. On revenue, visits and spend per visit. On cost, mostly staff, rent and ingredients. Do we know which side moved?
them|Revenue is flat. Costs are up.
you|Then I'd look at labor first, because it's, like, the largest piece. Has pay per hour gone up, or hours per shop?
them|Hours per shop rose fifteen percent.
you|So we're staffing more for the same visits. If labor is thirty percent of revenue, fifteen percent more hours is about four and a half points of margin, which explains most of it.
them|What do you recommend?
you|Match shifts to the busy hours, test it in five shops for a month, and watch wait times so we don't hurt service.`,
  product: `them|How would you improve a running app for someone who just started?
you|I'd start with who they are. Someone in week two, who's a little embarrassed about being slow. Does that fit what you had in mind?
them|It does. What bothers them most?
you|I think it's that the app talks about pace. For them, um, finishing is the win, and pace makes it feel like a failure.
them|What would you build?
you|A first month mode that hides pace, plans three short runs a week and celebrates showing up.
them|How would you know it worked?
you|I'd look at how many people run in week five compared to today. I'd also watch whether they turn pace back on, because that's a good sign.`,
  learning: `them|Here is a small language I made up. A program is a list of moves on a number line. What questions do you have?
you|Um, so let me restate the first rule to make sure I have it. We start at zero, and each move adds or subtracts. Is order important?
them|Order matters once we add walls.
you|Got it. Can I assume the list can be empty?
them|Yes, you can.
you|For example, plus two, minus one leaves us at one. With a wall at two, the first move would stop at one, right?
them|Right. Now write a function that runs a program.
you|I'll keep a position, go through the moves, and check the wall before each step. Let me trace the example by hand first.
them|What if a wall can move?
you|Then the wall is part of the state. I'd pass it along with the position instead of keeping it fixed.`,
  coding: `them|Given meeting start and end times, how many rooms do you need?
you|So basically we want the largest number of meetings happening at the same time. Can a meeting start exactly when another ends?
them|Yes, those can share a room.
you|Let me try a small example. Nine to ten, nine thirty to eleven, ten to twelve. At nine forty five there are two, so the answer is two.
them|How would you do it in code?
you|I'd sort the starts and the ends separately and walk through both. If the next start is before the next end, I need another room.
them|What does that cost?
you|Sorting is n log n, and the walk is linear. Let me test an empty list and, um, two meetings that touch.`,
  negotiate: `them|We'd love to have you. The offer is eighty four thousand with a small bonus.
you|Thank you, I'm really excited about the team. Can I take a moment to talk through the number?
them|Of course.
you|Based on similar roles in Seattle and the reporting work I'd take on from day one, I was hoping for ninety.
them|That's above our range for this level.
you|I understand. Is there room on the bonus or a salary review at six months instead?
them|A six month review is possible.
you|That would help a lot. Could we put that in the letter? If so, I'm ready to say yes this week.`,
}
const note = {
  behavioral: ['Ready, with a tighter opening', 'You used real numbers and owned the outcome. The setup ran long before you got to what you did.', ['Get to your action in the first 30 seconds', 'End with what changed for the people involved'], ['Numbers that made the point', 'Named what you would do differently']],
  screen: ['Warm and clear', 'You gave a specific reason for wanting this job and handled the salary question calmly.', ['Say your background in under a minute', 'Ask about the team before the process'], ['A reason nobody else could give', 'Good questions at the end']],
  case: ['Strong structure, light on the ending', 'You split the problem well and did the math out loud. The recommendation needed a number next to it.', ['Say how much your plan would save', 'Name one risk before being asked'], ['Checked the goal first', 'Clean math']],
  product: ['Good instincts about people', 'You picked one person and stayed with them. Compare two ideas before choosing.', ['Offer a second idea and say why it lost', 'Say what you would not build'], ['A vivid user', 'A measure tied to the goal']],
  learning: ['Leaning yes with clearer structure', 'You asked good questions and recovered well after the rule changed.', ['Say your plan before typing', 'Test the changed rule first'], ['Restated the rules clearly', 'Caught an edge case on your own']],
  coding: ['Solid, and easy to follow', 'You found the right idea from a small example and explained the cost without being asked.', ['Name your variables out loud', 'Run the edge cases before saying you are done'], ['Started from an example', 'Clear about the cost']],
  negotiate: ['You got something real', 'You stayed warm, asked for a number and found another way when it was refused.', ['Pause after you say your number', 'Ask for the letter to be updated the same day'], ['Kept the tone friendly', 'Traded instead of giving up']],
}
// [track, days ago, minutes, score, interviewer, job, round]
const past = [
  ['behavioral', 0, 24, 3.4, 'elena', 'nike', 'nk3'], ['product', 1, 31, 3.0, 'marcus', 'nike', 'nk2'], ['screen', 2, 17, 3.6, 'sofia', 'nike', 'nk1'], ['negotiate', 3, 12, 3.2, 'daniel', 'costco', 'co2'],
  ['learning', 4, 46, 2.8, 'priya', 'palantir', 'pl1'], ['case', 6, 38, 2.7, 'kofi', '', ''], ['behavioral', 8, 28, 3.0, 'aisha', '', ''], ['screen', 9, 15, null, 'elena', '', ''],
  ['coding', 11, 41, 2.6, 'daniel', '', ''], ['behavioral', 14, 26, 2.7, 'marcus', '', ''], ['case', 17, 35, 2.3, 'sofia', '', ''], ['screen', 20, 14, 2.9, 'priya', '', ''], ['behavioral', 24, 22, 2.2, 'kofi', '', ''],
]
const sessions = [], records = []
for (const [i, [t, ago, minutes, score, person, jobId, roundId]] of past.entries()) {
  const id = 'demo-' + (i + 1), T = track(t), p = positions.find(x => x.id === jobId), r = p?.rounds.find(x => x.id === roundId), created = now - ago * D - 3 * 36e5, seconds = minutes * 60
  const lines = talk[t].split('\n').map(l => l.split('|')), words = lines.map(l => l[1].split(' ').length), total = words.reduce((a, b) => a + b, 0)
  // Speak at a natural pace and leave the rest of the time as pauses between turns.
  let at = 8; const gap = Math.max(1, (seconds * .9 - total / 2.4) / lines.length)
  const transcript = lines.map(([who, text], k) => { const t0 = at, t1 = at + words[k] / 2.4; at = t1 + (who === 'them' ? 2 : gap * 2 - 2); return { who, text, t0: Math.round(t0), t1: Math.round(t1) } })
  const [verdict, summary, fixes, strengths] = note[t]
  const scores = score && Object.fromEntries(T.rubric.map((x, k) => [x.id, { score: Math.min(4, Math.max(1, +(score + [.3, -.4, .1, -.2, .2, 0][k % 6]).toFixed(1))), evidence: x.good + '.', improve: fixes[k % fixes.length] + '.' }]))
  const m = analyze(transcript, seconds)
  const setup = { track: t, person, minutes: T.minutes, coach: true, level: 'medium', style: 'neutral', provider: 'claude', company: p?.company || '', role: p?.role || '', positionId: jobId || null, roundId: roundId || null }
  const checks = Object.fromEntries(T.checks.slice(0, Math.ceil(T.checks.length * .7)).map((c, k) => [c.id, { at: 60 + k * 140 }]))
  records.push({ id, track: t, title: T.name, created, seconds, setup, transcript, metrics: m, checks, hints: i % 3, runs: t === 'coding' ? 3 : 0, notes: '', doc: '', events: [], nudges: [{ at: Math.round(seconds * .3), text: 'Give one number that shows the result.', kind: 'check' }],
    codeTimeline: t === 'coding' ? [{ at: 700, code: 'def rooms(meetings):\n    starts = sorted(s for s, _ in meetings)\n' }, { at: 1500, code: 'def rooms(meetings):\n    starts = sorted(s for s, _ in meetings)\n    ends = sorted(e for _, e in meetings)\n    used = best = j = 0\n    for s in starts:\n        while j < len(ends) and ends[j] <= s:\n            used -= 1; j += 1\n        used += 1\n        best = max(best, used)\n    return best\n' }] : [],
    feedback: score ? { overall: score, verdict, summary, scores, strengths, fixes, drills: ['Tell the same story in 60 seconds', 'Record it once and listen back'], moments: [{ at: mm(seconds * .2), note: 'A specific detail made this believable.' }, { at: mm(seconds * .6), note: 'You paused, thought and gave a better answer.' }], gradedBy: 'Claude', at: created + 6e5 } : null })
  sessions.push({ id, track: t, title: r ? `${p.company}: ${r.title}` : T.name, positionId: jobId || undefined, roundId: roundId || undefined, date: created, seconds, person, wpm: m.wpm, fillers: +(2 + i * .22).toFixed(1), overall: score ?? undefined, scores: scores ? Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, v.score])) : {} })
  r?.sessions.push(id)
}
function mm(s) { return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` }

const data = {
  profile: { name: 'Sam', target: 'Nike', targetDate: iso(6), role: 'Associate product manager', resume: 'Business degree. Two years coordinating a campus food pantry. Part time at a running shop.', job: '' },
  sessions, positions,
  stories: [
    { id: 's1', title: 'Keeping the pantry open on Saturdays', s: 'The director wanted to cut Saturday hours because they looked quiet.', t: 'I ran the schedule and had to find out whether that was true.', a: 'I went through eight weeks of sign-in sheets, found that a third of families only came on Saturdays, and suggested shorter hours instead.', r: 'We kept a three hour window and Saturday visits rose about 20%.', l: 'Bring one page and one alternative.', tags: ['Leadership', 'Conflict'] },
    { id: 's2', title: 'The wrong shoe order', s: 'I ordered forty pairs in the wrong width.', t: 'Fix it before the weekend sale.', a: 'I called two other stores, traded thirty pairs and told my manager the same hour.', r: 'We sold through the rest in nine days.', l: 'Say it early. It gets smaller.', tags: ['Failure'] },
    { id: 's3', title: 'Teaching new volunteers', s: 'Half of new volunteers never came back after their first shift.', t: '', a: 'I paired each one with a regular and wrote a one-page guide.', r: '', l: '', tags: [] },
  ],
  progress: Object.fromEntries(track('behavioral').bank.slice(0, 4).map(([title], i) => ['behavioral:' + title, { ease: [3, 2, 1, 3][i], n: i + 1, last: now - 3 * D, due: now + [9, 2, -1, 5][i] * D }])),
  asks: [...DEFAULT_ASKS],
  settings: { provider: 'claude', person: 'elena', faces: 3, hd: false, coach: true, captions: true, sounds: true, weeklyGoal: 120, lastTrack: 'behavioral' },
}
await mkdir(dir, { recursive: true })
await Promise.all([writeFile(path.join(dir, 'data.json'), JSON.stringify(data)), ...records.map(r => writeFile(path.join(dir, `session-${r.id}.json`), JSON.stringify(r)))])
console.log(`Filled ${dir}: ${positions.length} jobs, ${sessions.length} interviews, ${data.stories.length} stories`)
