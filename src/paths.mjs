// Where Relay keeps things on each system.
//   macOS    ~/Library/Application Support/Relay
//   Windows  %APPDATA%\Relay
//   Linux    $XDG_CONFIG_HOME/Relay (~/.config/Relay)
import os from 'node:os'
import path from 'node:path'

const home = os.homedir()
export const platform = process.platform

export const supportDir = process.env.RELAY_DATA || (
  platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Relay')
    : platform === 'win32' ? path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Relay')
      : path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Relay'))

/** Session folders and feedback requests: ~/Documents/Relay Sessions (falls back to the home folder). */
export function sessionsDir() {
  if (process.env.RELAY_SESSIONS) return process.env.RELAY_SESSIONS
  let docs = path.join(home, 'Documents')
  if (platform === 'linux' && process.env.XDG_DOCUMENTS_DIR) docs = process.env.XDG_DOCUMENTS_DIR
  return path.join(docs, 'Relay Sessions')
}

/** The Claude desktop app's MCP settings file. */
export const claudeConfig = platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
  : platform === 'win32' ? path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json')
    : path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Claude', 'claude_desktop_config.json')

export const codexConfig = path.join(process.env.CODEX_HOME || path.join(home, '.codex'), 'config.toml')
