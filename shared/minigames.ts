/** 미니게임 월드: small games with a daily coin reward. */
export const MINIGAMES = [
  { id: 'stroop', name: '색깔 맞히기', emoji: '🎨', desc: '글자가 아니라 글자의 "색"을 골라요. 30초!', perPoint: 4 },
  { id: 'pop', name: '물감 터뜨리기', emoji: '🫧', desc: '사라지기 전에 물감 방울을 톡톡! 30초!', perPoint: 3 },
  { id: 'memory', name: '색 기억하기', emoji: '🧠', desc: '빛나는 색 순서를 기억해서 따라 눌러요.', perPoint: 15 },
] as const
export type MinigameId = (typeof MINIGAMES)[number]['id']

/** Rewards per game: up to 3 times a day, at most 100 coins each. */
export const MINIGAME_DAILY = 3
export const MINIGAME_MAX_COINS = 100
export const minigameCoins = (id: MinigameId, score: number) => {
  const g = MINIGAMES.find((m) => m.id === id)
  return Math.max(0, Math.min(MINIGAME_MAX_COINS, Math.floor(score * (g?.perPoint ?? 0))))
}
/** Highest believable scores (anything above is ignored). */
export const MINIGAME_SCORE_CAP: Record<MinigameId, number> = { stroop: 60, pop: 80, memory: 30 }
