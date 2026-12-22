// Bridge between Relay's page and the desktop app (Windows / Linux). Mirrors the Mac app's
// window.webkit.messageHandlers.relay + window.nativeEvent.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('relayHost', {
  platform: process.platform,
  postMessage: msg => ipcRenderer.send('relay:op', { op: String(msg.op), text: String(msg.text ?? '') }),
  onEvent: fn => ipcRenderer.on('relay:event', (_e, name, text) => fn(name, text)),
})
