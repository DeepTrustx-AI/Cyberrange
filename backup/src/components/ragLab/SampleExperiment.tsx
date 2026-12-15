import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Alert, CopyButton } from './Primitives'
import { errorText, RagLabError, type Client, type RetrievalProfile } from './contract'
import type { Files } from './useFiles'
import { titleOf } from './profiles'

type Result = {
  run_id: string; top_k: number; profile: RetrievalProfile
  measurements: { n: number; latency_p50_s: number; recall_at_k: number; mrr: number; effective_k: number }
}
const depths = [1, 3, 5, 10]
const metric = (v?: number) => typeof v === 'number' ? String(Number(v.toFixed(4))) : 'Not measured'

function validResult(row: Result, profile: RetrievalProfile) {
  const m = row?.measurements
  return !!row?.run_id && row.profile === profile && depths.includes(row.top_k) && m?.n === 4 &&
    Number.isFinite(m.latency_p50_s) && m.latency_p50_s >= 0 &&
    [m.recall_at_k, m.mrr].every(v => Number.isFinite(v) && v >= 0 && v <= 1)
}

export function SampleExperiment({ client, files, active, profile }: {
  client: Client; files: Files; active: boolean; profile: RetrievalProfile
}) {
  const [runs, setRuns] = useState<Result[]>()
  const [busy, setBusy] = useState<number>()
  const [issue, setIssue] = useState('')
  const [unconfirmed, setUnconfirmed] = useState(false)
  const token = useRef<{ id: string; key: string; previous?: string } | null>(null)
  const running = useRef<AbortController | null>(null)
  const reading = useRef<AbortController | null>(null)
  const version = files.index?.workspace_revision
  const lastVersion = useRef(version)
  const refresh = useCallback(async () => {
    if (reading.current || running.current) return
    const controller = new AbortController()
    reading.current = controller
    try {
      const result = await client.request<{ runs: Result[] }>('/experiments', { signal: controller.signal })
      if (controller.signal.aborted) return
      if (!Array.isArray(result.runs) || result.runs.length > depths.length ||
        !result.runs.every(row => validResult(row, profile)) ||
        new Set(result.runs.map(row => row.top_k)).size !== result.runs.length) {
        throw new RagLabError(409, 'These results do not match the active reading set. Refresh before continuing.')
      }
      if (token.current && result.runs.some(row => token.current?.key === profile + ':' + version + ':' + row.top_k &&
        row.run_id !== token.current.previous)) token.current = null
      setRuns(result.runs.slice().sort((a, b) => a.top_k - b.top_k))
      setIssue('')
      setUnconfirmed(false)
    } catch (e) {
      if (!controller.signal.aborted) {
        setIssue(errorText(e))
        setUnconfirmed(true)
      }
    } finally { if (reading.current === controller) reading.current = null }
  }, [client, profile, version])
  useEffect(() => () => { running.current?.abort(); reading.current?.abort() }, [])
  useEffect(() => {
    if (!active || busy || !version) return
    if (runs && version === lastVersion.current) return
    lastVersion.current = version
    const timer = window.setTimeout(() => void refresh(), 10)
    return () => window.clearTimeout(timer)
  }, [active, version, refresh, busy, runs])
  async function run(k: number) {
    if (running.current || !version || files.dirty.length || files.saving || unconfirmed) return
    const controller = new AbortController()
    running.current = controller
    reading.current?.abort()
    reading.current = null
    const key = profile + ':' + version + ':' + k
    if (token.current?.key !== key) token.current = { key, id: crypto.randomUUID(), previous: runs?.find(row => row.top_k === k)?.run_id }
    setBusy(k)
    setIssue('')
    try {
      const row = await client.request<Result>('/experiments', {
        method: 'POST', body: { top_k: k, workspace_revision: version }, timeout: 95000,
        nonce: token.current.id, signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (!validResult(row, profile) || row.top_k !== k) throw new RagLabError(502, 'The run did not return a matching result.')
      setRuns(records => [...(records ?? []).filter(r => r.top_k !== k), row].sort((a, b) => a.top_k - b.top_k))
      token.current = null
    } catch (e) {
      if (!controller.signal.aborted) {
        setIssue(errorText(e))
        setUnconfirmed(true)
      }
    } finally {
      if (running.current === controller) running.current = null
      if (!controller.signal.aborted) setBusy(undefined)
    }
  }
  const table = [
    ['Run', 'Top k', 'Questions', 'Recall at k', 'MRR', 'Median retrieval round trip (s)'],
    ...(runs ?? []).map(({ run_id, top_k, measurements: row }) =>
      [run_id, top_k, row.n, metric(row.recall_at_k), metric(row.mrr), metric(row.latency_p50_s)]),
  ]
  return <div className="rg-sweep">
    <div className="rg-between"><h3>How many passages should you retrieve?</h3>
      <button className="rg-icon" aria-label="Refresh top-k results" onClick={() => void refresh()} disabled={!!busy}><RefreshCw size={15} /></button>
    </div>
    <p><strong>{titleOf(profile)} practice.</strong> Run each depth on the same four questions. Compare recall with the time to retrieve passages and return them, without answer generation. These results do not affect your grade.</p>
    <div className="rg-row rg-wrap">{depths.map(k => {
      const measured = runs?.some(row => row.top_k === k)
      return <button className="rg-button" key={k} disabled={!runs || !!busy || !!files.dirty.length || !!files.saving || unconfirmed || !version}
        onClick={() => void run(k)}>{busy === k ? 'Running' : measured ? 'Repeat' : 'Run'} k = {k}</button>
    })}</div>
    {!!files.dirty.length && <small>Save your changes first.</small>}
    {issue && <Alert retry={() => void refresh()} label="Refresh runs">{unconfirmed && 'Run not confirmed. '}{issue}</Alert>}
    {table.length > 1 && <>
      <div className="rg-table" tabIndex={0}><table>
        <thead><tr>{table[0].map(cell => <th key={cell}>{cell}</th>)}</tr></thead>
        <tbody>{table.slice(1).map(row => <tr key={row[0]}>{row.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
      </table></div>
      <CopyButton label="Copy practice table" text={titleOf(profile) + ' practice\n\n' + [table[0], table[0].map(() => '---'), ...table.slice(1)].map(row => '| ' + row.join(' | ') + ' |').join('\n')} />
    </>}
  </div>
}
