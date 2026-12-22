// Drives relay-cli.mjs as an MCP server the way an AI app would, against a throwaway data folder.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path')
const dir = fs.mkdtempSync(os.tmpdir() + '/relay-mcp-')
// a finished session to grade
fs.writeFileSync(dir + '/data.json', JSON.stringify({ sessions: [{ id: 'abc123', track: 'behavioral', title: 'Behavioral', date: Date.now(), seconds: 600 }] }))
fs.writeFileSync(dir + '/session-abc123.json', JSON.stringify({ id: 'abc123', track: 'behavioral', seconds: 600, setup: {}, transcript: [{ who: 'them', text: 'Tell me about a conflict?', t0: 0, t1: 3 }, { who: 'you', text: 'I led the fix and cut errors by 40 percent.', t0: 4, t1: 9 }] }))
const p = spawn(process.execPath, [path.join(__dirname, '../web/relay-cli.mjs'), 'mcp'], { env: { ...process.env, RELAY_DATA: dir } })
let buf = '', id = 0; const waiting = {}
p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting[m.id]?.(m) } })
const call = (method, params) => new Promise(r => { const n = ++id; waiting[n] = r; p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n') })
const tool = async (name, args) => { const r = await call('tools/call', { name, arguments: args }); if (r.result.isError) throw Error(r.result.content[0].text); return r.result.content[0].text }
;(async () => {
  const init = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const tools = (await call('tools/list', {})).result.tools.map(t => t.name)
  const pos = JSON.parse(await tool('relay_save_position', { company: 'Acme', role: 'New grad SWE', jobDescription: 'Build things', rounds: [{ track: 'screen', title: 'Recruiter' }, { track: 'coding', title: 'Tech screen', focus: 'graphs' }] }))
  await tool('relay_add_round', { positionId: pos.id, track: 'system', title: 'Onsite design' })
  let bad = ''; try { await tool('relay_add_round', { positionId: pos.id, track: 'nope' }) } catch (e) { bad = e.message }
  await tool('relay_set_profile', { name: 'Eli', targetDate: '2027-01-04' })
  await tool('relay_add_story', { title: 'Flaky deploys', action: 'I added retries', tags: ['Initiative'] })
  const logged = JSON.parse(await tool('relay_log_application', { company: 'Stripe', role: 'New Grad SWE', location: 'SF', url: 'https://stripe.com/jobs' }))
  const adv = JSON.parse(await tool('relay_advance_position', { position: 'Stripe', note: 'Recruiter replied' }))
  const req = await tool('relay_grading_request', { id: 'latest' })
  const saved = JSON.parse(await tool('relay_save_feedback', { id: 'abc123', feedback: { overall: 3, verdict: 'ok', summary: 's', scores: { star: { score: 3, evidence: 'e', improve: 'i' }, impact: { score: 4, evidence: 'e', improve: 'i' } } } }))
  const data = JSON.parse(fs.readFileSync(dir + '/data.json', 'utf8'))
  const ok = init.result.serverInfo.name === 'relay' && tools.length >= 12 && data.positions.find(x => x.id === pos.id).rounds.length === 3 && logged.stage === 'applied' && adv.stage === 'interviewing' && adv.history.length >= 2 && /Unknown interview type/.test(bad) && data.profile.name === 'Eli' && data.stories.length === 1 && req.includes('40 percent') && saved.overall === 3 && data.sessions[0].overall === 3
  console.log('tools:', tools.length, '| stripe:', adv.stage, '| feedback overall:', data.sessions[0].overall)
  console.log(ok ? 'MCP PASS' : 'MCP FAIL'); p.kill(); process.exit(ok ? 0 : 1)
})().catch(e => { console.log('MCP FAIL', e.message); p.kill(); process.exit(1) })
