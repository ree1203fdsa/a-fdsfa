import { Router } from 'express'
import { z } from 'zod'
import { ACHIEVEMENTS, type AchStat } from '../../../shared/achievements.ts'
import { currentSeason, tierOf } from '../../../shared/season.ts'
import { prisma, parseJson } from '../db.ts'
import { bad, parse } from '../http.ts'
import { grant, notify } from '../services/economy.ts'

/** 업적·칭호 */
export const achievementsRouter = Router()

/** Battle counters kept on the user (raid/paint/rank wins, kills, paint 90%). */
export async function bumpStats(userId: number, add: Partial<Record<'kills' | 'raidWins' | 'paintWins' | 'paint90' | 'rankWins' | 'practices' | 'themeWins', number>>) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { stats: true } })
  const s = parseJson<Record<string, number>>(u?.stats, {})
  for (const [k, v] of Object.entries(add)) if (v) s[k] = (s[k] ?? 0) + v
  await prisma.user.update({ where: { id: userId }, data: { stats: JSON.stringify(s) } })
}

async function statsOf(userId: number): Promise<Record<AchStat, number>> {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  const s = parseJson<Record<string, number>>(u.stats, {})
  const [maps, minigames, attend, themes, season, friends] = await Promise.all([
    prisma.customMap.count({ where: { userId } }),
    prisma.rewardLedger.count({ where: { userId, key: { startsWith: 'mini:' } } }),
    prisma.attendance.count({ where: { userId } }),
    prisma.rewardLedger.count({ where: { userId, key: { startsWith: 'theme:' } } }),
    prisma.seasonPass.findUnique({ where: { userId_seasonKey: { userId, seasonKey: currentSeason().key } } }),
    prisma.friendship.count({ where: { status: 'ACCEPTED', OR: [{ requesterId: userId }, { addresseeId: userId }] } }),
  ])
  return {
    games: u.totalGames, wins: u.wins, weapons: u.weaponsCreated, rankPoints: u.rankPoints, maps, minigames, attend, themes, friends,
    seasonTier: tierOf(season?.stars ?? 0), kills: s.kills ?? 0, raidWins: s.raidWins ?? 0, paintWins: s.paintWins ?? 0, paint90: s.paint90 ?? 0, rankWins: s.rankWins ?? 0, themeWins: s.themeWins ?? 0, practiceBest: s.practiceBest ?? 0,
  }
}

/** 연습장 도전 순위: me and my friends by best 10-second score. */
achievementsRouter.get('/practice-board', async (req, res) => {
  const me = req.user!.id
  const fr = await prisma.friendship.findMany({ where: { status: 'ACCEPTED', OR: [{ requesterId: me }, { addresseeId: me }] }, select: { requesterId: true, addresseeId: true } })
  const ids = [me, ...fr.map((f) => (f.requesterId === me ? f.addresseeId : f.requesterId))]
  const users = await prisma.user.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true, nickname: true, stats: true } })
  const rows = users.map((u) => ({ id: u.id, nickname: u.nickname, best: parseJson<Record<string, number>>(u.stats, {}).practiceBest ?? 0, me: u.id === me }))
    .filter((r) => r.best > 0 || r.me).sort((a, b) => b.best - a.best).slice(0, 20)
  res.json({ rows })
})

/** Unlocks every reached achievement (reward + notification). */
export async function checkAchievements(userId: number) {
  const stats = await statsOf(userId)
  const have = new Set((await prisma.userAchievement.findMany({ where: { userId }, select: { key: true } })).map((a) => a.key))
  for (const a of ACHIEVEMENTS) {
    if (have.has(a.id) || stats[a.stat] < a.goal) continue
    await prisma.$transaction(async (tx) => {
      await tx.userAchievement.create({ data: { userId, key: a.id } })
      await grant(tx, userId, 'ach:' + a.id, a.coins, 0, `업적 달성: ${a.name}`)
      await notify(tx, userId, 'REWARD', `${a.emoji} 업적 달성: ${a.name}`, `칭호 "${a.title}"를 얻고 코인 ${a.coins}개를 받았어요!`)
    }).catch(() => {})
  }
  return stats
}

achievementsRouter.get('/', async (req, res) => {
  const userId = req.user!.id
  const stats = await checkAchievements(userId)
  const got = await prisma.userAchievement.findMany({ where: { userId } })
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { title: true } })
  res.json({
    title: u.title,
    list: ACHIEVEMENTS.map((a) => ({ ...a, value: Math.min(stats[a.stat], a.goal), unlockedAt: got.find((g) => g.key === a.id)?.unlockedAt ?? null })),
  })
})

achievementsRouter.post('/title', async (req, res) => {
  const { id } = parse(z.object({ id: z.string().max(30).nullable() }), req.body)
  const userId = req.user!.id
  if (id) {
    const a = ACHIEVEMENTS.find((x) => x.id === id)
    const got = a && (await prisma.userAchievement.findUnique({ where: { userId_key: { userId, key: id } } }))
    if (!a || !got) throw bad('아직 얻지 못한 칭호예요.')
    await prisma.user.update({ where: { id: userId }, data: { title: a.title } })
  } else await prisma.user.update({ where: { id: userId }, data: { title: null } })
  res.json({ ok: true })
})
