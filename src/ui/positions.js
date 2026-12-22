// Jobs: every application you've sent, as a board, a calendar or a globe, and one page per job.
// Also what an interviewer is told about a job, so each round builds on the last.
import { h, data, saveData, store, uid, toast, copyText, modal, isNative, mac, bus, segmented } from './core.js'
import { icon } from './icons.js'
import { TRACKS, PLAIN, track as getTrack } from './tracks.js'
import { dropdown, menu } from './dropdown.js'
import { STAGES, normalizeStage, stageMeta, stageTag } from './stages.js'
import { jobsGlobe } from './globe.js'
import { calendar, calendarHome } from './calendar.js'
import { view, go, jobLogo, pageHead, emptyState, roundBar, many, sectionHead, settle } from './shell.js'
import { booked, nextRound, practiceFor } from './next.js'
import { locationsOf, locationText, parseLocations, setLocations } from './locations.js'
import { cap, daysTo, fmt, inDays, isoDay } from './dates.js'
import { addSamples } from './settings.js'

const safeUrl = u => { try { const parsed = new URL(/^https?:/i.test(u) ? u : 'https://' + u); return /^https?:$/.test(parsed.protocol) && parsed.hostname.includes('.') ? parsed.href : '' } catch { return '' } }
const openUrl = url => isNative ? mac('openUrl', url) : window.open(url, '_blank', 'noopener')

export const positionOf = id => data.positions.find(p => p.id === id)

export function setStage(p, stage, note = '') {
  const next = normalizeStage(stage)
  if (p.stage === next && !note) return false
  p.stage = next
  if (next === 'applied' && !p.appliedAt) p.appliedAt = isoDay()
  p.history ||= []
  p.history.push({ at: Date.now(), stage: next, ...(note ? { note } : {}) })
  p.updatedAt = Date.now()
  saveData()
  return true
}
function moveTo(p, stage, redraw) {
  const was = p.stage; if (!setStage(p, stage)) return
  redraw(); toast(`${p.company} moved to ${stageMeta(stage).label}`, '', { label: 'Undo', run: () => { setStage(p, was); redraw() } })
}

const ui = { q: '', view: 'board' }
export const showCalendar = () => { ui.view = 'calendar'; calendarHome() }

export function positionsPage(arg) {
  const all = data.positions, redraw = () => { if (view().dataset.page === 'positions') positionsPage() }, next = booked()[0], n = all.filter(p => normalizeStage(p.stage) === 'interviewing').length
  if (!all.length) {
    view().replaceChildren(pageHead('Jobs', 'Keep every application in one place.'),
      emptyState('Add the one you want most', 'Relay suggests the rounds that role usually has, so you know what to practice first. Move it along as things happen.',
        h('button.primary.big', { onclick: () => editPosition(null, redraw) }, 'Add a job'), h('button', { onclick: copyAiPrompt }, 'Add it with your AI'), h('button.quiet', { onclick: () => { addSamples(); redraw() } }, 'Show sample data')))
  } else {
    const body = h('div.jobsbody'), search = h('input.search', { type: 'search', value: ui.q, placeholder: 'Search jobs', 'aria-label': 'Search jobs', oninput: e => { ui.q = e.target.value; board() } })
    const board = () => {
      const q = ui.q.trim().toLowerCase(), hit = p => !q || [p.company, p.role, ...locationsOf(p), p.notes, p.contact].filter(Boolean).join(' ').toLowerCase().includes(q)
      body.replaceChildren(h('div.kanban', STAGES.map(s => lane(s, all.filter(p => normalizeStage(p.stage) === s.id && hit(p)).sort((a, b) => (a.nextDate || '9999').localeCompare(b.nextDate || '9999') || (b.updatedAt || b.created || 0) - (a.updatedAt || a.created || 0)), q, redraw))))
    }
    const show = v => { ui.view = v; search.hidden = v !== 'board'; if (v === 'board') board(); else body.replaceChildren(v === 'calendar' ? calendar() : world(all)) }
    view().replaceChildren(pageHead(many(all.length, 'application') + (n ? `, ${n} in interviews` : ''), next ? `Next is ${next.p.company}, ${inDays(next.n)}.` : null,
      search, segmented([['board', 'Board'], ['calendar', 'Calendar'], ['globe', 'Globe']], ui.view, show, 'View'), menu([['Add with your AI', copyAiPrompt]]), h('button.primary', { onclick: () => editPosition(null, redraw) }, 'Add a job')), body)
    show(ui.view)
  }
  if (arg === 'add') editPosition(null, redraw)
}

/** One column of the board. Cards dropped on it move to its stage; its + adds a job already in that stage. */
function lane(s, jobs, q, redraw) {
  const el = h('section.lane', { 'aria-label': s.label, 'data-stage': s.id },
    h('div.lanehead', h('h2', stageTag(s.id)), h('span.count', jobs.length), h('button.icon', { title: 'Add a job to ' + s.label, 'aria-label': 'Add a job to ' + s.label, onclick: () => editPosition(null, redraw, s.id) }, '+')),
    jobs.length ? jobs.map(p => jobCard(p, redraw)) : h('p.lanedrop', q ? 'No matches' : 'Drag a job here'))
  el.addEventListener('dragover', e => { if (!dragging) return; e.preventDefault(); el.classList.add('over') })
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) el.classList.remove('over') })
  el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('over'); const p = positionOf(dragging); dragging = null; if (p && normalizeStage(p.stage) !== s.id) moveTo(p, s.id, redraw) })
  return el
}
let dragging = null
function jobCard(p, redraw) {
  const st = normalizeStage(p.stage), n = daysTo(p.nextDate), { r, all } = nextRound(p), url = safeUrl(p.url)
  const foot = st === 'offer' ? [h('b', n != null && n >= 0 ? `Answer by ${fmt(p.nextDate)}` : 'Offer in hand')]
    : st === 'rejected' ? null
      : [st === 'interviewing' || n != null && n >= 0 ? h('b', all ? 'Every round practiced' : r?.title || 'No rounds yet') : h('span', p.appliedAt ? `Applied ${fmt(p.appliedAt)}` : 'Just added'), n != null && n >= 0 ? h('span.when', cap(inDays(n))) : null]
  const card = h('article.jobcard', { draggable: 'true', 'data-job': p.id },
    h('div.jobtop', jobLogo(p), h('div.jobname', h('b', p.company), h('small', { title: locationsOf(p).join(', ') }, locationText(p))),
      menu([['Open', () => go('job', p.id)], ['Practice', () => go('new', practiceFor(p))], ...STAGES.filter(x => x.id !== st).map(x => ['Move to ' + x.label, () => moveTo(p, x.id, redraw)]), url ? ['Open posting', () => openUrl(url)] : null, ['Edit details', () => editPosition(p, redraw)], ['Delete', () => deleteJob(p, redraw)]], 'More for ' + p.company)),
    h('button.jobopen', { onclick: () => go('job', p.id), 'aria-label': `${p.company}, ${p.role}. Open details` }, h('span.jobrole', p.role || 'Role not set'), st === 'rejected' ? null : roundBar(p), foot ? h('span.jobfoot', foot) : null))
  card.addEventListener('dragstart', e => { dragging = p.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.company); setTimeout(() => card.classList.add('dragging')) })
  card.addEventListener('dragend', () => { dragging = null; card.classList.remove('dragging'); document.querySelectorAll('.lane.over').forEach(x => x.classList.remove('over')) })
  return card
}
/** The globe beside a plain list, so every job can be reached without hunting for it on the map. */
function world(all) {
  const rows = new Map(), choose = p => { globe.show(p); for (const [id, el] of rows) el.setAttribute('aria-pressed', String(id === p.id)) }
  const globe = jobsGlobe(all, { over: true, drift: true, zoom: 1.3, pick: p => { if (rows.get(p.id)?.getAttribute('aria-pressed') === 'true') go('job', p.id); else choose(p) } })
  return h('div.world', globe, h('div.worldlist', STAGES.map(s => { const l = all.filter(p => normalizeStage(p.stage) === s.id); return l.length ? h('section', stageTag(s.id), l.map(p => { const el = h('div.worldrow', { 'aria-pressed': 'false' }, h('button', { onclick: () => choose(p) }, jobLogo(p, 's'), h('b', p.company), h('small', locationText(p))), h('button.link', { onclick: () => go('job', p.id), 'aria-label': 'Open ' + p.company }, 'Open')); rows.set(p.id, el); return el })) : null })))
}
function deleteJob(p, redraw) {
  const i = data.positions.indexOf(p); if (i < 0) return
  data.positions.splice(i, 1); saveData(); redraw()
  toast(`${p.company} deleted. Its past interviews stay.`, '', { label: 'Undo', run: () => { data.positions.splice(i, 0, p); saveData(); redraw() } })
}

/** Everything about one job. Rounds, places and notes are edited where they are; the rest is under Edit details. */
export function jobPage(id) {
  const p = positionOf(id), here = () => view().dataset.page, redraw = () => { if (here() === 'job') jobPage(id) }
  if (!p) return view().replaceChildren(emptyState('That job isn’t here any more', 'It may have been deleted, or removed with the sample data.', h('button.primary', { onclick: () => go('positions') }, 'All jobs')))
  const st = normalizeStage(p.stage), url = safeUrl(p.url), n = daysTo(p.nextDate), { i: at, r: up } = nextRound(p), rounds = p.rounds ||= [], touch = () => { p.updatedAt = Date.now(); saveData() }
  const desc = (p.job || '').trim(), long = desc.length > 700, body = h('p.say.jobdesc' + (long ? '.clamped' : ''), desc)
  const types = TRACKS.map(t => [t.id, PLAIN[t.id][0]])
  const round = (r, i) => { const past = data.sessions.filter(s => r.sessions?.includes(s.id)), best = Math.max(0, ...past.map(s => s.overall || 0)), next = i === at
    return h('li.round' + (next ? '.next' : ''), h('span.num', i + 1),
      h('input.bare', { value: r.title, 'aria-label': `Round ${i + 1} name`, onchange: e => { r.title = e.target.value.trim() || PLAIN[r.track]?.[0] || 'Round'; e.target.value = r.title; touch() } }),
      dropdown(types, r.track, v => { r.track = v; touch(); redraw() }, { small: true }),
      dropdown([...new Set([8, 15, 20, 30, 40, 45, 60, 75, 90, +r.minutes || 30])].sort((a, b) => a - b).map(m => [m, m + ' min']), r.minutes, v => { r.minutes = +v; touch() }, { small: true, search: false }),
      menu([i ? ['Move up', () => { rounds.splice(i - 1, 0, rounds.splice(i, 1)[0]); touch(); redraw() }] : null, i < rounds.length - 1 ? ['Move down', () => { rounds.splice(i + 1, 0, rounds.splice(i, 1)[0]); touch(); redraw() }] : null,
        ['Remove round', () => { rounds.splice(i, 1); touch(); redraw(); toast('Round removed', '', { label: 'Undo', run: () => { rounds.splice(i, 0, r); touch(); redraw() } }) }]], `More for round ${i + 1}`),
      h('div.roundfoot', h('input.bare.focusline', { value: r.focus || '', placeholder: 'What this round is about', 'aria-label': `Round ${i + 1} focus`, onchange: e => { r.focus = e.target.value.trim(); touch() } }),
        r.sessions?.length ? h('small.nowrap', past.length ? `Practiced ${past.length === 1 ? 'once' : past.length + ' times'}${best ? `, best ${best.toFixed(1)}` : ''}` : 'Practiced') : null,
        h('button' + (next ? '.primary' : '.small'), { 'data-next': next ? '' : null, 'data-enter': next && st !== 'offer' ? '' : null, onclick: () => go('new', { position: p.id, round: r.id }) }, r.sessions?.length ? 'Practice again' : `Practice round ${i + 1}`))) }
  const fact = (k, v) => h('div', h('dt', k), h('dd', v))
  const places = locationsOf(p), setPlaces = l => { setLocations(p, l); touch(); redraw() }
  let added = false
  const take = (el, again) => { if (added || !el.value.trim()) return; added = true; const l = parseLocations(el.value); setPlaces([...places, ...l.filter(x => !places.some(y => y.toLowerCase() === x.toLowerCase()))]); if (again) view().querySelector('.places input')?.focus() }
  const addPlace = h('input', { placeholder: 'Add a location, or Remote', 'aria-label': 'Add a location', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); take(e.target, true) } }, onblur: e => { if (e.target.isConnected) take(e.target) } })
  view().replaceChildren(
    h('div.jobbar', h('button.link.back', { onclick: () => go('positions') }, icon('chevron-left', 14), 'All jobs'), segmented(STAGES.map(s => [s.id, s.label]), st, v => moveTo(p, v, redraw), 'Stage')),
    h('header.jobhead', jobLogo(p, 'xl'), h('div', h('h1', p.company), h('p', p.role || 'Role not set')), n != null && n >= 0 && st !== 'rejected' ? h('p.countdown', h('b', n === 0 ? 'Today' : many(n, 'day')), h('span', st === 'offer' ? 'to give an answer' : n === 0 ? up?.title || 'Your interview' : `until ${(up?.title || 'your interview').replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}`)) : null),
    h('div.jobgrid',
      h('div', st === 'offer' ? h('section.offerbar', h('div', h('b', 'You have an offer'), h('span', 'Practice asking for more before you answer.')), h('button.primary', { 'data-enter': '', onclick: () => go('new', practiceFor(p)) }, 'Practice the offer call')) : null,
        h('section.block', sectionHead('Interview rounds', h('div.row', rounds.length ? null : h('button.small', { onclick: () => { p.rounds = suggested(p.role); touch(); redraw() } }, 'Suggest rounds'), h('button.small', { onclick: () => { const t = getTrack('behavioral'); rounds.push({ id: uid(), track: t.id, title: 'New round', minutes: t.minutes, focus: '', sessions: [] }); touch(); redraw(); const x = view().querySelector('.rounds li:last-child input'); x?.focus(); x?.select() } }, 'Add a round'))),
          rounds.length ? h('ol.rounds', rounds.map(round)) : h('p.muted', 'No rounds yet. Relay can suggest the ones this kind of role usually has.')),
        h('section.block', h('h2', 'Job description'), desc ? body : h('p.muted', 'Paste the posting so interviews ask about this exact role.'),
          h('div.row', long ? h('button.link', { onclick: e => { e.target.textContent = body.classList.toggle('clamped') ? 'Show all' : 'Show less' } }, 'Show all') : null, desc ? null : h('button.small', { onclick: () => editPosition(p, redraw) }, 'Add the description')))),
      h('aside.jobside',
        h('section.places', h('h2', places.length > 1 ? `${places.length} locations` : 'Location'), places.length ? h('ul', places.map((c, k) => h('li', h('button', { 'aria-pressed': String(!k), title: k ? 'Make this your first choice' : 'Your first choice', onclick: () => { if (k) setPlaces([c, ...places.filter(x => x !== c)]) } }, c, !k && places.length > 1 ? h('small', 'First choice') : null), h('button.icon', { title: 'Remove', 'aria-label': 'Remove ' + c, onclick: () => setPlaces(places.filter(x => x !== c)) }, icon('x', 14))))) : null, addPlace, places.length > 1 ? h('small', 'One application, shown in each city on the globe.') : null),
        h('dl.facts', fact('Posting', url ? h('button.link', { onclick: () => openUrl(url) }, new URL(url).hostname.replace(/^www\./, '')) : 'Not added'), fact('Pay', p.comp || 'Not listed'), fact('Recruiter', p.contact || 'Not known yet'), fact('Applied', p.appliedAt ? fmt(p.appliedAt, { month: 'long', day: 'numeric' }) : 'Not set'),
          fact(st === 'offer' ? 'Answer by' : 'Next interview', h('input', { type: 'date', value: p.nextDate || '', 'aria-label': st === 'offer' ? 'Answer by' : 'Next interview or deadline', onchange: e => { p.nextDate = e.target.value; touch(); redraw() } }))),
        h('label.field', h('span', 'Notes'), h('textarea', { rows: 6, value: p.notes || '', placeholder: 'Anything worth remembering before the next round', oninput: e => { p.notes = e.target.value; touch() } })),
        h('div.row', h('button.small', { onclick: () => editPosition(p, redraw) }, 'Edit details'), h('button.small.danger', { onclick: () => deleteJob(p, () => positionOf(id) ? ['job', 'positions'].includes(here()) && go('job', id) : go('positions')) }, 'Delete job')))))
}

/** The interviews most companies run for a role like this one. */
function usualRounds(role = '') {
  const middle = /engineer|developer|software|\bswe\b/i.test(role) ? [['coding', 'Coding'], ['system', 'System design']] : /data|analyst|analytics/i.test(role) ? [['sql', 'Data exercise'], ['metrics', 'A number changed']]
    : /product/i.test(role) ? [['product', 'Improving a product'], ['metrics', 'A number changed']] : /consult|strategy/i.test(role) ? [['case', 'Business case'], ['sizing', 'Estimating a market']]
      : /sales|account exec/i.test(role) ? [['sales', 'Sales call']] : /financ|bank|account/i.test(role) ? [['finance', 'Finance questions']] : [['custom', 'Questions about the job']]
  return [['screen', 'Recruiter call'], ...middle, ['behavioral', 'Hiring manager']]
}

const suggested = role => usualRounds(role).map(([t, title]) => ({ id: uid(), track: t, title, minutes: getTrack(t).minutes, focus: '', sessions: [] }))
/** Add a job, or change its details. A new one gets the usual rounds for its role; they are edited on its own page. */
function editPosition(p, redraw, stage = 'applied') {
  const isNew = !p, was = normalizeStage(p?.stage || stage)
  const draft = p ? { ...p } : { id: uid(), created: Date.now(), company: '', role: '', job: '', notes: '', url: '', comp: '', appliedAt: isoDay(), nextDate: '', contact: '', rounds: [], history: [] }
  draft.stage = was; let places = locationsOf(draft).join('; ')
  const f = (label, k, ph = '', type = 'text', hint) => h('label.field', h('span', label), h('input', { type, value: draft[k] || '', placeholder: ph, oninput: e => { draft[k] = e.target.value } }), hint ? h('small', hint) : null)
  const a = (label, k, ph, rows) => h('label.field', h('span', label), h('textarea', { rows, value: draft[k] || '', placeholder: ph, oninput: e => { draft[k] = e.target.value } }))
  const found = h('small'), count = () => { const l = parseLocations(places); found.textContent = l.length > 1 ? `${l.length} places: ${l.join('; ')}. Your first choice comes first.` : 'Hiring in several cities? List them all.' }
  const where = h('label.field', h('span', 'Location'), h('input', { value: places, placeholder: 'New York, Seattle or Remote', oninput: e => { places = e.target.value; count() } }), found); count()
  const more = h('details.fold', { open: !isNew }, h('summary', 'More details', icon('chevron-right', 15)), h('div.form',
    h('div.grid2', h('div.field', h('span', 'Stage'), dropdown(STAGES.map(s => ({ value: s.id, label: s.label })), draft.stage, v => { draft.stage = v }, { search: false })), f('Next interview or deadline', 'nextDate', '', 'date')),
    h('div.grid2', f('Applied', 'appliedAt', '', 'date'), f('Pay', 'comp', '$145k and equity')),
    h('div.grid2', f('Posting link', 'url', 'https://…'), f('Company website, for the logo', 'site', 'stripe.com')),
    f('Recruiter or contact', 'contact', 'Name or email'), a('Notes', 'notes', 'Format, team, tips from the recruiter', 3)))
  modal(isNew ? 'Add a job' : 'Edit details', h('div.form.jobform', h('div.grid2', f('Company', 'company', 'Stripe'), f('Role', 'role', 'Marketing associate')), where, a('Job description', 'job', 'Paste the posting so interviews ask about this exact role.', 5), more),
    [{ label: isNew ? 'Add job' : 'Save', kind: 'primary', run: () => {
      draft.company = draft.company.trim(); draft.role = (draft.role || '').trim()
      if (!draft.company || !draft.role) { toast('Add a company and role', 'warn'); return false }
      setLocations(draft, places); draft.updatedAt = Date.now()
      if (isNew) { draft.rounds = suggested(draft.role); draft.history = [{ at: Date.now(), stage: draft.stage }]; data.positions.unshift(draft) }
      else { const { rounds, ...rest } = draft; Object.assign(p, rest); if (was !== draft.stage) (p.history ||= []).push({ at: Date.now(), stage: draft.stage }) }
      saveData(); redraw()
      if (isNew) toast(`${draft.company} added with ${draft.rounds.length} suggested rounds`, '', { label: 'Open', run: () => go('job', draft.id) })
    } }, { label: 'Cancel' }])
}

function copyAiPrompt() {
  copyText('Use the Relay tools to track this job application and set up realistic interview rounds (type, length, and specific focus for each). Save the company, role, every location, comp, URL, and job description. Posting:\n\n').then(() => toast('Prompt copied. Paste it with the job posting into your AI app.'))
}

/** What earlier practice for this position covered, so the next round builds on it. */
export async function positionContext(positionId, roundId) {
  const p = positionOf(positionId); if (!p) return null
  const idx = p.rounds.findIndex(r => r.id === roundId), round = p.rounds[idx]
  const history = []
  for (const s of data.sessions.filter(x => x.positionId === positionId).slice(0, 8)) {
    const rec = await store.get('session:' + s.id); if (!rec) continue
    const asked = (rec.transcript || []).filter(x => x.who === 'them' && x.text.includes('?')).map(x => x.text.split(/(?<=\?)/).filter(q => q.includes('?')).pop().trim()).filter(q => q.length > 15).slice(0, 12)
    history.push({ round: p.rounds.find(r => r.id === s.roundId)?.title || s.title, date: new Date(s.date).toLocaleDateString(), problem: rec.setup?.problem?.title, asked, fixes: rec.feedback?.fixes || [], score: s.overall })
  }
  return { p, round, idx, history }
}

export function positionBrief(ctx) {
  if (!ctx) return []
  const { p, round, idx, history } = ctx, lines = []
  lines.push(`This practice is for a specific position: ${p.role} at ${p.company}. It is round ${idx + 1} of ${p.rounds.length}: "${round.title}".` + (round.focus ? ` Focus this round on: ${round.focus}.` : '') + (p.notes ? ` Notes about this company's process: ${p.notes}` : ''))
  if (p.rounds.length > 1) lines.push('The full loop is: ' + p.rounds.map((r, i) => `${i + 1}. ${r.title}`).join('; ') + '. Stay in your lane for this round; do not repeat what other rounds cover.')
  if (history.length) {
    lines.push('I have already practiced other rounds or sessions for this position. Do not reuse these questions or problems; pick new ones that test the same skills from a different angle:')
    for (const x of history) lines.push(`- ${x.round} (${x.date})${x.problem ? ', problem: ' + x.problem : ''}${x.asked.length ? '. Questions already asked: ' + x.asked.map(q => '"' + q.slice(0, 140) + '"').join(' ') : ''}`)
    const fixes = history.flatMap(x => x.fixes).slice(0, 6)
    if (fixes.length) lines.push('Earlier feedback said I should work on: ' + fixes.join('; ') + '. Give me chances to show I improved, and probe these honestly.')
  }
  return lines
}

export function recordPractice(positionId, roundId, sessionId) {
  const r = positionOf(positionId)?.rounds.find(x => x.id === roundId)
  if (r) { (r.sessions ||= []).push(sessionId); saveData() }
}

// ───────────── Connect your AI (Settings) ─────────────
const AI_APPS = [
  ['Claude', 'In the Claude app and Claude Code', ['claude']],
  ['ChatGPT', 'Through Codex, OpenAI’s app for working on your computer', ['codex']],
  ['Gemini', 'Through Antigravity and the Gemini command line', ['antigravity', 'gemini']],
]
export function connectAI() {
  const box = h('div', h('p.muted', 'Checking…'))
  const show = info => {
    const env = info.env && Object.keys(info.env).length ? info.env : null
    const server = { command: info.node, args: [info.cli, 'mcp'], ...(env ? { env } : {}) }
    const claudeDesktop = JSON.stringify({ mcpServers: { relay: server } }, null, 2)
    const claudeCode = `claude mcp add relay ${env ? '-e ELECTRON_RUN_AS_NODE=1 ' : ''}-- ${JSON.stringify(info.node)} ${JSON.stringify(info.cli)} mcp`
    const codex = `[mcp_servers.relay]\ncommand = ${JSON.stringify(info.node)}\nargs = [${JSON.stringify(info.cli)}, "mcp"]` + (env ? '\nenv = { ELECTRON_RUN_AS_NODE = "1" }' : '')
    const cliHelp = info.platform === 'win32' ? `& ${JSON.stringify(info.shim)} track\n& ${JSON.stringify(info.shim)} apply "Stripe" "New Grad SWE" --location "SF"\n& ${JSON.stringify(info.shim)} advance "Stripe" "recruiter screen"` : `${JSON.stringify(info.shim)} track\n${JSON.stringify(info.shim)} apply "Stripe" "New Grad SWE" --location "SF"\n${JSON.stringify(info.shim)} advance "Stripe" "recruiter screen"`
    const row = (title, text) => h('div.connectrow', h('div', h('b', title), h('pre.snip', text)), h('button', { onclick: () => copyText(text).then(() => toast('Copied')) }, 'Copy'))
    box.replaceChildren(...[
      h('p.aiintro', 'Connect the AI you already pay for. It can then add jobs from a posting, set up each round, fill in your stories and grade your interviews.'),
      h('div.aiapps', AI_APPS.map(([name, via, ids]) => h('div.aiapp', h('div', h('b', name), h('small', via)),
        isNative ? h('button', { onclick: () => ids.forEach(id => mac('installMcp', id)) }, 'Connect') : null))),
      h('p.small.muted', 'Restart the app after connecting, then try: “Add this job to Relay and set up my interviews: …”'),
      h('details.more', h('summary', 'Set it up by hand', icon('chevron-right', 15)),
        row('Claude desktop app', claudeDesktop), row('Claude Code', claudeCode), row('Codex', codex), row('Antigravity (~/.gemini/config/mcp_config.json) and the Gemini command line (~/.gemini/settings.json)', claudeDesktop), row('Terminal', cliHelp))].filter(Boolean))
  }
  if (isNative) { const off = bus.on('native:cliInfo', t => { off(); show(JSON.parse(t)) }); mac('cliInfo') }
  else show({ node: 'node', cli: '/path/to/Relay/web/relay-cli.mjs', shim: 'relay' })
  return box
}
bus.on('native:mcpInstalled', t => toast(t))
