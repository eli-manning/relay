// Each case is [argument list, expected integer]. All runners use the same fixtures.
export const TESTS = {
  'Longest repeat-free stretch': { params: {ids:1}, cases: [
    [[['a','b','a','c']],3], [[[]],0], [[['x','x']],1], [[['a','b','c']],3], [[['a','b','b','c']],2]
  ] },
  'Meeting rooms': { params: {meetings:2}, cases: [
    [[[[1,4],[2,3],[4,5]]],2], [[[]],0], [[[[0,1],[1,2]]],1], [[[[0,5],[1,5],[2,5]]],3]
  ] },
  'Fewest hops': { params: {n:0,links:2,source:0,destination:0}, cases: [
    [[3,[[0,1],[1,2]],0,2],2], [[2,[],0,1],-1], [[1,[],0,0],0]
  ] },
  'Balanced streaks': { params: {changes:3,target:0}, cases: [
    [[[1,-1,1],1],3], [[[],0],0], [[[0,0],0],3]
  ] },
}
const types = {
  c:['int','const char **','int (*pairs)[2]','int *'],
  typescript:['number','string[]','number[][]','number[]'],
  java:['int','String[]','int[][]','int[]'], cpp:['int','vector<string>','vector<vector<int>>','vector<int>'],
  go:['int','[]string','[][]int','[]int'], rust:['i32','Vec<&str>','Vec<Vec<i32>>','Vec<i32>'],
  swift:['Int','[String]','[[Int]]','[Int]'], kotlin:['Int','List<String>','List<List<Int>>','List<Int>'],
  csharp:['int','string[]','int[][]','int[]'], dart:['int','List<String>','List<List<int>>','List<int>'],
  scala:['Int','List[String]','List[List[Int]]','List[Int]']
}
export function stub(title, lang) {
  if (lang === 'objectivec') return '#import <Foundation/Foundation.h>\n'+stub(title,'c')
  const p = TESTS[title]
  if (!p) return ({java:'import java.util.*;\n\nclass Main {\n    public static void main(String[] args) {\n        \n    }\n}\n',
    cpp:'#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    \n}\n',
    c:'#include <stdio.h>\n\nint main(void) {\n    \n}\n', go:'package main\n\nfunc main() {\n    \n}\n',
    rust:'fn main() {\n    \n}\n', php:'<?php\n'})[lang] || ''
  const args = Object.entries(p.params).map(([name,k]) => {
    const t = types[lang]?.[k]
    if (lang === 'c' && k) return (k === 2 ? 'int (*'+name+')[2]' : t+name) + ', int '+name+'Count'
    if (lang === 'php') return '$'+name
    if (!t) return name
    if (['java','cpp','csharp','dart','c'].includes(lang)) return t+' '+name
    if (lang === 'go') return name+' '+t
    return (lang === 'swift' ? '_ ' : '') + name+': '+t
  }).join(', ')
  const sig = 'solve('+args+')'
  const start = {
    python:'def '+sig+':\n    pass', javascript:'function '+sig+' {\n    return 0;\n}',
    typescript:'function '+sig+': number {\n    return 0;\n}',
    lua:'function '+sig+'\n    return 0\nend', ruby:'def '+sig+'\n    0\nend',
    java:'import java.util.*;\n\nclass Main {\n    static int '+sig+' {\n        return 0;\n    }\n}',
    cpp:'#include <algorithm>\n#include <iostream>\n#include <vector>\n#include <string>\nusing namespace std;\n\nint '+sig+' {\n    return 0;\n}',
    go:'package main\n\nfunc '+sig+' int {\n    return 0\n}',
    swift:'func '+sig+' -> Int {\n    return 0\n}', rust:'fn '+sig+' -> i32 {\n    0\n}',
    fsharp:'let solve '+args.split(', ').join(' ')+' =\n    0',
    perl:'sub solve {\n    my ('+args.split(', ').map(a=>'$'+a).join(', ')+') = @_;\n    return 0;\n}',
    bash:'solve() {\n    # Positional arguments (arrays as JSON): '+args+'\n    echo 0\n}',
    haskell:'solve '+args.split(', ').join(' ')+' = 0',
    ocaml:'let solve '+args.split(', ').join(' ')+' = 0',
    clojure:'(defn solve ['+args.split(', ').join(' ')+']\n  0)',
    kotlin:'fun '+sig+': Int {\n    return 0\n}', scala:'def '+sig+': Int = {\n    0\n}',
    c:'#include <stdio.h>\n\nint '+sig+' {\n    return 0;\n}',
    csharp:'using System;\nusing System.Collections.Generic;\n\nstatic int '+sig+' {\n    return 0;\n}', dart:'int '+sig+' {\n    return 0;\n}',
    php:'<?php\nfunction '+sig+' {\n    return 0;\n}', r:'solve <- function('+args+') {\n    0\n}',
    julia:'function '+sig+'\n    return 0\nend', groovy:'def '+sig+' {\n    return 0\n}'
  }[lang]
  return start ? start+'\n' : stub(null,lang)
}
const wrappers = {
  kotlin:['fun main() {','}'], c:['int main(void) {','}'], csharp:['',''],
  cpp:['int main() {','}'], java:['class RelayTests { public static void main(String[] args) {','}}'],
  go:['func main() {','}'], rust:['fn main() {','}']
}
export function hasTests(title,lang) {
  return !!TESTS[title] && (lang === 'objectivec' || Object.hasOwn(wrappers,lang) || ['python','javascript','typescript','lua','ruby','swift','perl','fsharp','bash'].includes(lang))
}
function literal(x,lang,type) {
  if (!Array.isArray(x)) return JSON.stringify(x)
  const s = JSON.stringify(x)
  if (lang === 'bash') return "'"+s+"'"
  if (lang === 'kotlin') return s.replaceAll('[','listOf(').replaceAll(']',')')
  if (lang === 'fsharp') return s.replaceAll(',', ';')
  if (lang === 'c') {
    if (!x.length) return 'NULL, 0'
    const cast = type === 'const char **' ? 'const char *[]' : type === 'int *' ? 'int[]' : 'int[][2]'
    return '('+cast+')'+s.replaceAll('[','{').replaceAll(']','}')+', '+x.length
  }
  if (lang === 'csharp') return 'new '+type+'{'+x.map(v => Array.isArray(v) ? 'new int[]{'+v.join(',')+'}' : JSON.stringify(v)).join(',')+'}'
  if (lang === 'rust') return s.replaceAll('[','vec![')
  if (['java','go','cpp','lua'].includes(lang)) {
    const prefix = lang === 'java' ? 'new '+type : lang === 'go' ? type : ''
    return prefix+s.replaceAll('[','{').replaceAll(']','}')
  }
  return s
}
// Generated test entry points are ephemeral. Only the candidate's original code is saved.
export function program(code, title, lang, tests) {
  if (lang === 'objectivec') lang = 'c'
  if (!hasTests(title,lang)) return code
  const {params,cases} = TESTS[title], wrap = wrappers[lang]
  if (!tests && (!wrap || /\bmain\s*\(/.test(code))) return code
  const lines = (tests ? cases : cases.slice(0,1)).map(([args,want]) => {
    const inputs = args.map((a,i) => literal(a,lang,types[lang]?.[Object.values(params)[i]])).join(', ')
    const call = (lang === 'java' ? 'Main.' : '')+'solve('+inputs+')'
    const prefix = tests ? '"expected '+want+' got "' : '"result "'
    return ({
      python:'print('+prefix+' + str('+call+'))', javascript:'console.log('+prefix+' + '+call+')',
      typescript:'console.log('+prefix+' + '+call+')', lua:'print('+prefix+' .. tostring('+call+'))',
      ruby:'puts '+prefix+' + '+call+'.to_s', java:'System.out.println('+prefix+' + '+call+');',
      bash:'printf "%s" '+prefix+'; solve '+args.map(a=>literal(a,lang)).join(' '),
      kotlin:'println('+prefix+' + '+call+')',
      perl:'print '+prefix+', '+call+', "\\n";',
      fsharp:'printfn "%s%d" '+prefix+' (solve '+args.map(a=>literal(a,lang)).join(' ')+')',
      c:'printf('+prefix+' "%d\\n", '+call+');', csharp:'Console.WriteLine('+prefix+' + '+call+');',
      cpp:'cout << '+prefix+' << '+call+' << endl;', go:'println('+prefix+', '+call+')',
      swift:'print('+prefix+', '+call+')', rust:'println!("{}{}", '+prefix+', '+call+');'
    })[lang]
  })
  return code+'\n\n'+[wrap?.[0],...lines,wrap?.[1]].filter(Boolean).join('\n')
}
export function testResult(output,title) {
  const cases = TESTS[title].cases
  let pass = 0, count = 0
  const text = output.replace(/^expected (-?\d+) got[ \t]*(.*)$/gm, (line,want,got) => {
    const test = cases[count++], ok = test && test[1] === +want && got.trim() === want
    if (ok) pass++
    return (ok ? 'PASS ' : 'FAIL ')+JSON.stringify(test?.[0])+' '+line
  })
  if (count !== cases.length) return {text:text+'\nTests did not complete.'}
  return {text:text+'\n'+pass+' of '+count+' passed', scores:{pass,total:count}}
}
