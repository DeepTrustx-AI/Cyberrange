import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadProfiles, validatePracticeSeat } from './profiles'
import {
  clamp, defaultLayout, errorText, makeClient, validId, RagLabError,
  type Catalog, type Preferences, type ProfileMenu, type Progress, type RetrievalProfile, type Seat, type Transport,
} from './contract'

type Snapshot = { catalog: Catalog; prefs: Preferences; progress: Progress; seat: Seat; profiles?: ProfileMenu }

function cleanPreferences(data: Preferences, catalog: Catalog): Preferences {
  const layout = data?.layout ?? {}
  return {
    intro_seen: data?.intro_seen === true,
    tour_seen: data?.tour_seen === true,
    exercise_id: catalog.labs.find(item => item.id === data?.exercise_id)?.id ?? catalog.labs[0].id,
    layout: {
      width: typeof layout.width === 'number' ? clamp(layout.width, 28, 52) : defaultLayout.width,
      height: typeof layout.height === 'number' ? clamp(layout.height, 32, 76) : defaultLayout.height,
      swapped: layout.swapped === true,
    },
  }
}
export function useRagLab(send: Transport, id: string | null) {
  const [data, setData] = useState<Snapshot>()
  const [issue, setIssue] = useState('')
  const [reload, setReload] = useState(0)
  const [notice, setNotice] = useState('')
  const [writing, setWriting] = useState(false)
  const [prefsIssue, setPrefsIssue] = useState('')
  const prefs = useRef<Preferences | undefined>(undefined)
  const lastWritten = useRef<Preferences | undefined>(undefined)
  const inFlight = useRef(false)
  const scheduledWrite = useRef<number | undefined>(undefined)
  const sessionWrite = useRef(false)
  const poll = useRef<AbortController | undefined>(undefined)
  const seat = data?.seat
  const assignment = seat?.assignment_id
  const api = useMemo(() => makeClient(send, assignment), [send, assignment])
  const client = useMemo(() => makeClient(send, assignment, seat?.generation), [send, assignment, seat?.generation])

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    async function load() {
      setIssue('')
      const requested = validId(id)
      if (signal.aborted) return
      const session = makeClient(send, requested)
      const current = await session.request<Seat>('/sessions/current', { signal })
      const selected = current?.assignment_id
      if (!Number.isSafeInteger(selected) || selected <= 0 || (requested && requested !== selected)) {
        throw new RagLabError(409, 'Open the lab from a valid assignment to load your work.')
      }
      const bound = makeClient(send, selected)
      const { request } = bound
      const [catalog, preference, progress, profiles] = await Promise.all([
        request<Catalog>('/catalog', { signal }),
        request<Preferences>('/preferences', { signal }),
        request<Progress>('/progress', { signal }),
        loadProfiles(bound, signal),
      ])
      if (signal.aborted) return
      if (catalog.id !== 'rag-lab' || !catalog.labs?.length || !catalog.modules?.length || progress.assignment_id !== selected) {
        throw new RagLabError(502, 'The lab guide or progress did not load correctly.')
      }
      {
        validatePracticeSeat(current)
        if (current.status === 'running' && (profiles?.active !== current.retrieval_profile || profiles?.epoch !== current.profile_epoch)) {
          throw new RagLabError(409, 'Your seat changed while loading. Retry to open the active seat.')
        }
      }
      prefs.current = cleanPreferences(preference, catalog)
      lastWritten.current = prefs.current
      setData({ catalog, prefs: prefs.current, seat: current, progress, profiles })
    }
    load().catch(error => { if (!signal.aborted) setIssue(errorText(error)) })
    return () => controller.abort()
  }, [send, id, reload])

  const writePrefs = useCallback(async () => {
    if (!prefs.current || prefs.current === lastWritten.current || inFlight.current || !assignment) return
    inFlight.current = true
    const pending = prefs.current
    try {
      await api.request('/preferences', { method: 'PUT', body: pending, keepalive: true })
      lastWritten.current = pending
      setPrefsIssue('')
    } catch {
      setPrefsIssue('Your place and layout have not synced.')
    } finally {
      inFlight.current = false
      if (prefs.current !== pending) void writePrefs()
    }
  }, [api, assignment])

  const remember = useCallback((patch: Partial<Preferences>) => {
    if (!prefs.current) return
    if (Object.entries(patch).every(([key, value]) => prefs.current?.[key as keyof Preferences] === value)) return
    prefs.current = { ...prefs.current, ...patch }
    window.clearTimeout(scheduledWrite.current)
    if (patch.intro_seen !== undefined || patch.tour_seen !== undefined) void writePrefs()
    else scheduledWrite.current = window.setTimeout(writePrefs, 550)
  }, [writePrefs])

  useEffect(() => {
    function flush() {
      window.clearTimeout(scheduledWrite.current)
      void writePrefs()
    }
    const hidden = () => { if (document.hidden) flush() }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [writePrefs])

  const seatStatus = seat?.status
  const generation = seat?.generation
  const profileOptions = data?.profiles
  const sync = useCallback(async (next: Seat, signal?: AbortSignal, force = false) => {
    if (next.assignment_id !== assignment) throw new RagLabError(409, 'The assignment changed. Reopen your lab.')
    validatePracticeSeat(next)
    const changed = next.status !== seatStatus || next.generation !== generation
    const dormant = next.status === 'stopped' || next.status === 'failed'
    if (force || changed || dormant || !profileOptions) {
      const [profiles, progress] = await Promise.all([
        loadProfiles(api, signal),
        api.request<Progress>('/progress', { signal }),
      ])
      if (signal?.aborted) return
      if (progress.assignment_id !== assignment) throw new RagLabError(409, 'Progress does not match this assignment.')
      if (next.status === 'running' && (profiles.active !== next.retrieval_profile || profiles.epoch !== next.profile_epoch)) {
        throw new RagLabError(409, 'The seat changed during loading. Check its status again.')
      }
      setData(previous => previous ? { ...previous, seat: next, profiles, progress } : previous)
    } else {
      setData(previous => previous ? { ...previous, seat: next } : previous)
    }
    setNotice('')
  }, [api, assignment, generation, seatStatus, profileOptions])

  const refresh = useCallback(async () => {
    if (sessionWrite.current || poll.current || !assignment) return
    const controller = new AbortController()
    poll.current = controller
    try {
      const next = await api.request<Seat>('/sessions/current', { signal: controller.signal })
      if (!controller.signal.aborted) await sync(next, controller.signal)
    } catch (error) {
      if (!controller.signal.aborted) setNotice(errorText(error))
    } finally {
      if (poll.current === controller) poll.current = undefined
    }
  }, [api, sync, assignment])

  useEffect(() => {
    if (!seatStatus || writing) return
    let timer: number
    let closed = false
    const run = async () => {
      if (document.visibilityState !== 'hidden') await refresh()
      if (!closed) schedule()
    }
    const schedule = () => {
      if (seatStatus === 'failed' || seatStatus === 'stopped') return
      window.clearTimeout(timer)
      timer = window.setTimeout(run, seatStatus === 'running' ? 18000 : 2200)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        window.clearTimeout(timer)
        void run()
      }
    }
    schedule()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      closed = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      poll.current?.abort()
      poll.current = undefined
    }
  }, [seatStatus, seat?.generation, refresh, writing])

  useEffect(() => {
    if (seat?.status !== 'running') return
    let latest = 0
    const activity = () => {
      const now = Date.now()
      if (now - latest < 60000 || document.hidden || sessionWrite.current) return
      latest = now
      client.request('/sessions/current/activity', { method: 'POST' }).catch(() => { void refresh() })
    }
    window.addEventListener('pointerdown', activity)
    window.addEventListener('keydown', activity)
    return () => {
      window.removeEventListener('pointerdown', activity)
      window.removeEventListener('keydown', activity)
    }
  }, [client, refresh, seat?.status])

  const change = useCallback(async (action: 'start' | 'end' | 'reload', selected?: RetrievalProfile) => {
    if (!assignment || sessionWrite.current) return
    const starting = action === 'start'
    const choice = selected && profileOptions?.options.find(item => item.id === selected && item.available)
    if (starting && (!choice || !profileOptions?.can_start || profileOptions.active !== null ||
      (seatStatus !== 'stopped' && seatStatus !== 'failed'))) {
      setNotice('Select an available profile after the last seat has stopped.')
      return
    }
    sessionWrite.current = true
    poll.current?.abort()
    setNotice('')
    setWriting(true)
    try {
      const requested = starting && choice && profileOptions
        ? { profile: choice.id, epoch: profileOptions.epoch } : undefined
      const next = starting
        ? await api.request<Seat>('/sessions', { method: 'POST', timeout: 45000, body: {
          assignment_id: assignment,
          ...(requested && { retrieval_profile: requested.profile, expected_epoch: requested.epoch }),
        } })
        : action === 'reload'
          ? await client.request<Seat>('/reload', { method: 'POST', timeout: 60000 })
          : await client.request<Seat>('/sessions/current', { method: 'DELETE', timeout: 35000 })
      if (requested) validatePracticeSeat(next, requested)
      await sync(next, undefined, action !== 'reload')
    } catch (error) {
      const name = starting ? 'Start' : action === 'reload' ? 'Reload' : 'End'
      if (action !== 'reload') {
        try {
          const authoritative = await api.request<Seat>('/sessions/current')
          await sync(authoritative, undefined, true)
        } catch {
          setData(previous => previous ? { ...previous, profiles: undefined } : previous)
          setNotice(name + ' not confirmed. Check the current seat status before retrying.')
          return
        }
      }
      setNotice(name + ' not confirmed. ' + errorText(error))
    } finally {
      sessionWrite.current = false
      setWriting(false)
    }
  }, [api, client, assignment, profileOptions, seatStatus, sync])

  const reloadProgress = useCallback(async () => {
    const progress = await api.request<Progress>('/progress')
    if (progress.assignment_id !== assignment) throw new RagLabError(409, 'Progress belongs to another assignment.')
    setData(previous => previous ? { ...previous, progress } : previous)
    return progress
  }, [api, assignment])

  return {
    data, issue, retry: () => setReload(n => n + 1), client, notice, writing, refresh, change,
    remember, prefsIssue, writePrefs, reloadProgress,
  }
}
export type Lab = ReturnType<typeof useRagLab> & { data: Snapshot }
