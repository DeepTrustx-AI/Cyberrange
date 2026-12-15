import { Children, Fragment, memo, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, X } from 'lucide-react'

export function Dialog({ title, close, children, variant = '' }: {
  title: string; close: () => void; children: ReactNode; variant?: string
}) {
  const element = useRef<HTMLDialogElement>(null)
  const label = useId()
  useEffect(() => {
    const dialog = element.current!
    const previous = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog ref={element} className={'rg-dialog ' + variant} aria-labelledby={label}
      onCancel={event => { event.preventDefault(); close() }}>
      <div className="rg-dialog-head">
        <h2 id={label}>{title}</h2>
        <button className="rg-icon" aria-label="Close" onClick={close}><X size={17} /></button>
      </div>
      {children}
    </dialog>
  )
}

export function Tabs<T extends string>({ options, active, select, label }: {
  options: readonly T[]; active: T; select: (item: T) => void; label: string
}) {
  return <div className="rg-tabs" role="group" aria-label={label}>
    {options.map((tab, index) => <button key={tab} aria-pressed={active === tab}
      onKeyDown={e => {
        const key = e.key
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
        e.preventDefault()
        const next = key === 'Home' ? 0 : key === 'End' ? options.length - 1
          : (index + options.length + (key === 'ArrowLeft' ? -1 : 1)) % options.length
        const node = e.currentTarget.parentElement?.children[next]
        if (node instanceof HTMLButtonElement) node.focus()
      }}
      onClick={() => select(tab)}>{tab}</button>)}
  </div>
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'error'>('idle')
  useEffect(() => {
    if (state === 'idle') return
    const timer = window.setTimeout(() => setState('idle'), 2200)
    return () => window.clearTimeout(timer)
  }, [state])
  return <button className="rg-copy" onClick={async () => {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch { setState('error') }
  }}>{state === 'copied' ? <Check size={14} /> : <Copy size={14} />}
    <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'error' ? 'Select the text to copy' : label}</span>
  </button>
}

export function Inline({ text }: { text: string }) {
  const tokens = text.split(/(`[^`]+`|\*\*[^*\n]+\*\*|\[[^\]]{1,200}\]\([^)\s]{1,600}\))/g)
  return <>{tokens.map((piece, i) => {
    if (piece.startsWith('`') && piece.endsWith('`')) return <code key={i}>{piece.slice(1, -1)}</code>
    if (piece.startsWith('**') && piece.endsWith('**')) return <strong key={i}>{piece.slice(2, -2)}</strong>
    const match = piece.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (match && /^https:\/\/www\.postgresql\.org\/docs\/18\/[a-zA-Z0-9_./#-]+$/.test(match[2])) {
      return <a key={i} href={match[2]} target="_blank" rel="noopener noreferrer">{match[1]}</a>
    }
    return <Fragment key={i}>{match ? match[1] : piece}</Fragment>
  })}</>
}

function tableCells(line: string) {
  return line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim())
}
export const GuideText = memo(function GuideText({ source }: { source: string }) {
  const lines = source.replace(/\r/g, '').split('\n')
  const body: ReactNode[] = []
  let index = 0
  while (index < lines.length) {
    const key = index
    const line = lines[index++].trim()
    if (!line || line === '---') continue
    if (line.startsWith('```')) {
      const code: string[] = []
      while (index < lines.length && !lines[index].trim().startsWith('```')) code.push(lines[index++])
      index++
      const text = code.join('\n')
      body.push(<div className="rg-code-sample" key={key}>
        <div><span>{line.slice(3) || 'Example'}</span><CopyButton text={text} /></div>
        <pre><code>{text}</code></pre></div>)
    } else if (line.startsWith('|') && lines[index]?.trim().startsWith('|')) {
      const columns = tableCells(line)
      const rows: string[][] = []
      while (index < lines.length && lines[index].trim().startsWith('|')) {
        const cells = tableCells(lines[index++])
        if (cells.every(value => /^:?-{2,}:?$/.test(value))) continue
        rows.push(cells)
      }
      body.push(<div key={key} className="rg-table" tabIndex={0}><table>
        <thead><tr>{columns.map((cell, n) => <th key={n}><Inline text={cell} /></th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, n) => <td key={n}><Inline text={cell} /></td>)}</tr>)}</tbody>
      </table></div>)
    } else if (/^#{1,6}\s/.test(line)) {
      body.push(<h3 key={key}><Inline text={line.replace(/^#+\s+/, '')} /></h3>)
    } else if (/^[-*>]\s/.test(line)) {
      body.push(<p className="rg-bullet" key={key}><Inline text={line.slice(2).replace(/^\[[ x]\]\s+/, '')} /></p>)
    } else {
      body.push(<p key={key}><Inline text={line} /></p>)
    }
  }
  return <div className="rg-guide">{Children.toArray(body)}</div>
})

export function Alert({ children, retry, label = 'Retry' }: { children: ReactNode; retry?: () => void; label?: string }) {
  return <div className="rg-alert" role="alert">
    <span>{children}</span>
    {retry && <button onClick={retry}>{label}</button>}
  </div>
}
