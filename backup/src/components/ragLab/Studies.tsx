import { useEffect, useRef, useState } from 'react'
import { errorText, RagLabError, type Client, type Seat } from './contract'
import type { Checks } from './useChecks'
import type { Files } from './useFiles'
import { Alert } from './Primitives'
import { studyNames } from './practice'
import { labels, readback, validateStudy, type Question, type Study, type Trial } from './study'
import './study.css'

const prompts: Record<string, [string, string]> = {
  '3.1': ['Number of chunks', 'Intact blocks'],
  '5.2': ['Recall@5', 'MRR@10'],
  '5.3': ['Correct abstentions (out of 4)', 'False abstentions (out of 40)'],
}
const guidance: Record<string, string> = {
  '3.1': 'Intact counts code and table blocks kept whole. Only blocks within the word limit are eligible. A path includes the section headings.',
  '3.4': 'Look for a relevant page that appears in the baseline but not after filtering. A page can have multiple ranked passages.',
  '5.2': 'The medians cover 44 questions, not end-to-end answer time. Of 40 answerable questions, dev-010 and dev-011 refer to a renamed page. With the original labels, the curated set can reach at most 0.95 on either metric.',
  '5.3': 'At depth 40, abstain when the unrounded top score is strictly below the threshold or there is no context. These are ranking decisions, not model refusals.',
}
const questions: [Question, string][] = [
  ['work_mem', 'What is the default value of work_mem?'],
  ['vacuum', 'Which lock does VACUUM FULL take?'],
]

function Observation({ trial }: { trial: Trial }) {
  const { data } = trial
  if ('chunks' in data) return <>
    <p>{data.strategy} · {data.chunk_size} words · {data.breadcrumb ? 'with' : 'without'} path · {data.documents} documents</p>
    <p><strong>{data.chunks}</strong> chunks · median {data.median_words} words · <strong>{data.intact}</strong> of {data.eligible} eligible blocks intact</p>
  </>
  if ('work_mem' in data) return <>{questions.map(([topic, title]) => <details key={topic} className="rg-block">
    <summary>{title}</summary>
    <div className="rg-table" role="region" aria-label={title} tabIndex={0}>
      <table>
        <thead><tr><th>Rank</th><th>Page ID</th><th>Category</th><th>Score</th></tr></thead>
        <tbody>{data[topic].ranked.map(([id, category, score], i) => <tr key={i}>
          <td>{i + 1}</td><td>{id}</td><td>{category}</td><td>{score.toFixed(4)}</td>
        </tr>)}</tbody>
      </table>
      {!data[topic].ranked.length && <p>No passages returned.</p>}
    </div>
  </details>)}</>
  if ('candidate_k' in data) return <>
    <p>Recall@5 <strong>{data.recall_at_5.toFixed(4)}</strong> · MRR@10 <strong>{data.mrr_at_10.toFixed(4)}</strong></p>
    <p>Median retrieval {data.retrieval_p50_ms.toFixed(2)} ms · reranking {data.rerank_p50_ms.toFixed(2)} ms</p>
    {typeof data.reference_p50_ms === 'number' && Number.isFinite(data.reference_p50_ms) &&
      <p>Median of paired stages: {data.reference_p50_ms.toFixed(2)} ms</p>}
    {[data.retrieval_misses, data.ranking_misses, data.unavailable_labels].every(Number.isSafeInteger) &&
      <p>Of 40 answerable cases, retrieval missed {data.retrieval_misses} (including {data.unavailable_labels} unavailable labels). Ranking missed {data.ranking_misses} more.</p>}
  </>
  return <>
    <p>Correct abstentions <strong>{data.correct_abstentions}</strong> / 4 · False abstentions <strong>{data.false_abstentions}</strong> / 40</p>
    <details className="rg-block"><summary>Score ranges · {data.empty_contexts} empty</summary>
      {[data.answerable, data.out_of_scope].map((row, i) => <p key={i}>
        <strong>{i ? 'Out of scope' : 'Answerable'}</strong> · {row.n} scored, {row.empty} empty<br />
        Min / median / max: {[row.min, row.median, row.max].map(v => v === null ? 'unavailable' : v.toFixed(4)).join(' / ')}
      </p>)}
    </details>
  </>
}

function Readback({ page, blocked, checks }: { page: Study; blocked: boolean; checks: Checks }) {
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const id = page.exercise_id
  const submission = readback(page, first, second)
  const metric = id === '5.2'
  return <form className="rg-note rg-source" onSubmit={event => {
    event.preventDefault()
    if (submission && !blocked) void checks.run(id, 'practice', undefined, submission, page.workspace_revision)
  }}>
    {id === '3.4' ? <>
      <label>Question<select required value={first} onChange={e => setFirst(e.target.value)}>
        <option value="">Choose a question</option>
        {questions.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select></label>
      <label>Relevant page ID lost to the hard filter<input autoComplete="off" required value={second} maxLength={160} onChange={e => setSecond(e.target.value)} /></label>
    </> : <>
      <strong>Read back: {labels[page.target.value!]}</strong>
      <span>{metric ? 'Enter the two fractions as shown, not percentages.' : 'Enter the two whole numbers from this setting.'}</span>
      {prompts[id].map((label, i) => <label key={label}>{label}
        <input required autoComplete="off" inputMode={metric ? 'decimal' : 'numeric'} maxLength={10}
          value={i ? second : first} onChange={e => (i ? setSecond : setFirst)(e.target.value)} />
      </label>)}
    </>}
    {first && second && !submission && <span role="status">Check the format and range of both entries.</span>}
    <button className="rg-button rg-primary" type="submit" disabled={blocked || !submission}>Check comparison</button>
  </form>
}

export function ReferenceStudy({ id, client, seat, files, blocked, checks }: {
  id: string; client: Client; seat: Seat; files: Files; blocked: boolean; checks: Checks
}) {
  const [page, setPage] = useState<Study>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const keys = useRef(new Map<string, string>())
  const pending = useRef<AbortController | null>(null)
  const revision = files.index?.workspace_revision
  const profile = seat.retrieval_profile
  useEffect(() => () => pending.current?.abort(), [])

  async function load(setting?: string) {
    if (!revision || !profile || blocked || pending.current) return
    const controller = new AbortController()
    const signal = controller.signal
    pending.current = controller
    setBusy(setting || 'all')
    setError('')
    try {
      let data: Study
      if (setting && page) {
        const nonce = keys.current.get(setting) ?? crypto.randomUUID()
        keys.current.set(setting, nonce)
        const trial = await client.request<Trial>('/studies', {
          method: 'POST', nonce, signal, body: { exercise_id: id, setting, workspace_revision: revision },
        })
        if (trial?.setting !== setting) throw new RagLabError(409, 'This result belongs to another setting.')
        data = { ...page, trials: [...page.trials, trial] }
      } else {
        data = await client.request<Study>('/studies/' + id, { signal })
      }
      if (!signal.aborted) setPage(validateStudy(data, id, revision, profile))
    } catch (e) {
      if (signal.aborted) return
      setPage(undefined)
      setError(errorText(e))
      if (e instanceof RagLabError && e.status === 409) void files.list()
    } finally {
      if (!signal.aborted) {
        pending.current = null
        setBusy('')
      }
    }
  }

  return <section className="rg-study" aria-label="Reference comparison">
    <strong>{studyNames[id]} · {profile === 'corpus' ? 'Curated' : 'Sample'}</strong>
    <p>Compare premeasured reference settings, not runs of your code. Editing files starts a new comparison.</p>
    {!page && !error && <button className="rg-button" disabled={blocked || !!busy || !revision} onClick={() => void load()}>Open comparison</button>}
    {error && <Alert retry={blocked ? undefined : () => void load()} label="Refresh comparison">{error}</Alert>}
    {busy && <p role="status">Loading {labels[busy] ?? 'comparison'}…</p>}
    {page && <>
      <p>{guidance[id]}</p>
      <p role="status">{page.trials.length} of {page.settings.length} settings opened. {page.trials.length < page.settings.length && 'Open each to compare.'}</p>
      <div className="rg-row rg-wrap">{page.settings.map(setting => {
        const seen = page.trials.some(t => t.setting === setting)
        return <button key={setting} className="rg-button" disabled={blocked || !!busy || seen} onClick={() => void load(setting)}>
          {seen ? '✓ ' : ''}{labels[setting]}
        </button>
      })}</div>
      {page.trials.map(trial => <article className="rg-block" key={trial.trial_id}>
        <strong>{labels[trial.setting]}</strong>
        <Observation trial={trial} />
      </article>)}
      {page.trials.length === page.settings.length && <Readback page={page} blocked={blocked} checks={checks} />}
    </>}
  </section>
}
