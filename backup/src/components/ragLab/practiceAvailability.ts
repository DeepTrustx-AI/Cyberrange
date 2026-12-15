import type { Seat } from './contract'

const bothProfiles = new Set(['0.3', '1.3', '1.4', '4.2', '4.3', '6.3'])
const onlyCurated = new Set(['3.4', '5.2', '5.3'])

export function offersPracticeLab(id: string, seat: Seat) {
  return seat.status === 'running' && seat.profile === 'sample' && seat.generation_mode === 'mock' &&
    seat.runtime_ready === true && seat.capabilities.practice === true &&
    (seat.retrieval_profile === 'sample' || seat.retrieval_profile === 'corpus') &&
    (bothProfiles.has(id) || (seat.retrieval_profile === 'corpus' && onlyCurated.has(id)))
}
