import { Router } from 'express'
import { z } from 'zod'
import { filterChat } from '../../../shared/text.ts'
import { prisma } from '../db.ts'
import { bad, parse, rateLimit } from '../http.ts'
import { emitToUser } from '../services/hub.ts'

/** 1:1 운영 메시지 — the player's side of the thread with the admin team. */
export const messagesRouter = Router()

messagesRouter.get('/', async (req, res) => {
  const userId = req.user!.id
  const rows = await prisma.staffMessage.findMany({ where: { userId }, orderBy: { id: 'asc' }, take: 200 })
  await prisma.staffMessage.updateMany({ where: { userId, fromUser: false, readAt: null }, data: { readAt: new Date() } })
  res.json({ messages: rows.map((m) => ({ id: m.id, fromUser: m.fromUser, text: m.text, at: m.createdAt })) })
})

messagesRouter.post('/', rateLimit('staff-msg', 10, 60_000), async (req, res) => {
  const { text } = parse(z.object({ text: z.string().trim().min(1, '내용을 적어 주세요.').max(500) }), req.body)
  const userId = req.user!.id
  const last = await prisma.staffMessage.findFirst({ where: { userId }, orderBy: { id: 'desc' } })
  if (!last) throw bad('운영팀이 먼저 보낸 메시지에만 답장할 수 있어요. 궁금한 점은 고객지원에 문의해 주세요.')
  const m = await prisma.staffMessage.create({ data: { userId, fromUser: true, text: filterChat(text) } })
  const staff = await prisma.user.findMany({ where: { role: { not: 'USER' }, deletedAt: null }, select: { id: true } })
  for (const s of staff) emitToUser(s.id, 'admin:message', { userId })
  res.json({ message: { id: m.id, fromUser: true, text: m.text, at: m.createdAt } })
})
