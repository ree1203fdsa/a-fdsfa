import { pushReady } from '../services/push.ts'
import { requireFeature } from '../services/config.ts'
import { Router } from 'express'
import { z } from 'zod'
import { prisma, parseJson } from '../db.ts'
import { bad, idParam, notFound, parse, rateLimit } from '../http.ts'
import { changeGems, grant, notify } from '../services/economy.ts'

/** Player side of the admin tools: 쿠폰 입력, 설문 조사, 업데이트 소식. */
export const publicExtrasRouter = Router()

publicExtrasRouter.post('/coupons/redeem', rateLimit('coupon', 10, 60_000), async (req, res) => {
  requireFeature('coupons')
  const { code } = parse(z.object({ code: z.string().trim().min(1, '쿠폰 코드를 입력해 주세요.').max(30) }), req.body)
  const userId = req.user!.id
  const c = await prisma.coupon.findUnique({ where: { code: code.toUpperCase() } })
  const now = new Date()
  if (!c || !c.active) throw notFound('없는 쿠폰 코드예요.')
  if (c.startsAt && c.startsAt > now) throw bad('아직 쓸 수 없는 쿠폰이에요.')
  if (c.endsAt && c.endsAt < now) throw bad('기간이 끝난 쿠폰이에요.')
  if (c.maxUses !== null && c.uses >= c.maxUses) throw bad('선착순이 모두 끝난 쿠폰이에요.')
  const r = await prisma.$transaction(async (tx) => {
    const used = await tx.couponUse.findUnique({ where: { code_userId: { code: c.code, userId } } })
    if (used) throw bad('이미 사용한 쿠폰이에요.')
    await tx.couponUse.create({ data: { code: c.code, userId } })
    await tx.coupon.update({ where: { code: c.code }, data: { uses: { increment: 1 } } })
    const g = await grant(tx, userId, 'coupon:' + c.code, c.coins, c.xp, `쿠폰 ${c.code}`)
    if (c.gems) await changeGems(tx, userId, c.gems)
    if (c.itemId) {
      const has = await tx.userItem.findUnique({ where: { userId_itemId: { userId, itemId: c.itemId } } })
      if (!has) await tx.userItem.create({ data: { userId, itemId: c.itemId } })
    }
    await notify(tx, userId, 'REWARD', `🎁 쿠폰 ${c.code} 사용 완료!`, c.title || '보상을 받았어요.')
    return { coins: g.coins, xp: g.xp, gems: c.gems, item: c.itemId }
  })
  res.json(r)
})

/** The newest open survey this player hasn't answered yet. */
publicExtrasRouter.get('/surveys/active', async (req, res) => {
  const now = new Date()
  const list = await prisma.survey.findMany({ where: { active: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, orderBy: { id: 'desc' }, take: 5 })
  for (const s of list) {
    const done = await prisma.surveyAnswer.findUnique({ where: { surveyId_userId: { surveyId: s.id, userId: req.user!.id } } })
    if (!done) return res.json({ survey: { id: s.id, question: s.question, options: parseJson<string[]>(s.options, []) } })
  }
  res.json({ survey: null })
})

publicExtrasRouter.post('/surveys/:id/answer', async (req, res) => {
  const id = parse(idParam, req.params.id)
  const { choice } = parse(z.object({ choice: z.number().int().min(0).max(9) }), req.body)
  const s = await prisma.survey.findUnique({ where: { id } })
  if (!s || !s.active) throw notFound('끝난 설문이에요.')
  if (choice >= parseJson<string[]>(s.options, []).length) throw bad('없는 보기예요.')
  await prisma.surveyAnswer.upsert({ where: { surveyId_userId: { surveyId: id, userId: req.user!.id } }, create: { surveyId: id, userId: req.user!.id, choice }, update: {} })
  res.json({ ok: true })
})

/** 휴대폰·PC 알림: remember this device's push token */
publicExtrasRouter.post('/push/token', async (req, res) => {
  const { token, on } = parse(z.object({ token: z.string().min(20).max(400), on: z.boolean().default(true) }), req.body)
  if (on) await prisma.pushToken.upsert({ where: { token }, create: { token, userId: req.user!.id }, update: { userId: req.user!.id } })
  else await prisma.pushToken.deleteMany({ where: { token } })
  res.json({ ok: true, serverReady: await pushReady() })
})

publicExtrasRouter.get('/patch-notes/latest', async (_req, res) => {
  const n = await prisma.patchNote.findFirst({ where: { published: true }, orderBy: { id: 'desc' } })
  res.json({ note: n ? { id: n.id, title: n.title, body: n.body, at: n.createdAt } : null })
})
