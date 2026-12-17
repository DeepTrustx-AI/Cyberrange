import { useEffect, useRef, useState } from 'react'
import { errorText, RagLabError, type Client, type Seat } from './contract'
import type { Files } from './useFiles'
import { Alert } from './Primitives'

type Readiness = {
  exercise_id: string; workspace_revision: string; profile: string; provider: string
  section_found: boolean; review: string; credit: boolean; submitted: boolean
  links: 'linked' | 'draft'; linked: string[]; required: number
  runs: { name: string; questions: number; below_one: number; unavailable: number }[]
  selected?: { below_one: number; perfect: number; unavailable: number }
  hint?: string
}

export function NotebookLinks({ id, client, seat, files, blocked }: {
  id: string; client: Client; seat: Seat; files: Files; blocked: boolean
}) {
  const [input, setInput] = useState('')
  const [result, setResult] = useState<Readiness>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  const single = id === '2.1'
  const revision = files.index?.workspace_revision
  const names = input.split(/\s+/).filter(Boolean)
  const valid = (single ? names.length === 1 : names.length >= 2 && names.length <= 12) &&
    new Set(names).size === names.length && names.every(name => /^[A-Za-z0-9][A-Za-z0-9_.=-]{0,95}$/.test(name))
  const profile = seat.retrieval_profile === 'corpus' ? 'curated' : 'sample'
  useEffect(() => () => active.current?.abort(), [])
  function edit(value: string) {
    setInput(value)
    setResult(undefined)
    setError('')
  }
  async function check() {
    if (!valid || !revision || active.current || blocked) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setResult(undefined)
    const read = (sent: string) => client.request<Readiness>('/notebook/readiness', {
      method: 'POST', signal: controller.signal,
      body: { exercise_id: id, workspace_revision: sent, runs: names },
    })
    try {
      let sent = revision
      let data: Readiness
      try {
        data = await read(sent)
      } catch (e) {
        if (!(e instanceof RagLabError && e.status === 409) || controller.signal.aborted) throw e
        const fresh = await files.list()
        if (controller.signal.aborted) return
        if (!fresh?.workspace_revision || fresh.workspace_revision === sent) throw e
        sent = fresh.workspace_revision
        data = await read(sent)
      }
      if (controller.signal.aborted) return
      if (data.exercise_id !== id || data.profile !== profile || data.provider !== 'mock' ||
        data.workspace_revision !== sent || data.review !== 'human_required' ||
        data.submitted !== false || data.credit !== false || !Array.isArray(data.runs) ||
        data.runs.length !== names.length || !data.runs.every((row, i) => row?.name === names[i]) ||
        !Array.isArray(data.linked) || !data.linked.every(value => typeof value === 'string') ||
        data.required !== (single ? 3 : names.length) || typeof data.section_found !== 'boolean' ||
        data.links !== (data.linked.length >= data.required ? 'linked' : 'draft')) {
        throw new RagLabError(409, 'The saved notebook and run links could not be confirmed.')
      }
      setResult(data)
    } catch (e) {
      if (controller.signal.aborted) return
      setError(errorText(e))
      if (e instanceof RagLabError && e.status === 409) void files.list()
    } finally {
      if (!controller.signal.aborted) {
        active.current = null
        setBusy(false)
      }
    }
  }
  return <section aria-label="Notebook links">
    <strong>Notebook links · human review required</strong>
    <p>In <code>my_report.md</code>, under <code>## Module {single ? 2 : 6}</code>, {single ?
      'refer to three distinct question IDs from your baseline run.' :
      'name at least two offline runs that use the same public questions and profile.'}</p>
    <p>Only runs made with <code>--offline</code> on the public development set (<code>evaluation/datasets/dev.jsonl</code>, the default) can be linked, made on {profile === 'curated' ? 'this Curated seat or the sample set' : 'the sample set'}{single ? '' : ', all on the same one'}. Runs made with the lab model cannot be linked.</p>
    <p>Use names from Compare. This reads saved references only. It cannot verify execution or reasoning, submit a report or award credit.</p>
    <form className="rg-note rg-source" onSubmit={event => { event.preventDefault(); void check() }}>
      {single ? <label>Baseline run name
        <input required maxLength={96} autoComplete="off" readOnly={busy} value={input} onChange={e => edit(e.target.value)} />
      </label> : <label>Run names (2–12, one per line)
        <textarea required maxLength={1176} rows={3} spellCheck={false} readOnly={busy} value={input} onChange={e => edit(e.target.value)} />
      </label>}
      {input && !valid && <span role="status">{single ? 'Use one saved run name without a path.' : 'Use 2–12 distinct saved run names without paths.'}</span>}
      <button className="rg-button" type="submit" disabled={blocked || busy || !valid || !revision}>{busy ? 'Reading links…' : 'Inspect saved links'}</button>
    </form>
    {error && <Alert>{error}</Alert>}
    {result && result.workspace_revision === revision && !files.dirty.length && <div role="status" className="rg-block">
      <strong>{result.section_found ? (result.links === 'linked' ? 'Saved references found' : 'References incomplete') : 'Saved section missing or empty'}</strong>
      <p>{result.linked.length} linked · {result.required} required{result.linked.length ? ': ' + result.linked.join(', ') : '.'}</p>
      {result.selected && <p>Linked answers: {result.selected.below_one} scored below 1, {result.selected.perfect} scored 1, {result.selected.unavailable} unavailable.</p>}
      {result.runs.map(run => <p key={run.name}><strong>{run.name}</strong> · {run.questions} questions, {run.below_one} below 1, {run.unavailable} unavailable</p>)}
      {result.hint && <p>{result.hint}</p>}
      <p>Missing scores are not zero. Nothing was submitted or graded.</p>
    </div>}
  </section>
}
