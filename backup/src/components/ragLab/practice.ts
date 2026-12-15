import type { RetrievalProfile, Seat } from './contract'

export const studyNames: Record<string, string> = {
  '3.1': 'Chunk structure',
  '3.4': 'Filter and routing',
  '5.2': 'Candidate depth',
  '5.3': 'Abstention thresholds',
}

export const preflights: Record<string, string> = {
  '1.3': 'Check the 1.2 chunker on the sample documents and reopen an independently built hashing index. Compare the two embedding methods yourself.',
  '8.1': 'Check that your saved final configuration matches the one loaded in the seat. This does not assess your experiments or how well you optimized the system.',
  '8.2': 'Check the loaded configuration, the service response to one development question and the service health. This is not the final challenge.',
}

export function experimentProfile(seat: Seat): RetrievalProfile | undefined {
  if (seat.status !== 'running' || !seat.generation || seat.generation_mode !== 'mock' || seat.profile !== 'sample' ||
    !seat.runtime_ready || !seat.capabilities?.practice || !seat.capabilities.experiments || !seat.practice_exercises?.includes('2.3')) return
  if (seat.retrieval_profile === 'sample' || (seat.retrieval_profile === 'corpus' && seat.active_config === 'default')) return seat.retrieval_profile
}

export function practiceKind(seat: Seat, id: string) {
  if (id === '8.3' || (id === '2.3' && !experimentProfile(seat))) return
  if (seat.status !== 'running' || !seat.generation || !seat.capabilities?.practice || !seat.practice_exercises?.includes(id)) return
  if (id === '7.6' && seat.retrieval_profile !== 'sample') return
  if (!(id in studyNames || id in preflights)) return 'Practice'
  if (seat.profile !== 'sample' || seat.generation_mode !== 'mock' || !seat.runtime_ready) return
  const profile = seat.retrieval_profile
  if (profile !== 'sample' && profile !== 'corpus') return
  if (id in studyNames && seat.study_exercises?.includes(id) && (id === '3.1' || profile === 'corpus')) return 'Study'
  if (id in preflights && seat.preflight_exercises?.includes(id) && (id !== '1.3' || profile === 'sample')) return 'Preflight'
}

export function notebookEnabled(seat: Seat, id: string) {
  return (id === '2.1' || id === '6.4') && seat.status === 'running' && !!seat.generation &&
    seat.profile === 'sample' && seat.generation_mode === 'mock' && seat.runtime_ready === true &&
    (seat.retrieval_profile === 'sample' || seat.retrieval_profile === 'corpus') && seat.capabilities?.notebook_links === true
}

export function practiceSummary(seat: Seat, ids: string[]) {
  const modes = ids.map(id => practiceKind(seat, id))
  const groups = [['Practice', 'practice check'], ['Study', 'reference study'], ['Preflight', 'preflight']]
  return groups.flatMap(([mode, name]) => {
    const count = modes.filter(kind => kind === mode).length
    const label = count === 1 ? name : mode === 'Study' ? 'reference studies' : name + 's'
    return count ? [count + ' ' + label] : []
  }).join(' · ') || 'No practice checks available'
}
