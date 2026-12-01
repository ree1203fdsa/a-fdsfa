import { kstMonthKey, startOfKstMonth } from './progression.ts'

/**
 * 시즌 패스: one season per calendar month (KST). Stars come from battles, missions and attendance;
 * every 5 stars is a tier, and each tier has a reward (coins, XP, or a season-only cosmetic every 5 tiers).
 */
export const SEASON_TIERS = 30
export const STARS_PER_TIER = 5
export const SEASON_STARS = { WIN: 3, DRAW: 2, LOSS: 1, MISSION: 2, ATTEND: 1 } as const

/** Season-only cosmetics (never sold in the shop). */
export const SEASON_ITEMS: { tier: number; id: string; slot: string; name: string; effect: Record<string, unknown> }[] = [
  { tier: 5, id: 'cos_hat_season_party', slot: 'hat', name: '시즌 파티 모자', effect: { shape: 'party', color: '#ff5fa2' } },
  { tier: 10, id: 'cos_glasses_season_star', slot: 'glasses', name: '반짝 별 안경', effect: { shape: 'star', color: '#ffd23f' } },
  { tier: 15, id: 'cos_accessory_season_medal', slot: 'accessory', name: '시즌 금메달', effect: { shape: 'medal', color: '#ffd23f' } },
  { tier: 20, id: 'cos_hair_season_rainbow', slot: 'hair', name: '무지개 긴 머리', effect: { shape: 'long', color: 'rainbow' } },
  { tier: 25, id: 'cos_top_season_paint', slot: 'top', name: '물감 갑옷', effect: { color: 'rainbow', metal: true } },
  { tier: 30, id: 'cos_back_season_dragon', slot: 'back', name: '보라 드래곤 날개', effect: { shape: 'dragon', color: '#7b5cff' } },
]

export interface SeasonReward { tier: number; coins: number; xp: number; gems: number; itemId: string | null; label: string; emoji: string }

export const SEASON_REWARDS: SeasonReward[] = Array.from({ length: SEASON_TIERS }, (_, i) => {
  const tier = i + 1
  const item = SEASON_ITEMS.find((x) => x.tier === tier)
  const gems = tier % 10 === 0 ? 20 : 0
  if (item) return { tier, coins: tier * 20, xp: 0, gems, itemId: item.id, label: item.name, emoji: '🎁' }
  if (tier % 2 === 1) {
    const coins = 100 + tier * 10
    return { tier, coins, xp: 0, gems, itemId: null, label: `${coins}코인`, emoji: '🪙' }
  }
  const xp = 80 + tier * 6
  return { tier, coins: 0, xp, gems, itemId: null, label: `경험치 ${xp}`, emoji: '✨' }
})

export const tierOf = (stars: number) => Math.min(SEASON_TIERS, Math.floor(stars / STARS_PER_TIER))

/** The current season: its key ("2026-12"), number (December 2026 is season 1) and when it ends. */
export function currentSeason(now = new Date()) {
  const key = kstMonthKey(now)
  const [y, m] = key.split('-').map(Number)
  const number = Math.max(1, (y - 2026) * 12 + m - 11)
  const next = new Date(startOfKstMonth(now).getTime() + 32 * 86_400_000)
  return { key, number, name: `시즌 ${number}`, endsAt: startOfKstMonth(next) }
}
