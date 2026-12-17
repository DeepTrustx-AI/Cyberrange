import { useEffect, useRef, useState } from 'react'
import { Alert } from './Primitives'
import { errorText, RagLabError, type Client, type Seat } from './contract'
import type { Files } from './useFiles'
import { message, verified, type Copy, type Criterion, type Link, type Recipient } from './reviewContract'
import './review.css'

type ReviewState = { exercise_id: string; workspace_revision: string; credit: false; rubric: Criterion[]; latest: Copy | null }
type Preview = {
  recipient: Recipient; section: string; links: Link[]; exercise_id: string; expires_at: number
  preview_token: string; runs: string[]; packet_sha256: string; credit: false; workspace_revision: string
}
export function ReviewText({ section, links }: { section: string; links: Link[] }) {
  return <>
    <pre className="rg-review-copy rg-scroll" tabIndex={0} aria-label="Saved text">{section}</pre>
    {links.length > 0 && <>
      <p>Saved run references, not proof of execution:</p>
      {links.map(link => <p key={link.name}><strong>{link.name}</strong> · {link.questions} questions,
        {' '}{link.below_one} below 1, {link.unavailable} unavailable.
        {link.references.length > 0 && ' Linked: ' + link.references.join(', ') + '.'}</p>)}
    </>}
  </>
}
export function GradePanel({ id, client, seat, files, blocked }: {
  id: string; client: Client; seat: Seat; files: Files; blocked: boolean
}) {
  const [data, setData] = useState<ReviewState>()
  const [preview, setPreview] = useState<Preview>()
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const task = useRef<AbortController | null>(null)
  const nonce = useRef('')
  const path = '/review/' + id
  const revision = files.index?.workspace_revision
  const final = id === '8.3'
  const single = id === '2.1'
  const runs = input.trim().split(/\s+/).filter(Boolean)
  const valid = (final || (single ? runs.length === 1 : runs.length >= 2 && runs.length <= 12)) &&
    new Set(runs).size === runs.length && runs.every(x => /^[A-Za-z0-9][A-Za-z0-9_.=-]{0,95}$/.test(x))
  const entry = data?.latest
  const saved = !blocked && !files.dirty.length && revision && seat.status === 'running'
  useEffect(() => () => task.current?.abort(), [])
  useEffect(() => { if (!saved) setPreview(undefined) }, [saved])
  async function action(kind: 'load' | 'preview' | 'submit') {
    if (!saved || task.current) return
    const c = new AbortController()
    task.current = c
    setBusy(true)
    setError('')
    try {
      if (kind === 'load') {
        const result = await client.request<ReviewState>(path, { signal: c.signal })
        if (c.signal.aborted) return
        if (result.exercise_id !== id || result.workspace_revision !== revision || result.credit !== false ||
            !Array.isArray(result.rubric) || !result.rubric.length || (result.latest !== null && !verified(result.latest, id)))
          throw new RagLabError(409, 'Refresh to see this review.')
        setData(result)
        setPreview(undefined)
      } else if (kind === 'preview') {
        const result = await client.request<Preview>(path + '/preview', { method: 'POST', signal: c.signal,
          body: { workspace_revision: revision, runs } })
        if (c.signal.aborted) return
        if (result.exercise_id !== id || result.workspace_revision !== revision || result.credit !== false ||
            !['private', 'qa', 'staff'].includes(result.recipient) || JSON.stringify(result.runs) !== JSON.stringify(runs) ||
            !Array.isArray(result.links) || typeof result.section !== 'string' || !/^[0-9a-f]{64}$/.test(result.preview_token))
          throw new RagLabError(409, 'Could not verify this preview.')
        nonce.current = crypto.randomUUID()
        setPreview(result)
      } else if (preview && data) {
        const result = await client.request<Copy>(path, { method: 'POST', signal: c.signal, nonce: nonce.current,
          body: { workspace_revision: revision, runs, preview_token: preview.preview_token, expires_at: preview.expires_at } })
        if (c.signal.aborted) return
        if (!verified(result, id) || result.packet_sha256 !== preview.packet_sha256 || result.recipient !== preview.recipient)
          throw new RagLabError(409, 'Refresh to verify which draft was saved.')
        setData({ ...data, latest: result })
        setPreview(undefined)
      }
    } catch (e) {
      if (c.signal.aborted) return
      setError(errorText(e))
      if (e instanceof RagLabError && e.status === 409) {
        setPreview(undefined)
        void files.list()
      }
    } finally {
      if (!c.signal.aborted) {
        setBusy(false)
        task.current = null
      }
    }
  }
  return <section className="rg-review" aria-label="Practice feedback">
    <div className="rg-between rg-wrap">
      <strong>Practice feedback</strong>
      <button type="button" className="rg-button" disabled={!saved || busy} onClick={() => void action('load')}>
        {busy ? 'Checking…' : data ? 'Refresh feedback' : 'Open review'}
      </button>
    </div>
    <p className="rg-caption">This is separate from your grade. {final ? 'Preview your saved report' : 'Preview just this notebook section'} before saving a copy.</p>
    {!saved && <p role="status">Save your edits and finish any pending check first.</p>}
    {error && <Alert>{error}</Alert>}
    {data && <>
      {entry && <div className="rg-review-status" role="status">
        <strong>Version {entry.version} · {entry.current && saved ? 'Current files' : 'Earlier snapshot'}</strong>
        <p>{message[entry.status]}</p>
        {entry.feedback && <>
          <p><strong>{entry.feedback.outcome === 'revise' ? 'Revise' : 'Noted'}:</strong> {entry.feedback.note}</p>
          <p>Practice rubric: {entry.feedback.raw}/{entry.feedback.max}.</p>
        </>}
      </div>}
      <details>
        <summary>What the reviewer looks for</summary>
        <ul className="rg-list">{data.rubric.map(row => <li key={row.key}>{row.prompt}
          {row.weight === 2 && ' Counts twice.'}
          {entry?.feedback && <strong> {entry.feedback.levels[row.key]}/{row.max}</strong>}</li>)}</ul>
      </details>
      {!final && <label>{single ? 'Baseline run for Module 2' : 'Module 6 runs, one per line'}
        <textarea maxLength={1176} rows={single ? 1 : 3} value={input} disabled={busy} spellCheck={false}
          onChange={e => { setInput(e.target.value); setPreview(undefined); setError('') }} />
      </label>}
      {!final && <p className="rg-caption">{single ? 'Discuss three question IDs from one saved run.' : 'Name 2 to 12 saved runs with matching questions.'}</p>}
      {!preview ? <button type="button" className="rg-button" disabled={busy || !saved || !valid}
          onClick={() => void action('preview')}>Preview saved text</button> : saved && <>
        <ReviewText section={preview.section} links={preview.links} />
        <p>{preview.recipient === 'private' ? 'No reviewer is assigned. Only you can see this practice copy here.' :
          preview.recipient === 'qa' ? 'Synthetic rehearsal only. The test reviewer can read this copy.' :
          'Your assigned instructor will see this text and the listed run references. Remove anything private first.'}</p>
        <div className="rg-row rg-wrap">
          <button type="button" className="rg-button rg-primary" disabled={busy} onClick={() => void action('submit')}>
            {preview.recipient === 'private' ? 'Save private copy' : preview.recipient === 'qa' ? 'Queue rehearsal' : 'Request feedback'}
          </button>
          <button type="button" className="rg-button" disabled={busy} onClick={() => setPreview(undefined)}>Cancel</button>
        </div>
      </>}
    </>}
  </section>
}
