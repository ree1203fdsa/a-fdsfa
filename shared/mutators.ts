import { kstWeekKey } from './progression.ts'

/** 주간 이벤트 모드: one special rule each week (same for everyone). Battles with it give 20% more coins. */
export const MUTATORS = [
  { id: 'lowgrav', name: '🌙 저중력', desc: '높이 뛰고 천천히 떨어져요' },
  { id: 'giant', name: '🦣 거대화', desc: '모두 커지고 체력이 2배예요' },
  { id: 'hammer', name: '🔨 모두 망치', desc: '모든 무기가 망치로 바뀌어요' },
  { id: 'speed', name: '⚡ 빠른 전투', desc: '모두 1.4배 빠르게 움직이고 공격해요' },
  { id: 'tiny', name: '🐭 꼬마 전쟁', desc: '모두 작아지고 날쌔져요' },
] as const
export type MutatorId = (typeof MUTATORS)[number]['id']

export function weeklyMutator(week = kstWeekKey()) {
  let h = 0
  for (const c of week) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return MUTATORS[h % MUTATORS.length]
}
export const MUTATOR_COIN_BONUS = 1.2
export const mutatorScale = (m?: string | null) => (m === 'giant' ? 1.6 : m === 'tiny' ? 0.7 : 1)

/** 무기 진화: each stage makes the weapon 8% stronger (up to 3 stages). */
export const EVOLVE_MAX = 3
export const evolveBonus = (stage: number) => 1 + 0.08 * Math.max(0, Math.min(EVOLVE_MAX, stage))
