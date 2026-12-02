import { live } from '../services/config.ts'
import { Router } from 'express'
import { SEASON_ITEMS, SEASON_REWARDS, STARS_PER_TIER, currentSeason, tierOf } from '../../../shared/season.ts'
import { prisma, type Tx } from '../db.ts'
import { bad, parse } from '../http.ts'
import { changeGems, grant, notify } from '../services/economy.ts'
import { z } from 'zod'

export const seasonRouter = Router()

/** Season rewards with the admin's changes applied. */
export const rewardsNow = () => SEASON_REWARDS.map((r) => ({ ...r, ...live.season[r.tier] }))

const parseClaimed = (s: string): number[] => {
  try {
    const v = JSON.parse(s)
    return Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : []
  } catch {
    return []
  }
}

/** Adds season stars (and tells the player when a new tier opens). */
export async function addStars(tx: Tx, userId: number, n: number) {
  if (n <= 0) return
  const season = currentSeason()
  const row = await tx.seasonPass.upsert({
    where: { userId_seasonKey: { userId, seasonKey: season.key } },
    create: { userId, seasonKey: season.key, stars: n },
    update: { stars: { increment: n } },
  })
  const before = tierOf(row.stars - n)
  const after = tierOf(row.stars)
  if (after > before) await notify(tx, userId, 'REWARD', `⭐ 시즌 패스 ${after}단계 달성!`, '시즌 패스에서 보상을 받아 가세요.', { tier: after })
}

async function state(userId: number) {
  const season = currentSeason()
  const row = await prisma.seasonPass.findUnique({ where: { userId_seasonKey: { userId, seasonKey: season.key } } })
  const stars = row?.stars ?? 0
  return { season, stars, tier: tierOf(stars), claimed: parseClaimed(row?.claimed ?? '[]') }
}

seasonRouter.get('/', async (req, res) => {
  const s = await state(req.user!.id)
  res.json({
    ...s,
    starsPerTier: STARS_PER_TIER,
    rewards: rewardsNow().map((r) => ({ ...r, slot: SEASON_ITEMS.find((i) => i.id === r.itemId)?.slot ?? null })),
  })
})

async function claimTiers(userId: number, tiers: number[]) {
  return prisma.$transaction(async (tx) => {
    const season = currentSeason()
    const row = await tx.seasonPass.findUnique({ where: { userId_seasonKey: { userId, seasonKey: season.key } } })
    const tier = tierOf(row?.stars ?? 0)
    const claimed = parseClaimed(row?.claimed ?? '[]')
    const todo = tiers.filter((t) => t >= 1 && t <= tier && !claimed.includes(t))
    if (!row || todo.length === 0) throw bad('받을 수 있는 보상이 없어요.', 'NOTHING_TO_CLAIM')
    let coins = 0, xp = 0, gems = 0
    const levelUps: number[] = []
    const items: string[] = []
    for (const t of todo) {
      const r = rewardsNow()[t - 1]
      const g = await grant(tx, userId, `season:${season.key}:${t}`, r.coins, r.xp, `${season.name} 패스 ${t}단계 보상`)
      coins += g.coins
      xp += g.xp
      levelUps.push(...g.levelUps)
      if (r.gems) { await changeGems(tx, userId, r.gems); gems += r.gems }
      if (r.itemId) {
        const has = await tx.userItem.findUnique({ where: { userId_itemId: { userId, itemId: r.itemId } } })
        if (!has) await tx.userItem.create({ data: { userId, itemId: r.itemId } })
        else if (has.quantity < 1) await tx.userItem.update({ where: { id: has.id }, data: { quantity: 1 } })
        items.push(r.label)
      }
    }
    await tx.seasonPass.update({ where: { id: row.id }, data: { claimed: JSON.stringify([...claimed, ...todo].sort((a, b) => a - b)) } })
    return { coins, xp, gems, levelUps, items, tiers: todo }
  })
}

seasonRouter.post('/claim', async (req, res) => {
  const { tier } = parse(z.object({ tier: z.number().int().min(1).max(SEASON_REWARDS.length).optional() }), req.body)
  const userId = req.user!.id
  const all = SEASON_REWARDS.map((r) => r.tier)
  const r = await claimTiers(userId, tier ? [tier] : all)
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { coins: true, xp: true, level: true } })
  res.json({ ...r, wallet: u })
})
