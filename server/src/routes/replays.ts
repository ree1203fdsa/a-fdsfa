import { requireFeature } from '../services/config.ts'
import { Router } from 'express'
import { z } from 'zod'
import { filterChat } from '../../../shared/text.ts'
import { prisma } from '../db.ts'
import { forbidden, idParam, notFound, parse } from '../http.ts'
import { hasReplay, loadReplay } from '../game/replay.ts'

export const replaysRouter = Router()

/** My recent battles that still have a replay. */
replaysRouter.get('/', async (req, res) => {
  const rows = await prisma.matchParticipant.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    take: 30,
    include: { match: { select: { id: true, mode: true, mapId: true, winner: true, redScore: true, blueScore: true, startedAt: true } } },
  })
  const out = []
  for (const r of rows) {
    if (!(await hasReplay(r.matchId))) continue
    out.push({ matchId: r.matchId, mode: r.match.mode, mapId: r.match.mapId, team: r.team, result: r.result, kills: r.kills, score: r.score, redScore: r.match.redScore, blueScore: r.match.blueScore, at: r.match.startedAt })
    if (out.length >= 20) break
  }
  res.json({ replays: out })
})

/** A replay: only for players of that battle (and staff). */
replaysRouter.get('/:id', async (req, res) => {
  requireFeature('replays')
  const id = parse(idParam, req.params.id)
  const played = await prisma.matchParticipant.findFirst({ where: { matchId: id, userId: req.user!.id }, select: { id: true } })
  if (!played && req.user!.role === 'USER') throw forbidden('내가 참여한 전투의 리플레이만 볼 수 있어요.')
  const data = await loadReplay(id)
  if (!data) throw notFound('리플레이가 없어요. 오래된 전투는 지워져요.')
  res.json(data)
})

// ── 하이라이트 공유 ──
export const highlightsRouter = Router()
highlightsRouter.post('/', async (req, res) => {
  const b = parse(z.object({ matchId: z.number().int(), startMs: z.number().int().min(0), seconds: z.number().int().min(5).max(30).default(15), title: z.string().trim().min(1).max(40) }), req.body)
  const played = await prisma.matchParticipant.findFirst({ where: { matchId: b.matchId, userId: req.user!.id }, select: { id: true } })
  if (!played) throw forbidden('내가 참여한 전투만 하이라이트로 만들 수 있어요.')
  if (!(await hasReplay(b.matchId))) throw notFound('리플레이가 없어요.')
  const h = await prisma.highlight.create({ data: { matchId: b.matchId, userId: req.user!.id, startMs: b.startMs, endMs: b.startMs + b.seconds * 1000, title: filterChat(b.title) } })
  res.json({ id: h.id })
})
/** Anyone signed in can watch a highlight: only that part of the replay is sent. */
highlightsRouter.get('/:id', async (req, res) => {
  const id = parse(idParam, req.params.id)
  const h = await prisma.highlight.findUnique({ where: { id } })
  if (!h) throw notFound('없는 하이라이트예요.')
  const data = await loadReplay(h.matchId)
  if (!data) throw notFound('리플레이가 지워졌어요.')
  await prisma.highlight.update({ where: { id }, data: { views: { increment: 1 } } })
  const from = Math.max(0, h.startMs - 1000)
  const author = await prisma.user.findUnique({ where: { id: h.userId }, select: { nickname: true } })
  res.json({
    ...data,
    frames: data.frames.filter(([t]) => t >= from && t <= h.endMs).map(([t, s]) => [t - from, s]),
    events: data.events.filter(([t]) => t >= from && t <= h.endMs).map(([t, e]) => [t - from, e]),
    result: null, highlight: { title: h.title, author: author?.nickname ?? '', views: h.views + 1 },
  })
})
