import { StreamLanguage } from '@codemirror/language'
import { java } from '@codemirror/lang-java'
import { cpp } from '@codemirror/lang-cpp'
import { go } from '@codemirror/lang-go'
import { rust } from '@codemirror/lang-rust'
import { php } from '@codemirror/lang-php'
import { c, csharp, kotlin, dart, scala, objectiveC } from '@codemirror/legacy-modes/mode/clike'
import { oCaml, fSharp } from '@codemirror/legacy-modes/mode/mllike'
import { ruby } from '@codemirror/legacy-modes/mode/ruby'
import { swift } from '@codemirror/legacy-modes/mode/swift'
import { r } from '@codemirror/legacy-modes/mode/r'
import { lua } from '@codemirror/legacy-modes/mode/lua'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { perl } from '@codemirror/legacy-modes/mode/perl'
import { julia } from '@codemirror/legacy-modes/mode/julia'
import { haskell } from '@codemirror/legacy-modes/mode/haskell'
import { clojure } from '@codemirror/legacy-modes/mode/clojure'
import { groovy } from '@codemirror/legacy-modes/mode/groovy'
// CodeMirror wrapper used for code and the shared doc.
import { EditorView, basicSetup } from 'codemirror'
import { python } from '@codemirror/lang-python'
import { javascript } from '@codemirror/lang-javascript'
import { sql, SQLite } from '@codemirror/lang-sql'
import { markdown } from '@codemirror/lang-markdown'
import { oneDark } from '@codemirror/theme-one-dark'
import { keymap } from '@codemirror/view'
import { indentWithTab } from '@codemirror/commands'
import { indentUnit, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language'
import { Compartment, EditorState } from '@codemirror/state'
import { bus, isDark } from './core.js'

const streams = { c, csharp, kotlin, dart, scala, objectivec: objectiveC, ocaml: oCaml, fsharp: fSharp,
  ruby, swift, r, lua, bash: shell, perl, julia, haskell, clojure, groovy }
const langs = { ...Object.fromEntries(Object.entries(streams).map(([key, parser]) => [key, () => StreamLanguage.define(parser)])),
  java, cpp, rust, go, php, typescript: () => javascript({ typescript: true }),
  python: () => python(), javascript: () => javascript(), sql: () => sql({ dialect: SQLite }), markdown: () => markdown() }

export function makeEditor(parent, { lang = 'python', value = '', onChange = () => { } } = {}) {
  const mode = new Compartment(), look = new Compartment(), colors = () => isDark() ? oneDark : syntaxHighlighting(defaultHighlightStyle)
  const state = (lang, doc) => EditorState.create({
    doc,
    extensions: [basicSetup, mode.of((langs[lang] || langs.python)()), look.of(colors()), indentUnit.of('    '), keymap.of([indentWithTab]),
      lang === 'markdown' ? EditorView.lineWrapping : [],
      EditorView.updateListener.of(u => { if (u.docChanged) onChange() })],
  })
  const view = new EditorView({ parent, state: state(lang, value) })
  const off = bus.on('theme', () => view.dom.isConnected ? view.dispatch({ effects: look.reconfigure(colors()) }) : off())
  return {
    view,
    get: () => view.state.doc.toString(),
    set: text => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }),
    insert: text => { view.dispatch(view.state.replaceSelection(text)); view.focus() },
    setLang: (l, doc) => view.setState(state(l, doc)),
  }
}
