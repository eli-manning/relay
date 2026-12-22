// The first-run walkthrough: four short questions, all skippable, then a tour that points at the real app.
import { h, $, data, saveData } from './core.js'
import { go, input, labeled, calm, kbd } from './shell.js'
import { providers } from './room.js'
import { connectAI } from './connect.js'
import { newJob } from './positions.js'

/** New here: nothing of their own yet and never been through this. */
export const isNew = () => !data.settings.welcomed && !data.positions.length && !data.sessions.length && !data.profile.name
const finish = () => { data.settings.welcomed = true; saveData() }

export function welcome() {
  if ($('dialog.welcome')) return
  const p = data.profile, st = data.settings, job = { company: '', role: '', nextDate: '' }; let at = 0
  const steps = [
    { say: 'Practice out loud. Know what to fix. Get the job.', color: 'mark', title: 'Welcome to Relay', text: 'Two quick things, so practice fits you. You can skip any of this.',
      body: () => [labeled('Your first name', input(p.name, v => { p.name = v.trim() }, 'Name')), labeled('The kind of job you want', input(p.role, v => { p.role = v.trim() }, 'Marketing associate, nurse, software engineer…'))] },
    { say: 'Your AI app is the voice. Relay runs the interview.', color: 'owen', title: 'Which AI app do you use?', text: 'Your interviewer talks through its voice mode, on the account you already have.',
      body: () => { const el = h('div.apps', { role: 'radiogroup', 'aria-label': 'Voice app' }), draw = () => el.replaceChildren(...Object.entries(providers).map(([k, v]) => h('button', { type: 'button', role: 'radio', 'data-provider': k, 'aria-checked': String(st.provider === k), onclick: () => { st.provider = k; draw() } }, h('b', v.name), h('small', { chat: 'Most natural', gemini: 'For Gemini' }[k] || 'Voice mode')))); draw(); return [el, h('p.muted', 'Not sure? Keep ChatGPT. You can switch before any interview.')] } },
    { say: 'Paste a posting. Your AI sets up every round.', color: 'lena', title: 'Let your AI help', text: 'Once connected, it can add jobs, fill in your stories and grade your interviews. Your data stays on this computer until you ask it to do something.', body: () => [connectAI({ brief: true })] },
    { say: 'One job is enough to start.', color: 'taro', title: 'Add a job you want', text: 'Relay sets up the rounds companies usually run for it. Haven’t applied anywhere yet? Skip this.',
      body: () => [h('div.grid2', labeled('Company', input(job.company, v => { job.company = v.trim() }, 'Duolingo')), labeled('Role', input(job.role || (job.role = p.role || ''), v => { job.role = v.trim() }, 'Marketing associate'))),
        labeled('Interview date, if you have one', h('input', { type: 'date', value: job.nextDate, oninput: e => { job.nextDate = e.target.value } }))] },
  ]
  const side = h('div.welside'), main = h('form.welmain', { onsubmit: e => { e.preventDefault(); next() } }), d = h('dialog.welcome', { 'aria-label': 'Welcome to Relay' }, side, main)
  const close = tourNext => { finish(); d.close(); d.remove(); go('home'); if (tourNext) tour() }
  const next = () => {
    if (at === 3 && job.company) newJob({ ...job, role: job.role || 'Not sure yet', stage: job.nextDate ? 'interviewing' : 'applied' })
    saveData(); if (++at < steps.length) draw(); else close(true)
  }
  const draw = () => {
    const s = steps[at], last = at === steps.length - 1
    side.style.setProperty('--bg', `var(--${s.color})`); side.replaceChildren(h('span.brandmark', { html: $('.brandmark').innerHTML }), h('p', s.say))
    main.replaceChildren(h('div.welsteps', { role: 'img', 'aria-label': `Step ${at + 1} of ${steps.length}` }, steps.map((_, i) => h('i' + (i <= at ? '.on' : '')))), h('h2', s.title), h('p.weltext', s.text), h('div.form', s.body()),
      h('div.welfoot', at ? h('button', { type: 'button', onclick: () => { at--; draw() } }, 'Back') : h('button', { type: 'button', onclick: () => close(false) }, 'Skip all'), h('button.primary', { type: 'submit' }, last ? 'Show me around' : 'Continue')))
    if (!calm) main.animate([{ opacity: 0, transform: 'translateX(14px)' }, {}], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' })
    main.querySelector('input')?.focus()
  }
  d.addEventListener('cancel', e => { e.preventDefault(); close(false) })
  document.body.append(d); draw(); d.showModal(); main.querySelector('input')?.focus()
}

const STOPS = [
  ['new', 'Practice', 'Pick any interview and talk it through out loud. After you finish, your AI grades it and tells you what to fix first.'],
  ['positions', 'Jobs', 'Every application on one board. Drag a job when it moves forward, or see your dates on the calendar.'],
  ['library', 'Prepare', 'Write your stories once, answer quick questions, and tick off a checklist before each interview.'],
  ['history', 'Progress', 'Your scores, filler words and pace over time, with your weakest skills first.'],
  ['home', 'Home', 'Not sure what to do? It’s always here. Press the big button, or just hit Return.'],
]
/** Walks through the real pages, one short note beside each. */
export function tour() {
  $('.tour')?.remove(); let at = 0
  const card = h('div.tourcard', { role: 'dialog', 'aria-label': 'Tour' }), ring = h('i.tourring'), el = h('div.tour', ring, card)
  const end = () => { el.remove(); removeEventListener('keydown', keys, true); removeEventListener('resize', place); go('home') }
  const place = () => {
    const b = $(`.navbtn[data-go=${STOPS[at][0]}]`), r = b.getBoundingClientRect(), row = getComputedStyle($('nav.side')).flexDirection === 'row'; b.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    ring.style.cssText = `left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px`
    card.style.cssText = row ? `left:16px;top:${r.bottom + 16}px` : `left:${r.right + 22}px;top:${Math.max(14, r.top - 18)}px`
  }
  const step = by => { at += by; if (at < 0) at = 0; if (at >= STOPS.length) return end(); const [page, title, text] = STOPS[at]; go(page)
    card.replaceChildren(h('b', title), h('p', text), h('div.row', h('small', `${at + 1} of ${STOPS.length}`), at < STOPS.length - 1 ? h('button.link', { onclick: end }, 'End tour') : null, h('button.primary', { onclick: () => step(1) }, at < STOPS.length - 1 ? 'Next' : 'Start', kbd('⏎')))); place() }
  const keys = e => { if (e.key === 'Escape') end(); else if (e.key === 'Enter' || e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else return; e.preventDefault(); e.stopPropagation() }
  addEventListener('keydown', keys, true); addEventListener('resize', place); document.body.append(el); step(0)
}
