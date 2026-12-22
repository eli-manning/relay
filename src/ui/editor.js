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
import { Compartment } from '@codemirror/state'
import { bus, isDark } from './core.js'

const langs = { python: () => python(), javascript: () => javascript(), sql: () => sql({ dialect: SQLite }), markdown: () => markdown() }

export function makeEditor(parent, { lang = 'python', value = '', onChange = () => { } } = {}) {
  const mode = new Compartment(), look = new Compartment(), colors = () => isDark() ? oneDark : syntaxHighlighting(defaultHighlightStyle)
  const view = new EditorView({
    parent, doc: value,
    extensions: [basicSetup, mode.of((langs[lang] || langs.python)()), look.of(colors()), indentUnit.of('    '), keymap.of([indentWithTab]),
      lang === 'markdown' ? EditorView.lineWrapping : [],
      EditorView.updateListener.of(u => { if (u.docChanged) onChange() })],
  })
  const off = bus.on('theme', () => view.dom.isConnected ? view.dispatch({ effects: look.reconfigure(colors()) }) : off())
  return {
    view,
    get: () => view.state.doc.toString(),
    set: text => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }),
    insert: text => { view.dispatch(view.state.replaceSelection(text)); view.focus() },
    setLang: l => view.dispatch({ effects: mode.reconfigure((langs[l] || langs.python)()) }),
  }
}
