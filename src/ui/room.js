// The live interview room.
import { $, $$, h, bus, mac, isNative, isMac, host, os, mmss, uid, data, saveData, store, copyText, toast, modal, clamp, isDark } from './core.js'
import { Listener } from './listen.js'
import { track as getTrack } from './tracks.js'
import { buildBrief } from './brief.js'
import { analyze, words } from './analyze.js'
import { Board, toolbar, describe, blankState } from './board.js'
import { connect } from './sync.js'
import { run as runCode, stop as stopCode, SQL_SCHEMA } from './runners.js'
import { stub, program, hasTests, testResult } from './problems.js'
import { languages, choices, canRun, codingLanguage } from './languages.js'
import { makeEditor } from './editor.js'
import { Face, PEOPLE } from '../face.js'
import { personId, voiceFor } from '../people.js'
import { padDialog } from './pad-dialog.js'
import { dropdown } from './dropdown.js'
import { Convo } from '../convo.js'
import { icon } from './icons.js'

const PROVIDERS = {
  chat: { name: 'ChatGPT', open: 'chat', how: 'In the ChatGPT app, paste the brief and press the voice (waveform) button.' },
  claude: { name: 'Claude', open: 'claude', how: 'In the Claude app, paste the brief and turn on voice mode.' },
  gemini: { name: 'Antigravity', open: 'gemini', how: 'In Antigravity, paste the brief and click the Voice Mode button (Gemini Live).' },
}
// Windows / Linux app: the voice site opens in Relay's own window, so Relay can hear exactly that window.
const DESKTOP_HOW = {
  chat: 'Relay opens ChatGPT in its own window. Sign in once, paste the brief, then press the voice (waveform) button.',
  claude: 'Relay opens Claude in its own window. Sign in once, paste the brief, then turn on voice mode.',
  gemini: 'Relay opens Gemini in its own window. Sign in once, paste the brief, then start Live.',
}
const WEB_HOW = 'Open it in another tab of this browser, paste the brief and start voice. When you link, pick that tab and turn on “Share tab audio”.'
const howTo = p => host === 'desktop' ? DESKTOP_HOW[p] : host === 'web' ? WEB_HOW : PROVIDERS[p].how
/** Where the interviewer's sound comes from outside the Mac app. */
const SOURCES = { window: 'Voice in Relay’s window', system: os === 'win32' ? 'Desktop app (all computer sound)' : 'Desktop app (system sound monitor)' }
export const providers = PROVIDERS

let R = null   // the active room

export function personName(id) {
  const clean = String(id || '').replace(/^(af:|glb:)/, '').replace(/\.glb$/i, '')
  return PEOPLE.find(p => p[0] === clean)?.[1] || clean.replace(/^\w/, c => c.toUpperCase())   // people from earlier versions keep their name
}

export async function openRoom(setup, { resume = null, onEnd }) {
  setup.person = personId(setup.person)
  setup.voice = voiceFor(data.settings, setup.provider, setup.person)
  const t = getTrack(setup.track)
  if (t.lang) setup.lang = t.lang === 'sql' ? 'sql' : codingLanguage(setup.lang || data.settings.codeLanguage)
  const rec = resume || {
    id: uid(), track: t.id, title: t.name, created: Date.now(), setup, seconds: 0, started: null,
    transcript: [], nudges: [], checks: {}, hints: 0, runs: 0, tests: null, codeTimeline: [], code: starter(setup, t), doc: '', notes: t.notes || '', board: blankState(t.boardTemplate || 'blank'), events: [],
  }
  R = { rec, t, setup, onEnd, running: false, paused: false, elapsed: rec.seconds || 0, lastTick: 0, partial: {}, lastSpeech: Date.now(), lastEdit: Date.now(), lastNudge: 0, phase: -1, briefCopied: !!resume, briefHasFolder: false, audioOk: false, folder: '', verified: false, pads: 0, appOpened: false, quickBusy: false, linkTarget: setup.provider, heardSpeech: false, useWhisper: false, audioLiveAt: 0 }
  render()
  if (isMac && !resume) quickStart()
  return R
}

function starter(s, t) {
  if (t.lang === 'sql') return '-- Practice database (SQLite). Tables:\n' + SQL_SCHEMA.split('\n').map(l => '-- ' + l).join('\n') + '\n\nSELECT * FROM orders LIMIT 5;\n'
  return stub(s.problem?.title, s.lang || t.lang)
}

// ───────────── layout ─────────────
// Two states, one DOM. 'lobby': the interviewer and one next step. 'live': three flat panes.
function render() {
  const { t, setup, rec } = R, app = PROVIDERS[setup.provider].name, name = personName(setup.person)
  const tabs = [...new Set([...t.tools])]
  const view = $('#view')
  view.className = 'room' + (tabs.includes('code') || tabs.includes('doc') ? '' : ' talk'); view.dataset.state = 'lobby'; view.dataset.coach = setup.coach ? 'on' : 'off'
  view.replaceChildren(
    h('div.ambient', { 'data-person': setup.person }),
    h('header.roombar',
      h('button.icon#leave', { title: 'Leave', 'aria-label': 'Leave', onclick: leave }, icon('chevron-left', 19)),
      h('div.roomtitle', h('b', t.name), h('small#phaseName', `${setup.minutes} min`)),
      h('div.phasebar#phasebar', t.phases.map(([n, f]) => h('span', { style: { flex: f }, title: n }, h('i')))),
      h('div.capsule.timer', h('time#clock', mmss(setup.minutes * 60 - R.elapsed)), h('button.icon#pause', { onclick: togglePause, hidden: true, title: 'Pause', 'aria-label': 'Pause' }, icon('pause', 15))),
      setup.coach ? h('button.capsule#coachBtn', { title: 'Show or hide the coach', onclick: () => { view.dataset.coach = view.dataset.coach === 'on' ? 'off' : 'on'; R.board?.resize() } }, 'Coach') : null,
      h('span#barSlot')),
    h('div.roomgrid',
      h('aside.left',
        h('section.facecard',
          h('div.stage#stage'),
          h('div.faceinfo', h('b#who', name), h('small#faceState', ''))),
        h('section.connect#connect',
          h('h1.lobbyonly', `${name} is ready when you are`),
          h('ol.steps',
            ...(isMac ? [step('s2', `Relay connects to ${app}`, 'It starts a new chat, sends the brief and turns voice on.', 'howTo'), step('s3', speaksFirst(setup.provider) ? 'Listen for the hello' : 'Say hi', speaksFirst(setup.provider) ? `${name} speaks first.` : `${app} waits for you to speak first.`)]
              : [step('s2', `Open ${app}`, 'Relay copies the interviewer’s brief for you.'), step('s3', 'Paste the brief and start voice', howTo(setup.provider), 'howTo')]),
            step('s5', isMac ? 'Interview starts automatically' : 'Say “Begin”', isMac ? 'The timer starts when voice connects.' : 'The clock starts when you do.')),
          h('p#linkState', { role: 'status' }, ''),
          h('p#looknote.muted.lobbyonly', `${name}, ${setup.voice} voice in ${app}`),
          h('div.actions', h('button.primary.big#oneBtn', { onclick: quickStart }, `Connect ${app}`), h('span#lobbySlot', h('button.primary.big#startBtn', { onclick: startOrEnd, hidden: true }, 'Start interview')), h('button.quiet#manualLink', { onclick: () => { R.manual = true; toast('Starting without the interviewer’s voice'); refreshGate() } }, 'Start without linking')),
          h('details.lobbyonly', h('summary', 'More options', icon('chevron-right', 14)),
            h('div.optrows',
              h('div', h('span', 'Interviewer brief'), h('button.link', { onclick: showBrief }, 'View'), h('button.link#copyBrief', { onclick: copyBrief }, 'Copy')),
              h('div', h('span', app), h('button.link#openProv', { onclick: () => openProvider() }, 'Open'), h('button.link#linkBtn', { onclick: () => R.face.linked ? R.face.unlink() : linkVoice() }, 'Link audio')),
              h('div', h('span#padState', 'iPad whiteboard'), h('button.link', { onclick: () => padDialog() }, 'Pair')),
              isNative ? h('div', h('span#filesState', 'Shared session folder'), h('button.link#revealBtn', { hidden: true, onclick: () => mac('reveal') }, 'Show'), h('button.link#filesBtn', { onclick: linkFiles }, 'Create')) : null,
              host === 'desktop' ? h('div', h('span', 'Listen to'), dropdown(Object.entries(SOURCES), data.settings.audioSource || 'window', v => setSource(v), { small: true, id: 'audioSrc' })) : null,
              h('label', { hidden: isMac }, h('span', 'Start when I say “Begin”'), h('input.switch#autoStart', { type: 'checkbox', role: 'switch', checked: true }))))),
        h('section.talklog', h('div.loghead', h('span', 'Transcript'), h('button.quiet#transBtn', { onclick: toggleTranscribe }, 'Turn on')), h('div.captions#captions', { hidden: !data.settings.captions })),
      ),
      h('main.work',
        h('nav.tabs', h('div.tabset', tabs.map(id => h('button.tab', { 'data-tab': id, onclick: () => showTab(id) }, { code: t.lang === 'sql' ? 'SQL' : 'Code', board: 'Whiteboard', doc: 'Shared doc', notes: 'Private notes' }[id]))), h('span.spacer'), h('small#saveState'),
          tabs.includes('code') ? h('div.codetools#codetools', dropdown(choices(isMac), setup.lang || t.lang, v => setLang(v), { small: true, id: 'lang', hidden: t.lang === 'sql', search: true, label: 'Coding language' }),
            setup.problem ? h('button.quiet#testBtn', { onclick: () => execute(true) }, 'Run tests') : null,
            h('button.primary#runBtn', { onclick: () => execute(false) }, 'Run')) : null),
        tabs.includes('code') ? h('section.pane#pane-code',
          h('div.editor#editor'),
          h('div.console', h('nav.consoletabs', h('button.on#outTab', { onclick: () => consoleTab('out') }, 'Output'), h('button#snipTab', { onclick: () => consoleTab('snip') }, 'From interviewer'), h('span.spacer'), h('button.quiet#insertSnip', { hidden: true, onclick: insertSnippet }, 'Insert at cursor')), h('pre#out', 'Run your code to see output here.'))) : null,
        tabs.includes('board') ? h('section.pane#pane-board', h('div#boardbarSlot'), h('canvas.board#board')) : null,
        tabs.includes('doc') ? h('section.pane#pane-doc', h('div.editor#doc')) : null,
        h('section.pane#pane-notes', h('textarea#notes', { placeholder: 'Private. Never shared with the interviewer.', value: rec.notes, oninput: e => { rec.notes = e.target.value } })),
      ),
      h('aside.coach#coach',
        h('div#nudge'),
        h('section.tip', h('h4', 'Right now'), h('p#phaseTip', '')),
        h('section', h('h4', 'Checklist'), h('ul.checklist#checklist', t.checks.map(c => h('li', { 'data-id': c.id, title: c.tip, onclick: () => tick(c.id, true) }, h('i'), c.label)))),
        h('section', h('h4', 'Delivery'), h('div.meters', meter('Pace', 'mPace', 'wpm'), meter('Fillers', 'mFill', 'per min'), meter('You talking', 'mShare', '%'), meter('Hints', 'mHints', ''))),
        h('details', h('summary', 'I’m stuck', icon('chevron-right', 14)), h('div.row.wrap', h('button.quiet', { onclick: () => stuck(1) }, 'Reframe it'), h('button.quiet', { onclick: () => stuck(2) }, 'What to say'), h('button.quiet', { onclick: () => stuck(3) }, 'Ask for a hint')), h('div#stuckOut')),
        h('details', h('summary', 'Framework: ' + t.framework[0], icon('chevron-right', 14)), h('ol.framework', t.framework[1].map(s => h('li', s)))),
        h('details', h('summary', 'Useful phrases', icon('chevron-right', 14)), h('ul.phrases', t.phrases.map(p => h('li', { title: 'Copy', onclick: () => copyText(p).then(() => toast('Copied')) }, p)))),
      ),
    ),
  )
  // The interviewer reacts to the conversation: speaking, listening (with nods) or thinking.
  const mood = s => { R.face?.setState(s); const el = $('#faceState'); if (el) { el.textContent = R.audioOk || R.running ? { speaking: 'Speaking', listening: 'Listening', thinking: 'Thinking' }[s] : ''; el.className = s } }
  R.convo = new Convo({ onState: mood, onNod: () => R.face?.nod() })
  // Face
  R.face = new Face($('#stage'), {
    mac, tap: isMac,
    onStream: stream => R?.listener?.setThem(stream),
    onStatus: faceStatus,
    onSpeaking: on => { R.convo.voice(on); if (on) R.lastSpeech = Date.now() },
    onFrame: f => { if (R?.pads) R.sync.face(f) },
    onLook: () => toast('This computer can’t show the interviewer in 3D, so you’ll see a picture. The voice works the same.', 'warn'),
  })
  R.face.setPerson(setup.person); window.__relayFace = R.face
  R.offNative = bus.on('native', ({ op, text }) => nativeEvent(op, text))
  if (host === 'desktop') mac('voiceState')
  // Editors
  if (t.tools.includes('code')) { R.ed = makeEditor($('#editor'), { lang: setup.lang || t.lang, value: rec.code, onChange: () => { rec.tests = null; rec.code = R.ed.get(); R.lastEdit = Date.now(); share('code') } }) }
  if (t.tools.includes('doc')) { R.docEd = makeEditor($('#doc'), { lang: 'markdown', value: rec.doc || '# ' + t.name + '\n\n', onChange: () => { rec.doc = R.docEd.get(); R.lastEdit = Date.now(); share('doc') } }) }
  // Board + sync hub
  R.sync = connect({
    hello: m => { if (R.board) { R.sync.op({ type: 'reset', state: R.rec.board }) } R.pads = m.pads },
    op: m => { if (m.op.type === 'laser') R.board?.showLaser(m.op.author, m.op.x, m.op.y); else { R.board?.remote(m.op); R.rec.board = R.board.state; R.bar?.refresh(); share('board') } },
    pads: m => { R.pads = m.count; $('#padState').textContent = m.count ? `iPad connected (${m.count})` : 'iPad whiteboard' },
  })
  if (t.tools.includes('board')) {
    R.board = new Board($('#board'), { me: 'you', theme: isDark() ? 'dark' : 'light', onOp: op => { R.sync.op(op); if (!op.ephemeral) { R.rec.board = R.board.state; R.lastEdit = Date.now(); share('board') } } })
    R.board.load(rec.board); window.__relayBoard = R.board
    R.bar = toolbar(R.board, h); $('#boardbarSlot').replaceWith(R.bar)
  }
  if (R.ed) updateRunner()
  showTab(t.tools[0])
  for (const c of Object.keys(rec.checks)) tick(c)
  R.loop = setInterval(loop, 250)
  R.saver = setInterval(() => saveLive(), 8000)
  if (rec.started) R.briefCopied = true   // resuming: keep the connect steps visible so the voice can be relinked
  refreshGate(); captions()
  window.onbeforeunload = () => { saveLive() }
}
/** ChatGPT greets you when voice starts. The others wait to be spoken to. */
const speaksFirst = p => p === 'chat'
const step = (id, title, detail, detailId) => h('li#' + id, h('b', title), h('small' + (detailId ? '#' + detailId : ''), detail))
const meter = (label, id, unit) => h('div.meter', h('span', label), h('span', h('b#' + id, '–'), ' ', h('small', unit)))

function showTab(id) {
  for (const b of $$('.tab')) b.classList.toggle('on', b.dataset.tab === id)
  for (const p of $$('.pane')) p.hidden = p.id !== 'pane-' + id
  if ($('#codetools')) $('#codetools').hidden = id !== 'code'
  if (id === 'board') R.board?.resize()
  R.tab = id
}
function consoleTab(which) {
  $('#outTab').classList.toggle('on', which === 'out'); $('#snipTab').classList.toggle('on', which === 'snip')
  $('#out').textContent = which === 'out' ? (R.output || 'Run your code to see output here.') : (R.snippet || 'Snippets the interviewer writes to snippet.txt appear here.')
  $('#insertSnip').hidden = which !== 'snip' || !R.snippet
}
function insertSnippet() { R.ed.insert(R.snippet + '\n'); toast('Snippet inserted') }
function updateRunner() {
  const lang = R.setup.lang, runnable = canRun(lang, isMac)
  $('#runBtn').hidden = !runnable
  if ($('#testBtn')) $('#testBtn').hidden = !runnable || !hasTests(R.setup.problem?.title,lang)
  R.output = runnable ? '' : languages[lang].name + ' is editor only here. You can still share your solution and get feedback.'
  consoleTab('out')
}
function setLang(lang) {
  if (lang === R.setup.lang || R.busy) return
  const {rec, setup} = R
  snapshotCode()
  ;(rec.drafts ||= {})[setup.lang] = R.ed.get()
  stopCode(setup.lang)
  rec.tests = null
  setup.lang = data.settings.codeLanguage = lang
  rec.setup = setup
  saveData()
  rec.code = rec.drafts[lang] ?? starter(setup, R.t)
  R.ed.setLang(lang, rec.code)
  share('code', true)
  updateRunner()
  saveLive()
}
async function execute(tests) {
  const room = R, lang = R.setup.lang, title = R.setup.problem?.title
  if (room.busy || !canRun(lang,isMac)) return
  room.busy = true
  for (const el of $$('#codetools button')) el.disabled = true
  room.rec.runs++; room.output = 'Running…'; consoleTab('out')
  log('run')
  const code = room.ed.get()
  try {
    const out = await runCode(lang, program(code,title,lang,tests))
    if (room !== R) return
    const result = tests ? testResult(out,title) : {text:out}
    room.output = result.text
    if (tests && code === room.ed.get()) {
      room.rec.tests = result.scores || null
      if (result.scores) log('tests', result.scores.pass+' of '+result.scores.total+' passed')
    }
  } catch (err) { room.output = String(err) }
  finally {
    room.busy = false
    if (room === R) {
      for (const el of $$('#codetools button')) el.disabled = false
      consoleTab('out')
    }
  }
}

// ───────────── connecting ─────────────
function markRow(id, state) {
  const el = $('#' + id); if (!el) return
  el.classList.toggle('ok', state === 'ok'); el.classList.toggle('warn', state === 'warn')
}
async function waitForFolder(timeout = 1800) {
  if (R.folder || !isNative) return R.folder
  return new Promise(resolve => {
    const t = setTimeout(() => { off(); resolve('') }, timeout)
    const off = bus.on('native:folder', dir => { clearTimeout(t); off(); resolve(dir) })
    mac('folder', 'quiet\n' + R.t.name)
  })
}
async function quickStart() {
  if (R.quickBusy || R.connecting) return
  const room = R
  R.quickBusy = true
  const btn = $('#oneBtn'); if (btn) { btn.disabled = true; btn.textContent = 'Connecting…' }
  try {
    if (isNative && !R.folder) await waitForFolder()
    if (R !== room) return
    if (!isMac) await copyBrief()
    if (R !== room) return
    if (!R.transcribing && isMac) mac('transcribe', 'on')
    if (isMac) {
      R.appOpened = true; refreshGate()
      mac('connect', JSON.stringify({ provider: R.setup.provider, brief: briefText(), files: true, voice: R.setup.voice }))
      if (!R.face.linked) await R.face.link(R.linkTarget || R.setup.provider)
    } else openProvider()
    if (host === 'desktop') {
      const src = data.settings.audioSource || 'window'
      if (src === 'system') { mac('audioMode', 'system'); await R.face.link(R.setup.provider, os === 'win32' ? 'capture' : 'monitor') }
      else { mac('audioMode', 'window'); $('#linkState').textContent = `Opened ${PROVIDERS[R.setup.provider].name}. Paste the brief, start voice, then press Link audio under More options.` }
    } else if (!isMac) {
      await R.face.link(R.setup.provider)
    }
  } catch (e) {
    toast(e.message || 'Setup ran into an issue', 'warn')
  } finally {
    if (R === room) { R.quickBusy = false; refreshGate() }
  }
}
const briefText = () => buildBrief({ ...R.setup, personName: personName(R.setup.person) }, R.t, { autoConnect: isMac, folder: R.folder, verifyFile: R.folder && !R.verified, speakFirst: speaksFirst(R.setup.provider) })
async function copyBrief() {
  const text = briefText()
  await copyText(text)
  R.briefCopied = true; R.briefHasFolder = !!R.folder; markRow('s1', 'ok'); if ($('#copyBrief')) $('#copyBrief').textContent = 'Copied'
  if (!R.quickBusy || !isMac) toast('Brief copied')
  refreshGate()
}
function showBrief() {
  const text = briefText()
  modal('Interviewer brief', h('pre.brief', text), [{ label: 'Copy', kind: 'primary', run: copyBrief }, { label: 'Close' }])
}
function setSource(v) {
  data.settings.audioSource = v; saveData()
  if ($('#howTo')) $('#howTo').textContent = v === 'system' ? `Use the ${PROVIDERS[R.setup.provider].name} desktop app (or any browser). Relay follows ${os === 'win32' ? 'everything your computer plays, so keep other sound off' : 'your system sound monitor, so keep other sound off'}.` : howTo(R.setup.provider)
  if (R.face.linked) R.face.unlink()
}
async function linkVoice() {
  if (host !== 'desktop') return R.face.link(R.linkTarget || R.setup.provider)
  const src = data.settings.audioSource || 'window'
  if (src === 'system') { mac('audioMode', 'system'); return R.face.link(R.setup.provider, os === 'win32' ? 'capture' : 'monitor') }
  mac('audioMode', 'window')
  if (!R.voiceOpen) { openProvider(); $('#linkState').textContent = `Opened ${PROVIDERS[R.setup.provider].name}. Start voice there, then press Link audio.`; return }
  R.face.link(R.setup.provider)
}
function openProvider() {
  const p = R.setup.provider
  R.appOpened = true
  if (isNative) mac('open', p)
  else window.open({ chat: 'https://chatgpt.com', claude: 'https://claude.ai/new', gemini: 'https://gemini.google.com/app' }[p], '_blank', 'noopener')
  markRow('s2', 'ok'); refreshGate()
}
/** How far the voice app has got. Whatever Relay can't do itself, it asks for in one plain sentence. */
function connectStep(s, detail) {
  const app = PROVIDERS[R.setup.provider].name, line = (text, warn) => { const el = $('#linkState'); el.textContent = text; el.classList.toggle('warn', !!warn) }
  R.connecting = ['opening', 'trust', 'sending', 'voice', 'inCall'].includes(s)
  if (s !== 'needsPermission') R.askPress?.close()
  if (s === 'opening') line(`Opening ${app}…`)
  if (s === 'trust') line(`${app} asks if it can use your Relay Sessions folder. Choose Trust there and Relay carries on. It only asks once.`)
  if (s === 'sending') line('Sending the brief…')
  if (s === 'inCall') { R.callStarted = true; line('Matching ' + R.setup.voice + '…') }
  if (s === 'voice') line('Turning voice on…')
  if (s === 'needsPermission') {
    line(`Turn on Relay in the Accessibility list and it carries on by itself.`)
    R.askPress = modal('Let Relay press the buttons?', h('div', h('p', `Relay can send the brief and turn voice on in ${app} for you. macOS calls this Accessibility access.`), h('p.muted', `Without it, press send and then voice in ${app} yourself. Everything else works the same.`)), [{ label: 'Open the setting', kind: 'primary', run: () => mac('askPress') }, { label: 'I’ll press them', run: () => { mac('connectCancel'); line(`The brief is in ${app}. Press send, then voice.`) } }])
  }
  if (s === 'manual') line(detail === 'open' ? `Couldn’t open ${app}. Open it, paste the brief and start voice.` : detail === 'send' ? `Press send in ${app}, then turn voice on.` : `Turn voice on in ${app}.`, true)
  if (s === 'done') {
    if (isMac && !detail) toast(`Using the voice already set in ${app}. To change it, pick one in ${app}’s voice settings.`)
    R.voiceOn = true; markRow('s2', 'ok'); line(speaksFirst(R.setup.provider) ? `Voice is on. ${personName(R.setup.person)} will say hello.` : 'Voice is on. Say hi to start.')
    if (isMac && !R.running) startOrEnd()
  }
  refreshGate()
}
function faceStatus(s, detail) {
  const app = PROVIDERS[R.setup.provider].name
  const msg = { linking: 'Connecting…', linked: `Waiting to hear ${app}…`, waiting: `Nothing from ${app} yet. Is voice mode on?`, silent: 'macOS is blocking the sound. Turn on Relay in System Settings → Privacy & Security → Screen & System Audio Recording.', speech: 'Hearing the interviewer', unlinked: 'Voice disconnected', failed: detail, preview: 'Playing a sample…', previewed: '', error: detail }[s] ?? s
  if (!(R.connecting || R.voiceOn && !R.audioOk) || !['linking', 'linked', 'waiting'].includes(s)) $('#linkState').textContent = msg
  if ($('#linkBtn')) $('#linkBtn').textContent = R.face.linked ? 'Unlink' : 'Link audio'
  $('#linkState').dataset.s = s
  $('#linkState').classList.toggle('warn', ['waiting', 'silent', 'failed', 'error'].includes(s))
  if (s === 'speech') { R.audioOk = true; R.audioLiveAt ||= Date.now(); markRow('s3', 'ok'); if (R.useWhisper) R.listener?.setThem(R.face.audioStream()); if (R.paused && R.pausedByAudio) togglePause('audio') }
  if (s === 'linked' && !R.audioOk) markRow('s3', '')
  if (s === 'waiting' || s === 'silent') markRow('s3', 'warn')
  if (s === 'unlinked' || s === 'failed') { R.audioOk = false; markRow('s3', ''); if (R.running && !R.paused) { R.pausedByAudio = true; togglePause('audio'); toast('Voice unlinked. Timer paused.') } }
  refreshGate()
}
function linkFiles() {
  if (R.folder) { mac('off'); R.folder = ''; R.sync.folder(''); if ($('#filesBtn')) $('#filesBtn').textContent = 'Create'; if ($('#filesState')) $('#filesState').textContent = 'Shared session folder'; if ($('#revealBtn')) $('#revealBtn').hidden = true; markRow('s4', ''); return }
  mac('folder', R.t.name)
}
/** Show exactly one next step: connect, then wait for the voice, then start. */
function refreshGate() {
  if (!R) return
  const ready = R.audioOk || R.manual || R.voiceOn, start = $('#startBtn'), one = $('#oneBtn'), app = PROVIDERS[R.setup.provider].name
  const live = R.running && !(R.paused && R.pausedByAudio)
  $('#view').dataset.state = R.running ? 'live' : 'lobby'; $('#view').classList.toggle('relink', R.running && !live)
  ;(R.running ? $('#barSlot') : $('#lobbySlot')).append(start)
  start.hidden = !R.running && !ready; start.className = R.running ? 'end' : 'primary big'
  start.textContent = R.running ? 'End and review' : R.rec.started ? 'Resume interview' : 'Start interview'
  one.disabled = !!(R.quickBusy || R.connecting)
  one.hidden = live || (ready && !R.running)
  if (R.connecting) one.textContent = 'Connecting…'; else if (!R.quickBusy) { one.textContent = R.running ? `Reconnect ${app}` : R.appOpened ? (isMac ? 'Try again' : `Open ${app} again`) : `Connect ${app}`; one.className = R.appOpened && !R.running ? 'big' : 'primary big' }
  $('#manualLink').hidden = ready || R.running
  const now = R.audioOk || R.manual ? 's5' : R.voiceOn || (R.appOpened && !isMac) ? 's3' : 's2'
  for (const id of ['s2', 's3', 's5']) $('#' + id).classList.toggle('now', id === now)
  if (R.convo) { const el = $('#faceState'); if (!R.audioOk && !R.running) el.textContent = ''; else if (!el.textContent) el.textContent = 'Listening' }
}

// ───────────── native events ─────────────
function nativeEvent(op, text) {
  if (['audio', 'linked', 'silent', 'failed'].includes(op)) return R.face.native(op, text)
  if (op === 'said') return said(JSON.parse(text))
  if (op === 'connect') return connectStep(...text.split('\n'))
  if (op === 'transcribe') { if (!R.useWhisper) { R.transcribing = text === 'on'; transLabel() } return }
  if (op === 'transcribeError') {
    if (isMac && !R.useWhisper) startWhisperFallback(text)
    else toast(text, 'warn')
    return
  }
  if (op === 'voiceOpen') { R.voiceOpen = true; markRow('s2', 'ok'); return }
  if (op === 'voiceClosed') { R.voiceOpen = false; if (R.face.linked && (data.settings.audioSource || 'window') === 'window') R.face.unlink(); return }
  if (op === 'appMissing') {
    let info = {}; try { info = JSON.parse(text) } catch { }
    markRow('s2', 'warn')
    const actions = [
      info.download ? { label: `Download ${info.name} app`, kind: 'primary', run: () => mac('openUrl', info.download) } : null,
      info.provider === 'gemini' ? { label: 'Use Chrome for now', run: () => { R.linkTarget = 'gemini-web'; mac('openChrome', 'https://gemini.google.com/app'); markRow('s2', 'ok'); R.face.link('gemini-web'); toast('Opened Gemini in Chrome — mute other tabs') } } : null,
      { label: 'Close' },
    ].filter(Boolean)
    modal(`${info.name || 'App'} isn’t installed`, h('p', `Relay uses the ${info.name || 'desktop'} Mac app for built-in voice mode. Install it once, then press Set up & open again.`), actions)
    return
  }
  if (op === 'folder') {
    R.folder = text; R.verified = false; R.sync.folder(text)
    if ($('#filesBtn')) $('#filesBtn').textContent = 'Stop sharing'
    if ($('#revealBtn')) $('#revealBtn').hidden = false
    markRow('s4', 'ok')
    if (R.briefCopied && !R.briefHasFolder) {
      if ($('#filesState')) $('#filesState').textContent = 'Folder ready. Copy the brief again so it includes the folder, and allow the app access to it.'
      R.briefCopied = false; if ($('#copyBrief')) $('#copyBrief').textContent = 'Copy again'; markRow('s1', '')
    } else if ($('#filesState')) {
      $('#filesState').textContent = 'Session folder ready.'
    }
    for (const k of ['code', 'doc', 'board', 'transcript']) share(k, true)
    return
  }
  if (op === 'verified') { R.verified = true; if ($('#filesState')) $('#filesState').textContent = 'Interviewer can read and write the folder ✓'; return }
  if (op === 'snippet') {
    R.snippet = text; log('snippet')
    if ($('#out')) { consoleTab('snip'); toast('The interviewer shared a snippet') }
    else modal('From the interviewer', h('pre.snip', text), [{ label: 'Copy', run: () => copyText(text) }, { label: 'Close', kind: 'primary' }])   // no code tab in this interview
    return
  }
  if (op === 'ocr') { R.ocr = text; return }
  if (op === 'error') toast(text, 'warn')
}

// ───────────── transcript ─────────────
function transLabel(text) { const b = $('#transBtn'); if (b) { b.textContent = text || (R.transcribing ? 'On' : 'Turn on'); b.classList.toggle('rec', !!R.transcribing) } captions() }
/** Whisper on this computer: the default off the Mac, the fallback on it. */
function whisper() {
  return R.listener ||= new Listener({
    onText: said,
    onState: (s, x) => {
      if (!R) return
      if (s === 'loading') transLabel(x ? `Getting speech model ${x}%` : 'Loading speech model…')
      if (s === 'on' || (s === 'ready' && R.listener.running)) { R.transcribing = true; transLabel() }
      if (s === 'off' || s === 'error') { R.transcribing = false; transLabel(); if (s === 'error') toast(x, 'warn') }
    },
  })
}
function startWhisperFallback(reason) {
  if (!R || R.useWhisper) return
  R.useWhisper = true
  mac('transcribe', 'off')
  if (reason) console.warn('Native speech failed, falling back to Whisper:', reason)
  R.transcribing = true; whisper().start(R.face.audioStream()); transLabel('Loading speech model…')
}
function toggleTranscribe() {
  if (isMac && !R.useWhisper) return mac('transcribe', R.transcribing ? 'off' : 'on')
  if (whisper().running) R.listener.stop()
  else { R.transcribing = true; R.listener.start(isMac ? R.face.audioStream() : R.face.stream) }
}
function said({ who, text, final, at, end }) {
  const s0 = R.rec.started ? (at - R.rec.startedWall) / 1000 + R.offset : -1
  const s1 = R.rec.started ? (end - R.rec.startedWall) / 1000 + R.offset : -1
  if (text.trim()) { R.lastSpeech = Date.now(); R.heardSpeech = true }
  if (who === 'you') R.convo.you(text, final)
  if (final) {
    delete R.partial[who]
    if (text.trim() && R.running) { R.rec.transcript.push({ who, text: text.trim(), t0: Math.max(0, s0), t1: Math.max(0, s1) }); onSaid(who, text) }
    else if (who === 'you' && /\bbegin\b/i.test(text) && !R.running) onSaid(who, text)
  } else R.partial[who] = text
  captions()
}
function captions() {
  const box = $('#captions'); if (!box || box.hidden) return
  const log = R.rec.transcript.slice(-40).map(s => [s.who, s.text])
  for (const who of ['them', 'you']) if (R.partial[who]) log.push([who, R.partial[who], true])
  // Join lines from the same speaker so it reads like a conversation.
  const turns = []; for (const [w, tx, live] of log) { const last = turns.at(-1); if (last && last.w === w) { last.tx += ' ' + tx; last.live = live } else turns.push({ w, tx, live }) }
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60
  box.replaceChildren(...(turns.length ? turns.map(x => h('p.' + x.w + (x.live ? '.live' : ''), h('b', x.w === 'you' ? 'You' : personName(R.setup.person)), x.tx)) : [h('p.empty', R.transcribing ? 'What you both say appears here.' : 'Turn on the transcript to get live coaching and a graded review.')]))
  if (stick) box.scrollTop = box.scrollHeight
}
function onSaid(who, text) {
  if (who === 'you' && !R.running && /\bbegin\b/i.test(text) && $('#autoStart').checked && (R.audioOk || R.manual || R.voiceOn)) { startOrEnd(); return }
  if (who !== 'you') return
  for (const c of R.t.checks) if (!R.rec.checks[c.id] && c.say?.test(text)) tick(c.id)
  if (/\b(hint|nudge|i'?m stuck)\b/i.test(text)) { R.rec.hints++; log('hint') }
}
function tick(id, manual = false) {
  if (!R.rec.checks[id] || manual) { if (manual && R.rec.checks[id]) delete R.rec.checks[id]; else R.rec.checks[id] = { at: R.elapsed, manual } }
  const li = $(`#checklist li[data-id="${id}"]`); li?.classList.toggle('done', !!R.rec.checks[id])
}

// ───────────── timer + coaching ─────────────
function startOrEnd() {
  if (R.running) return endSession()
  R.running = true; R.paused = false
  const now = Date.now()
  if (!R.rec.started) { R.rec.started = now; R.rec.startedWall = now; R.offset = 0 } else { R.rec.startedWall = now; R.offset = R.elapsed }
  R.lastTick = now
  $('#pause').hidden = false
  log('start'); refreshGate(); share('transcript')
  if (data.settings.sounds) chime(660)
}
function togglePause(reason = 'manual') {
  if (!R.running) return
  R.paused = !R.paused; if (!R.paused) R.pausedByAudio = false
  $('#pause').replaceChildren(icon(R.paused ? 'play' : 'pause', 15)); $('#pause').title = R.paused ? 'Resume' : 'Pause'
  $('#clock').classList.toggle('paused', R.paused)
  R.lastTick = Date.now(); log(R.paused ? 'pause' : 'resume', typeof reason === 'string' ? reason : 'manual')
  // keep transcript time aligned with the session clock
  R.rec.startedWall = Date.now(); R.offset = R.elapsed
  refreshGate()
}
function loop() {
  const now = Date.now()
  R.convo.tick()
  if (R.running && !R.paused) { R.elapsed += (now - R.lastTick) / 1000 }
  R.lastTick = now
  const total = R.setup.minutes * 60, left = total - R.elapsed
  $('#clock').textContent = (left < 0 ? '+' : '') + mmss(Math.abs(left))
  $('#clock').classList.toggle('over', left < 0); $('#clock').classList.toggle('low', left >= 0 && left < 180)
  const f = R.elapsed / total
  let acc = 0, idx = 0
  R.t.phases.forEach(([, frac], i) => { if (f >= acc) idx = i; acc += frac })
  // If Apple Speech stays totally silent while interviewer audio is active, auto-switch to local Whisper.
  if (isMac && R.transcribing && !R.useWhisper && R.audioOk && R.audioLiveAt && !R.heardSpeech && now - R.audioLiveAt > 10000) {
    startWhisperFallback('no speech recognized after 10s of audio')
  }
  if (R.running) {
    $$('#phasebar span').forEach((s, i) => { s.classList.toggle('past', i < idx); s.classList.toggle('now', i === idx); const start = R.t.phases.slice(0, i).reduce((a, p) => a + p[1], 0); s.querySelector('i').style.width = clamp((f - start) / R.t.phases[i][1], 0, 1) * 100 + '%' })
    if (idx !== R.phase) { R.phase = idx; phaseChanged(idx) }
    coach(f, left)
  }
  if (R.pads && now - (R.roomSent || 0) > 1000) { R.roomSent = now; R.sync.room({ track: R.t.name, phase: R.t.phases[Math.max(0, R.phase)]?.[0] || 'Getting ready', left: Math.round(left), running: R.running && !R.paused, person: R.setup.person, personName: personName(R.setup.person), caption: R.partial.them || R.rec.transcript.filter(s => s.who === 'them').at(-1)?.text || '' }) }
  if (now - (R.metersAt || 0) > 3000) { R.metersAt = now; meters() }
}
function phaseChanged(i) {
  const [name] = R.t.phases[i]
  $('#phaseName').textContent = name
  const tips = { Intro: 'Be warm and brief. Smile; this is first impressions.', Conversation: 'Keep stories to two minutes. Say what you did and how you measured it.', Understand: 'Restate the problem and ask about inputs, edge cases and scale.', Clarify: 'Ask questions before solving. Who’s the user? What’s the constraint?', Plan: 'Say your approach and its cost before you type.', Code: 'Narrate as you code. Small functions, clear names.', Test: 'Trace an example through your code. Try an edge case.', 'Wrap-up': 'Summarize: approach, complexity, what you’d improve.', Teaching: 'Restate each idea before using it. Ask about the edges of the rule.', Questions: 'Work a tiny example by hand first. Say what changed when rules change.', Structure: 'Lay out the parts end to end before going deep.', 'Deep dive': 'Get concrete: fields, steps, failure cases.', Debrief: 'Listen, take notes, ask for the one thing to fix.', 'Your questions': 'Ask one genuine question about the team or work.', Requirements: 'Functional and non-functional requirements first.', Estimates: 'Quick math: QPS, storage, bandwidth.', 'High level': 'Draw the boxes and arrows; walk a request end to end.', Recommendation: 'Answer first, then the reasons, risks and next steps.', Analysis: 'Prioritize the biggest branch. Say the “so what” after every number.', Stories: 'Situation → Task → Action → Result → Learning. Use “I”.' }
  $('#phaseTip').textContent = tips[name] || `${name}: keep thinking out loud.`
  log('phase', name)
}
function coach(f, left) {
  const now = Date.now()
  const gap = now - R.lastNudge
  if (left < 600 && left > 590 && !R.warned10) { R.warned10 = true; nudge('Ten minutes left. Start steering toward a complete answer.', 'time') }
  if (left < 180 && left > 170 && !R.warned3) { R.warned3 = true; nudge('Three minutes left. Summarize and leave time for your questions.', 'time') }
  if (gap < 75000) return
  for (const c of R.t.checks) if (!R.rec.checks[c.id] && f > c.when + .04 && !R.rec.nudges.some(n => n.id === c.id)) return nudge(c.tip, 'check', c.id)
  if (R.transcribing && R.heardSpeech && now - R.lastSpeech > 60000 && now - R.lastEdit > 45000) return nudge('It’s been quiet for a while. Say what you’re weighing, even if you’re unsure: “Right now I’m considering…”', 'silence')
  const m = R.live
  if (m?.wpm > 185 && m.youWords > 120) return nudge(`You’re speaking fast (${m.wpm} wpm). Slow down and let pauses replace filler words.`, 'pace')
  if (m?.fillersPerMin > 6 && m.youWords > 150) return nudge('Lots of filler words lately. A silent pause sounds more confident than “um”.', 'fillers')
  const recent = R.rec.transcript.filter(s => s.t1 > R.elapsed - 200), mine = recent.filter(s => s.who === 'you')
  if (recent.length > 4 && mine.length === recent.length && mine.reduce((a, s) => a + s.t1 - s.t0, 0) > 150) return nudge('You’ve been talking a while. Check in: “Does this direction make sense?”', 'monologue')
}
function nudge(text, kind, id) {
  R.lastNudge = Date.now()
  R.rec.nudges.push({ at: R.elapsed, text, kind, id })
  if (!R.setup.coach) return
  const card = h('div.nudge', h('p', text), h('button.icon', { 'aria-label': 'Dismiss', onclick: () => card.remove() }, icon('x', 14)))
  $('#nudge').replaceChildren(card)
  if (data.settings.sounds) chime(880, .04)
  setTimeout(() => card.remove(), 25000)
}
function stuck(level) {
  const t = R.t, out = $('#stuckOut')
  R.rec.hints += level === 3 ? 1 : 0
  log('stuck', level)
  if (level === 1) out.replaceChildren(h('p', 'Step back and run through:'), h('ol', t.framework[1].slice(0, 4).map(s => h('li', s))))
  if (level === 2) out.replaceChildren(h('p', 'Good things to say out loud right now:'), h('ul.phrases', [...t.phrases, 'Let me summarize what I know so far…', 'Can I try a simpler version of the problem first?'].map(p => h('li', p))))
  if (level === 3) out.replaceChildren(h('p', 'It’s fine to ask. Say something like:'), h('blockquote', '“I’m a bit stuck on this part. Could you give me a small hint, not the answer?”'), h('small', 'Asking well is a skill interviewers score. Relay counts hints in your review.'))
}
function meters() {
  const segs = R.rec.transcript
  const m = R.live = analyze(segs.filter(s => s.t1 > R.elapsed - 180), 180)
  const all = analyze(segs, R.elapsed)
  $('#mPace').textContent = m.youWords > 30 ? m.wpm : '–'
  $('#mFill').textContent = all.youWords > 30 ? all.fillersPerMin : '–'
  $('#mShare').textContent = all.youTalk + all.themTalk > 10 ? Math.round(all.talkShare * 100) : '–'
  $('#mHints').textContent = R.rec.hints
  $('#mPace').className = m.wpm > 180 || (m.wpm && m.wpm < 100) ? 'warn' : ''
}

// ───────────── sharing with the interviewer ─────────────
const timers = {}
function share(what, now = false) {
  if (what === 'code' || what === 'doc') saveState('Saved')
  if (!R.folder && what !== 'board') return
  clearTimeout(timers[what])
  timers[what] = setTimeout(() => {
    if (!R?.folder) return
    if (what === 'code' && R.ed) {
      const lang = languages[R.setup.lang], name = 'solution.' + lang.ext
      mac('write', { name, text: R.ed.get() })
      mac('write', { name: 'language.txt', text: lang.name + ' — ' + name })
    }
    if (what === 'doc' && R.docEd) mac('write', { name: 'doc.md', text: R.docEd.get() })
    if (what === 'board' && R.board) { mac('writeb64', { name: 'board.png', b64: R.board.snapshot(1).split(',')[1], ocr: true }); mac('write', { name: 'board.txt', text: describe(R.board.state) }) }
    if (what === 'transcript') mac('write', { name: 'transcript.md', text: transcriptText(R.rec) })
  }, now ? 0 : what === 'board' ? 2500 : 600)
}
setInterval(() => { if (R?.running && R.folder) share('transcript', true) }, 20000)
function saveState(s) { const el = $('#saveState'); if (el) { el.textContent = s; clearTimeout(el._t); el._t = setTimeout(() => el.textContent = '', 1500) } }

export function transcriptText(rec) {
  return rec.transcript.map(s => `[${mmss(s.t0)}] ${s.who === 'you' ? 'Candidate' : 'Interviewer'}: ${s.text}`).join('\n')
}

// ───────────── ending ─────────────
function log(kind, detail) { R.rec.events.push({ at: Math.round(R.elapsed), kind, detail }) }
function snapshotCode() { if (R.ed) { const c = R.ed.get(), last = R.rec.codeTimeline.at(-1); if (!last || last.code !== c || last.lang !== R.setup.lang) R.rec.codeTimeline.push({ at: Math.round(R.elapsed), lang: R.setup.lang, code: c }) } }
setInterval(() => { if (R?.running) snapshotCode() }, 15000)

function saveLive() { if (!R) return; R.rec.seconds = R.elapsed; snapshotCode(); store.put('live', { setup: R.setup, rec: R.rec }) }

async function endSession() {
  if (!confirm('End the interview and see your review? (Ask the interviewer for a debrief first if you want spoken feedback.)')) return
  finish(true)
}
function finish(toReview) {
  const { rec, t } = R
  R.running = false
  rec.seconds = Math.round(R.elapsed); snapshotCode()
  rec.finalCode = R.ed?.get() || ''; rec.doc = R.docEd?.get() || rec.doc; rec.lang = R.setup.lang || t.lang
  if (R.board) { rec.board = R.board.state; rec.boardPng = R.board.snapshot(.5); rec.boardText = describe(R.board.state) + (R.ocr ? '\nHandwriting: ' + R.ocr : '') }
  rec.metrics = analyze(rec.transcript, rec.seconds)
  rec.ended = Date.now()
  log('end')
  teardown()
  store.put('session:' + rec.id, rec)
  const summary = { id: rec.id, track: t.id, title: R.setup.roundId ? (R.setup.company + ': ' + (positionTitle(R.setup) || t.name)) : t.name, positionId: R.setup.positionId, roundId: R.setup.roundId, date: rec.created, seconds: rec.seconds, person: R.setup.person, wpm: rec.metrics.wpm, fillers: rec.metrics.fillersPerMin, checks: Object.keys(rec.checks).length, totalChecks: t.checks.length }
  data.sessions = [summary, ...data.sessions.filter(s => s.id !== rec.id)]
  saveData(); store.put('live', null)
  const done = R.onEnd; R = null
  done?.(toReview ? rec.id : null)
}
function teardown() {
  clearInterval(R.loop); clearInterval(R.saver)
  if (isMac) { mac('connectCancel'); if (R.voiceOn || R.callStarted) mac('hangUp', R.setup.provider) } R.face?.dispose(); R.offNative?.(); R.sync?.close()
  if (R.transcribing && isMac) mac('transcribe', 'off')
  R.listener?.stop(true); R.listener?.w?.terminate()
  if (R.folder) mac('off')
  stopCode(R.setup.lang)
  Object.values(timers).forEach(clearTimeout)
  window.onbeforeunload = null
}
function leave() {
  if (R.running || R.rec.transcript.length) {
    modal('Leave this interview?', h('p', 'You can save it and see the review, or keep it to resume later.'), [
      { label: 'Save & review', kind: 'primary', run: () => finish(true) },
      { label: 'Keep for later', run: () => { saveLive(); teardown(); const d = R.onEnd; R = null; d?.(null) } },
      { label: 'Stay' }])
  } else { teardown(); store.put('live', null); const d = R.onEnd; R = null; d?.(null) }
}

function chime(freq, vol = .06) {
  try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = freq; g.gain.setValueAtTime(vol, a.currentTime); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + .5); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + .5); setTimeout(() => a.close(), 700) } catch { }
}

function positionTitle(s) { return data.positions?.find(p => p.id === s.positionId)?.rounds.find(r => r.id === s.roundId)?.title }
export function roomActive() { return !!R }
