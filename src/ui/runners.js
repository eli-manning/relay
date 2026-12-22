// Code runners: Python (Pyodide), JavaScript and SQL (sql.js), each in a worker that stays warm.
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
try{const v=new Function('console',data)(console);postMessage(out.join('\\n')+(v===undefined?'':'\\n'+v)||'Finished. Use console.log to see output.')}catch(e){postMessage(out.join('\\n')+'\\n'+e)}}`,
  sql: `importScripts(self.ORIGIN+'/vendor/sql-wasm.js');let db;
onmessage=async({data})=>{try{if(!db){const SQL=await initSqlJs({locateFile:f=>self.ORIGIN+'/vendor/'+f});db=new SQL.Database();db.run(data.seed)}
const res=db.exec(data.code);if(!res.length)return postMessage('OK (no rows returned)');
postMessage(res.map(r=>{const w=r.columns.map((c,i)=>Math.min(24,Math.max(c.length,...r.values.slice(0,50).map(v=>String(v[i]).length))));const line=v=>v.map((x,i)=>String(x??'NULL').slice(0,24).padEnd(w[i])).join(' │ ');return [line(r.columns),w.map(n=>'─'.repeat(n)).join('─┼─'),...r.values.slice(0,200).map(line),r.values.length>200?'… '+r.values.length+' rows':'('+r.values.length+' rows)'].join('\\n')}).join('\\n\\n'))}catch(e){postMessage('Error: '+e.message)}}`,
}

const workers = {}
export function run(lang, code, timeout = 15000) {
  return new Promise(resolve => {
    let w = workers[lang]
    if (!w) w = workers[lang] = new Worker(URL.createObjectURL(new Blob(['self.ORIGIN='+JSON.stringify(location.origin)+';'+SOURCES[lang]], { type: 'text/javascript' })))
    const timer = setTimeout(() => { w.terminate(); delete workers[lang]; resolve('Stopped after ' + timeout / 1000 + ' seconds. Check for an infinite loop.') }, timeout)
    w.onmessage = e => { clearTimeout(timer); resolve(e.data) }
    w.onerror = e => { clearTimeout(timer); w.terminate(); delete workers[lang]; resolve(e.message || 'The runner failed to load.') }
    w.postMessage(lang === 'sql' ? { code, seed: SEED_SQL + seedRows() } : code)
  })
}
export function stop(lang) { workers[lang]?.terminate(); delete workers[lang] }
export const SQL_SCHEMA = SEED_SQL.trim()

// Known test cases for bank problems, keyed by title.
export const TESTS = {
  'Longest repeat-free stretch': { sig: 'def solve(ids):', cases: '[(["a","b","a","c"],3),([],0),(["x","x"],1),(["a","b","c"],3)]', spread: false },
  'Meeting rooms': { sig: 'def solve(meetings):', cases: '[([(1,4),(2,3),(4,5)],2),([],0),([(0,1),(1,2)],1),([(0,5),(1,5),(2,5)],3)]', spread: false },
  'Fewest hops': { sig: 'def solve(n, links, source, destination):', cases: '[((3,[(0,1),(1,2)],0,2),2),((2,[],0,1),-1),((1,[],0,0),0)]', spread: true },
  'Balanced streaks': { sig: 'def solve(changes, target):', cases: '[(([1,-1,1],1),3),(([],0),0),(([0,0],0),3)]', spread: true },
}
export function testHarness(title) {
  const t = TESTS[title]; if (!t) return ''
  return `\n\n_ok = 0\nfor _arg, _want in ${t.cases}:\n    try:\n        _got = solve(${t.spread ? '*' : ''}_arg)\n    except Exception as _e:\n        _got = 'error: ' + repr(_e)\n    _ok += _got == _want\n    print("PASS" if _got == _want else "FAIL", _arg, "expected", _want, "got", _got)\nprint(f"{_ok} of ${t.cases.split('),(').length} passed")`
}
