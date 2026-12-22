// The same identifiers are persisted in sessions and used by the editor and runners.
const rows = [
  ['python','Python','py','worker'], ['javascript','JavaScript','js','worker'],
  ['typescript','TypeScript','ts','worker'], ['java','Java','java','mac'],
  ['cpp','C++','cpp','mac'], ['c','C','c','mac'], ['csharp','C#','cs','mac'],
  ['go','Go','go','mac'], ['rust','Rust','rs','mac'], ['swift','Swift','swift','mac'],
  ['kotlin','Kotlin','kt','mac'], ['ruby','Ruby','rb','mac'], ['php','PHP','php'],
  ['dart','Dart','dart'], ['scala','Scala','scala'], ['r','R','r'],
  ['lua','Lua','lua','worker'], ['bash','Bash','sh','mac'], ['perl','Perl','pl','mac'],
  ['objectivec','Objective-C','m','mac'], ['julia','Julia','jl'], ['haskell','Haskell','hs'],
  ['clojure','Clojure','clj'], ['ocaml','OCaml','ml'], ['fsharp','F#','fsx','mac'],
  ['groovy','Groovy','groovy'], ['sql','SQL','sql','worker']
]
export const languages = Object.fromEntries(rows.map(([id,name,ext,runner]) => [id,{name,ext,runner}]))
export function codingLanguage(id) {
  return id !== 'sql' && Object.hasOwn(languages,id) ? id : 'python'
}
export function canRun(id, mac) {
  const runner = languages[id]?.runner
  return runner === 'worker' || (mac && runner === 'mac')
}
export function choices(mac) {
  return rows.filter(([id]) => id !== 'sql').map(([id,name]) =>
    [id, name, !canRun(id,mac) ? 'Editor only' : languages[id].runner === 'mac' ? 'Local toolchain' : 'Built in'])
}
