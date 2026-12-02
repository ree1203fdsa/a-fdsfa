import { live, requireFeature } from '../services/config.ts'
import { Router } from 'express'
import { z } from 'zod'
import { MINIGAMES, MINIGAME_SCORE_CAP, type MinigameId } from '../../../shared/minigames.ts'
import { kstDateKey } from '../../../shared/progression.ts'
import { prisma } from '../db.ts'
import { bad, parse } from '../http.ts'
import { grant } from '../services/economy.ts'

export const minigamesRouter = Router()

const ids = MINIGAMES.map((m) => m.id) as [MinigameId, ...MinigameId[]]

async function usedToday(userId: number, game: MinigameId) {
  return prisma.rewardLedger.count({ where: { userId, key: { startsWith: `mini:${game}:${kstDateKey()}:` } } })
}

minigamesRouter.get('/', async (req, res) => {
  const userId = req.user!.id
  const left: Record<string, number> = {}
  for (const g of ids) left[g] = Math.max(0, live.rewardsPlus.minigameDaily - (await usedToday(userId, g)))
  res.json({ left, daily: live.rewardsPlus.minigameDaily })
})

minigamesRouter.post('/claim', async (req, res) => {
  const { game, score } = parse(z.object({ game: z.enum(ids), score: z.number().int().min(0) }), req.body)
  const userId = req.user!.id
  const s = Math.min(score, MINIGAME_SCORE_CAP[game])
  requireFeature('minigames')
  const coins = Math.max(0, Math.min(live.rewardsPlus.minigameMax, Math.floor(s * (live.rewardsPlus.minigamePerPoint[game] ?? 0))))
  const r = await prisma.$transaction(async (tx) => {
    const used = await tx.rewardLedger.count({ where: { userId, key: { startsWith: `mini:${game}:${kstDateKey()}:` } } })
    if (used >= live.rewardsPlus.minigameDaily) throw bad('오늘은 이 게임 보상을 다 받았어요. 내일 또 받을 수 있어요!', 'DAILY_LIMIT')
    const name = MINIGAMES.find((m) => m.id === game)!.name
    return grant(tx, userId, `mini:${game}:${kstDateKey()}:${used + 1}`, coins, Math.floor(coins / 2), `미니게임 ${name} ${s}점`)
  })
  res.json({ coins: r.coins, xp: r.xp, left: Math.max(0, live.rewardsPlus.minigameDaily - (await usedToday(userId, game))) })
})
