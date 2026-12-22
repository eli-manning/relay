import { languages } from './languages.js'
import { bus, mac } from './core.js'
const SEED_SQL = `
CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT, country TEXT, signup_date TEXT);
CREATE TABLE products(id INTEGER PRIMARY KEY, name TEXT, category TEXT, price REAL);
CREATE TABLE orders(id INTEGER PRIMARY KEY, user_id INTEGER, amount REAL, created_at TEXT, status TEXT);
CREATE TABLE order_items(order_id INTEGER, product_id INTEGER, qty INTEGER);`

function seedRows() {
  // Deterministic fake data so answers are reproducible.
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  const names = ['Ava', 'Ben', 'Chen', 'Dara', 'Eli', 'Fatima', 'Gus', 'Hana', 'Ivan', 'Jade', 'Kai', 'Lena', 'Mo', 'Nia', 'Omar', 'Pia', 'Quinn', 'Ravi', 'Sara', 'Tomas']
  const countries = ['US', 'US', 'US', 'CA', 'UK', 'IN', 'DE', 'BR']
  const cats = [['Desk lamp', 'home', 39], ['Notebook', 'office', 6], ['Headphones', 'audio', 129], ['Mug', 'home', 14], ['Keyboard', 'office', 89], ['Speaker', 'audio', 79], ['Backpack', 'travel', 64], ['Bottle', 'travel', 22]]
  const out = []
  names.forEach((n, i) => out.push(`INSERT INTO users VALUES(${i + 1},'${n}','${countries[Math.floor(r() * countries.length)]}','2026-0${1 + Math.floor(r() * 9)}-${String(1 + Math.floor(r() * 27)).padStart(2, '0')}');`))
  cats.forEach(([n, c, p], i) => out.push(`INSERT INTO products VALUES(${i + 1},'${n}','${c}',${p});`))
  for (let o = 1; o <= 160; o++) {
    const m = 1 + Math.floor(r() * 12), d = 1 + Math.floor(r() * 27), st = r() < .85 ? 'completed' : r() < .5 ? 'refunded' : 'pending'
    let amount = 0; const items = 1 + Math.floor(r() * 3)
    for (let k = 0; k < items; k++) { const p = Math.floor(r() * cats.length), q = 1 + Math.floor(r() * 2); amount += cats[p][2] * q; out.push(`INSERT INTO order_items VALUES(${o},${p + 1},${q});`) }
    out.push(`INSERT INTO orders VALUES(${o},${1 + Math.floor(r() * names.length)},${amount},'2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}','${st}');`)
  }
  return out.join('\n')
}

const SOURCES = {
  python: `importScripts(self.ORIGIN+'/py/pyodide.js');let py;
onmessage=async({data})=>{let out='';try{py ||= await loadPyodide({indexURL:self.ORIGIN+'/py/'});py.setStdout({batched:s=>out+=s+'\\n'});py.setStderr({batched:s=>out+=s+'\\n'});
py.globals.clear?.();const v=await py.runPythonAsync(data);postMessage(out+(v==null?'':String(v))||'Finished. Add print() to see output.')}catch(e){postMessage(out+String(e.message||e).replace(/^[\\s\\S]*?(?=File "<exec>")/,''))}}`,
  javascript: `onmessage=({data})=>{let out=[];const log=(...a)=>out.push(a.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' '));const console={log,error:log,warn:log,info:log};
try{const v=new Function('console',self.compile ? self.compile(data) : data)(console);postMessage(out.join('\\n')+(v===undefined?'':'\\n'+v)||'Finished. Use console.log to see output.')}catch(e){postMessage(out.join('\\n')+'\\n'+e)}}`,
  sql: `importScripts(self.ORIGIN+'/vendor/sql-wasm.js');let db;
onmessage=async({data})=>{try{if(!db){const SQL=await initSqlJs({locateFile:f=>self.ORIGIN+'/vendor/'+f});db=new SQL.Database();db.run(data.seed)}
const res=db.exec(data.code);if(!res.length)return postMessage('OK (no rows returned)');
postMessage(res.map(r=>{const w=r.columns.map((c,i)=>Math.min(24,Math.max(c.length,...r.values.slice(0,50).map(v=>String(v[i]).length))));const line=v=>v.map((x,i)=>String(x??'NULL').slice(0,24).padEnd(w[i])).join(' │ ');return [line(r.columns),w.map(n=>'─'.repeat(n)).join('─┼─'),...r.values.slice(0,200).map(line),r.values.length>200?'… '+r.values.length+' rows':'('+r.values.length+' rows)'].join('\\n')}).join('\\n\\n'))}catch(e){postMessage('Error: '+e.message)}}`,
}

SOURCES.typescript = "importScripts(self.ORIGIN+'/js/ts-worker.js');" +
  SOURCES.javascript
SOURCES.lua = "importScripts(self.ORIGIN+'/js/lua-worker.js')"
const workers = {}, pending = {}
function nativeRun(lang, code) {
  return new Promise(resolve => {
    const id = crypto.randomUUID()
    const finish = text => { clearTimeout(timer); off(); delete pending[lang]; resolve(text) }
    const off = bus.on('native:codeResult', text => {
      if (text.startsWith(id+'\n')) finish(text.slice(id.length+1))
    })
    const timer = setTimeout(() => finish('Local runner timed out.'), 55000)
    pending[lang] = finish
    mac('runCode', {id, lang, code})
  })
}
export function run(lang, code, timeout = 15000) {
  if (languages[lang]?.runner === 'mac') return nativeRun(lang,code)
  return new Promise(resolve => {
    let w = workers[lang]
    if (!w) {
      const url = URL.createObjectURL(new Blob(['self.ORIGIN='+JSON.stringify(location.origin)+';'+SOURCES[lang]], { type: 'text/javascript' }))
      try { w = workers[lang] = new Worker(url) } finally { URL.revokeObjectURL(url) }
    }
    const finish = text => { clearTimeout(timer); delete pending[lang]; resolve(String(text)) }
    pending[lang] = finish
    const timer = setTimeout(() => { w.terminate(); delete workers[lang]; finish('Stopped after ' + timeout / 1000 + ' seconds. Check for an infinite loop.') }, timeout)
    w.onmessage = e => { finish(e.data) }
    w.onerror = e => { clearTimeout(timer); w.terminate(); delete workers[lang]; finish(e.message || 'The runner failed to load.') }
    w.postMessage(lang === 'sql' ? { code, seed: SEED_SQL + seedRows() } : code)
  })
}
export function stop(lang) { pending[lang]?.('Stopped.'); workers[lang]?.terminate(); delete workers[lang] }
export const SQL_SCHEMA = SEED_SQL.trim()
