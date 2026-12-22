// Client side of the board/room hub (server-sent events in, POSTs out).
export function connect(handlers) {
  const id = Math.random().toString(36).slice(2)
  let es, retry = 500
  const open = () => {
    es = new EventSource('/api/events?id=' + id)
    es.onopen = () => { retry = 500; handlers.status?.(true) }
    es.onmessage = e => { const m = JSON.parse(e.data); handlers[m.type]?.(m) }
    es.onerror = () => { handlers.status?.(false); es.close(); setTimeout(open, retry = Math.min(8000, retry * 2)) }
  }
  open()
  const post = (path, payload) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client': id }, body: typeof payload === 'string' ? payload : JSON.stringify(payload) }).catch(() => { })
  return {
    op: op => post('/api/op', op),
    room: patch => post('/api/room', patch),
    face: f => post('/api/face', f),
    folder: path => post('/api/folder', path),
    close: () => es?.close(),
  }
}
