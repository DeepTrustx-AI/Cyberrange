import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, CircleCheck, RefreshCw, Search, Send } from 'lucide-react'
import { Alert, CopyButton } from './Primitives'
import { SampleExperiment } from './SampleExperiment'
import { experimentProfile } from './practice'
import { UseSource } from './SourcePractice'
import type { Sources } from './useSources'
import type { Files } from './useFiles'
import { errorText, nice, RagLabError, type Answer, type Client, type CorpusDoc, type Run, type Seat } from './contract'

type AskProps = {
  client: Client; seat: Seat; scope: string; labId: string; selected?: string
  choose: (chunk?: string) => void; inspect: (id: string) => void; review: () => void
}
const format = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? String(Number(v.toFixed(4))) : 'Not measured'
const printable = (s: unknown) => typeof s === 'string' || typeof s === 'number' ? String(s) : ''

export function Ask({ client, seat, scope, labId, selected, choose, inspect, review }: AskProps) {
  const [question, setQuestion] = useState('')
  const [retrieval, setRetrieval] = useState(false)
  const [result, setResult] = useState<Answer>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const call = useRef<AbortController | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const sampleQuestion = 'What TCP port does PostgreSQL listen on by default?'
  const offline = seat.generation_mode === 'mock' || seat.profile === 'sample'
  const corpus = seat.retrieval_profile === 'corpus' ? 'the prepared corpus' : 'a small reading set'
  const requestScope = useRef(scope)
  useEffect(() => {
    if (requestScope.current === scope) return
    requestScope.current = scope
    call.current?.abort()
    call.current = null
    if (busy || result) setError('Your seat or files changed. Ask again for current evidence.')
    setResult(undefined)
    setBusy(false)
  }, [scope, busy, result])
  useEffect(() => () => call.current?.abort(), [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!question.trim() || call.current || !seat.capabilities?.ask) return
    const controller = new AbortController()
    call.current = controller
    setBusy(true)
    setError('')
    setResult(undefined)
    choose()
    try {
      const response = await client.request<Answer>('/ask', {
        method: 'POST', timeout: 60000, signal: controller.signal,
        body: { question: question.trim(), suite: 'default', retrieve_only: retrieval },
      })
      if (controller.signal.aborted) return
      if (!Array.isArray(response.context)) throw new RagLabError(502, 'No evidence details came back. Retry the question.')
      setResult(response)
    } catch (e) {
      if (!controller.signal.aborted) setError(errorText(e))
    } finally {
      if (call.current === controller) call.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  function reveal(id: string, doc: string) {
    const index = result?.context.findIndex(chunk => id ? id === chunk.chunk_id : doc === chunk.doc_id) ?? -1
    const panel = container.current?.querySelectorAll('details')[index]
    if (panel instanceof HTMLDetailsElement) {
      panel.open = true
      panel.querySelector('summary')?.focus()
      panel.scrollIntoView({ block: 'nearest' })
    } else if (doc) inspect(doc)
  }

  return <div className="rg-scroll rg-evidence">
    <h3>Ask about PostgreSQL 18</h3>
    <p>{offline ? 'Offline practice uses ' + corpus + ' and a passage selector. This is not a model response.' : 'Inspect the sources behind each answer. Model requests use the catalog allowance.'}</p>
    {labId === '0.1' && !question && seat.capabilities?.ask && <button className="rg-action-link" onClick={() => setQuestion(sampleQuestion)}>Use the question from 0.1</button>}
    <form onSubmit={submit}>
      <div className="rg-row">
        <input aria-label="Question" value={question} placeholder="What does VACUUM do?" maxLength={1000} required disabled={busy}
          onChange={event => { setQuestion(event.target.value); choose(); setResult(undefined) }} />
        <button className="rg-button rg-primary" disabled={!question.trim() || busy || !seat.capabilities?.ask} type="submit">
          <Send size={15} />{retrieval ? 'Retrieve' : 'Ask'}
        </button>
      </div>
      <label className="rg-toggle"><input type="checkbox" checked={retrieval} disabled={busy}
        onChange={e => { setRetrieval(e.target.checked); choose(); setResult(undefined) }} /> Retrieve passages only</label>
    </form>
    {!seat.capabilities?.ask && <p className="rg-note">Question answering is unavailable on this seat. Keep working in the editor or check the seat status.</p>}
    {busy && <p role="status">{retrieval ? 'Retrieving passages…' : 'Retrieving passages and preparing the answer…'}</p>}
    {error && <Alert>{error}</Alert>}
    {result && <>
      {!retrieval && <div className="rg-answer" aria-live="polite">
        <h3>{result.abstained ? 'Not enough evidence' : 'Answer'}</h3>
        <p>{result.answer || 'No answer text returned.'}</p>
        <div className="rg-row rg-wrap">{result.citations?.map((citation, index) =>
          <button key={index} className="rg-file-chip" onClick={() => reveal(citation.chunk_id, citation.doc_id)}>
            [{citation.index}] {citation.title || citation.doc_id}
          </button>)}</div>
      </div>}
      <div ref={container} className="rg-passages">
        <h3>Retrieved passages ({result.context.length})</h3>
        {result.context.map((item, i) => <details key={item.chunk_id + ':' + i}>
          <summary><span>{i + 1}. {item.title || item.doc_id}</span><small>Score {format(item.score)}</small></summary>
          <p className="rg-caption">{item.section} · {item.chunk_id}</p>
          <p className="rg-passage">{item.text}</p>
          {!!item.flags?.length && <p>Flags: {item.flags.join(', ')}</p>}
          <div className="rg-row rg-wrap">
            <button className="rg-button" onClick={() => inspect(item.doc_id)}><BookOpen size={14} /> View document</button>
            {labId === '0.1' && item.chunk_id && <button className="rg-button" aria-pressed={selected === item.chunk_id} onClick={() => choose(item.chunk_id)}>
              {selected === item.chunk_id ? <><CircleCheck size={14} /> Selected as evidence</> : 'Use as evidence'}
            </button>}
            {labId === '0.1' && selected === item.chunk_id && <button className="rg-action-link" onClick={review}>Review in Checks <ArrowRight size={14} /></button>}
          </div>
        </details>)}
      </div>
      {!!result.queries?.length && <p>Queries: {result.queries.join(' · ')}</p>}
      {!!result.flags?.length && <p>Flags: {result.flags.join(', ')}</p>}
      <div className="rg-meta rg-wrap">{Object.entries(result.timings ?? {}).filter(([,v]) => typeof v === 'number').map(([key, value]) => <span key={key}>{nice(key)} {format(value)} s</span>)}</div>
    </>}
  </div>
}

type Page<T> = { total: number; offset: number; limit: number } & T
function useResource<T>(client: Client, path: string, visible: boolean) {
  const [state, setState] = useState<{ key: string; value?: T; issue?: string }>()
  const [revision, setRevision] = useState(0)
  const key = path + '#' + revision
  const loaded = key === state?.key
  useEffect(() => {
    if (!visible || !path || loaded) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      client.request<T>(path, { signal: controller.signal }).then(value => {
        if (!controller.signal.aborted) setState({ key, value })
      }, e => { if (!controller.signal.aborted) setState({ key, issue: errorText(e) }) })
    }, 0)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [path, client, visible, key, loaded])
  return {
    data: loaded ? state?.value : undefined, error: loaded ? state?.issue : undefined,
    loading: !!path && !loaded, retry: () => setRevision(n => n + 1),
  }
}

function Pager({ offset, limit, total, go }: { offset: number; limit: number; total: number; go: (n: number) => void }) {
  if (total <= limit) return null
  return <div className="rg-pager">
    <button className="rg-icon" aria-label="Previous results" disabled={!offset} onClick={() => go(Math.max(0, offset - limit))}><ArrowLeft size={15} /></button>
    <span>{offset + 1}–{Math.min(total, offset + limit)} of {total}</span>
    <button className="rg-icon" aria-label="More results" disabled={offset + limit >= total} onClick={() => go(offset + limit)}><ArrowRight size={15} /></button>
  </div>
}

export function Corpus({ client, active, docId, open, sources, review }: {
  client: Client; active: boolean; docId: string; open: (id: string) => void; sources: Sources; review: () => void
}) {
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState('')
  const [offset, setOffset] = useState(0)
  const list = useResource<Page<{ documents: CorpusDoc[] }>>(client, '/corpus?' + new URLSearchParams({ q: query, offset: String(offset), limit: '30' }), active && !docId)
  const [slice, setSlice] = useState({ id: '', offset: 0 })
  const position = docId === slice.id ? slice.offset : 0
  const detail = useResource<CorpusDoc>(client, docId ? '/corpus/' + encodeURIComponent(docId) + '?limit=30&offset=' + position : '', active && !!docId)
  const count = detail.data?.blocks?.length ?? 0
  const total = detail.data?.total ?? count
  const returned = detail.data?.offset ?? 0
  const move = (offset: number) => setSlice({ id: docId, offset })
  if (docId) return <div className="rg-scroll rg-evidence">
    <button className="rg-button" onClick={() => { setSlice({ id: '', offset: 0 }); open('') }}><ArrowLeft size={14} /> All documents</button>
    {detail.loading && <p role="status">Opening document…</p>}
    {detail.error && <Alert retry={detail.retry}>{detail.error}</Alert>}
    {detail.data && <>
      <h3>{detail.data.title}</h3>
      <p className="rg-caption">{[detail.data.category, detail.data.chapter, detail.data.version && 'Version ' + detail.data.version, docId].filter(Boolean).join(' · ')}</p>
      <UseSource model={sources} doc={detail.data} review={review} />
      {!!count && total > count && <p className="rg-caption">Blocks {returned + 1}–{returned + count} of {total}</p>}
      {detail.data.blocks?.map((block, i) => <section key={i} className="rg-block">
        {Array.isArray(block.heading_path) && block.heading_path.length ? <small>{block.heading_path.join(' › ')}</small> : null}
        {block.type === 'code' ? <pre>{block.text}</pre> : <p>{block.text}</p>}
      </section>)}
      {(!count && total > 0 || returned !== position) ? <p role="status">This page could not be displayed completely. Open the document in the terminal.</p> :
        (returned > 0 || returned + count < total) && <div className="rg-pager">
          <button className="rg-button" disabled={!returned} onClick={() => move(Math.max(0, returned - 30))}>Previous blocks</button>
          <button className="rg-button" disabled={returned + count >= total} onClick={() => move(returned + count)}>Next blocks</button>
        </div>}
    </>}
  </div>
  return <div className="rg-scroll rg-evidence">
    <div className="rg-between"><h3>PostgreSQL 18 documentation</h3><button className="rg-icon" aria-label="Refresh corpus" onClick={list.retry}><RefreshCw size={16} /></button></div>
    <form className="rg-row" onSubmit={e => { e.preventDefault(); setOffset(0); setQuery(draft.trim()) }}>
      <input aria-label="Search the corpus" value={draft} placeholder="Find a document" maxLength={120} onChange={e => setDraft(e.target.value)} />
      <button type="submit" className="rg-button"><Search size={15} /> Search</button>
    </form>
    {list.loading && <p role="status">Loading documents…</p>}
    {list.error && <Alert retry={list.retry}>{list.error}</Alert>}
    {list.data && <>
      <p className="rg-meta">{list.data.total} documents{query && ' matching “' + query + '”'}</p>
      {list.data.documents.map(doc => <button key={doc.doc_id} className="rg-file-row" onClick={() => open(doc.doc_id)}>
        <span>{doc.title}</span><small>{doc.category}</small><ArrowRight size={14} />
      </button>)}
      <Pager {...list.data} go={setOffset} />
    </>}
  </div>
}

const metrics = [
  'recall@1', 'recall@3', 'recall@5', 'recall@10', 'hit@5', 'mrr', 'ndcg@5', 'ndcg@10', 'nDCG@10',
  'context_precision', 'answer_score', 'fact_coverage', 'faithfulness', 'citation_precision', 'citation_presence',
  'abstention_rate', 'invalid_citations', 'judge_faithfulness', 'judge_correctness',
  'latency_p50_s', 'latency_p95_s', 'tokens_per_question', 'prompt_tokens', 'completion_tokens',
  'security_pass_rate', 'total_score', 'llm_calls', 'n',
]
function RunQuestion({ row, position }: { row: Record<string, unknown>; position: number }) {
  const nested = typeof row.metrics === 'object' && row.metrics !== null ? row.metrics as Record<string, unknown> : {}
  const values = { ...row, ...nested }
  const measures = metrics.filter(key => typeof values[key] === 'number')
  const docs = [
    ['Relevant', row.relevant_doc_ids], ['Retrieved', row.context_doc_ids],
    ['Cited', row.cited_doc_ids], ['Flags', row.flags],
  ] as const
  return <details className="rg-block">
    <summary>{printable(row.id ?? row.question_id) || 'Question ' + position} · {printable(row.question) || 'Inspect result'}</summary>
    <p>{printable(row.answer) || (row.abstained === true ? 'No answer: the system abstained.' : 'No recorded answer.')}</p>
    <div className="rg-meta rg-wrap">
      {!!row.failure && <span>Outcome: {nice(printable(row.failure))}</span>}
      {!!row.type && <span>Type: {nice(printable(row.type))}</span>}
      {typeof row.latency_s === 'number' && <span>Time: {format(row.latency_s)} s</span>}
      {typeof row.expected_abstain === 'boolean' && <span>Expected: {row.expected_abstain ? 'abstain' : 'answer'}</span>}
    </div>
    {docs.map(([title, items]) => Array.isArray(items) && items.length > 0 && <p key={title}>
      <strong>{title}:</strong> {items.map(printable).filter(Boolean).join(', ')}
    </p>)}
    {!!measures.length && <dl className="rg-measures">{measures.map(key => <div key={key}>
      <dt>{key}</dt><dd>{format(values[key])}</dd>
    </div>)}</dl>}
  </details>
}
export function Compare({ client, active, files, seat, labId }: { client: Client; active: boolean; files: Files; seat: Seat; labId: string }) {
  const profile = labId === '2.3' && experimentProfile(seat)
  const availableRuns = seat.capabilities?.runs !== false && seat.runtime_ready !== false && seat.stage !== 'editor_only'
  const [picks, setPicks] = useState<Run[]>([])
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState('')
  const [questionsOffset, setQuestionsOffset] = useState(0)
  const list = useResource<Page<{ runs: Run[] }>>(client, '/runs?limit=25&offset=' + offset, active && !selected && availableRuns)
  const detail = useResource<Run>(client, selected ? '/runs/' + encodeURIComponent(selected) + '?limit=20&offset=' + questionsOffset : '', active && !!selected)
  const available = metrics.filter(key => picks.some(run => typeof run.summary?.[key] === 'number'))
  const rows = available.map(key => [key, ...picks.map(run => format(run.summary?.[key]))])
  const markdown = [['Metric', ...picks.map(r => r.id)], Array(picks.length + 1).fill('---'), ...rows].map(row => '| ' + row.join(' | ') + ' |').join('\n')
  const mismatched = picks.some(run => run.profile !== picks[0].profile || run.summary.dataset !== picks[0].summary.dataset)
  if (selected) return <div className="rg-scroll rg-evidence">
    <button className="rg-button" onClick={() => setSelected('')}><ArrowLeft size={15} /> All runs</button>
    <h3>{selected}</h3>
    {detail.loading && <p role="status">Loading questions…</p>}
    {detail.error && <Alert retry={detail.retry}>{detail.error}</Alert>}
    {detail.data && <>
      {!detail.data.questions?.length && <p>This run provides summary metrics only. Select it in All runs to compare its results.</p>}
      {detail.data.questions?.map((row, i) => <RunQuestion key={i} row={row} position={questionsOffset + i + 1} />)}
      <Pager offset={questionsOffset} total={detail.data.total ?? 0} limit={20} go={setQuestionsOffset} />
    </>}
  </div>
  return <div className="rg-scroll rg-evidence">
    {profile && <SampleExperiment key={files.index?.workspace_revision} profile={profile} client={client} files={files} active={active} />}
    {!availableRuns && <p>Named evaluations are not available on this seat.</p>}
    {availableRuns && <div className="rg-between"><h3>Compare experiments</h3>
      <button className="rg-icon" onClick={() => { setPicks([]); list.retry() }} aria-label="Refresh experiments"><RefreshCw size={16} /></button>
    </div>}
    {availableRuns && list.loading && <p role="status">Loading runs…</p>}
    {list.error && <Alert retry={list.retry}>{list.error}</Alert>}
    {list.data && !list.data.total && <p>Run a named evaluation in the terminal, then refresh this view. Your brief lists the command.</p>}
    {!!list.data?.total && <>
      <p>Select up to six runs. Open a run to inspect individual questions.</p>
      <div className="rg-run-list" role="group" aria-label="Choose runs to compare">
        {list.data.runs.map(run => {
          const included = picks.some(item => item.id === run.id)
          return <div className="rg-between" key={run.id}>
            <label className="rg-toggle"><input type="checkbox" checked={included} disabled={!included && picks.length >= 6}
              onChange={() => setPicks(prev => included ? prev.filter(r => r.id !== run.id) : [...prev, run])} />
              {run.id} · {run.profile}</label>
            <button className="rg-action-link" onClick={() => { setSelected(run.id); setQuestionsOffset(0) }}>Open <ArrowRight size={14} /></button>
          </div>
        })}
      </div>
      <Pager {...list.data} go={setOffset} />
    </>}
    {!!picks.length && <>
      <div className="rg-between">
        <strong aria-live="polite">{picks.length} {picks.length === 1 ? 'run' : 'runs'} selected</strong>
        <button className="rg-action-link" onClick={() => setPicks([])}>Clear selection</button>
      </div>
      {mismatched && <p className="rg-note">These runs use different datasets or modes. Compare like-for-like runs before drawing conclusions.</p>}
      {available.length ? <>
        <div className="rg-table rg-run-table" tabIndex={0} role="region" aria-label="Run comparison"><table>
          <thead><tr><th>Metric</th>{picks.map(run => <th key={run.id}>{run.id}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row[0]}>{row.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
        </table></div>
        <CopyButton label="Copy table for notebook" text={markdown} />
      </> : <p>These runs have no comparable metrics yet.</p>}
    </>}
  </div>
}
