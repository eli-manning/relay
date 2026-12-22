import { languages } from './languages.js'
// Review: one interview, looked back on. The verdict first, then what to fix, then everything behind it.
import { h, esc, data, saveData, store, mac, isNative, copyText, toast, modal, mmss, bus, segmented } from './core.js'
import { icon } from './icons.js'
import { PLAIN, track as getTrack } from './tracks.js'
import { personName, transcriptText } from './room.js'
import { feedbackPrompt, parseFeedback } from './brief.js'
import { analyze, observations, highlight } from './analyze.js'
import { dropdown, menu } from './dropdown.js'
import { positionOf } from './positions.js'
import { view, go, emptyState, personPlate, pips, sessionTitle, relDay } from './shell.js'

/** A number against the range to aim for. */
const gauge = (name, value, unit, [lo, hi], [a, b], note) => { const v = parseFloat(value); return h('div', h('p', name), h('p', h('b.bignum', value ?? '–'), ' ', h('small', unit)), h('div.gauge', { role: 'img', 'aria-label': `Aim for ${a} to ${b}` }, h('i', { style: { left: (a - lo) / (hi - lo) * 100 + '%', width: (b - a) / (hi - lo) * 100 + '%' } }), isNaN(v) ? null : h('b', { style: { left: Math.max(1, Math.min(99, (v - lo) / (hi - lo) * 100)) + '%' } })), h('small', note)) }

export async function review(id, tab = 'Feedback') {
  const back = () => h('button.link.back', { onclick: () => go('back') }, icon('chevron-left', 14), 'Back')
  const rec = await store.get('session:' + id)
  if (!rec) return view().replaceChildren(back(), emptyState('This interview is gone', 'It was deleted, or its file was moved out of Relay’s folder.'))
  const t = getTrack(rec.track), m = rec.metrics || analyze(rec.transcript || [], rec.seconds), summary = data.sessions.find(s => s.id === id), fb = rec.feedback, name = personName(rec.setup?.person), transcript = rec.transcript || []
  const save = () => { store.put('session:' + id, rec); if (summary) { summary.overall = fb2overall(rec); summary.scores = Object.fromEntries(Object.entries(rec.feedback?.scores || {}).map(([k, v]) => [k, +v.score])); saveData() } }
  const redo = () => { save(); if (view().dataset.page === 'review') review(id) }
  const score = fb ? fb2overall(rec) : null, prev = data.sessions.find(s => s.track === rec.track && s.overall && s.date < (summary?.date ?? rec.created))
  const mine = Object.values(rec.self || {}), guess = mine.length ? mine.reduce((a, b) => a + b, 0) / mine.length : null
  const checked = t.checks.filter(c => rec.checks?.[c.id]).length
  const checklist = h('ul.ticks', t.checks.map(c => h('li' + (rec.checks?.[c.id] ? '.done' : ''), h('i'), h('span', c.label), rec.checks?.[c.id] ? h('small', mmss(rec.checks[c.id].at)) : null)))
  const points = (items, tag = 'ul') => h(tag + '.points', items.map(x => h('li', x)))
  const [firstFix, ...moreFixes] = fb?.fixes || []
  const pages = {
    Feedback: () => [
      fb ? firstFix || fb.strengths?.length ? h('div.pair.firsts', firstFix ? h('section.fixfirst', h('h2', 'Fix this first'), h('p.lead', firstFix), moreFixes.length ? points(moreFixes) : null, h('button.primary', { onclick: () => go('new', { track: t.id, position: rec.setup?.positionId, round: rec.setup?.roundId }) }, 'Practice it now')) : null, fb.strengths?.length ? h('section.block', h('h2', 'What went well'), points(fb.strengths)) : null) : null
        : [h('section.gradebox', h('div', h('h2', 'Get your feedback'), h('p', 'Your own AI grades this against the skills below. It takes about half a minute.')), feedbackButtons(rec, t, redo)), selfRate(rec, t, save)],
      h('div.reviewgrid', h('section.block', h('h2', fb ? 'Skill by skill' : 'What you’re graded on'), h('div.dims', t.rubric.map(r => { const sc = fb?.scores?.[r.id], self = rec.self?.[r.id]; return h('div.dim', h('div', h('b', r.name), self ? h('small', `You said ${self}`) : null), sc ? pips(+sc.score) : h('span'), sc ? h('b.val', (+sc.score).toFixed(1)) : h('span'), h('div', sc ? [h('p', sc.evidence), sc.improve ? h('p.muted', 'Next time: ' + sc.improve.replace(/^./, c => c.toLowerCase())) : null] : h('p.muted', r.good))) }))),
        h('aside', h('section', h('h2', 'Delivery'), h('dl.facts', [['Pace', m.wpm ? m.wpm + ' words a minute' : 'Not measured'], ['Filler words', m.fillersPerMin != null ? m.fillersPerMin + ' a minute' : 'Not measured'], ['You talked', Math.round((m.talkShare || 0) * 100) + '%'], ['Longest silence', Math.round(m.longestSilence || 0) + ' seconds']].map(([k, v]) => h('div', h('dt', k), h('dd', v)))), h('button.link', { onclick: () => { tabs.querySelector('[data-value=Delivery]').click() } }, 'See all delivery stats')), h('section', h('h2', 'Checklist'), checklist))),
      fb?.betterAnswer ? h('section.better', h('h2', 'A stronger version of your answer'), h('p.say', fb.betterAnswer), h('small', 'Built from what you said. Say it in your own words, not these.')) : null,
      fb?.moments?.length ? h('section.block', h('h2', 'Moments worth a second look'), h('ol.moments', fb.moments.map(x => h('li', h('b', x.at), h('span', x.note))))) : null,
      fb?.drills?.length ? h('section.block', h('h2', 'Drills for next time'), points(fb.drills, 'ol')) : null,
      fb ? h('details.fold.again', h('summary', 'Grade it again', icon('chevron-right', 15)), feedbackButtons(rec, t, redo)) : null],
    Delivery: () => [h('section.block', h('h2', 'Who spoke when'), timelineStrip(rec, m, name)),
      h('section.gauges', gauge('Pace', m.wpm || null, 'words a minute', [80, 220], [130, 160], !m.wpm ? 'No speech was captured.' : m.wpm > 160 ? 'Quick. Aim for 130 to 160.' : m.wpm < 130 ? 'Slow and careful. 130 to 160 keeps people with you.' : 'Easy to follow.'), gauge('Filler words', m.fillersPerMin ?? null, 'a minute', [0, 10], [0, 3], m.fillersPerMin > 3 ? 'Try a short pause instead.' : 'Hard to notice at this level.'), gauge('You talked', Math.round((m.talkShare || 0) * 100), '% of the time', [0, 100], [45, 75], m.talkShare > .75 ? 'Leave more room for follow-ups.' : m.talkShare < .45 ? 'Say more of your thinking out loud.' : 'A good balance.'),
        gauge('Longest silence', Math.round(m.longestSilence || 0), 'seconds', [0, 90], [0, 30], m.longestSilence > 30 ? 'Fine if you said you were thinking.' : 'No long gaps.'), gauge('Longest answer', Math.round(m.longestMonologue || 0), 'seconds', [0, 240], [20, 120], m.longestMonologue > 120 ? 'Check in after about two minutes.' : 'Short enough to stay with.'), gauge('Questions you asked', m.questions ?? 0, '', [0, 12], [2, 10], m.questions < 2 ? 'Try for two or three.' : 'You were curious, and it showed.')),
      h('div.pair', h('section.block', h('h2', 'What stood out'), points(observations(m, t))), h('section.block', h('h2', 'Coach notes'), rec.nudges?.length ? h('ol.moments.list', rec.nudges.map(n => h('li', h('b', mmss(n.at)), h('span', n.text)))) : h('p.muted', 'No nudges this time.'), h('small', `${rec.hints || 0} hint${rec.hints === 1 ? '' : 's'}, ${rec.runs || 0} code run${rec.runs === 1 ? '' : 's'}${rec.tests ? `, ${rec.tests.pass} of ${rec.tests.total} tests passed` : ''}, ${checked} of ${t.checks.length} on the checklist`)))],
    Transcript: () => [transcript.length ? h('section.block', h('p.muted', 'Filler words are ', h('mark.filler', 'marked'), '.'), h('div.transcript', transcript.map(s => h('p.' + s.who, h('small', mmss(s.t0)), h('span', h('b', s.who === 'you' ? 'You' : name), h('span.say', { html: s.who === 'you' ? highlight(s.text) : esc(s.text) })))))) : h('p.muted', 'No transcript was captured. Turn it on under the interviewer next time.')],
    ...(rec.codeTimeline?.length || rec.boardPng || rec.doc?.trim() ? { Replay: () => [rec.codeTimeline?.length ? codeReplay(rec) : null, rec.boardPng ? h('section.block', h('h2', 'Whiteboard'), h('img.boardshot', { src: rec.boardPng, alt: 'Your whiteboard at the end' })) : null, rec.doc?.trim() ? h('section.block', h('h2', 'Shared doc'), h('pre.doc', rec.doc)) : null] } : {}),
  }
  const body = h('div.reviewbody'), show = k => body.replaceChildren(...pages[k]().flat().filter(Boolean)), tabs = h('div.pagetabs', segmented(Object.keys(pages).map(k => [k, k]), tab, show, 'Review sections'))
  const compare = [prev && score ? Math.abs(score - prev.overall) < .05 ? `The same as last time.` : `${score > prev.overall ? 'Up' : 'Down'} from ${prev.overall.toFixed(1)} last time.` : null, guess && score ? `You guessed ${guess.toFixed(1)}, ${Math.abs(guess - score) < .5 ? 'so you read yourself well.' : guess < score ? 'so you did better than you thought.' : 'so there’s a gap worth a look.'}` : null].filter(Boolean).join(' ')
  view().replaceChildren(back(),
    h('div.reviewhead', h('div.row', personPlate(rec.setup?.person), h('p', h('b', summary ? sessionTitle(summary) : PLAIN[t.id][0]), h('small', `${name}, ${relDay(rec.created).replace(/^(Today|Yesterday)$/, x => x.toLowerCase())}, ${Math.round(rec.seconds / 60)} minutes`))),
      h('div.row.wrap', menu([['Export', () => exportMarkdown(rec, t)], ['Delete interview', () => { const at = data.sessions.indexOf(summary); if (confirm('Delete this interview for good? This can’t be undone.')) { if (at >= 0) data.sessions.splice(at, 1); store.put('session:' + id, null); saveData(); go('history') } }]]), ...nextButtons(rec, t))),
    h('header.verdict', h('div', h('h1', fb ? fb.verdict || 'Your feedback' : 'Nice work. Now see how it went'), h('p', fb ? fb.summary || '' : 'Guess how you did first if you like, then get it graded.'), compare || fb?.gradedBy ? h('small', [compare, fb.gradedBy ? `Graded by ${fb.gradedBy}.` : null].filter(Boolean).join(' ')) : null), score ? h('div.bigscore', h('b', score.toFixed(1)), h('span', 'out of 4')) : null),
    tabs, body)
  show(tab in pages ? tab : 'Feedback')
}
function nextButtons(rec, t) {
  const p = positionOf(rec.setup?.positionId)
  if (!p) return [h('button.primary', { onclick: () => go('new', { track: t.id }) }, 'Practice again')]
  const i = (p.rounds || []).findIndex(r => r.id === rec.setup.roundId), next = i >= 0 ? p.rounds[i + 1] : null
  return [h('button', { onclick: () => go('new', { position: p.id, round: rec.setup.roundId }) }, 'Same round, new questions'), next ? h('button.primary', { onclick: () => go('new', { position: p.id, round: next.id }) }, 'Next round: ' + next.title) : h('button.primary', { onclick: () => go('job', p.id) }, 'Open this job')]
}
const fb2overall = rec => rec.feedback ? +(rec.feedback.overall ?? (Object.values(rec.feedback.scores).reduce((a, v) => a + +v.score, 0) / Object.keys(rec.feedback.scores).length)) : null
function selfRate(rec, t, save) {
  rec.self ||= {}
  return h('section.block', h('h2', 'How do you think you did?'), h('div.group.formgroup', t.rubric.map(r => h('label.line', h('span', r.name), h('div.seg', [1, 2, 3, 4].map(n => h('button' + (rec.self[r.id] === n ? '.on' : ''), { onclick: e => { rec.self[r.id] = n; for (const b of e.target.parentNode.children) b.classList.toggle('on', b === e.target); save() } }, n)))))), h('small', 'Rate yourself before grading, then compare. 1 is a rough start, 4 is excellent.'))
}
function feedbackButtons(rec, t, done) {
  const prompt = () => feedbackPrompt(rec, t, transcriptText(rec))
  const paste = async () => {
    const box = h('textarea', { rows: 10, placeholder: 'Paste the whole reply here…' })
    modal('Paste the feedback', h('div', h('p.small', 'Paste what ChatGPT/Claude/Gemini replied. Relay pulls out the JSON.'), box), [{ label: 'Save', kind: 'primary', run: () => { try { rec.feedback = parseFeedback(box.value); rec.feedback.at = Date.now(); done(); toast('Feedback saved') } catch (e) { toast(e.message, 'warn'); return false } } }, { label: 'Cancel' }])
  }
  const autoSlot = h('div.autograde')
  const wrap = h('div.fbbtns-wrap',
    autoSlot,
    h('div.fbbtns',
      h('button', { onclick: async () => { await copyText(prompt()); toast('Grading request copied'); modal('Grade this interview', h('ol', h('li', 'Open a new text chat in ChatGPT, Claude or Antigravity (not voice).'), h('li', 'Paste and send. It includes the rubric, your transcript, code and board.'), h('li', 'Copy the whole reply, then choose “Paste feedback”.')), [{ label: 'Paste feedback', kind: 'primary', run: paste }, { label: 'Later' }]) } }, 'Copy grading request'),
      h('button', { onclick: paste }, 'Paste feedback'),
      isNative ? h('button', { onclick: async () => { const text = prompt(); mac('feedbackFile', text); await copyText('Read feedback-request.md in the folder that just opened and write your answer, as JSON only, into feedback.json in the same folder.'); toast('Request saved to a folder. A short instruction for Claude/ChatGPT with file access is on your clipboard.'); const off = bus.on('native:feedback', txt => { off(); try { rec.feedback = parseFeedback(txt); rec.feedback.at = Date.now(); done(); toast('Feedback received') } catch (e) { toast(e.message, 'warn') } }) } }, 'Use a file instead') : null))

  // Detect installed subscription CLIs (Claude, Codex, Antigravity, Gemini) for one-click in-app grading.
  fetch('/api/graders').then(r => r.json()).then(({ graders = [] }) => {
    if (!graders.length) return
    const pref = graders.find(g => g.provider === rec.setup?.provider) || graders[0]
    let picked = pref.id
    const status = h('small.muted')
    const goBtn = h('button.primary', `Grade with ${pref.name}`)
    const dd = dropdown(graders.map(g => [g.id, g.name]), picked, v => { picked = v; goBtn.textContent = `Grade with ${graders.find(x => x.id === v)?.name || v}` }, { small: true, search: false })
    goBtn.onclick = async () => {
      const g = graders.find(x => x.id === picked)
      goBtn.disabled = true; dd.disabled = true
      const orig = goBtn.textContent
      goBtn.textContent = `Grading with ${g?.name || picked}…`
      status.textContent = 'Running locally via your subscription (usually 15–45s)…'
      try {
        const res = await fetch('/api/grade', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ grader: picked, prompt: prompt() }) })
        const out = await res.json()
        if (!res.ok || !out.ok) throw Error(out.error || 'Grading didn’t finish. Try again, or use “Copy grading request” instead.')
        rec.feedback = parseFeedback(out.text)
        rec.feedback.at = Date.now()
        rec.feedback.gradedBy = g?.name || picked
        done()
        toast(`Graded by ${g?.name || picked}`)
      } catch (e) {
        status.textContent = e.message
        status.className = 'small warn'
        toast(e.message, 'warn')
        goBtn.disabled = false; dd.disabled = false; goBtn.textContent = orig
      }
    }
    autoSlot.replaceChildren(h('div.row.wrap', dd, goBtn), status)
  }).catch(() => { })
  return wrap
}
function timelineStrip(rec, m, name) {
  const total = Math.max(60, rec.seconds), marks = [...(rec.events || []).filter(e => ['run', 'tests', 'snippet', 'hint', 'stuck', 'phase', 'pause'].includes(e.kind)), ...(rec.nudges || []).map(n => ({ at: n.at, kind: 'nudge', detail: n.text }))]
  const lane = (label, who, cls) => h('div.lanerow', h('span', label), h('div.speech.' + cls, { role: 'img', 'aria-label': `When ${label} spoke` }, (rec.transcript || []).filter(x => x.who === who).map(x => h('i', { title: `${mmss(x.t0)} to ${mmss(x.t1)}`, style: { left: x.t0 / total * 100 + '%', width: Math.max(.4, (x.t1 - x.t0) / total * 100) + '%' } }))))
  return h('div.timeline', { 'data-person': rec.setup?.person || '' }, lane('You', 'you', 'you'), lane(name, 'them', 'them'),
    h('div.lanerow', h('span'), h('div.marks', marks.map(e => h('i.mark.' + e.kind, { style: { left: e.at / total * 100 + '%' }, title: `${mmss(e.at)} ${e.kind}${e.detail ? ': ' + e.detail : ''}` })))),
    h('div.lanerow', h('span'), h('div.times', h('span', '0:00'), marks.length ? h('span', 'Hover a mark for details') : null, h('span', mmss(total)))))
}
function codeReplay(rec) {
  const language = snap => languages[snap.lang || rec.lang]?.name || 'Code'
  const tl = rec.codeTimeline, pre = h('pre.code', tl.at(-1).code), label = h('small.muted', `${language(tl.at(-1))} · Final, ${mmss(tl.at(-1).at)}`)
  const slider = h('input', { type: 'range', min: 0, max: tl.length - 1, value: tl.length - 1, oninput: e => { const s = tl[+e.target.value]; pre.textContent = s.code; label.textContent = `${language(s)} · ${mmss(s.at)}, snapshot ${+e.target.value + 1} of ${tl.length}` } })
  return h('section.block', h('h2', 'Code replay'), h('div.row', slider, label), pre)
}
function exportMarkdown(rec, t) {
  const fb = rec.feedback, m = rec.metrics || {}
  const md = [`# ${t.name} · ${new Date(rec.created).toLocaleString()}`, '', `${Math.round(rec.seconds / 60)} minutes with ${personName(rec.setup?.person)}.`, '',
  fb ? `## Feedback\n\n**${fb.verdict || ''}** (${fb2overall(rec)?.toFixed(1)}/4)\n\n${fb.summary || ''}\n\n` + t.rubric.map(r => fb.scores[r.id] ? `- **${r.name}: ${fb.scores[r.id].score}/4.** ${fb.scores[r.id].evidence} → ${fb.scores[r.id].improve}` : '').join('\n') + `\n\n**Fix first:** ${(fb.fixes || []).join('; ')}` : '',
  `## Communication\n\n- Pace ${m.wpm} wpm, ${m.fillersPerMin} fillers/min, you spoke ${Math.round((m.talkShare || 0) * 100)}% of the time\n` + observations(m, t).map(o => '- ' + o).join('\n'),
  rec.finalCode ? '## Final code\n\n```' + (languages[rec.lang] ? rec.lang : '') + '\n' + rec.finalCode + '\n```' : '', rec.doc ? '## Doc\n\n' + rec.doc : '', '## Transcript\n\n' + transcriptText(rec)].filter(Boolean).join('\n\n')
  if (isNative) mac('save', { name: `Relay ${t.name} ${new Date(rec.created).toISOString().slice(0, 10)}.md`, text: md })
  else { const a = h('a', { href: URL.createObjectURL(new Blob([md], { type: 'text/markdown' })), download: 'relay-review.md' }); a.click() }
}

