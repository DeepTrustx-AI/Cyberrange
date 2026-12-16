import type { CheckResult, SeatClient, SeatStatus } from '../../src/components/k8sWorkshop/client'

// The browser side of seatBridge.ts.
const call = async (path: string, init: RequestInit = {}) => {
  const res = await fetch(`/__seat${path}`, { ...init, headers: { 'X-Seat': '1', ...init.headers } })
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(error ?? 'The lab did not answer.')
  }
  return res
}
const post = (path: string, value: unknown = {}) => call(path, { method: 'POST', body: JSON.stringify(value) })

export const localSeat: SeatClient = {
  status: async () => (await call('/status')).json() as Promise<SeatStatus>,
  start: async () => { await post('/start') },
  stop: async () => { await post('/stop') },
  check: async (module) => (await post('/check', { module })).json() as Promise<CheckResult>,
  readFile: async (path) => ((await (await call(`/file?path=${encodeURIComponent(path)}`)).json()) as { text: string }).text,
  writeFile: async (path, text) => { await call(`/file?path=${encodeURIComponent(path)}`, { method: 'PUT', body: text }) },
  openTerminal: (size, events) => {
    const abort = new AbortController()
    let id = ''
    let closed = false
    let waiting = ''
    let sending = false
    const close = () => {
      if (closed) return
      closed = true
      events.onClose()
    }
    // One request at a time, so keys arrive in the order they were typed.
    const flush = async () => {
      if (sending || !id || !waiting || closed) return
      sending = true
      const text = waiting
      waiting = ''
      try { await call(`/terminal/${id}/input`, { method: 'POST', body: text }) } catch { /* the stream reports the close */ }
      sending = false
      void flush()
    }
    void (async () => {
      try {
        const res = await call('/terminal', { method: 'POST', body: JSON.stringify(size), signal: abort.signal })
        id = res.headers.get('X-Terminal') ?? ''
        events.onOpen()
        void flush()
        const reader = res.body!.getReader()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          events.onData(value)
        }
      } catch { /* closed below */ }
      close()
    })()
    return {
      send: (data) => { waiting += data; void flush() },
      resize: (cols, rows) => { if (id && !closed) void post(`/terminal/${id}/size`, { cols, rows }).catch(() => undefined) },
      close: () => { closed = true; abort.abort() },
    }
  },
}
