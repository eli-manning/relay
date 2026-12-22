// The brief sent to the interviewer: every kind opens once, in character, and nothing tells it to skip ahead.
import { build } from 'esbuild'
import { mkdtempSync } from 'fs'; import { tmpdir } from 'os'; import { join } from 'path'; import { pathToFileURL } from 'url'
const out = join(mkdtempSync(join(tmpdir(), 'relay-brief-')), 'b.mjs')
await build({ stdin: { contents: "export { buildBrief } from './src/ui/brief.js'; export { TRACKS } from './src/ui/tracks.js'", resolveDir: process.cwd() }, bundle: true, format: 'esm', outfile: out, logLevel: 'error' })
Object.assign(globalThis, { window: globalThis, location: { hostname: 'x', search: '', hash: '' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: { getItem: () => null, setItem() {} } })
globalThis.document = { querySelector: () => null, addEventListener() {}, documentElement: { dataset: {} } }
const { buildBrief, TRACKS } = await import(pathToFileURL(out)), need = (ok, what) => { if (!ok) { console.log('BRIEF FAIL: ' + what); process.exit(1) } }
const make = (t, provider, autoConnect = true) => buildBrief({ provider, personName: 'Taro', company: 'Datadog', role: 'Engineer', minutes: 30, style: 'neutral', level: 'medium', job: 'Go services.' }, t, { autoConnect, speakFirst: provider === 'chat' })
for (const t of TRACKS) for (const p of ['chat', 'claude', 'gemini']) {
  const b = make(t, p), at = `${t.id} with ${p}`
  need(!/question immediately/.test(b), at + ' skips the hello')
  need(b.split('Open in character as Taro, from Datadog').length === 2, at + ' should say how to open exactly once')
  need(/never ask what you can help me with/.test(b), at + ' may act like an assistant')
  need(/as background only/.test(b), at + ' may turn the job description into the question')
  if (/light conversation/.test(b)) need(/Chat like this for a minute or two/.test(b), at + ' has no small talk')
  need(p === 'chat' ? /you speak first/.test(b) && /only the word Ready/.test(b) : /are your cue/.test(b) && /Ready\. I’m Taro/.test(b), at + ' who speaks first')
}
need(/not a design discussion/.test(make(TRACKS.find(t => t.id === 'coding'), 'chat')), 'a coding round can drift into system design')
need(/wait until I say "Begin"/.test(make(TRACKS[0], 'chat', false)), 'manual start')
console.log('BRIEF PASS')
