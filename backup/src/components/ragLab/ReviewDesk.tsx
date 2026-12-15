import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context'
import { errorText, makeClient, validId, RagLabError, type Client } from './contract'
import { Alert } from './Primitives'
import { ReviewText } from './GradePanel'
import { verified, type Copy, type Criterion, type Link } from './reviewContract'
import './ragLab.css'
import './review.css'

type Page = { items: Copy[]; next: string | null; recipient: 'staff' | 'qa'; credit: false }
type Detail = Copy & { section: string; links: Link[]; rubric: Criterion[]; superseded: boolean }
const base = '/instructor/reviews'
const mismatch = () => new RagLabError(409, 'The review queue changed. Refresh and try again.')

export function ReviewDesk() {
  const { apiFetch, user } = useAuth()
  const [params] = useSearchParams()
  const requested = params.getAll('assignment_id')
  let assignment: number | undefined
  try { if (requested.length === 1) assignment = validId(requested[0]) } catch { assignment = undefined }
  const client = useMemo(() => makeClient(apiFetch, assignment), [apiFetch, assignment])
  if (!assignment) return <main className="rg-root"><p role="alert">Open the review queue for a specific assignment.</p></main>
  return <ReviewQueue key={String(user?.id) + ':' + assignment} client={client} />
}

export function ReviewQueue({ client }: { client: Client }) {
  const [page, setPage] = useState<Page>()
  const [copy, setCopy] = useState<Detail>()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [levels, setLevels] = useState<Record<string, number>>({})
  const [note, setNote] = useState('')
  const [outcome, setOutcome] = useState('')
  const [confirm, setConfirm] = useState(false)
  const nonce = useRef('')
  const task = useRef<AbortController | null>(null)
  const complete = !!copy && copy.rubric.every(row => Object.hasOwn(levels, row.key)) &&
    !!outcome && note.trim().length >= 12 && confirm
  const work = useCallback(async (action: (signal: AbortSignal) => Promise<void>) => {
    if (task.current) return
    const c = new AbortController()
    task.current = c
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action(c.signal)
    } catch (e) {
      if (!c.signal.aborted) {
        setError(errorText(e))
        if (e instanceof RagLabError && [401, 403, 404].includes(e.status)) {
          setPage(undefined)
          setCopy(undefined)
        }
      }
    } finally {
      if (task.current === c) {
        task.current = null
        setBusy(false)
      }
    }
  }, [])
  const load = useCallback(async (signal: AbortSignal, after?: string | null) => {
    const result = await client.request<Page>(base + (after ? '?after=' + after : ''), { signal })
    if (signal.aborted) return
    if (result.credit !== false || !['qa', 'staff'].includes(result.recipient) ||
        !Array.isArray(result.items) || !result.items.every(x => verified(x, x.exercise_id) && x.status === 'awaiting_feedback') ||
        (result.next !== null && !/^[0-9a-f]{32}$/.test(result.next))) throw mismatch()
    setPage(result)
  }, [client])
  useEffect(() => {
    void work(signal => load(signal))
    return () => { task.current?.abort(); task.current = null }
  }, [load, work])
  function inspect(item: Copy) {
    void work(async signal => {
      const record = await client.request<Detail>(base + '/' + item.packet_id, { signal })
      if (signal.aborted) return
      if (!verified(record, item.exercise_id) || record.packet_id !== item.packet_id || record.packet_sha256 !== item.packet_sha256 ||
          record.superseded !== false || record.feedback !== null || record.recipient !== page?.recipient ||
          !Array.isArray(record.rubric) || !record.rubric.length || !Array.isArray(record.links) ||
          typeof record.section !== 'string') throw mismatch()
      setLevels({})
      setNote('')
      setOutcome('')
      setConfirm(false)
      setCopy(record)
      nonce.current = crypto.randomUUID()
    })
  }
  function save() {
    if (!copy || !complete) return
    void work(async signal => {
      const result = await client.request<Copy>(base + '/' + copy.packet_id, {
        method: 'POST', signal, nonce: nonce.current,
        body: { packet_sha256: copy.packet_sha256, levels, outcome, note: note.trim(), attested: confirm },
      })
      if (signal.aborted) return
      if (!verified(result, copy.exercise_id) || result.packet_id !== copy.packet_id ||
          result.packet_sha256 !== copy.packet_sha256 || !result.feedback || result.feedback.outcome !== outcome) throw mismatch()
      setMessage((result.status === 'qa_feedback' ? 'Rehearsal saved. ' : 'Feedback saved. ') +
        'Practice rubric: ' + result.feedback.raw + '/' + result.feedback.max + '. No grade was issued.')
      setCopy(undefined)
      setPage(undefined)
      await load(signal)
    })
  }
  return <main className="rg-root rg-review-desk">
    <div className="rg-scroll">
      <article>
        <header className="rg-between rg-wrap">
          <div><p className="rg-caption">PostgresExpert · Assignment {client.assignment}</p><h1>Practice reviews</h1></div>
          {copy ? <button className="rg-button" disabled={busy} onClick={() => {
            if ((note || Object.keys(levels).length) && !window.confirm('Discard unsaved feedback?')) return
            setCopy(undefined)
            void work(signal => load(signal))
          }}>Back to queue</button> :
            <button className="rg-button" disabled={busy} onClick={() => void work(signal => load(signal))}>Refresh queue</button>}
        </header>
        <p>Only the saved copy is shown. A run reference does not prove execution. Feedback here does not change the score.</p>
        {page?.recipient === 'qa' && <p className="rg-review-status">Synthetic rehearsal. No human sign-off.</p>}
        {message && <p role="status" className="rg-review-status">{message}</p>}
        {error && <Alert>{error}</Alert>}
        {busy && <p role="status">Checking the saved record…</p>}
        {page && !copy && <>
          {!page.items.length && !page.next && <p>No practice copies are waiting for feedback.</p>}
          {page.items.map(item => <section className="rg-review rg-between rg-wrap" key={item.packet_id}>
            <div>
              <strong>Worksheet {item.exercise_id} · Version {item.version}</strong>
              <p className="rg-caption">{item.profile === 'corpus' ? 'Curated' : 'Sample'} · {new Date(item.submitted_at * 1000).toLocaleString()} · {item.packet_id.slice(0, 8)}</p>
            </div>
            <button className="rg-button" disabled={busy} onClick={() => inspect(item)}>Review copy</button>
          </section>)}
          {page.next && <button className="rg-button" disabled={busy} onClick={() => void work(signal => load(signal, page.next))}>Next page</button>}
        </>}
        {copy && <form className="rg-review" onSubmit={e => { e.preventDefault(); save() }}>
          <h2>Worksheet {copy.exercise_id} · Version {copy.version}</h2>
          <ReviewText section={copy.section} links={copy.links} />
          <h3>Practice rubric</h3>
          <p>{copy.exercise_id === '8.3' ?
            '0–2: unsupported · 3–4: partial · 5–6: specific and supported. Evidence counts twice, for 36 raw points.' :
            '0: missing · 1: partially supported · 2: supported by a specific example.'}</p>
          {copy.rubric.map(row => <label className="rg-review-row" key={row.key}>
            <span>{row.prompt} {row.weight === 2 && <strong>×2</strong>}</span>
            <select required aria-label={row.key} disabled={busy} value={levels[row.key] ?? ''} onChange={e => {
              const next = { ...levels }
              if (e.target.value === '') delete next[row.key]
              else next[row.key] = Number(e.target.value)
              setLevels(next)
              setConfirm(false)
            }}>
              <option value="">Select</option>
              {Array.from({ length: row.max + 1 }, (_, i) => <option key={i} value={i}>{i} / {row.max}</option>)}
            </select>
          </label>)}
          <label>Feedback for the learner
            <textarea required minLength={12} maxLength={1200} rows={4} value={note} disabled={busy}
              onChange={e => { setNote(e.target.value); setConfirm(false) }} />
          </label>
          <label className="rg-review-row">Next step
            <select required value={outcome} disabled={busy} onChange={e => { setOutcome(e.target.value); setConfirm(false) }}>
              <option value="">Choose</option><option value="revise">Request revision</option><option value="acknowledge">Acknowledge</option>
            </select>
          </label>
          <label className="rg-review-confirm">
            <input required type="checkbox" checked={confirm} disabled={busy} onChange={e => setConfirm(e.target.checked)} />
            {page?.recipient === 'qa' ? 'Record this as a synthetic rehearsal only.' :
              'I reviewed this exact copy. I understand that feedback on this version cannot be edited.'}
          </label>
          <button type="submit" className="rg-button rg-primary" disabled={busy || !complete}>Save feedback</button>
        </form>}
      </article>
    </div>
  </main>
}
