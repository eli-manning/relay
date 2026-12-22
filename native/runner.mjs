// Invoked by the Mac app only. Never expose a compiler endpoint on the web or pad server.
import { spawn } from 'node:child_process'
import { readdirSync, mkdtempSync, realpathSync, existsSync, writeFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const dev = '/Library/Developer/CommandLineTools', sdk = dev + '/SDKs/MacOSX.sdk'
const find = (...paths) => paths.find(existsSync)
const home = homedir()
const jdk = find(...['openjdk@21','openjdk','openjdk@17'].flatMap(name =>
  ['/opt/homebrew/opt/', '/usr/local/opt/'].map(prefix => prefix + name + '/libexec/openjdk.jdk/Contents/Home')))
const go = find(home + '/.local/opt/go', '/opt/homebrew/opt/go/libexec', '/usr/local/go')
const rust = find(home + '/.rustup/toolchains/stable-' + (process.arch === 'arm64' ? 'aarch64' : 'x86_64') + '-apple-darwin', '/opt/homebrew/opt/rust')
const dotnet = '/usr/local/share/dotnet'
function latest(dir) {
  return existsSync(dir) && readdirSync(dir).filter(s => /^\d+\.\d+\.\d+$/.test(s))
    .sort((a,b) => a.localeCompare(b,'en',{numeric:true})).at(-1)
}
const sdkNet = dotnet+'/sdk/'+latest(dotnet+'/sdk')
const runtime = latest(dotnet+'/shared/Microsoft.NETCore.App')
const net = dotnet+'/shared/Microsoft.NETCore.App/'+runtime
const refs = runtime ? readdirSync(net).filter(x=>x.endsWith('.dll')).map(x=>'-r:'+net+'/'+x) : []
const kotlin = find('/opt/homebrew/opt/kotlin/libexec','/usr/local/opt/kotlin/libexec',
  ...['IntelliJ IDEA','Android Studio'].map(name=>'/Applications/'+name+'.app/Contents/plugins/Kotlin/kotlinc'))
const tools = {
  kotlin: ['Main.kt', [jdk+'/bin/java','-Xmx512m','-cp',kotlin+'/lib/*','org.jetbrains.kotlin.cli.jvm.K2JVMCompiler',
    '-kotlin-home',kotlin,'-d','main.jar','Main.kt'],[jdk+'/bin/java','-Xmx256m','-cp','main.jar:'+kotlin+'/lib/kotlin-stdlib.jar','MainKt']],
  csharp: ['Main.cs', [dotnet+'/dotnet',sdkNet+'/Roslyn/bincore/csc.dll','-nologo','-out:Main.dll',...refs,'Main.cs'],[dotnet+'/dotnet','Main.dll']],
  fsharp: ['Main.fsx', [dotnet+'/dotnet',sdkNet+'/FSharp/fsi.dll','--exec','Main.fsx']],
  objectivec: ['main.m', [dev+'/usr/bin/clang','-fobjc-arc','-framework','Foundation','main.m','-o','main'], ['./main']],
  c: ['main.c', [dev+'/usr/bin/clang','-std=c17','main.c','-o','main'], ['./main']],
  cpp: ['main.cpp', [dev+'/usr/bin/clang++','-std=c++20','main.cpp','-o','main'], ['./main']],
  swift: ['main.swift', [dev+'/usr/bin/swiftc','main.swift','-o','main'], ['./main']],
  rust: ['main.rs', [rust+'/bin/rustc','--edition=2021','main.rs','-o','main'], ['./main']],
  java: ['Main.java', [jdk+'/bin/javac','-J-Xmx256m','-proc:none','Main.java'], [jdk+'/bin/java','-Xmx256m','Main']],
  go: ['main.go', [go+'/bin/go','build','-o','main','main.go'], ['./main']],
  ruby: ['main.rb', ['/usr/bin/ruby','--disable-gems','main.rb']],
  bash: ['main.sh', ['/bin/bash','--noprofile','--norc','main.sh']],
  perl: ['main.pl', ['/usr/bin/perl','main.pl']]
}
async function run(lang, source) {
  if (!Object.hasOwn(tools, lang) || source.length > 256000) return 'Unknown language or source too large.'
  const [file, ...steps] = tools[lang]
  if (!existsSync(steps[0][0]) || (lang === 'kotlin' && !kotlin)) return 'Toolchain unavailable. See README for local compiler requirements.'
  const cwd = mkdtempSync('/private/tmp/relay-code-')
  const root = {java:jdk, kotlin:jdk, rust, go, csharp:dotnet, fsharp:dotnet}[lang]
  const env = { DOTNET_ROOT:dotnet, DOTNET_EnableDiagnostics:'0', DOTNET_CLI_TELEMETRY_OPTOUT:'1',
    DOTNET_SYSTEM_GLOBALIZATION_INVARIANT:'1', HOME:cwd, TMPDIR:cwd, PATH:dev+'/usr/bin:/usr/bin:/bin', SDKROOT:sdk,
    GOCACHE:cwd+'/cache', CGO_ENABLED:'0', GOENV:'off', GOTOOLCHAIN:'local', GOMAXPROCS:'4',
    CLANG_MODULE_CACHE_PATH:cwd+'/modules', LANG:'en_US.UTF-8' }
  const profile = `(version 1)
    (deny default)
    (import "dyld-support.sb")
    (allow process-exec sysctl-read file-read-metadata)
    (if (string=? (param "COMPILE") "yes") (allow process-fork))
    (allow file-read* file-map-executable (subpath "/usr/lib") (subpath "/usr/share")
      (subpath "/usr/bin") (subpath "/bin") (subpath "/System/Library") (subpath "/private/var/db/dyld")
      (subpath "/Library/Apple") (subpath "${dev}") (subpath (param "TOOL")) (subpath (param "KOTLIN"))
      (literal "/dev/random" "/dev/urandom" "/private/etc/localtime"))
    (allow file-read* file-write* file-map-executable (subpath (param "WORK")) (literal "/dev/null"))
    (allow signal (target self))`
  let output = ''
  try {
    if (lang === 'csharp') writeFileSync(join(cwd,'Main.runtimeconfig.json'),
      JSON.stringify({runtimeOptions:{framework:{name:'Microsoft.NETCore.App',version:runtime}}}))
    writeFileSync(join(cwd,file), source)
    for (const step of steps) {
      if (lang === "java" && step.at(-1) === "Main" && existsSync(join(cwd,"RelayTests.class"))) step[step.length-1] = "RelayTests"
      // Fixed script and argument vector. Source never enters the command line.
      const compiling = steps.length > 1 && step === steps[0]
      const args = ['-D','COMPILE='+(compiling ? 'yes' : 'no'),'-D','KOTLIN='+realpathSync(lang === 'kotlin' ? kotlin : dev),'-D','WORK='+cwd,'-D','TOOL='+realpathSync(root || dev),'-p',profile,
        '/bin/bash','-c','ulimit -f 131072 -t 20 -n 128; exec "$@"','relay', ...step]
      const status = await new Promise(resolve => {
        const child = spawn('/usr/bin/sandbox-exec', args, {cwd, env, detached:true, stdio:['ignore','pipe','pipe']})
        const kill = () => { if (child.pid) try { process.kill(-child.pid,'SIGKILL') } catch {} }
        const timer = setTimeout(() => { output += '\nTime limit exceeded.'; kill() }, 25000)
        for (const stream of [child.stdout,child.stderr]) stream.setEncoding('utf8').on('data', chunk => {
          if (output.length < 65536) output += chunk
          if (output.length >= 65536) { output = output.slice(0,65536)+'\nOutput limit exceeded.'; kill() }
        })
        child.on('error', e => { output += e.message })
        child.on('exit', kill)
        child.on('close', code => { clearTimeout(timer); resolve(code) })
      })
      if (status !== 0) return output || 'Program stopped (exit ' + status + ').'
    }
    return output || 'Finished without output.'
  } finally { rmSync(cwd,{recursive:true,force:true}) }
}
let source = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) source += chunk
process.stdout.write(await run(process.argv[2], source))
