import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db.ts'
import { idParam, notFound, parse, rateLimit } from '../http.ts'
import { notify } from '../services/economy.ts'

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
