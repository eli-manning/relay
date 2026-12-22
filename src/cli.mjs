#!/usr/bin/env node
// relay: command line + MCP server for Relay's local data.
// Lets an AI app (Claude, Codex, ChatGPT with MCP…) set up positions and rounds, fill in
// your profile and stories, read sessions, and save graded feedback, without any API keys.
//   relay mcp                 run as an MCP server over stdio
//   relay status | positions | sessions | types
//   relay grade <session>     print a grading request for the session
//   relay connect             add Relay to every AI app on this computer
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { supportDir } from './paths.mjs'
import { TRACKS, track as getTrack, COMPETENCIES } from './ui/tracks.js'
import { feedbackPrompt, parseFeedback } from './ui/brief.js'
import { analyze } from './ui/analyze.js'
import { setLocations, fixLocations, locationText } from './ui/locations.js'
import { isoDay } from './ui/dates.js'
import { connect, status as aiStatus, addCommand, commandAdded, server, shimPath } from './connect.mjs'
import pkg from '../package.json'

const DIR = supportDir
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
const mmss = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.round(s % 60)).padStart(2, '0')
const todayISO = () => isoDay()
const PIPELINE_ORDER = ['applied', 'interviewing', 'offer']
const STAGE_ALIAS = { saved: 'applied', 'recruiter screen': 'interviewing', 'technical screen': 'interviewing', onsite: 'interviewing', screen: 'interviewing', phone: 'interviewing', tech: 'interviewing', oa: 'interviewing', final: 'interviewing', withdrawn: 'rejected', closed: 'rejected' }
const normStage = s => { const k = String(s || 'applied').toLowerCase().trim(); return STAGE_ALIAS[k] || (['applied', 'interviewing', 'offer', 'rejected'].includes(k) ? k : 'applied') }
const nextStageOf = s => { const i = PIPELINE_ORDER.indexOf(normStage(s)); return i >= 0 && i < PIPELINE_ORDER.length - 1 ? PIPELINE_ORDER[i + 1] : null }
function findPos(d, query) {
  const list = d.positions || [], q = String(query || '').toLowerCase().trim()
  return list.find(x => x.id === query || x.id.startsWith(query)) || list.find(x => (x.company || '').toLowerCase() === q) || list.find(x => (x.company || '').toLowerCase().includes(q) || (x.role || '').toLowerCase().includes(q)) || null
}

async function load() { try { return JSON.parse(await readFile(DIR + '/data.json', 'utf8')) } catch { return {} } }
async function save(d) { await mkdir(DIR, { recursive: true }); const f = `${DIR}/data.json`, tmp = `${f}.${process.pid}.tmp`; await writeFile(tmp, JSON.stringify(d)); await rename(tmp, f) }   // never half a file
async function session(id) {
  const d = await load()
  const s = (d.sessions || []).find(x => x.id === id || x.id.startsWith(id)) || (id === 'latest' ? d.sessions?.[0] : null)
  if (!s) throw Error('No session ' + id + '. Use relay_list_sessions to see ids.')
  return JSON.parse(await readFile(`${DIR}/session-${s.id}.json`, 'utf8'))
}
const transcript = rec => (rec.transcript || []).map(s => `[${mmss(s.t0)}] ${s.who === 'you' ? 'Candidate' : 'Interviewer'}: ${s.text}`).join('\n')

// ───────────── tools ─────────────
const S = (props, required = []) => ({ type: 'object', properties: props, required })
const str = d => ({ type: 'string', description: d }), num = d => ({ type: 'number', description: d })
const roundSchema = { type: 'object', properties: { track: str('Interview type id from relay_list_interview_types, e.g. coding, system, behavioral, learning, decomp, product, case'), title: str('Round name, e.g. "Onsite 2: System design"'), minutes: num('Length'), focus: str('What this round should probe, specific to the job') }, required: ['track'] }

const TOOLS = {
  relay_overview: {
    description: 'Everything Relay knows: profile, target interview, positions and their rounds, recent sessions with scores, and story titles. Call this first.',
    input: S({}),
    run: async () => { const d = await load(); return { profile: d.profile || {}, positions: d.positions || [], recentSessions: (d.sessions || []).slice(0, 15), stories: (d.stories || []).map(s => ({ id: s.id, title: s.title, tags: s.tags })), questionsToAsk: d.asks || [] } },
  },
  relay_list_interview_types: {
    description: 'All interview types Relay can run, with ids, length, tools (code/whiteboard/doc) and rubric dimensions.',
    input: S({}),
    run: async () => TRACKS.map(t => ({ id: t.id, name: t.name, group: t.group, minutes: t.minutes, tools: t.tools, rubric: t.rubric.map(r => r.name), about: t.blurb })),
  },
  relay_set_profile: {
    description: 'Update the user profile: first name, target company, interview date (YYYY-MM-DD), role, resume/background text, default job description. Only the fields given change.',
    input: S({ name: str('First name'), target: str('Target company'), targetDate: str('YYYY-MM-DD'), role: str('Role title'), resume: str('Resume or background as plain text'), job: str('Default job description') }),
    run: async a => { const d = await load(); d.profile = { ...(d.profile || {}), ...a }; await save(d); return d.profile },
  },
  relay_save_position: {
    description: 'Create or update a job position the user is interviewing for, with application tracking fields and interview rounds in order. Read the job posting and design realistic rounds (e.g. recruiter screen, coding, system design, behavioral) with a specific focus for each. Pass id to update.',
    input: S({ id: str('Existing position id to update'), company: str('Company'), role: str('Role title'), jobDescription: str('Full job description text'), notes: str('Anything else: team, recruiter tips, format'), stage: str('applied, interviewing, offer or rejected'), url: str('Job posting URL'), site: str('Company website, e.g. stripe.com. Finds the logo when the posting is on a job board'), location: str('City, or Remote. Several are fine: "New York, Seattle or Remote"'), locations: { type: 'array', items: { type: 'string' }, description: 'Every place this one application covers, favorite first, e.g. ["New York", "Austin, TX", "Remote"]. Use this instead of location when there is more than one.' }, comp: str('Compensation range'), appliedAt: str('Applied date YYYY-MM-DD'), nextDate: str('Next interview or deadline YYYY-MM-DD'), contact: str('Recruiter or hiring manager'), rounds: { type: 'array', items: roundSchema, description: 'Rounds in order. Replaces the existing list when given.' } }, ['company', 'role']),
    run: async a => {
      const d = await load(); d.positions ||= []
      let p = a.id && d.positions.find(x => x.id === a.id)
      const isNew = !p
      if (!p) { p = { id: uid(), created: Date.now(), rounds: [], history: [] }; d.positions.unshift(p) }
      const prevStage = p.stage
      const nextStage = a.stage != null ? normStage(a.stage) : (p.stage || 'applied')
      Object.assign(p, {
        company: a.company ?? p.company,
        role: a.role ?? p.role,
        job: a.jobDescription ?? p.job,
        notes: a.notes ?? p.notes,
        stage: nextStage,
        url: a.url ?? p.url,
        site: a.site ?? p.site,
        comp: a.comp ?? p.comp,
        appliedAt: a.appliedAt ?? p.appliedAt ?? (nextStage === 'applied' ? todayISO() : undefined),
        nextDate: a.nextDate ?? p.nextDate,
        contact: a.contact ?? p.contact,
        updatedAt: Date.now(),
      })
      if (a.locations?.length) setLocations(p, a.locations); else if (a.location != null) setLocations(p, a.location); else fixLocations(p)
      if (isNew || (prevStage && prevStage !== nextStage)) { p.history ||= []; p.history.push({ at: Date.now(), stage: nextStage }) }
      if (a.rounds) p.rounds = a.rounds.map((r, i) => ({ id: p.rounds[i]?.id || uid(), sessions: p.rounds[i]?.sessions || [], ...checkRound(r) }))
      await save(d); return p
    },
  },
  relay_log_application: {
    description: 'Quickly log a new job application (company, role, optional URL/location/comp/JD/notes/date). Defaults stage to "applied" and appliedAt to today.',
    input: S({ company: str('Company'), role: str('Role title'), url: str('Posting URL'), location: str('City, or Remote. Several are fine'), locations: { type: 'array', items: { type: 'string' }, description: 'Every place it covers, favorite first' }, comp: str('Comp range'), stage: str('Default: applied'), appliedAt: str('YYYY-MM-DD, default today'), nextDate: str('Deadline or next interview YYYY-MM-DD'), contact: str('Recruiter/contact'), jobDescription: str('Posting text'), notes: str('Notes') }, ['company', 'role']),
    run: async a => TOOLS.relay_save_position.run({ ...a, stage: a.stage || 'applied', appliedAt: a.appliedAt || todayISO() }),
  },
  relay_advance_position: {
    description: 'Advance a tracked job application to the next pipeline stage (or set a specific stage: applied, interviewing, offer or rejected). Records stage history.',
    input: S({ position: str('Position id or company name'), stage: str('Optional target stage; omit to advance one step'), note: str('Optional note for history'), nextDate: str('Optional upcoming interview/deadline YYYY-MM-DD') }, ['position']),
    run: async a => {
      const d = await load(), p = findPos(d, a.position)
      if (!p) throw Error('No matching position: ' + a.position)
      const target = a.stage ? normStage(a.stage) : nextStageOf(p.stage)
      if (!target) throw Error(`${p.company} is already at "${p.stage}". Pass an explicit stage to change it.`)
      p.stage = target
      if (target === 'applied' && !p.appliedAt) p.appliedAt = todayISO()
      if (a.nextDate) p.nextDate = a.nextDate
      if (a.note) p.notes = p.notes ? `${p.notes}\n${a.note}` : a.note
      p.history ||= []
      p.history.push({ at: Date.now(), stage: target, ...(a.note ? { note: a.note } : {}) })
      p.updatedAt = Date.now()
      await save(d); return p
    },
  },
  relay_add_round: {
    description: 'Add one interview round to an existing position (e.g. the next round the recruiter just scheduled).',
    input: S({ positionId: str('Position id'), ...roundSchema.properties }, ['positionId', 'track']),
    run: async a => { const d = await load(), p = (d.positions || []).find(x => x.id === a.positionId); if (!p) throw Error('No such position'); const r = { id: uid(), sessions: [], ...checkRound(a) }; delete r.positionId; p.rounds.push(r); await save(d); return p },
  },
  relay_add_story: {
    description: 'Add a STAR story to the story bank. Write it in the user’s voice from what they told you; do not invent facts. Tags are competencies.',
    input: S({ title: str('Short title'), situation: str(''), task: str(''), action: str('What they personally did'), result: str('Concrete outcome, numbers if any'), learning: str(''), tags: { type: 'array', items: { type: 'string', enum: COMPETENCIES } } }, ['title']),
    run: async a => { const d = await load(); d.stories ||= []; const s = { id: uid(), title: a.title, s: a.situation || '', t: a.task || '', a: a.action || '', r: a.result || '', l: a.learning || '', tags: a.tags || [] }; d.stories.push(s); await save(d); return s },
  },
  relay_add_questions_to_ask: {
    description: 'Add questions the user can ask interviewers at the end.',
    input: S({ questions: { type: 'array', items: { type: 'string' } } }, ['questions']),
    run: async a => { const d = await load(); d.asks = [...(d.asks || []), ...a.questions]; await save(d); return d.asks },
  },
  relay_list_sessions: {
    description: 'Past practice sessions, newest first, with ids, type, date, length, score and position/round.',
    input: S({ limit: num('Default 20') }),
    run: async a => ((await load()).sessions || []).slice(0, a.limit || 20),
  },
  relay_get_session: {
    description: 'One session in full: transcript, metrics, final code, doc, whiteboard summary, checklist, coach notes and saved feedback. Use id "latest" for the most recent.',
    input: S({ id: str('Session id or "latest"') }, ['id']),
    run: async a => { const r = await session(a.id); const { boardPng, codeTimeline, board, ...rest } = r; return { ...rest, transcriptText: transcript(r), metrics: r.metrics || analyze(r.transcript || [], r.seconds) } },
  },
  relay_grading_request: {
    description: 'The grading instructions, rubric and material for a session. Grade it yourself, then call relay_save_feedback with the JSON.',
    input: S({ id: str('Session id or "latest"') }, ['id']),
    run: async a => { const r = await session(a.id); return feedbackPrompt(r, getTrack(r.track), transcript(r)) },
  },
  relay_save_feedback: {
    description: 'Save graded feedback for a session so it shows in Relay’s review and progress charts. feedback must follow the JSON shape from relay_grading_request (overall, verdict, summary, scores{id:{score,evidence,improve}}, strengths, fixes, moments, betterAnswer, drills).',
    input: S({ id: str('Session id or "latest"'), feedback: { type: 'object' } }, ['id', 'feedback']),
    run: async a => {
      const r = await session(a.id), f = typeof a.feedback === 'string' ? parseFeedback(a.feedback) : a.feedback
      if (!f.scores) throw Error('feedback.scores is required')
      r.feedback = { ...f, at: Date.now() }
      await writeFile(`${DIR}/session-${r.id}.json`, JSON.stringify(r))
      const d = await load(), s = d.sessions.find(x => x.id === r.id)
      if (s) { s.scores = Object.fromEntries(Object.entries(f.scores).map(([k, v]) => [k, +v.score])); s.overall = +(f.overall ?? Object.values(s.scores).reduce((x, y) => x + y, 0) / Object.keys(s.scores).length) }
      await save(d); return { saved: true, overall: s?.overall }
    },
  },
}
function checkRound(r) { if (!TRACKS.some(t => t.id === r.track)) throw Error(`Unknown interview type "${r.track}". Use relay_list_interview_types.`); return { track: r.track, title: r.title || getTrack(r.track).name, minutes: r.minutes || getTrack(r.track).minutes, focus: r.focus || '' } }

// ───────────── MCP over stdio (JSON-RPC 2.0, newline-delimited) ─────────────
function mcp() {
  const send = m => process.stdout.write(JSON.stringify(m) + '\n')
  let buf = ''
  process.stdin.on('data', async chunk => {
    buf += chunk; let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue
      let m; try { m = JSON.parse(line) } catch { continue }
      if (m.id === undefined) continue  // notifications
      const reply = result => send({ jsonrpc: '2.0', id: m.id, result }), error = (code, message) => send({ jsonrpc: '2.0', id: m.id, error: { code, message } })
      try {
        if (m.method === 'initialize') reply({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'relay', version: pkg.version }, instructions: 'Relay is the user’s local mock-interview app. Use these tools to set up positions and interview rounds from job postings, fill in their profile and STAR stories, and read or grade their practice sessions. Call relay_overview first.' })
        else if (m.method === 'tools/list') reply({ tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: t.input })) })
        else if (m.method === 'tools/call') {
          const t = TOOLS[m.params?.name]; if (!t) return error(-32602, 'Unknown tool')
          try { const out = await t.run(m.params.arguments || {}); reply({ content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 1) }] }) }
          catch (e) { reply({ content: [{ type: 'text', text: 'Error: ' + e.message }], isError: true }) }
        } else if (m.method === 'ping') reply({})
        else error(-32601, 'Method not found')
      } catch (e) { error(-32603, e.message) }
    }
  })
}

// ───────────── CLI ─────────────
const [cmd, ...args] = process.argv.slice(2)
const print = x => console.log(typeof x === 'string' ? x : JSON.stringify(x, null, 2))
function parseFlags(list) {
  const pos = [], flags = {}
  for (let i = 0; i < list.length; i++) {
    if (list[i].startsWith('--')) { const k = list[i].slice(2); flags[k] = list[i + 1] && !list[i + 1].startsWith('--') ? list[++i] : true }
    else pos.push(list[i])
  }
  return { pos, flags }
}
const cli = {
  mcp,
  async status() { const o = await TOOLS.relay_overview.run({}); print({ profile: o.profile, positions: o.positions.map(p => `${p.company} · ${p.role} [${p.stage || 'applied'}] (${(p.rounds || []).length} rounds)`), sessions: o.recentSessions.length, stories: o.stories.length }) },
  async track() {
    const list = (await load()).positions || []
    if (!list.length) return console.log('No applications tracked yet. Try: relay apply "Company" "Role"')
    const counts = {}
    for (const p of list) { const s = normStage(p.stage); counts[s] = (counts[s] || 0) + 1 }
    console.log(`Applications (${list.length}): ` + Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(' · '))
    for (const p of list) {
      const done = (p.rounds || []).filter(r => r.sessions?.length).length
      const next = p.nextDate ? `  next ${p.nextDate}` : ''
      const loc = locationText(fixLocations(p)) ? `  (${locationText(p)})` : ''
      console.log(`  ${(p.stage || 'applied').padEnd(17)} ${p.company} · ${p.role}${loc}${next}  [${done}/${(p.rounds || []).length} rounds]  id:${p.id}`)
    }
  },
  async apply() {
    const { pos, flags } = parseFlags(args)
    if (!pos[0] || !pos[1]) throw Error('Usage: relay apply <company> <role> [--url U] [--location "L1, L2 or L3"] [--comp C] [--stage S] [--date YYYY-MM-DD] [--next YYYY-MM-DD] [--contact C] [--note N]')
    const p = await TOOLS.relay_log_application.run({ company: pos[0], role: pos[1], url: flags.url, location: flags.location, comp: flags.comp, stage: flags.stage, appliedAt: flags.date, nextDate: flags.next, contact: flags.contact, notes: flags.note })
    console.log(`Logged ${p.company} · ${p.role} [${p.stage}] (id: ${p.id})`)
  },
  async advance() {
    const { pos, flags } = parseFlags(args)
    if (!pos[0]) throw Error('Usage: relay advance <id-or-company> [stage] [--note N] [--date YYYY-MM-DD]')
    const p = await TOOLS.relay_advance_position.run({ position: pos[0], stage: pos[1], note: flags.note, nextDate: flags.date })
    console.log(`${p.company} · ${p.role} → ${p.stage}`)
  },
  async positions() { for (const p of (await load()).positions || []) { console.log(`${p.id}  [${p.stage || 'applied'}]  ${p.company} · ${p.role}${p.nextDate ? '  (next ' + p.nextDate + ')' : ''}`); (p.rounds || []).forEach((r, i) => console.log(`   ${i + 1}. ${r.title} [${r.track}, ${r.minutes} min] ${r.sessions?.length ? '✓ practiced ' + r.sessions.length + '×' : ''}`)) } },
  async sessions() { for (const s of await TOOLS.relay_list_sessions.run({})) console.log(`${s.id}  ${new Date(s.date).toLocaleString()}  ${s.title}  ${Math.round(s.seconds / 60)} min  ${s.overall ? s.overall.toFixed(1) + '/4' : ''}`) },
  async types() { for (const t of TRACKS) console.log(`${t.id.padEnd(12)} ${t.name} (${t.minutes} min)`) },
  async grade() { print(await TOOLS.relay_grading_request.run({ id: args[0] || 'latest' })) },
  async feedback() { let s = ''; for await (const c of process.stdin) s += c; print(await TOOLS.relay_save_feedback.run({ id: args[0] || 'latest', feedback: parseFeedback(s) })) },
  async connect() {
    const { pos, flags } = parseFlags(args)
    if (flags.status) { const apps = aiStatus(); if (flags.json) return print(JSON.stringify({ apps, command: commandAdded(), server: server(), shim: shimPath })); for (const a of apps) console.log(`  ${a.connected === 'yes' ? '✓' : a.connected === 'old' ? '!' : '·'} ${a.name.padEnd(26)} ${a.connected === 'yes' ? 'connected' : a.connected === 'old' ? 'needs an update: relay connect ' + a.id : a.found ? 'relay connect ' + a.id : 'not on this computer'}`); return }
    const done = connect(pos)
    if (flags.json) return print(JSON.stringify(done))
    if (!done.length) return console.log('No AI apps found. Install Claude, ChatGPT or Gemini, then run this again.')
    for (const r of done) console.log(`${r.ok ? '✓' : '✗'} ${r.name}: ${r.message}`)
    if (done.some(r => r.ok)) console.log('\nThen try: “Add this job to Relay and set up my interviews: …”')
    else process.exitCode = 1
  },
  async 'install-command'() { print(addCommand()) },
  async version() { print(pkg.version) },
  async help() { console.log(`relay — Relay job tracker & mock interviews from the command line
  relay connect [app]                   add Relay to your AI apps (claude, claude-code, codex, antigravity, gemini)
  relay connect --status                see which ones have it
  relay status                          profile, positions, counts
  relay track                           application pipeline summary
  relay apply <company> <role> [flags]  log a new job application
  relay advance <id|company> [stage]    advance an application stage
  relay positions                       positions and their rounds
  relay sessions                        past sessions
  relay types                           interview types
  relay grade [id]                      print grading request (default: latest)
  relay feedback [id]                   read graded JSON on stdin and save it
  relay mcp                             run as an MCP server (stdio)`) },
}
;Promise.resolve().then(() => (cli[cmd] || (['-v', '--version'].includes(cmd) ? cli.version : cli.help))()).catch(e => { console.error(e.message); process.exit(1) })
