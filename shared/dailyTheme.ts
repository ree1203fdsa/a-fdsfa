import { kstDateKey } from './progression.ts'

/** 오늘의 그림 주제: one drawing theme a day (same for everyone, changes at midnight KST). */
export const THEMES: { word: string; emoji: string; hint: string }[] = [
  { word: '바나나 칼', emoji: '🍌', hint: '노랗고 휘어진 칼날을 그려 보세요' },
  { word: '구름 망치', emoji: '☁️', hint: '몽실몽실한 구름을 망치 머리로' },
  { word: '번개 창', emoji: '⚡', hint: '지그재그 번개 모양 창끝' },
  { word: '사탕 지팡이', emoji: '🍭', hint: '빙글빙글 줄무늬 사탕' },
  { word: '물고기 칼', emoji: '🐟', hint: '꼬리가 손잡이인 물고기' },
  { word: '별빛 활', emoji: '⭐', hint: '별이 박힌 반짝이는 활' },
  { word: '피자 방패', emoji: '🍕', hint: '토핑이 가득한 피자 조각' },
  { word: '용의 이빨', emoji: '🐉', hint: '뾰족뾰족 무서운 이빨' },
  { word: '무지개 붓', emoji: '🌈', hint: '여러 색을 층층이 칠해 보세요' },
  { word: '얼음 고드름', emoji: '🧊', hint: '길고 뾰족한 얼음 기둥' },
  { word: '불꽃 도끼', emoji: '🔥', hint: '활활 타오르는 도끼날' },
  { word: '해적 갈고리', emoji: '🏴‍☠️', hint: '휘어진 갈고리 손' },
  { word: '로봇 팔', emoji: '🤖', hint: '네모난 관절이 있는 기계 팔' },
  { word: '꽃다발 채찍', emoji: '💐', hint: '꽃이 줄줄이 달린 채찍' },
  { word: '당근 창', emoji: '🥕', hint: '주황 몸통에 초록 잎' },
  { word: '우산 방패', emoji: '☂️', hint: '활짝 펼친 우산' },
  { word: '깃털 펜', emoji: '🪶', hint: '길고 가벼운 깃털' },
  { word: '달 모양 낫', emoji: '🌙', hint: '초승달처럼 휘어진 날' },
  { word: '도넛 고리', emoji: '🍩', hint: '가운데 구멍이 뚫린 동그라미' },
  { word: '선인장 몽둥이', emoji: '🌵', hint: '가시가 송송 난 몽둥이' },
  { word: '열쇠 검', emoji: '🗝️', hint: '커다란 열쇠 모양 검' },
  { word: '상어 지느러미', emoji: '🦈', hint: '날카로운 삼각형 지느러미' },
  { word: '왕관 망치', emoji: '👑', hint: '왕관이 달린 망치' },
  { word: '연필 창', emoji: '✏️', hint: '깎아 놓은 연필 끝' },
  { word: '아이스크림 콘', emoji: '🍦', hint: '콘 위에 동그란 아이스크림' },
  { word: '해바라기 방패', emoji: '🌻', hint: '노란 꽃잎이 빙 둘러진 방패' },
  { word: '뿔 나팔', emoji: '📯', hint: '둥글게 말린 나팔' },
  { word: '눈송이 표창', emoji: '❄️', hint: '여섯 갈래 눈 결정' },
  { word: '문어 다리', emoji: '🐙', hint: '빨판이 달린 꼬불꼬불 다리' },
  { word: '로켓 창', emoji: '🚀', hint: '불꽃을 내뿜는 로켓' },
]

/** Today's theme (and the date key it belongs to). */
export function themeOf(date: string = kstDateKey()) {
  let h = 0
  for (const ch of date) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return { date, ...THEMES[h % THEMES.length] }
}

/** Rewards: drawing today's theme (once a day) and fighting with a weapon made for today's theme. */
export const THEME_REWARD = { createCoins: 200, createXp: 100, battleCoinMul: 1.5, battleStars: 1 } as const
