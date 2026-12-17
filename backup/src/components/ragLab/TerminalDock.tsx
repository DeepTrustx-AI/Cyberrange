import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { Maximize2, Minimize2, RefreshCw, Terminal as ShellIcon } from 'lucide-react'
import { errorText, type Client } from './contract'
import { Tabs } from './Primitives'

function TerminalSession({ client, slot, active }: {
  client: Client; slot: 'a' | 'b'; active: boolean
}) {
  const element = useRef<HTMLDivElement>(null)
  const term = useRef<Terminal | null>(null)
  const [round, setRound] = useState(0)
  const [status, setStatus] = useState<'waiting' | 'connecting' | 'ready' | 'closed'>('waiting')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (active && status === 'ready') term.current?.focus()
  }, [active, status])

  useEffect(() => {
    if (!round || !element.current) return
    const container = element.current
    const controller = new AbortController()
    const { signal } = controller
    let socket: WebSocket | null = null
    let timedOut = false
    let received = false
    let closing = false
    let queued = 0
    let resizeFrame = 0
    const terminal = new Terminal({
      cursorBlink: false,
      fontFamily: '"JetBrains Mono Variable", ui-monospace, monospace',
      fontSize: 13, lineHeight: 1.24, scrollback: 1500,
      allowProposedApi: false, disableStdin: true, linkHandler: { activate: () => undefined },
      theme: {
        background: '#11100F', foreground: '#EEEAE2', cursor: '#F8CAA7',
        selectionBackground: '#57483F', green: '#9CE2CA', yellow: '#FFE298',
        red: '#FFAA97', blue: '#A4CAFC', cyan: '#88DAD5',
      },
    })
    const fit = new FitAddon()
    term.current = terminal
    terminal.loadAddon(fit)
    terminal.open(container)
    const fitVisible = () => {
      if (signal.aborted || container.clientWidth < 60 || container.clientHeight < 36) return
      fit.fit()
    }
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(resizeFrame)
      resizeFrame = requestAnimationFrame(fitVisible)
    })
    observer.observe(container)

    function disconnected(reason: string) {
      if (signal.aborted || closing) return
      closing = true
      terminal.options.disableStdin = true
      setStatus('closed')
      setMessage(reason)
      socket?.close()
    }
    const send = (data: string) => {
      if (!socket || socket.readyState !== WebSocket.OPEN) return
      if (socket.bufferedAmount > 262144 || new TextEncoder().encode(data).length > 64000) {
        disconnected('Terminal input exceeded the session limit. Use the editor for large files.')
        return
      }
      socket.send(data)
    }
    const sendSize = () => send(JSON.stringify({ type: 'resize', cols: terminal.cols, rows: terminal.rows }))
    terminal.onData(send)
    terminal.onResize(sendSize)
    const timeout = window.setTimeout(() => {
      if (!received) {
        timedOut = true
        disconnected('The terminal did not connect. Try again.')
      }
    }, 15000)

    async function connect() {
      setStatus('connecting')
      setMessage('')
      try {
        const { url, protocols } = await client.terminalUrl(slot, signal)
        if (signal.aborted || timedOut) return
        socket = new WebSocket(url, protocols)
        socket.binaryType = 'arraybuffer'
        socket.onopen = () => {
          if (signal.aborted || closing) return
          fitVisible()
          sendSize()
        }
        socket.onmessage = event => {
          if (signal.aborted || closing) return
          const value = typeof event.data === 'string' ? event.data : new Uint8Array(event.data)
          const size = typeof value === 'string' ? new TextEncoder().encode(value).length : value.byteLength
          if (size > 65536 || queued + size > 524288) {
            disconnected('Output was arriving too quickly. Reconnect and review your saved files.')
            return
          }
          queued += size
          terminal.write(value, () => {
            queued -= size
            if (!size || received || closing || signal.aborted) return
            received = true
            window.clearTimeout(timeout)
            terminal.options.disableStdin = false
            setStatus('ready')
          })
        }
        socket.onerror = () => disconnected('The connection was interrupted.')
        socket.onclose = () => disconnected('Terminal disconnected. Check your running commands after reconnecting.')
      } catch (error) { disconnected(errorText(error)) }
    }
    void connect()
    return () => {
      controller.abort()
      window.clearTimeout(timeout)
      cancelAnimationFrame(resizeFrame)
      observer.disconnect()
      socket?.close()
      terminal.dispose()
      term.current = null
    }
  }, [client, slot, round])

  const slotName = 'Terminal ' + slot.toUpperCase()
  return <div hidden={!active} className="rg-session" aria-label={slotName}>
    <div ref={element} className="rg-xterm" />
    {status !== 'ready' && <div className={'rg-terminal-prompt ' + (status === 'closed' ? 'rg-lost' : '')}>
      <span role="status">{status === 'connecting' ? 'Connecting…' : message || (slot === 'a'
        ? 'Open a shell in your lab seat.'
        : 'Run a second command without stopping Terminal A.')}</span>
      {status !== 'connecting' && <button onClick={() => setRound(n => n + 1)} className="rg-button">
        {!round ? <ShellIcon size={15} /> : <RefreshCw size={15} />}{!round ? 'Connect ' + slotName : 'Reconnect'}
      </button>}
    </div>}
  </div>
}

export default function TerminalDock({ client, expanded, expand }: { client: Client; expanded: boolean; expand: () => void }) {
  const [tab, setTab] = useState<'Terminal A' | 'Terminal B'>('Terminal A')
  return <>
    <div className="rg-pane-head">
      <Tabs options={['Terminal A', 'Terminal B']} active={tab} select={setTab} label="Terminal session" />
      <button className="rg-icon" aria-label={expanded ? 'Restore split view' : 'Expand terminal'} onClick={expand}>
        {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
      </button>
    </div>
    <TerminalSession client={client} slot="a" active={tab === 'Terminal A'} />
    <TerminalSession client={client} slot="b" active={tab === 'Terminal B'} />
  </>
}
