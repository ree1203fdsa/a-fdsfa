import type { WeaponType } from './constants.ts'

export interface WeaponStatsLite { attack: number; speed: number; area: number; range: number; weight: number; defense: number }
export interface PlayStyle { emoji: string; tag: string; desc: string; tips: string[]; goal: string }

/** 첫 무기를 몇 개 만들 때까지 지우개를 무료로 쓸 수 있는지 */
export const FREE_ERASER_WEAPONS = 3

/** Turns stat numbers into a way to play: a short tag, a tip or two and a practice goal. */
export function playStyle(type: WeaponType, s: WeaponStatsLite): PlayStyle {
  const ranged = type === 'gun' || type === 'bow'
  const picks: [keyof WeaponStatsLite, number][] = [
    ['speed', s.speed], ['range', s.range + (ranged ? 10 : 0)], ['area', s.area], ['attack', Math.max(s.attack, s.weight - 5)], ['defense', s.defense],
  ]
  const top = picks.sort((a, b) => b[1] - a[1])[0][0]
  const base: Record<string, Omit<PlayStyle, 'tips'>> = {
    speed: { emoji: '⚡', tag: '빠른 연타형', desc: '짧게 여러 번 때려서 상대가 반격하기 전에 몰아붙여요.', goal: '연습장에서 5초 안에 허수아비를 6번 때려 보세요.' },
    range: { emoji: '🎯', tag: '긴 사거리형', desc: '상대보다 먼저, 멀리서 때리고 거리를 벌려요.', goal: '허수아비에게서 뒤로 물러나면서 맞힐 수 있는 가장 먼 거리를 찾아보세요.' },
    area: { emoji: '🌀', tag: '넓은 범위형', desc: '크게 휘둘러서 여러 명을 한 번에 맞혀요.', goal: '허수아비 두 명이 겹친 쪽을 노려서 한 번에 둘을 맞혀 보세요.' },
    attack: { emoji: '💥', tag: '한 방 묵직형', desc: '꾹 눌렀다 떼는 강공격으로 크게 한 방을 노려요.', goal: '강공격(꾹 눌렀다 떼기)으로 최고 피해 기록을 세워 보세요.' },
    defense: { emoji: '🛡️', tag: '튼튼한 방어형', desc: '막으면서 버티다가 틈이 보이면 반격해요.', goal: '방어(우클릭)를 켠 채로 다가가서, 풀자마자 때려 보세요.' },
  }
  const tips: string[] = []
  if (ranged) tips.push('총·활은 우클릭으로 조준하면 더 정확해요.')
  if (s.weight >= 65) tips.push('무거워서 조금 느려요. 달리기(Shift)로 거리를 좁혀요.')
  if (s.speed <= 35 && top !== 'speed') tips.push('공격 사이 틈이 있으니 휘두르기 전에 거리부터 맞춰요.')
  if (s.defense >= 60 && top !== 'defense') tips.push('방어력이 좋아서 막기가 든든해요.')
  if (s.range <= 35 && !ranged) tips.push('사거리가 짧아요. 미끄러지기(C)로 빠르게 파고들어요.')
  return { ...base[top], tips: tips.slice(0, 2) }
}
