/** 친구 초대: a short code made from the inviter's id (not their login id). */
/* reward amounts live in the server settings (live.tuning) */

const MUL = 7919
const ADD = 104729
export function inviteCode(userId: number) {
  return (userId * MUL + ADD).toString(36).toUpperCase()
}
export function inviterFromCode(code: string): number | null {
  const n = parseInt(String(code).trim().toLowerCase(), 36)
  if (!Number.isFinite(n) || n <= ADD) return null
  const id = (n - ADD) / MUL
  return Number.isInteger(id) && id > 0 ? id : null
}
