import { Router } from 'express'
import { z } from 'zod'
import { filterChat } from '../../../shared/text.ts'
import { prisma } from '../db.ts'
import { bad, forbidden, idParam, parse, rateLimit } from '../http.ts'
import { emitToUser } from '../services/hub.ts'
import { isMuted } from '../realtime/moderation.ts'
import { live } from '../services/config.ts'

/** 친구 1:1 채팅 */
export const dmRouter = Router()

async function areFriends(a: number, b: number) {
  const f = await prisma.friendship.count({ where: { status: 'ACCEPTED', OR: [{ requesterId: a, addresseeId: b }, { requesterId: b, addresseeId: a }] } })
  const blocked = await prisma.block.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } })
  return f > 0 && blocked === 0
}

dmRouter.get('/', async (req, res) => {
  const me = req.user!.id
  const rows = await prisma.directMessage.findMany({ where: { OR: [{ fromId: me }, { toId: me }] }, orderBy: { id: 'desc' }, take: 500 })
  const threads = new Map<number, { friendId: number; last: string; at: Date; unread: number }>()
  for (const m of rows) {
    const other = m.fromId === me ? m.toId : m.fromId
    const t = threads.get(other) ?? { friendId: other, last: m.text, at: m.createdAt, unread: 0 }
    if (m.toId === me && !m.readAt) t.unread++
    threads.set(other, t)
  }
  res.json({ threads: [...threads.values()], unread: [...threads.values()].reduce((a, t) => a + t.unread, 0) })
})

dmRouter.get('/:friendId', async (req, res) => {
  const me = req.user!.id
  const other = parse(idParam, req.params.friendId)
  const rows = await prisma.directMessage.findMany({ where: { OR: [{ fromId: me, toId: other }, { fromId: other, toId: me }] }, orderBy: { id: 'desc' }, take: 200 })
  await prisma.directMessage.updateMany({ where: { fromId: other, toId: me, readAt: null }, data: { readAt: new Date() } })
  const friend = await prisma.user.findUnique({ where: { id: other }, select: { id: true, nickname: true, title: true } })
  res.json({ friend, canSend: await areFriends(me, other), messages: rows.reverse().map((m) => ({ id: m.id, mine: m.fromId === me, text: m.text, at: m.createdAt })) })
})

dmRouter.post('/:friendId', rateLimit('dm', 20, 30_000), async (req, res) => {
  const me = req.user!.id
  const other = parse(idParam, req.params.friendId)
  const { text } = parse(z.object({ text: z.string().trim().min(1, '메시지를 입력해 주세요.').max(300) }), req.body)
  if (live.features.chat === false) throw bad('지금은 채팅을 잠시 쉬고 있어요.')
  if (isMuted(me)) throw forbidden('운영진이 잠시 채팅을 막았어요.')
  if (!(await areFriends(me, other))) throw forbidden('친구끼리만 대화할 수 있어요.')
  const m = await prisma.directMessage.create({ data: { fromId: me, toId: other, text: filterChat(text) } })
  const msg = { id: m.id, fromId: me, nickname: req.user!.nickname, text: m.text, at: m.createdAt }
  emitToUser(other, 'dm:new', msg)
  res.json({ message: { id: m.id, mine: true, text: m.text, at: m.createdAt } })
})
