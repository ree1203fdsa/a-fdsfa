import { requireFeature } from '../services/config.ts'
import { Router } from 'express'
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
