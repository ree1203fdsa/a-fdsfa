import { requireFeature } from '../services/config.ts'
import { Router } from 'express'
import { z } from 'zod'
import { MAP_THEMES, gridToMap, sanitizeGrid, countTiles } from '../../../shared/customMap.ts'
import type { MapDef } from '../../../shared/maps.ts'
import { containsBanned } from '../../../shared/text.ts'
import { prisma } from '../db.ts'
import { bad, forbidden, idParam, notFound, parse } from '../http.ts'

export const MAX_MAPS = 10
export const mapsRouter = Router()

const view = (m: { id: number; name: string; theme: string; grid: string; isPublic: boolean; plays: number; userId: number; updatedAt: Date; featured?: boolean }, owner?: string) => ({
  featured: m.featured ?? false, id: m.id, name: m.name, theme: m.theme, grid: m.grid, isPublic: m.isPublic, plays: m.plays, userId: m.userId, owner, updatedAt: m.updatedAt,
})

/** Resolves a "custom:<id>" map for a player: their own map, or anyone's public map. */
export async function customMapFor(mapId: string, userId: number): Promise<MapDef | null> {
  const m = /^custom:(\d+)$/.exec(mapId)
  if (!m) return null
  const row = await prisma.customMap.findUnique({ where: { id: Number(m[1]) } })
  if (!row || row.hidden || (row.userId !== userId && !row.isPublic)) return null
  await prisma.customMap.update({ where: { id: row.id }, data: { plays: { increment: 1 } } })
  return gridToMap(mapId, row.name, row.grid, row.theme)
}

mapsRouter.get('/', async (req, res) => {
  const mine = await prisma.customMap.findMany({ where: { userId: req.user!.id }, orderBy: { updatedAt: 'desc' } })
  const pub = await prisma.customMap.findMany({
    where: { isPublic: true, hidden: false, NOT: { userId: req.user!.id } }, orderBy: [{ featured: 'desc' }, { plays: 'desc' }, { updatedAt: 'desc' }], take: 30,
    include: { user: { select: { nickname: true } } },
  })
  res.json({ mine: mine.map((m) => view(m)), public: pub.map((m) => view(m, m.user.nickname)), max: MAX_MAPS })
})

const body = z.object({
  name: z.string().trim().min(1, '맵 이름을 적어 주세요.').max(16, '맵 이름은 16자까지예요.'),
  theme: z.enum(MAP_THEMES),
  grid: z.string().max(2000),
  isPublic: z.boolean().default(false),
})

function check(b: z.infer<typeof body>) {
  if (containsBanned(b.name)) throw bad('사용할 수 없는 단어가 들어 있어요.')
  const grid = sanitizeGrid(b.grid)
  const c = countTiles(grid)
  if (c.solid + c.lava + c.ice + c.pad === 0) throw bad('맵이 비어 있어요. 벽이나 나무를 조금 그려 주세요.')
  return grid
}

mapsRouter.post('/', async (req, res) => {
  requireFeature('mapMaker')
  const b = parse(body, req.body)
  const grid = check(b)
  if ((await prisma.customMap.count({ where: { userId: req.user!.id } })) >= MAX_MAPS) throw bad(`맵은 ${MAX_MAPS}개까지 저장할 수 있어요. 안 쓰는 맵을 지워 주세요.`)
  const m = await prisma.customMap.create({ data: { userId: req.user!.id, name: b.name, theme: b.theme, grid, isPublic: b.isPublic } })
  res.json({ map: view(m) })
})

mapsRouter.put('/:id', async (req, res) => {
  const id = parse(idParam, req.params.id)
  const b = parse(body, req.body)
  const grid = check(b)
  const m = await prisma.customMap.findUnique({ where: { id } })
  if (!m) throw notFound('맵을 찾을 수 없어요.')
  if (m.userId !== req.user!.id) throw forbidden('내가 만든 맵만 고칠 수 있어요.')
  const u = await prisma.customMap.update({ where: { id }, data: { name: b.name, theme: b.theme, grid, isPublic: b.isPublic } })
  res.json({ map: view(u) })
})

mapsRouter.delete('/:id', async (req, res) => {
  const id = parse(idParam, req.params.id)
  const m = await prisma.customMap.findUnique({ where: { id } })
  if (!m) throw notFound('맵을 찾을 수 없어요.')
  if (m.userId !== req.user!.id) throw forbidden('내가 만든 맵만 지울 수 있어요.')
  await prisma.customMap.delete({ where: { id } })
  res.json({ ok: true })
})
