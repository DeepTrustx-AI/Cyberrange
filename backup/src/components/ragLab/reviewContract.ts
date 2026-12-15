export type Criterion = { key: string; prompt: string; max: number; weight: number }
export type Link = { name: string; questions: number; references: string[]; unavailable: number; below_one: number }
export type Recipient = 'private' | 'qa' | 'staff'
export type Copy = {
  packet_id: string; exercise_id: string; packet_sha256: string; version: number
  recipient: Recipient; current: boolean; credit: false; proof_verified: true
  profile: string; profile_epoch: number; submitted_at: number
  status: 'private_copy' | 'awaiting_feedback' | 'qa_feedback' | 'staff_feedback'
  feedback: null | {
    note: string; levels: Record<string, number>; raw: number; max: number
    outcome: 'revise' | 'acknowledge'; human_signoff: false; credit: false
  }
}
export const message: Record<Copy['status'], string> = {
  private_copy: 'Saved privately. No instructor received this copy.',
  awaiting_feedback: 'Waiting for feedback on this version.',
  qa_feedback: 'Rehearsal feedback only. No instructor sign-off.',
  staff_feedback: 'Instructor feedback received. No grade was published.',
}
export function verified(item: Copy, id: string) {
  return item?.exercise_id === id && item.proof_verified === true && item.credit === false &&
    Object.hasOwn(message, item.status) && /^[0-9a-f]{32}$/.test(item.packet_id) &&
    /^[0-9a-f]{64}$/.test(item.packet_sha256) && typeof item.current === 'boolean' &&
    (item.feedback === null || item.feedback?.human_signoff === false && item.feedback?.credit === false)
}
