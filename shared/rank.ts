/** 랭크전: rank points (RP) and tiers. */
export const RANK_TIERS = [
  { id: 'bronze', name: '브론즈', emoji: '🥉', min: 0, color: '#c4834a', ai: 'easy' },
  { id: 'silver', name: '실버', emoji: '🥈', min: 1000, color: '#b8c2d0', ai: 'normal' },
  { id: 'gold', name: '골드', emoji: '🥇', min: 1500, color: '#ffd23f', ai: 'hard' },
  { id: 'diamond', name: '다이아', emoji: '💎', min: 2000, color: '#6fd3ff', ai: 'expert' },
  { id: 'master', name: '마스터', emoji: '👑', min: 2500, color: '#c77dff', ai: 'legend' },
] as const
export type RankTier = (typeof RANK_TIERS)[number]

export function tierOfRp(rp: number): RankTier {
  return [...RANK_TIERS].reverse().find((t) => rp >= t.min) ?? RANK_TIERS[0]
}
/** Progress inside the current tier (0..1) and the next tier, if any. */
export function tierProgress(rp: number) {
  const t = tierOfRp(rp)
  const i = RANK_TIERS.indexOf(t)
  const next = RANK_TIERS[i + 1]
  return { tier: t, next: next ?? null, pct: next ? (rp - t.min) / (next.min - t.min) : 1 }
}
/** Points for a ranked result; against an AI stand-in (no human found) the change is halved. */
export function rankDelta(result: 'WIN' | 'LOSS' | 'DRAW', rp: number, vsBot: boolean) {
  const lowTierBoost = rp < 1000 ? 1.4 : 1
  const d = result === 'WIN' ? Math.round(30 * lowTierBoost) : result === 'LOSS' ? (rp < 300 ? -5 : -18) : 5
  return vsBot ? Math.round(d / 2) : d
}
