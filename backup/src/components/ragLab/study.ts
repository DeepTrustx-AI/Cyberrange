import { RagLabError } from './contract'

export type Chunk = {
  strategy: 'fixed' | 'structural'; chunk_size: number; breadcrumb: boolean; documents: number
  chunks: number; median_words: number; intact: number; eligible: number
}
export type Question = 'work_mem' | 'vacuum'
export type Routes = Record<Question, { doc_ids: string[]; ranked: [string, string, number][] }>
export type Depth = {
  candidate_k: number; n: number; recall_at_5: number; mrr_at_10: number
  retrieval_p50_ms: number; rerank_p50_ms: number; reference_p50_ms?: number
  retrieval_misses?: number; ranking_misses?: number; unavailable_labels?: number
}
type Scores = { n: number; empty: number; min: number | null; median: number | null; max: number | null }
export type Threshold = {
  threshold: number; correct_abstentions: number; false_abstentions: number; empty_contexts: number
  answerable: Scores; out_of_scope: Scores
}
export type Trial = {
  setting: string; trial_id: string; proof_verified: boolean; source: string; reference_digest: string
  data: Chunk | Routes | Depth | Threshold
}
export type Study = {
  exercise_id: string; workspace_revision: string; profile: string; source: string
  target: { field: 'setting' | 'question'; value: string | null }; settings: string[]; trials: Trial[]
}
export type StudySubmission =
  | { setting: string; chunks: number; intact: number }
  | { question: Question; lost_doc_id: string }
  | { setting: string; recall_at_5: number; mrr_at_10: number }
  | { setting: string; correct_abstentions: number; false_abstentions: number }

const options: Record<string, string[]> = {
  '3.1': ['fixed', 'structure', 'breadcrumb', 'size120', 'size220', 'size400'],
  '3.4': ['baseline', 'filter', 'routing'],
  '5.2': ['k10', 'k20', 'k40', 'k80'],
  '5.3': ['minus6', 'minus3', 'zero', 'plus2'],
}

export const labels: Record<string, string> = {
  fixed: 'Fixed', structure: 'Structural', breadcrumb: 'With path',
  size120: '120 words', size220: '220 words', size400: '400 words',
  baseline: 'Baseline', filter: 'Hard filter', routing: 'Routing',
  k10: 'Top 10', k20: 'Top 20', k40: 'Top 40', k80: 'Top 80',
  minus6: '−6', minus3: '−3', zero: '0', plus2: '+2',
}

const count = (value: number) => Number.isSafeInteger(value) && value >= 0
const ratio = (value: number) => Number.isFinite(value) && value >= 0 && value <= 1
function validData(id: string, item: Trial) {
  const data = item.data
  if (!data || typeof data !== 'object') return false
  if (id === '3.1' && 'chunks' in data) return ['fixed', 'structural'].includes(data.strategy) &&
    [data.chunk_size, data.documents, data.chunks, data.eligible, data.intact].every(count) &&
    data.intact <= data.eligible && typeof data.breadcrumb === 'boolean' && Number.isFinite(data.median_words)
  if (id === '3.4' && 'work_mem' in data) return [data.work_mem, data.vacuum].every(row =>
    Array.isArray(row?.ranked) && row.ranked.length <= 30 && row.ranked.every(rank => Array.isArray(rank) &&
      typeof rank[0] === 'string' && typeof rank[1] === 'string' && Number.isFinite(rank[2])))
  if (id === '5.2' && 'candidate_k' in data) return 'k' + data.candidate_k === item.setting && data.n === 44 &&
    [data.recall_at_5, data.mrr_at_10].every(ratio) && [data.retrieval_p50_ms, data.rerank_p50_ms].every(v => Number.isFinite(v) && v >= 0)
  if (id === '5.3' && 'threshold' in data) return Number.isFinite(data.threshold) &&
    [data.correct_abstentions, data.false_abstentions, data.empty_contexts].every(count) &&
    [data.answerable, data.out_of_scope].every(row => row && count(row.n) && count(row.empty) &&
      [row.min, row.median, row.max].every(v => v === null || Number.isFinite(v)))
  return false
}

export function validateStudy(page: Study, id: string, revision: string, profile: string) {
  const expected = options[id]
  const setting = page?.target?.value
  const validTarget = id === '3.4' ? page?.target?.field === 'question' && setting === null :
    page?.target?.field === 'setting' && typeof setting === 'string' && expected?.includes(setting) &&
      (id !== '3.1' || setting.startsWith('size'))
  const trials = page?.trials
  if (!expected || page?.exercise_id !== id || page.source !== 'reference' || !validTarget ||
    page.workspace_revision !== revision || page.profile !== profile || !Array.isArray(page.settings) ||
    page.settings.length !== expected.length || !expected.every(setting => page.settings.includes(setting)) ||
    !Array.isArray(trials) || trials.length > expected.length ||
    !trials.every(t => t?.proof_verified === true && t.source === 'reference' && typeof t.trial_id === 'string' &&
      t.trial_id && /^[a-f0-9]{64}$/.test(t.reference_digest) && t.reference_digest === trials[0].reference_digest &&
      expected.includes(t.setting) && validData(id, t)) ||
    new Set(trials.map(t => t.setting)).size !== trials.length || new Set(trials.map(t => t.trial_id)).size !== trials.length) {
    throw new RagLabError(409, 'The reference results did not match this comparison. Refresh them before continuing.')
  }
  return { ...page, trials: expected.flatMap(setting => trials.filter(t => t.setting === setting)) }
}

export function readback(page: Study, first: string, second: string): StudySubmission | undefined {
  if (page.trials.length !== page.settings.length) return
  const setting = page.target.value
  if (page.exercise_id === '3.4') {
    if ((first === 'work_mem' || first === 'vacuum') && /^[\w.-]{1,160}$/.test(second.trim()))
      return { question: first, lost_doc_id: second.trim() }
    return
  }
  if (!setting) return
  const x = Number(first)
  const y = Number(second)
  if (page.exercise_id === '5.2') {
    if ([first, second].every(v => /^(?:0?|1)\.\d{1,4}$|^[01]$/.test(v)) && ratio(x) && ratio(y))
      return { setting, recall_at_5: x, mrr_at_10: y }
    return
  }
  if (![first, second].every(v => /^\d{1,9}$/.test(v))) return
  if (page.exercise_id === '3.1' && x > 0) return { setting, chunks: x, intact: y }
  if (page.exercise_id === '5.3' && x <= 4 && y <= 40) return { setting, correct_abstentions: x, false_abstentions: y }
}
