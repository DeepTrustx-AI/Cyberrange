import { useCallback, useEffect, useRef, useState } from 'react'
import { errorText, isPending, RagLabError, type Client, type Progress, type Check, type CheckMode } from './contract'
import type { Files } from './useFiles'
import type { Seat } from './contract'
import { sameSeat } from './profiles'
import type { SourceSubmission } from './useSources'
import type { StudySubmission } from './study'

export function useChecks(client: Client, files: Files, progress: Progress, reload: () => Promise<Progress>, seat: Seat) {
  const [latest, setLatest] = useState<Check>()
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const reportPending = false
  const [retry, setRetry] = useState(0)
  const nonce = useRef<{ key: string; value: string } | null>(null)
  const busy = useRef(false)
  const recorded = latest && progress.checks.find(row => row.check_id === latest.check_id && row.exercise_id === latest.exercise_id && row.mode === latest.mode)
  const checks = latest && !(recorded && !isPending(recorded))
    ? [latest, ...progress.checks.filter(entry => entry.check_id !== latest.check_id)]
    : progress.checks
  const pending = checks.find(item => isPending(item) && (sameSeat(item, seat)))
  const activeSeat = useRef(seat)
  activeSeat.current = seat
  const scope = useRef(client)
  scope.current = client

  useEffect(() => {
    setLatest(undefined)
    setError('')
    setSending(false)
    setUncertain(false)
    busy.current = false
    nonce.current = null
  }, [client])

  useEffect(() => {
    if (!pending?.check_id || !client.generation) return
    let timer: number
    const controller = new AbortController()
    async function poll() {
      try {
        if (document.hidden) {
          timer = window.setTimeout(poll, 4000)
          return
        }
        const next = await client.request<Check>('/checks/' + encodeURIComponent(pending!.check_id), { signal: controller.signal })
        if (controller.signal.aborted) return
        if (next.check_id !== pending!.check_id || next.exercise_id !== pending!.exercise_id || next.mode !== pending!.mode ||
          (!sameSeat(next, activeSeat.current))) {
          throw new RagLabError(502, 'The returned attempt did not match this exercise.')
        }
        setLatest(next)
        setError('')
        if (isPending(next)) timer = window.setTimeout(poll, 2000)
        else await reload()
      } catch (e) {
        if (!controller.signal.aborted) setError(errorText(e))
      }
    }
    timer = window.setTimeout(poll, 1400)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [client, pending?.check_id, pending?.exercise_id, pending?.mode, retry, reload])

  async function run(exercise: string, mode: CheckMode | 'report', selected?: string, submission?: SourceSubmission | StudySubmission | { evaluation: 'public44' }, expectedRevision?: string) {
    if (busy.current || pending || !client.generation || files.dirty.length || files.saving || files.detached) return
    const allowed = mode === 'practice'
      ? !!seat.capabilities.practice && !!seat.practice_exercises?.includes(exercise)
      : mode === 'submit' && exercise === '8.2' && !!seat.capabilities.submit
    if (!allowed || seat.status !== 'running' || seat.generation_mode !== 'mock') {
      setError('That action is unavailable in this practice seat.')
      return
    }
    busy.current = true
    setSending(true)
    setError('')
    let issued = false
    try {
      const revision = (await files.list())?.workspace_revision
      if (scope.current !== client) return
      if (!revision) throw new RagLabError(409, 'Refresh the file list before requesting a check.')
      if (expectedRevision && revision !== expectedRevision) throw new RagLabError(409, 'Your files have changed. Open the comparison again for this revision.')
      const body = mode === 'submit' ? { workspace_revision: revision } : {
        mode, exercise_id: exercise, workspace_revision: revision,
        ...(exercise === '0.1' && selected ? { selected_chunk_id: selected } : {}),
        ...(submission ? { submission } : {}),
      }
      const key = mode + JSON.stringify(body)
      if (!nonce.current || nonce.current.key !== key) nonce.current = { key, value: crypto.randomUUID() }
      issued = true
      const next = await client.request<Check>(mode === 'submit' ? '/submissions' : '/checks', {
        method: 'POST', body, nonce: nonce.current.value, timeout: 40000,
      })
      if (scope.current !== client) return
      if (!next.check_id || next.exercise_id !== exercise || next.mode !== mode || !next.status ||
        ((!sameSeat(next, activeSeat.current) || next.workspace_revision !== revision))) {
        throw new RagLabError(502, 'The server did not return a matching receipt.')
      }
      issued = false
      nonce.current = null
      setLatest(next)
      setUncertain(false)
      await reload()
    } catch (e) {
      if (scope.current !== client) return
      setUncertain(issued && (!(e instanceof RagLabError) || e.status >= 500))
      setError(errorText(e))
    } finally {
      if (scope.current === client) {
        setSending(false)
        busy.current = false
      }
    }
  }

  const refresh = useCallback(async () => {
    try {
      const next = await reload()
      setRetry(n => n + 1)
      setError('')
      setUncertain(false)
      setLatest(prev => next.checks.some(item => item.check_id === prev?.check_id) ? undefined : prev)
    } catch (e) { setError(errorText(e)) }
  }, [reload])
  return { checks, error, sending, pending, reportPending, uncertain, run, refresh }
}
export type Checks = ReturnType<typeof useChecks>
