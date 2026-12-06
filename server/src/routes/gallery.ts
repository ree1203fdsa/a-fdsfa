import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db.ts'
import { idParam, notFound, parse, rateLimit } from '../http.ts'
import { notify } from '../services/economy.ts'
import { kstDateKey, previousKstDateKey } from '../../../shared/progression.ts'
import { todayTheme } from '../services/theme.ts'
import { live, setLive } from '../services/config.ts'
import { changeGems } from '../services/economy.ts'
import { bumpStats, checkAchievements } from './achievements.ts'

const prize = () => ({ coins: live.tuning.themeWinCoins, gems: live.tuning.themeWinGems })
/** Called by the daily timer: yesterday's most-liked themed weapon wins coins, gems and the 「오늘의 화가」 title, once. */
export async function closeThemeContest() {
  const day = previousKstDateKey(kstDateKey())
  if (live.themeWinDone.includes(day)) return
  const best = await prisma.weapon.findFirst({ where: { inGallery: true, hidden: false, flagged: false, deletedAt: null, theme: day, likes: { gt: 0 } }, orderBy: [{ likes: 'desc' }, { id: 'asc' }] })
  if (best) {
    const t = todayTheme(day)
    await prisma.$transaction(async (tx) => {
      await tx.mail.create({ data: { userId: best.userId, type: 'REWARD', title: `👑 오늘의 주제 1위 보상`, body: `"${t.word}" 주제에서 "${best.name}"가 좋아요 ${best.likes}개로 1위를 했어요!`, coins: prize().coins } })
      await changeGems(tx, best.userId, prize().gems)
      await notify(tx, best.userId, 'REWARD', `👑 ${t.emoji} "${t.word}" 주제 1위!`, `우편함에서 코인 ${prize().coins}개를 받아 가세요. 보석 ${prize().gems}개도 넣어 줬어요.`)
    })
    await bumpStats(best.userId, { themeWins: 1 })
    await checkAchievements(best.userId).catch(() => {})
  }
  await setLive('themeWinDone', [...live.themeWinDone, day].slice(-30))
}

/** 무기 갤러리: weapons players chose to show, with likes. */
export const galleryRouter = Router()
const WEEK = 7 * 86_400_000

galleryRouter.get('/', async (req, res) => {
  const { sort, mine } = parse(z.object({ sort: z.enum(['popular', 'new', 'week']).default('popular'), mine: z.coerce.boolean().default(false) }), req.query)
  const userId = req.user!.id
  const where = { inGallery: true, hidden: false, flagged: false, deletedAt: null, ...(mine ? { userId } : {}) }
  let rows = await prisma.weapon.findMany({ where, orderBy: sort === 'new' ? { id: 'desc' } : [{ likes: 'desc' }, { id: 'desc' }], take: 60, include: { user: { select: { nickname: true, title: true } } } })
  if (sort === 'week') {
    const since = new Date(Date.now() - WEEK)
    const recent = await prisma.weaponLike.groupBy({ by: ['weaponId'], where: { createdAt: { gte: since } }, _count: { weaponId: true }, orderBy: { _count: { weaponId: 'desc' } }, take: 30 })
    const ids = recent.map((r) => r.weaponId)
    rows = (await prisma.weapon.findMany({ where: { ...where, id: { in: ids } }, include: { user: { select: { nickname: true, title: true } } } })).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
  }
  const liked = new Set((await prisma.weaponLike.findMany({ where: { userId, weaponId: { in: rows.map((r) => r.id) } }, select: { weaponId: true } })).map((l) => l.weaponId))
  res.json({ weapons: rows.map((w) => ({ id: w.id, name: w.name, type: w.type, level: w.level, previewPng: w.previewPng, likes: w.likes, liked: liked.has(w.id), owner: w.user.nickname, ownerTitle: w.user.title, mine: w.userId === userId })) })
})

/** 오늘의 주제 전시관: today's themed weapons (votes = likes), yesterday's winner and recommended public maps. */
galleryRouter.get('/theme', async (req, res) => {
  const userId = req.user!.id
  const today = kstDateKey()
  const yesterday = previousKstDateKey(today)
  const base = { inGallery: true, hidden: false, flagged: false, deletedAt: null }
  const inc = { user: { select: { nickname: true, title: true } } }
  const rows = await prisma.weapon.findMany({ where: { ...base, theme: today }, orderBy: [{ likes: 'desc' }, { id: 'desc' }], take: 60, include: inc })
  const best = await prisma.weapon.findFirst({ where: { ...base, theme: yesterday }, orderBy: [{ likes: 'desc' }, { id: 'asc' }], include: inc })
  const liked = new Set((await prisma.weaponLike.findMany({ where: { userId, weaponId: { in: rows.map((r) => r.id) } }, select: { weaponId: true } })).map((l) => l.weaponId))
  const maps = await prisma.customMap.findMany({ where: { isPublic: true, hidden: false }, orderBy: [{ featured: 'desc' }, { likes: 'desc' }, { plays: 'desc' }], take: 6, include: { user: { select: { nickname: true } } } })
  const t = todayTheme(today), y = todayTheme(yesterday)
  const card = (w: (typeof rows)[number]) => ({ id: w.id, name: w.name, type: w.type, level: w.level, previewPng: w.previewPng, likes: w.likes, liked: liked.has(w.id), owner: w.user.nickname, ownerTitle: w.user.title, mine: w.userId === userId })
  res.json({
    theme: { word: t.word, emoji: t.emoji, hint: t.hint },
    weapons: rows.map(card),
    yesterday: best ? { theme: `${y.emoji} ${y.word}`, id: best.id, name: best.name, previewPng: best.previewPng, likes: best.likes, owner: best.user.nickname } : null,
    maps: maps.map((m) => ({ id: m.id, name: m.name, theme: m.theme, likes: m.likes, plays: m.plays, owner: m.user.nickname, featured: m.featured })),
  })
})

galleryRouter.post('/:id/like', rateLimit('like', 60, 60_000), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const userId = req.user!.id
  const w = await prisma.weapon.findFirst({ where: { id, inGallery: true, deletedAt: null } })
  if (!w) throw notFound('갤러리에 없는 무기예요.')
  const has = await prisma.weaponLike.findUnique({ where: { weaponId_userId: { weaponId: id, userId } } })
  if (has) {
    await prisma.$transaction([prisma.weaponLike.delete({ where: { id: has.id } }), prisma.weapon.update({ where: { id }, data: { likes: { decrement: 1 } } })])
  } else {
    await prisma.$transaction([prisma.weaponLike.create({ data: { weaponId: id, userId } }), prisma.weapon.update({ where: { id }, data: { likes: { increment: 1 } } })])
    if (w.userId !== userId && [1, 10, 50, 100].includes(w.likes + 1)) await notify(prisma, w.userId, 'SYSTEM', `❤️ "${w.name}"가 좋아요 ${w.likes + 1}개를 받았어요!`, '무기 갤러리에서 확인해 보세요.')
  }
  const after = await prisma.weapon.findUniqueOrThrow({ where: { id }, select: { likes: true } })
  res.json({ liked: !has, likes: after.likes })
})
