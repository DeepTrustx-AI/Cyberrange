import { apiFetch as routedFetch, apiWebSocketUrl } from '../../lib/api'

export type Transport = typeof routedFetch
export type Sheet = {
  id: string
  module: number
  order: number
  after: string | null
  title: string
  type: string
  minutes: number
  profile: string
  brief: string
  objectives: string[]
  steps: string[]
  checklist: string[]
  files: string[]
  markdown: string
  exercises: { path: string; function: string }[]
}
export type Catalog = {
  id: string
  title: string
  subtitle: string
  version: string
  modules: { id: number; title: string; labs: string[] }[]
  labs: Sheet[]
}
export type RetrievalProfile = 'sample' | 'corpus'
export type ProfileChoice = {
  id: RetrievalProfile
  available: boolean
  reason: string | null
  exclusive_practice: string[]
}
export type ProfileMenu = {
  active: RetrievalProfile | null
  previous: RetrievalProfile | null
  epoch: number
  options: ProfileChoice[]
  generation_mode: 'mock'
  official_credit: false
  human_review: 'not_submitted'
  can_start: boolean
  persistence: 'assignment_workspace'
}
export type Seat = {
  status: 'queued' | 'starting' | 'running' | 'stopping' | 'stopped' | 'failed'
  assignment_id: number
  generation: string | null
  stage: string
  profile: 'sample' | 'model'
  retrieval_profile?: RetrievalProfile
  profile_epoch?: number
  generation_mode?: 'mock' | 'online'
  active_config?: 'default' | 'final'
  config_reloaded?: boolean
  runtime_ready?: boolean
  expires_at?: string | null
  workspace_revision: string | null
  practice_exercises?: string[]
  preflight_exercises?: string[]
  study_exercises?: string[]
  capabilities: Partial<Record<'terminal' | 'ask' | 'verify' | 'submit' | 'practice' | 'runs' | 'corpus' | 'experiments' | 'dev_evaluation' | 'notebook_links' | 'model', boolean>>
  message?: string
}
export type CheckMode = 'practice' | 'verify' | 'submit'
export type Check = {
  check_id: string
  exercise_id: string
  mode: CheckMode
  status: 'queued' | 'running' | 'passed' | 'failed' | 'not_graded'
  criteria: { id: string; passed: boolean; message: string }[]
  message: string
  created_at: string
  proof_verified?: boolean
  retrieval_profile?: RetrievalProfile
  profile_epoch?: number
  workspace_revision?: string
  score?: number
  max_score?: number
  awarded?: number
}
export type Progress = {
  assignment_id: number
  modules: { id: number; completed: number; total: number; status: string }[]
  exercises: {
    exercise_id: string; status: string; receipt_id?: string | null; attempts: number
    practice_passed?: boolean; practice_attempts?: number; practice_profiles?: RetrievalProfile[]
  }[]
  checks: Check[]
  report_status: string
  rubric_percent?: number | null
  manual_pending?: boolean
  final_percent?: number | null
}
export type Layout = { width: number; height: number; swapped: boolean }
export type Preferences = {
  intro_seen: boolean
  tour_seen: boolean
  exercise_id: string
  layout: Partial<Layout>
}
export type FileInfo = { path: string; size: number; revision: string; editable?: boolean }
export type FileList = { files: FileInfo[]; workspace_revision: string }
export type SourceFile = {
  path: string
  content: string
  revision: string | null
  workspace_revision: string
  editable?: boolean
}
export type Passage = {
  chunk_id: string; doc_id: string; title: string; section?: string; score?: number
  source?: string; flags?: string[]; text: string
}
export type Answer = {
  question: string
  answer: string
  abstained: boolean
  citations: { index: number; chunk_id: string; doc_id: string; title: string }[]
  context: Passage[]
  queries: string[]
  flags: string[]
  timings: Record<string, number>
  usage?: Record<string, number>
  profile: string
}
export type CorpusDoc = {
  doc_id: string; title: string; category: string; chapter: string; version: string
  offset?: number; limit?: number; total?: number
  blocks?: { type: string; text: string; heading_path?: string[] }[]
}
export type Run = {
  id: string; profile: string; summary: Record<string, unknown>
  questions?: Record<string, unknown>[]
  total?: number
}
export const stops = [
  ['map', 'Pick up where you left off', 'Open the map to move through nine modules in order. Reading ahead is fine. Only verified work counts toward progress.'],
  ['brief', 'Read the full steps', 'Each lab opens with the full instructions. Choose Brief overview for the goal, or open the files above the steps.'],
  ['editor', 'Edit and save', 'Open a file or your notebook here. Save before running a command. If a file changed in the terminal, review both versions before replacing either one.'],
  ['terminal', 'Use two terminals', 'When your seat provides a shell, run commands in A. Open B for a second session without stopping A. This is useful when you serve your final system.'],
  ['evidence', 'Check the evidence', 'Ask shows retrieved passages and citations. Compare displays named runs. Corpus opens the source documents. These views depend on your seat.'],
  ['layout', 'Make space for your work', 'Drag a divider or select it and use the arrow keys. On a wide screen, Layout also offers presets and a panel swap.'],
  ['checks', 'Practice before verification', 'Checks lists the required evidence. Practice gives feedback only. Look in Attempts for a recorded result; an unavailable check is not a failed exercise.'],
  ['seat', 'Start and end your seat', 'Choose Sample or Curated and start your seat. To change profiles, save your files and end the seat first. The next seat opens your saved assignment.'],
] as const

export const BASE = '/api/v1/rag-lab'
export const defaultLayout: Layout = { width: 35, height: 58, swapped: false }
export const fileUrl = (path: string) => '/workspace/files/' + path.split('/').map(encodeURIComponent).join('/')
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(n, lo))
export function verifiedIds(progress: Progress) {
  const rows = progress.exercises.filter(item => item.status === 'completed' &&
    (item.exercise_id === '8.3' ? progress.report_status === 'reviewed' : Boolean(item.receipt_id)))
  return new Set(rows.map(item => item.exercise_id))
}
export function publishedScore(progress: Progress) {
  const { manual_pending, final_percent, rubric_percent } = progress
  if (manual_pending === false && typeof final_percent === 'number' && final_percent >= 0 && final_percent <= 100)
    return 'Final grade: ' + final_percent + ' / 100.'
  if (manual_pending === true && typeof rubric_percent === 'number' && rubric_percent >= 0 && rubric_percent <= 70)
    return 'Automatic contribution: ' + rubric_percent + ' / 70. The final grade is not yet published.'
  return ''
}
export const isPending = (check: Check) => check.status === 'queued' || check.status === 'running'
export function profileName(seat: Seat) {
  if (seat.stage === 'configuration_unavailable') return 'Check configuration'
  if (seat.stage === 'runtime_error') return 'Runtime unavailable'
  if (seat.runtime_ready === false || seat.stage === 'editor_only') return 'Editor only'
  if (seat.profile === 'sample') return seat.retrieval_profile === 'corpus' ? 'Curated · practice' : 'Sample · practice'
  return seat.generation_mode === 'mock' ? 'Offline mode' : 'Model mode'
}
export const nice = (s: string) => s.replaceAll('_', ' ')
export const shortName = (p: string) => p.split('/').at(-1) || p

export class RagLabError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
export function errorText(error: unknown) {
  if (error instanceof RagLabError) return error.message
  if (error instanceof Error && error.name === 'TimeoutError') return 'That took too long. Check the current status before trying again.'
  return 'The lab could not be reached. Check your connection and try again.'
}
export function validId(value: string | null) {
  if (value === null) return undefined
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new RagLabError(400, 'Open this lab from your assigned labs.')
  return Number(value)
}
function readableProblem(code: number, detail: unknown) {
  const hints: Record<number, string> = {
    401: 'Your session has expired. Sign in again to reconnect.',
    403: 'This lab is not available for this assignment.',
    404: 'This resource is not available. Refresh the current view.',
    409: 'Your workspace has changed. Refresh the current view before continuing.',
    413: 'This file is too large to save here.',
    422: 'Check the details and try again.',
    429: 'Too many requests. Wait a moment, then retry.',
    503: 'This tool is unavailable. Check the result before retrying.',
  }
  const text = typeof detail === 'string' ? detail : null
  const profileErrors: Record<string, string> = {
    stale_profile_epoch: 'The seat changed in another tab. Review the current profile before starting.',
    seat_active: 'Another seat is active. End it before choosing a different profile.',
    workspace_conflict: 'Saved files have changed. Check the workspace before trying again.',
    profile_unavailable: 'This profile is not available. Review the available choices.',
    runtime_unavailable: 'The runtime did not start. Check the seat status before retrying.',
    runtime_profile_mismatch: 'The runtime did not confirm the requested profile. Check the seat status.',
  }
  if (text && Object.hasOwn(profileErrors, text)) return profileErrors[text]
  if (code < 500 && text && /^[\p{L}\p{N} .,!?():’'-]{1,220}$/u.test(text)) return text
  return hints[code] ?? 'The lab did not confirm the request. Refresh its status before trying again.'
}

type Options = {
  method?: 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  nonce?: string
  timeout?: number
  keepalive?: boolean
}
export function makeClient(send: Transport, assignment?: number, generation?: string | null) {
  const pathWithAssignment = (path: string) => {
    const [relative, suffix] = path.split('?')
    const query = new URLSearchParams(suffix)
    if (assignment) query.set('assignment_id', String(assignment))
    return BASE + relative + (query.size ? '?' + query : '')
  }
  async function request<T>(path: string, opts: Options = {}): Promise<T> {
    const headers = new Headers({ Accept: 'application/json' })
    if (generation) headers.set('X-Seat-Generation', generation)
    if (opts.nonce) headers.set('Idempotency-Key', opts.nonce)
    if (opts.body !== undefined) headers.set('Content-Type', 'application/json')
    const timer = AbortSignal.timeout(opts.timeout ?? 18000)
    const res = await send(pathWithAssignment(path), {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      cache: 'no-store',
      keepalive: opts.keepalive,
      credentials: 'same-origin',
      signal: opts.signal ? AbortSignal.any([opts.signal, timer]) : timer,
    })
    const data = res.status === 204 ? null : await res.json().catch(() => null)
    if (!res.ok) throw new RagLabError(res.status, readableProblem(res.status, data?.detail?.message ?? data?.detail))
    if (res.status !== 204 && data === null) throw new RagLabError(502, 'The server response was incomplete. Retry to recover the current state.')
    return data as T
  }
  async function terminalUrl(slot: 'a' | 'b', signal: AbortSignal) {
    const { ticket } = await request<{ ticket: string }>('/ws-ticket', { method: 'POST', body: { scope: 'terminal', slot }, signal })
    if (!ticket) throw new RagLabError(503, 'The terminal could not be authorized.')
    const query = new URLSearchParams({ slot })
    return { url: apiWebSocketUrl(pathWithAssignment('/proxy/ws/terminal?' + query)), protocols: ['rag.terminal.v1', 'ticket.' + ticket] }
  }
  return { request, terminalUrl, generation, assignment }
}
export type Client = ReturnType<typeof makeClient>
