import { RagLabError, type Check, type Client, type ProfileMenu, type Progress, type RetrievalProfile, type Seat, type Sheet } from './contract'

export const isProfile = (value: unknown): value is RetrievalProfile => value === 'sample' || value === 'corpus'
export const titleOf = (id: RetrievalProfile) => id === 'sample' ? 'Sample' : 'Curated'

export async function loadProfiles(client: Client, signal?: AbortSignal) {
  const menu = await client.request<ProfileMenu>('/profiles', { signal })
  if (menu?.generation_mode !== 'mock' || menu.official_credit !== false || menu.human_review !== 'not_submitted' ||
    menu.persistence !== 'assignment_workspace' || !Number.isSafeInteger(menu.epoch) || menu.epoch < 0 ||
    typeof menu.can_start !== 'boolean' || ![menu.active, menu.previous].every(id => id === null || isProfile(id)) ||
    !Array.isArray(menu.options) || menu.options.length !== 2 || new Set(menu.options.map(item => item?.id)).size !== 2 ||
    !menu.options.every(item => isProfile(item?.id) && typeof item.available === 'boolean' &&
      Array.isArray(item.exclusive_practice) && item.exclusive_practice.every(id => /^\d+\.\d+$/.test(id)))) {
    throw new RagLabError(502, 'Profile information is not ready. Check the seat status before starting.')
  }
  return menu
}

export function validatePracticeSeat(seat: Seat, expected?: { profile: RetrievalProfile; epoch: number }) {
  if (seat.status !== 'running') return
  if (!seat.generation || !isProfile(seat.retrieval_profile) || seat.generation_mode !== 'mock' || seat.profile !== 'sample' ||
    !Number.isSafeInteger(seat.profile_epoch) || (seat.profile_epoch ?? 0) < 1 || seat.capabilities?.verify ||
    (expected && (seat.retrieval_profile !== expected.profile || seat.profile_epoch !== expected.epoch + 1))) {
    throw new RagLabError(409, 'Could not confirm the current practice seat. Check the seat status before continuing.')
  }
}

export function sameSeat(check: Check, seat: Seat) {
  return seat.status === 'running' && !!seat.generation && isProfile(seat.retrieval_profile) &&
    check.retrieval_profile === seat.retrieval_profile && Number.isSafeInteger(seat.profile_epoch) &&
    check.profile_epoch === seat.profile_epoch
}

export function hasPracticeHistory(item: Progress['exercises'][number]) {
  return item.practice_passed === true && Number.isSafeInteger(item.practice_attempts) && (item.practice_attempts ?? 0) > 0 &&
    Array.isArray(item.practice_profiles) && item.practice_profiles.some(isProfile)
}

export function defaultChoice(menu?: ProfileMenu) {
  if (!menu) return
  if (menu.previous && menu.options.some(item => item.id === menu.previous && item.available)) return menu.previous
  return menu.options.find(item => item.available && item.id === 'sample')?.id ?? menu.options.find(item => item.available)?.id
}

export function profileHint(sheet: Sheet, seat: Seat, menu?: ProfileMenu) {
  if (!menu) return ''
  const specific = menu.options.find(choice => choice.exclusive_practice.includes(sheet.id))
  if (specific) {
    const name = titleOf(specific.id)
    if (!specific.available) return name + ' is unavailable. You can still read the instructions.'
    if (seat.status === 'running' && seat.retrieval_profile !== specific.id) {
      return 'The practice check for this step runs on ' + name + '. Your saved files are kept: save, end the seat and start it on ' + name + ' to run it.'
    }
    if (seat.status === 'stopped' || seat.status === 'failed') return 'Choose ' + name + ' to see available checks for this exercise.'
  }
  const running = seat.status === 'running'
  const model = running && !!seat.capabilities?.model
  if (['0.3', '1.4', '4.2', '4.3', '6.3'].includes(sheet.id)) {
    return model ? 'This step uses the lab model. Keep a terminal open while you run it; calls count toward your allowance.'
      : running ? 'This step needs a language model. You can try the offline examples, but leave model results pending.'
        : 'This step uses the lab model. Start a seat to see whether it is available.'
  }
  if (sheet.id === '0.1') return model ? 'The check uses the offline baseline. Try the same question with the lab model in the terminal.'
    : running ? 'Use the offline checks. A live model connection is not available here.' : 'Start a seat to run the checks and see whether the lab model is available.'
  if (sheet.id === '4.1') return model ? 'Test your parser locally, then try the model rewrite in the terminal.' : 'Test your parser locally. The model rewrite is unavailable in this seat.'
  if (sheet.id === '1.1') return 'The curated set is a selection, not the full manual. Record the collection you used.'
  if (sheet.id === '8.2') return 'The preflight uses public questions. Submit runs the hidden evaluation on your saved configuration.'
  if (sheet.id === '8.3') return 'Save your report in the notebook. Check the review panel for submission availability.'
  return ''
}
