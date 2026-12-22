// Settings, saved as they change. Also the sample data that shows Relay full.
import { h, data, saveData, store, mac, isNative, isMac, os, copyText, toast, toggle, segmented, applyTheme, bus } from './core.js'
import { icon } from './icons.js'
import { voices, voiceFor } from '../people.js'
import { PEOPLE } from '../face.js'
import { providers } from './room.js'
import { padDialog } from './pad-dialog.js'
import { connectAI } from './connect.js'
import { updateRow } from './updates.js'
import { fixLocations } from './locations.js'
import { sampleData } from './sample.js'
import { view, pageHead, line, labeled, select, input, area, personPlate } from './shell.js'

export function settings() {
  const p = data.profile, st = data.settings
  const upd = (o, k) => v => { o[k] = v; saveData() }
  const sw = (k, label, hint) => line(label, toggle(st[k], upd(st, k)), hint)
  const set = (title, ...rows) => h('section.set', h('h2', title), h('div', rows))
  const where = isMac ? 'Transcripts use Apple’s speech recognition on this Mac, and interviews are saved in ~/Library/Application Support/Relay.' : `Transcripts use a Whisper model that runs on your computer (downloaded once, about 75 MB), and interviews are saved in ${os === 'win32' ? '%APPDATA%\\Relay' : '~/.config/Relay'}.`
  const cast = h('div'), drawCast = () => cast.replaceChildren(...PEOPLE.map(([id, name]) => h('div.line', h('span.withface', personPlate(id, 's'), name), select(voices[st.provider].map(v => [v, v]), voiceFor(st, st.provider, id), v => { (st.voicePairs ||= {})[st.provider] = { ...st.voicePairs[st.provider], [id]: v }; saveData() }, { small: true, search: false })))); drawCast()
  view().replaceChildren(pageHead('Settings'), h('div.sets',
    set('You', line('Your first name', input(p.name, upd(p, 'name'), 'Name')),
      line('Weekly practice goal', select([...new Set([30, 60, 90, 120, 180, 240, 300, st.weeklyGoal || 120])].sort((a, b) => a - b).map(m => [m, m + ' min']), st.weeklyGoal || 120, v => upd(st, 'weeklyGoal')(+v), { search: false, small: true })),
      h('details.fold', h('summary', 'Your background or resume', icon('chevron-right', 15)), h('div.form', labeled('Added to every interview, so interviewers can ask about your real experience', area(p.resume, upd(p, 'resume'), 'Paste your resume or a few highlights', 7))))),
    set('Appearance', segmented([['system', isMac ? 'Match Mac' : 'Match system'], ['light', 'Light'], ['dark', 'Dark']], st.theme || 'system', v => { st.theme = v; saveData(); applyTheme() }, 'Appearance')),
    set('Your AI apps', connectAI()),
    set('Interviewers', line('Voices from', select(Object.entries(providers).map(([k, v]) => [k, v.name]), st.provider, v => { st.provider = v; saveData(); drawCast() }, { small: true, search: false })), cast),
    set('Interview room', sw('coach', 'Live coaching', 'On by default for new interviews'), sw('captions', 'Live transcript', 'Shown beside the interviewer'), sw('sounds', 'Soft chimes', 'For nudges and the timer'),
      h('div.line', h('span', 'Whiteboard on your iPad', h('small', 'Draw with Apple Pencil while the interviewer watches.')), h('button', { onclick: () => padDialog() }, 'Pair'))),
    set('Updates', updateRow()),
    set('Privacy', h('p', 'Relay has no server. ' + where), h('p', 'Nothing leaves this computer unless you paste it into your AI app, share a session folder with it, or have it grade an interview. During an interview, the voice app hears you as it does in its own voice mode. To show a company’s logo and place it on the globe, Relay looks up the company’s website and Wikidata. To update itself, it asks GitHub for the latest version.'),
      h('div.line', h('span', 'Your jobs, stories and scores', h('small', 'As one file')), h('button', { onclick: () => { const blob = JSON.stringify(data, null, 1); if (isNative) mac('save', { name: 'Relay data.json', text: blob }); else copyText(blob).then(() => toast('Copied')) } }, 'Export'))),
    set('Walkthrough', h('div.line', h('span', 'See how Relay works', h('small', 'A one-minute tour of each page.')), h('button', { onclick: () => bus.emit('tour') }, 'Show me around'))),
    set('Sample data', sampleRow())))
}

/** Sample jobs and interviews, to see Relay full. They are marked, so removing them leaves your own alone. */
const hasSamples = () => data.positions.some(p => p.sample) || data.sessions.some(x => x.sample)
function sampleRow() {
  const el = h('div.line'), draw = () => { const on = hasSamples(); el.replaceChildren(
    h('span', on ? 'Sample jobs and interviews are showing' : 'Try Relay with sample data', h('small', on ? 'Eight jobs and nine graded interviews, mixed in with yours. Remove them whenever you like.' : 'Adds eight jobs across every stage and nine graded interviews. Your own data stays as it is.')),
    h('button', { onclick: () => { on ? removeSamples() : addSamples(); draw() } }, on ? 'Remove samples' : 'Add samples')) }
  draw(); return el
}
export function addSamples() {
  const { positions, sessions, records } = sampleData()
  data.positions.push(...positions.filter(p => !data.positions.some(x => x.id === p.id)).map(fixLocations))
  data.sessions = [...data.sessions, ...sessions.filter(x => !data.sessions.some(y => y.id === x.id))].sort((a, b) => b.date - a.date)
  for (const [id, rec] of Object.entries(records)) store.put('session:' + id, rec)
  saveData(); toast('Sample data added')
}
function removeSamples() {
  for (const x of data.sessions.filter(x => x.sample)) store.put('session:' + x.id, null)
  data.positions = data.positions.filter(p => !p.sample); data.sessions = data.sessions.filter(x => !x.sample)
  saveData(); toast('Sample data removed')
}
