import { choices, codingLanguage } from './languages.js'
// Setup: confirm or change the details, then start. The interviewer is live on the left; the choices are on the right.
import { h, data, saveData, segmented, toggle, isMac, os } from './core.js'
import { icon } from './icons.js'
import { TRACKS, EVERYDAY, FIELDS, PLAIN, track as getTrack } from './tracks.js'
import { providers, personName } from './room.js'
import { Face, PEOPLE } from '../face.js'
import { voices, voiceFor, portraitURL, personId } from '../people.js'
import { view, go, kbd, select, labeled, input, area, jobLogo } from './shell.js'
import { positionOf, positionContext, positionBrief } from './positions.js'
import { nextRound, lastGraded } from './next.js'
import { normalizeStage } from './stages.js'

const SAYS = { warm: 'Take your time. If you get stuck, say so and we’ll work through it together.', neutral: 'Let’s get started. Talk me through your thinking as you go.', tough: 'I’ll stop you when something doesn’t add up. Convince me.' }
const LENGTHS = [8, 12, 15, 20, 24, 30, 35, 40, 45, 60, 75]
const KINDS = [{ group: 'For any job' }, ...EVERYDAY.map(id => [id, PLAIN[id][0]]), ...['technical', 'business', 'school'].flatMap(f => { const x = FIELDS.find(k => k[0] === f); return [{ group: x[1] }, ...x[2].map(id => [id, PLAIN[id][0]])] })]

/** The live interviewer on this page. Only one face runs at a time. */
let preview = null
export function closePreview() { preview?.dispose(); preview = null }

export function setup(pre = {}) {
  const st = data.settings
  const s = { track: pre.track || st.lastTrack || 'behavioral', person: personId(pre.person || st.person), provider: st.provider, style: st.style || 'neutral', level: st.level || 'medium', coach: st.coach, company: data.profile.target, role: data.profile.role, job: data.profile.job || '', resume: data.profile.resume || '', extra: '', problem: null }
  let preferred = codingLanguage(pre.lang || st.codeLanguage)
  const kind = id => { const t = getTrack(id); Object.assign(s, { track: t.id, minutes: t.minutes, lang: t.lang === 'python' ? preferred : t.lang, problem: null }) }
  const forJob = (p, r) => {
    if (!p) return Object.assign(s, { positionId: null, roundId: null, company: data.profile.target, role: data.profile.role, job: data.profile.job || '', extra: '' })
    Object.assign(s, { positionId: p.id, company: p.company || '', role: p.role || '', job: p.job || data.profile.job || '', extra: p.notes || '', roundId: r?.id || null })
    if (r) { kind(r.track); s.minutes = r.minutes || s.minutes }
  }
  kind(s.track)
  const pos = positionOf(pre.position)
  if (pos) { forJob(pos, pre.track ? null : pos.rounds?.find(r => r.id === pre.round) || nextRound(pos).r); if (pre.track) kind(pre.track) }
  if (pre.question) { const q = getTrack(s.track).bank.find(b => b[0] === pre.question); if (q) s.problem = { title: q[0], prompt: q[1] } }

  const stage = h('div.stage'), quote = h('p.quote'), who = h('div.cast', { role: 'radiogroup', 'aria-label': 'Interviewer' }), form = h('div.setupform'), title = h('h1')
  const say = () => { quote.textContent = `“${SAYS[s.style]}”` }
  const heading = () => { const p = positionOf(s.positionId); title.textContent = `${s.minutes} minutes of ${/^(SQL|A )/.test(PLAIN[s.track][0]) ? PLAIN[s.track][0] : PLAIN[s.track][0].toLowerCase()}${p ? ' for ' + p.company : ''}, with ${personName(s.person)}` }
  const cast = () => who.replaceChildren(...PEOPLE.map(([id, name]) => h('button.person', { 'data-person': id, title: name, 'aria-label': name, role: 'radio', 'aria-checked': String(s.person === id), onclick: () => person(id) }, h('img', { src: portraitURL(id), alt: '' }), h('span', name))))
  const person = id => { s.person = id; preview?.setPerson(id); cast(); draw() }
  const start = async () => {
    Object.assign(st, { lastTrack: s.track, codeLanguage: preferred, person: s.person, provider: s.provider, coach: s.coach, style: s.style, level: s.level }); saveData()
    s.positionLines = s.positionId && s.roundId ? positionBrief(await positionContext(s.positionId, s.roundId)) : []
    closePreview(); go('room', { setup: s })
  }
  const part = (label, control, hint) => h('div.part', h('p.label', label), control, hint ? h('small', hint) : null)
  const draw = () => {
    const t = getTrack(s.track), p = positionOf(s.positionId), i = p?.rounds?.findIndex(r => r.id === s.roundId) ?? -1, last = lastGraded(s.track), name = personName(s.person), app = providers[s.provider]
    const low = last && t.rubric.filter(r => last.scores?.[r.id]).sort((a, b) => last.scores[a.id] - last.scores[b.id])[0], top = form.scrollTop
    heading()
    form.replaceChildren(...[
      h('header.setuphead', p ? jobLogo(p, 'm') : null, title),
      h('div.grid2', part('Interview', select(KINDS, s.track, v => { kind(v); if (p?.rounds?.find(r => r.id === s.roundId)?.track !== v) s.roundId = null; draw() })),
        part('For', select([['', 'Just practice'], ...data.positions.filter(x => normalizeStage(x.stage) !== 'rejected' || x === p).map(x => ({ value: x.id, label: x.company, hint: x.role }))], s.positionId || '', v => { const x = positionOf(v); forJob(x, x && nextRound(x).r); draw() }))),
      p?.rounds?.length ? part('Round', select([['', 'No particular round'], ...p.rounds.map((r, k) => [r.id, `${k + 1}. ${r.title}`, `${r.minutes} min`])], s.roundId || '', v => { const r = p.rounds.find(x => x.id === v); if (r) forJob(p, r); else s.roundId = null; draw() }, { search: false })) : null,
      p && (i > 0 || low) ? h('p.knows', [i > 0 ? `${name} knows what your earlier rounds covered and won’t repeat them.` : null, low ? `Expect a push on ${low.name.toLowerCase()}, your lowest score last time.` : null].filter(Boolean).join(' ')) : null,
      part('Manner', segmented([['warm', 'Warm'], ['neutral', 'Neutral'], ['tough', 'Tough']], s.style, v => { s.style = v; say() }, 'Manner')),
      h('div.grid2', part('Difficulty', segmented([['easy', 'Easier'], ['medium', 'Standard'], ['hard', 'Harder']], s.level, v => { s.level = v }, 'Difficulty')),
        part('Length', select([...new Set([...LENGTHS, +s.minutes])].sort((a, b) => a - b).map(m => [m, m + ' minutes']), s.minutes, v => { s.minutes = +v; heading() }, { search: false }))),
      t.id === 'custom' ? part('Job posting', area(s.job, v => { s.job = v }, `Paste the posting. ${name} will ask what that team is likely to ask.`)) : null,
      t.lang === 'python' ? part('Coding language', select(choices(isMac), s.lang, v => { preferred = s.lang = v }, { search: true, label: 'Coding language' })) : null,
      t.bank.length ? part('Question', select([['', `Let ${name} choose`], ...t.bank.map((b, k) => [k, b[0]])], s.problem ? t.bank.findIndex(b => b[0] === s.problem.title) : '', v => { s.problem = v === '' ? null : { title: t.bank[v][0], prompt: t.bank[v][1] } })) : null,
      h('label.option', h('span', h('b', 'Live coaching'), h('small', 'Short nudges on pace, filler words and long silences. Turn it off for the real thing.')), toggle(s.coach, v => { s.coach = v })),
      part('Voice from', h('div.apps', { role: 'radiogroup', 'aria-label': 'Voice from' }, Object.entries(providers).map(([k, v]) => h('button', { type: 'button', role: 'radio', 'data-provider': k, 'aria-checked': String(k === s.provider), onclick: () => { s.provider = k; draw() } }, h('b', v.name), h('small', { chat: 'Most natural', gemini: 'Basic' }[k] || 'Voice mode'))))),
      h('div.option', h('span', h('b', `${name}’s voice`), h('small', s.provider === 'gemini' ? 'Saved for ' + app.name : `Choose the same one in ${app.name}’s voice settings`)), select(voices[s.provider].map(v => [v, v]), voiceFor(st, s.provider, s.person), v => { (st.voicePairs ||= {})[s.provider] = { ...st.voicePairs[s.provider], [s.person]: v }; saveData() }, { small: true, search: false, id: 'castVoice' })),
      h('details.fold', { open: draw.open, ontoggle: e => { draw.open = e.target.open } }, h('summary', 'Company, role and your background', icon('chevron-right', 15)), h('div.form',
        h('div.grid2', labeled('Company', input(s.company, v => { s.company = v })), labeled('Role', input(s.role, v => { s.role = v }))),
        t.id === 'custom' ? null : labeled('Job description', area(s.job, v => { s.job = v }, 'Paste the posting')),
        labeled('Your background', area(s.resume, v => { s.resume = v }, `Paste your resume, or anything ${name} should know`)),
        labeled('Extra instructions', area(s.extra, v => { s.extra = v }, 'Anything else to focus on'))))].filter(Boolean))
    form.scrollTop = top
    foot.replaceChildren(h('button.primary.big', { 'data-enter': '', onclick: start }, 'Start interview', kbd('⏎')), h('small', isMac ? `Relay opens ${app.name}, sends the brief and turns voice on. ` : `Relay copies the brief for ${app.name}. `, `Recordings and transcripts stay on this ${isMac || os === 'darwin' ? 'Mac' : 'computer'}.`))
  }
  const foot = h('div.setupfoot')
  say(); cast(); draw()
  view().replaceChildren(h('div.setup', h('section.setupstage', stage, h('div.stagetop', quote, h('button.back', { onclick: () => go('back') }, 'Back')), who), h('section.setupside', form, foot)))
  preview = new Face(stage); preview.setPerson(s.person); preview.preload(PEOPLE.map(p => p[0]))
}
