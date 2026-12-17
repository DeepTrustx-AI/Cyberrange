import { useEffect, useRef, useState } from 'react'
import { errorText, RagLabError, type Client, type Seat } from './contract'
import { Alert } from './Primitives'
import type { Files } from './useFiles'
import { offersPracticeLab } from './practiceAvailability'
import './practiceLab.css'

type Props = { id: string; client: Client; seat: Seat; files: Files; blocked: boolean }
type Option = { setting: string; label: string; preview: string | null }
type Result = { summary: string; columns: string[]; rows: string[][]; notes: string[]; held?: string; searches?: number }
type Scope = {
  exercise_id: string; workspace_revision: string; profile: string; generation: string
  profile_epoch: number; official_credit: false
}
type Trial = Scope & { id: string; setting: string; result: Result; proof_verified: true }
type Page = Scope & {
  title: string; goal: string; basis: string; provider_calls: 0; source_digest: string
  options: Option[]; trials: Trial[]
}

function validate(page: Page, id: string, seat: Seat, revision: string) {
  function scoped(item: Scope) {
    return item?.exercise_id === id && item.workspace_revision === revision && item.official_credit === false &&
      item.generation === seat.generation && item.profile === seat.retrieval_profile && item.profile_epoch === seat.profile_epoch
  }
  function texts(items: string[], cap: number) {
    return Array.isArray(items) && items.length <= cap && items.every(value => typeof value === 'string' && value.length <= 1800)
  }
  if (!scoped(page) || page.provider_calls !== 0 || !/^[a-f0-9]{64}$/.test(page.source_digest) ||
    !texts([page.title, page.goal, page.basis], 3) || !Array.isArray(page.options) || !page.options.length ||
    page.options.length > 8 || page.options.some(o => !/^[a-z][a-z0-9]{0,23}$/.test(o.setting) ||
      !texts([o.label], 1) || (o.preview !== null && !texts([o.preview], 1))) ||
    !Array.isArray(page.trials) || page.trials.length > page.options.length) {
    throw new RagLabError(409, 'Refresh the saved workspace to open this experiment.')
  }
  const settings = new Set(page.options.map(item => item.setting))
  if (settings.size !== page.options.length) throw new RagLabError(502, 'Duplicate experiment settings.')
  for (const trial of page.trials) {
    const data = trial.result
    if (!scoped(trial) || trial.proof_verified !== true || !/^[a-f0-9]{32}$/.test(trial.id) ||
      !settings.delete(trial.setting) || !data || !texts([data.summary], 1) || !texts(data.notes, 20) ||
      !texts(data.columns, 10) || !Array.isArray(data.rows) || data.rows.length > 44 ||
      data.rows.some(row => !texts(row, data.columns.length) || row.length !== data.columns.length) ||
      (data.held ? (data.rows.length !== 0 || data.searches !== 0) : !data.rows.length)) {
      throw new RagLabError(409, 'The experiment did not return a current, complete result.')
    }
  }
  return page
}

function Readout({ result, name }: { result: Result; name: string }) {
  return <div className="rg-guided-results">
    <p role="status"><strong>{result.summary}</strong></p>
    {result.rows.length > 0 && <div role="region" aria-label={name + ' observations'} tabIndex={0} className="rg-table">
      <table>
        <thead><tr>{result.columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{result.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => j === 0
          ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>}
    <details className="rg-block">
      <summary>{result.held ? 'Why there is no score' : 'Method and evidence'}</summary>
      {result.notes.map((note, i) => <p key={i}>{note}</p>)}
    </details>
  </div>
}

function GuidedPanel({ id, client, seat, files, blocked }: Props) {
  const [page, setPage] = useState<Page>()
  const [setting, choose] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const keys = useRef(new Map<string, string>())
  const pending = useRef<AbortController | null>(null)
  const revision = files.index?.workspace_revision
  const option = page?.options.find(row => row.setting === setting)
  const trial = page?.trials.find(row => row.setting === setting)
  const url = '/guided/' + id
  const disabled = blocked || !revision || busy
  useEffect(() => () => pending.current?.abort(), [])

  async function load(run = false) {
    if (!revision || disabled || pending.current || (run && (!option || trial))) return
    const controller = new AbortController()
    pending.current = controller
    const signal = controller.signal
    setBusy(true)
    setError('')
    try {
      let data: Page
      if (run && page && option) {
        const nonce = keys.current.get(setting) ?? crypto.randomUUID()
        keys.current.set(setting, nonce)
        const result = await client.request<Trial>(url, {
          method: 'POST', nonce, signal, body: { workspace_revision: revision, setting },
        })
        if (result?.setting !== setting) throw new RagLabError(409, 'This result belongs to another setting.')
        data = { ...page, trials: [...page.trials, result] }
      } else {
        data = await client.request<Page>(url, { signal })
      }
      if (signal.aborted) return
      setPage(validate(data, id, seat, revision))
      if (!data.options.some(item => item.setting === setting)) choose(data.options[0].setting)
    } catch (e) {
      if (signal.aborted) return
      setPage(undefined)
      setError(errorText(e))
      if (e instanceof RagLabError && e.status === 409) void files.list()
    } finally {
      if (!signal.aborted) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  return <section aria-label="Guided experiment" className="rg-guided">
    <h3>{page?.title ?? 'Guided experiment'}</h3>
    <p>Runs offline with the passage selector. It makes no model calls and adds no points.</p>
    {blocked && <p role="status">Finish the current action and save your edits to continue.</p>}
    {error && <Alert label="Refresh experiment" retry={disabled ? undefined : () => void load()}>{error}</Alert>}
    {!page && !error && <button className="rg-button" disabled={disabled} onClick={() => void load()}>
      {busy ? 'Opening…' : 'View experiment'}
    </button>}
    {page && option && <>
      <p>{page.goal}</p>
      <label className="rg-guided-option">Comparison
        <select value={setting} disabled={disabled} onChange={e => choose(e.target.value)}>
          {page.options.map(o => <option value={o.setting} key={o.setting}>{o.label}</option>)}
        </select>
      </label>
      {option.preview && <div className="rg-guided-preview">
        <strong>{id === '4.3' ? 'Hypothetical search key, not a source' : 'Search phrases'}</strong>
        <p>{option.preview}</p>
      </div>}
      <p>{page.basis}</p>
      {!trial && <button className="rg-button rg-primary" disabled={disabled} onClick={() => void load(true)}>
        {busy ? 'Measuring…' : 'Run comparison'}
      </button>}
      {trial && !blocked && <Readout key={trial.id} name={option.label} result={trial.result} />}
      <p className="rg-guided-count">{page.trials.length} of {page.options.length} settings recorded for this saved version.
        {' '}Change the selection to compare. Edits or a new seat start a new record.</p>
    </>}
  </section>
}

export function PracticeLab(props: Props) {
  if (!offersPracticeLab(props.id, props.seat)) return null
  const { id, seat, files } = props
  const scope = [id, seat.assignment_id, seat.generation, seat.retrieval_profile,
    seat.profile_epoch, files.index?.workspace_revision].join(':')
  return <GuidedPanel {...props} key={scope} />
}
