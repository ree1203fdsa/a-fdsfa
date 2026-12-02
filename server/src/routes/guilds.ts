import { kstWeekKey } from '../../../shared/progression.ts'
import { live, setLive } from '../services/config.ts'
import { requireFeature } from '../services/config.ts'
import { Router } from 'express'
import { z } from 'zod'
import { containsBanned, filterChat } from '../../../shared/text.ts'
import { prisma } from '../db.ts'
import { bad, conflict, forbidden, idParam, notFound, parse, rateLimit } from '../http.ts'
import { changeCoins, changeGems, notify } from '../services/economy.ts'
import { emitToUser } from '../services/hub.ts'
import { isMuted } from '../realtime/moderation.ts'

export const GUILD_COST = 1000
export const GUILD_MAX = 20
const EMBLEMS = ['🛡️', '⚔️', '🐉', '🦁', '🦅', '🔥', '❄️', '⚡', '🌈', '👑', '🎨', '🌙', '⭐', '🍀', '💎', '🐺'] as const
const COLORS = ['#ff3b4e', '#ff9f1c', '#ffd23f', '#3ddc84', '#1fb5a8', '#2e86ff', '#7b5cff', '#ff5fa2', '#1c1c24'] as const
const NAME_RE = /^[가-힣A-Za-z0-9 _]{2,12}$/

export const guildsRouter = Router()
guildsRouter.use((req, _res, next) => { if (req.method !== 'GET') requireFeature('guild'); next() })

/** Sum of members' battle scores = guild score. */
async function scores(guildIds: number[]) {
  if (!guildIds.length) return new Map<number, { score: number; members: number }>()
  const rows = await prisma.guildMember.findMany({ where: { guildId: { in: guildIds } }, select: { guildId: true, user: { select: { battleScore: true } } } })
  const m = new Map<number, { score: number; members: number }>()
  for (const r of rows) {
    const e = m.get(r.guildId) ?? { score: 0, members: 0 }
    e.score += r.user.battleScore
    e.members++
    m.set(r.guildId, e)
  }
  return m
}

async function memberIds(guildId: number) {
  return (await prisma.guildMember.findMany({ where: { guildId }, select: { userId: true } })).map((m) => m.userId)
}

async function pushToGuild(guildId: number, event: string, payload: unknown) {
  for (const id of await memberIds(guildId)) emitToUser(id, event, payload)
}

// list / search (with score), plus my guild id
guildsRouter.get('/', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 12)
  const guilds = await prisma.guild.findMany({ where: q ? { name: { contains: q } } : {}, take: 50, orderBy: { createdAt: 'desc' } })
  const sc = await scores(guilds.map((g) => g.id))
  const list = guilds.map((g) => ({ id: g.id, name: g.name, emblem: g.emblem, color: g.color, description: g.description, joinOpen: g.joinOpen, ...(sc.get(g.id) ?? { score: 0, members: 0 }) }))
  list.sort((a, b) => b.score - a.score)
  const mine = await prisma.guildMember.findUnique({ where: { userId: req.user!.id } })
  res.json({ guilds: list, myGuildId: mine?.guildId ?? null, cost: GUILD_COST, max: GUILD_MAX, emblems: EMBLEMS, colors: COLORS })
})

// guild ranking (top 50 by total battle score)
guildsRouter.get('/ranking', async (_req, res) => {
  const guilds = await prisma.guild.findMany({ select: { id: true, name: true, emblem: true, color: true } })
  const sc = await scores(guilds.map((g) => g.id))
  const list = guilds.map((g) => ({ ...g, ...(sc.get(g.id) ?? { score: 0, members: 0 }) })).sort((a, b) => b.score - a.score).slice(0, 50)
  res.json({ ranking: list.map((g, i) => ({ rank: i + 1, ...g })) })
})

// my guild in detail
guildsRouter.get('/mine', async (req, res) => {
  const me = await prisma.guildMember.findUnique({ where: { userId: req.user!.id } })
  if (!me) return res.json({ guild: null })
  const g = await prisma.guild.findUniqueOrThrow({
    where: { id: me.guildId },
    include: {
      members: { include: { user: { select: { id: true, nickname: true, level: true, battleScore: true, wins: true } } }, orderBy: { joinedAt: 'asc' } },
      messages: { orderBy: { createdAt: 'desc' }, take: 60, include: { user: { select: { nickname: true } } } },
    },
  })
  const all = await prisma.guild.findMany({ select: { id: true } })
  const sc = await scores(all.map((x) => x.id))
  const myScore = sc.get(g.id)?.score ?? 0
  const rank = 1 + [...sc.entries()].filter(([id, v]) => id !== g.id && v.score > myScore).length
  res.json({
    guild: {
      id: g.id, name: g.name, emblem: g.emblem, color: g.color, description: g.description, joinOpen: g.joinOpen, leaderId: g.leaderId, createdAt: g.createdAt,
      score: myScore, rank, max: GUILD_MAX, myRole: me.role,
      members: g.members.map((m) => ({ userId: m.userId, nickname: m.user.nickname, level: m.user.level, battleScore: m.user.battleScore, wins: m.user.wins, role: m.role, joinedAt: m.joinedAt })),
      messages: g.messages.reverse().map((m) => ({ id: m.id, userId: m.userId, nickname: m.user.nickname, text: m.text, at: m.createdAt })),
    },
  })
})

const createSchema = z.object({
  name: z.string().trim(),
  emblem: z.enum(EMBLEMS),
  color: z.enum(COLORS),
  description: z.string().trim().max(60).default(''),
})

guildsRouter.post('/', rateLimit('guild-create', 5, 3600_000), async (req, res) => {
  const body = parse(createSchema, req.body)
  if (!NAME_RE.test(body.name)) throw bad('길드 이름은 2~12자의 한글, 영문, 숫자, 공백, _만 쓸 수 있어요.')
  if (containsBanned(body.name) || containsBanned(body.description)) throw bad('사용할 수 없는 단어가 들어 있어요.')
  const userId = req.user!.id
  const g = await prisma.$transaction(async (tx) => {
    if (await tx.guildMember.findUnique({ where: { userId } })) throw conflict('이미 길드에 들어가 있어요.')
    if (await tx.guild.findUnique({ where: { name: body.name } })) throw conflict('이미 있는 길드 이름이에요.')
    await changeCoins(tx, userId, -GUILD_COST, '길드 만들기', 'GUILD')
    const g = await tx.guild.create({ data: { ...body, description: filterChat(body.description), leaderId: userId } })
    await tx.guildMember.create({ data: { guildId: g.id, userId, role: 'LEADER' } })
    return g
  })
  res.json({ id: g.id })
})

guildsRouter.post('/:id/join', async (req, res) => {
  const id = parse(idParam, req.params.id)
  const userId = req.user!.id
  const g = await prisma.guild.findUnique({ where: { id } })
  if (!g) throw notFound('길드를 찾을 수 없어요.')
  if (!g.joinOpen) throw forbidden('지금은 가입을 받지 않는 길드예요.')
  await prisma.$transaction(async (tx) => {
    if (await tx.guildMember.findUnique({ where: { userId } })) throw conflict('이미 길드에 들어가 있어요.')
    if ((await tx.guildMember.count({ where: { guildId: id } })) >= GUILD_MAX) throw conflict('길드 인원이 가득 찼어요.')
    await tx.guildMember.create({ data: { guildId: id, userId } })
  })
  await notify(prisma, g.leaderId, 'GUILD', `${req.user!.nickname}님이 길드에 들어왔어요!`)
  await pushToGuild(id, 'guild:update', { guildId: id })
  res.json({ ok: true })
})

guildsRouter.post('/leave', async (req, res) => {
  const userId = req.user!.id
  const me = await prisma.guildMember.findUnique({ where: { userId } })
  if (!me) throw notFound('들어가 있는 길드가 없어요.')
  await prisma.$transaction(async (tx) => {
    await tx.guildMember.delete({ where: { userId } })
    const rest = await tx.guildMember.findMany({ where: { guildId: me.guildId }, orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }] })
    if (!rest.length) {
      await tx.guild.delete({ where: { id: me.guildId } })
    } else if (me.role === 'LEADER') {
      // leadership passes to an officer if there is one, otherwise the longest-standing member
      const next = rest.find((m) => m.role === 'OFFICER') ?? rest[0]
      await tx.guildMember.update({ where: { id: next.id }, data: { role: 'LEADER' } })
      await tx.guild.update({ where: { id: me.guildId }, data: { leaderId: next.userId } })
    }
  })
  await pushToGuild(me.guildId, 'guild:update', { guildId: me.guildId })
  res.json({ ok: true })
})

guildsRouter.post('/members/:userId/role', async (req, res) => {
  const target = parse(idParam, req.params.userId)
  const { role } = parse(z.object({ role: z.enum(['OFFICER', 'MEMBER', 'LEADER']) }), req.body)
  const me = await prisma.guildMember.findUnique({ where: { userId: req.user!.id } })
  const t = await prisma.guildMember.findUnique({ where: { userId: target } })
  if (!me || me.role !== 'LEADER') throw forbidden('길드장만 직책을 바꿀 수 있어요.')
  if (!t || t.guildId !== me.guildId || t.userId === me.userId) throw notFound('길드원을 찾을 수 없어요.')
  await prisma.$transaction(async (tx) => {
    if (role === 'LEADER') {
      await tx.guildMember.update({ where: { id: me.id }, data: { role: 'OFFICER' } })
      await tx.guild.update({ where: { id: me.guildId }, data: { leaderId: target } })
    }
    await tx.guildMember.update({ where: { id: t.id }, data: { role } })
  })
  await pushToGuild(me.guildId, 'guild:update', { guildId: me.guildId })
  res.json({ ok: true })
})

guildsRouter.post('/members/:userId/kick', async (req, res) => {
  const target = parse(idParam, req.params.userId)
  const me = await prisma.guildMember.findUnique({ where: { userId: req.user!.id } })
  const t = await prisma.guildMember.findUnique({ where: { userId: target } })
  if (!me || (me.role !== 'LEADER' && me.role !== 'OFFICER')) throw forbidden('길드장이나 부길드장만 내보낼 수 있어요.')
  if (!t || t.guildId !== me.guildId || t.userId === me.userId) throw notFound('길드원을 찾을 수 없어요.')
  if (t.role === 'LEADER' || (me.role === 'OFFICER' && t.role === 'OFFICER')) throw forbidden('이 길드원은 내보낼 수 없어요.')
  await prisma.guildMember.delete({ where: { id: t.id } })
  await notify(prisma, target, 'GUILD', '길드에서 내보내졌어요.')
  await pushToGuild(me.guildId, 'guild:update', { guildId: me.guildId })
  emitToUser(target, 'guild:update', { guildId: null })
  res.json({ ok: true })
})

guildsRouter.patch('/mine', async (req, res) => {
  const body = parse(z.object({ description: z.string().trim().max(60).optional(), joinOpen: z.boolean().optional(), emblem: z.enum(EMBLEMS).optional(), color: z.enum(COLORS).optional() }), req.body)
  const me = await prisma.guildMember.findUnique({ where: { userId: req.user!.id } })
  if (!me || me.role !== 'LEADER') throw forbidden('길드장만 길드 정보를 바꿀 수 있어요.')
  if (body.description && containsBanned(body.description)) throw bad('사용할 수 없는 단어가 들어 있어요.')
  await prisma.guild.update({ where: { id: me.guildId }, data: { ...body, ...(body.description !== undefined ? { description: filterChat(body.description) } : {}) } })
  await pushToGuild(me.guildId, 'guild:update', { guildId: me.guildId })
  res.json({ ok: true })
})

guildsRouter.post('/chat', rateLimit('guild-chat', 20, 30_000), async (req, res) => {
  const { text } = parse(z.object({ text: z.string().trim().min(1, '메시지를 입력해 주세요.').max(120) }), req.body)
  const userId = req.user!.id
  if (isMuted(userId)) throw forbidden('운영진이 잠시 채팅을 막았어요.')
  const me = await prisma.guildMember.findUnique({ where: { userId } })
  if (!me) throw notFound('들어가 있는 길드가 없어요.')
  const m = await prisma.guildMessage.create({ data: { guildId: me.guildId, userId, text: filterChat(text) } })
  const msg = { id: m.id, userId, nickname: req.user!.nickname, text: m.text, at: m.createdAt }
  await pushToGuild(me.guildId, 'guild:chat', msg)
  res.json({ message: msg })
})

// ── 길드전: every week, members' battle results add up (win 3, draw 1). Top 3 guilds get rewards on Monday. ──
const WEEK_MS = 7 * 86_400_000
function weekRange(key: string) {
  const start = new Date(Date.parse(key.slice(1) + 'T00:00:00+09:00'))
  return { start, end: new Date(start.getTime() + WEEK_MS) }
}
export async function warStandings(key = kstWeekKey()) {
  const { start, end } = weekRange(key)
  const members = await prisma.guildMember.findMany({ select: { userId: true, guildId: true } })
  const byUser = new Map(members.map((m) => [m.userId, m.guildId]))
  const parts = await prisma.matchParticipant.findMany({ where: { userId: { in: [...byUser.keys()] }, validParticipation: true, createdAt: { gte: start, lt: end } }, select: { userId: true, result: true } })
  const pts = new Map<number, { points: number; wins: number; games: number }>()
  for (const p of parts) {
    const g = byUser.get(p.userId!)
    if (!g) continue
    const row = pts.get(g) ?? { points: 0, wins: 0, games: 0 }
    row.games++
    if (p.result === 'WIN') { row.points += 3; row.wins++ } else if (p.result === 'DRAW') row.points += 1
    pts.set(g, row)
  }
  const guilds = await prisma.guild.findMany({ where: { id: { in: [...pts.keys()] } }, select: { id: true, name: true, emblem: true, color: true, trophies: true } })
  return guilds.map((g) => ({ ...g, ...pts.get(g.id)! })).sort((a, b) => b.points - a.points || b.wins - a.wins).map((g, i) => ({ rank: i + 1, ...g }))
}
guildsRouter.get('/war', async (req, res) => {
  const key = kstWeekKey()
  const standings = await warStandings(key)
  const me = await prisma.guildMember.findUnique({ where: { userId: req.user!.id } })
  res.json({ week: key, endsAt: weekRange(key).end, standings: standings.slice(0, 30), mine: me ? standings.find((s) => s.id === me.guildId) ?? null : null, prizes: WAR_PRIZES })
})
export const WAR_PRIZES = [{ coins: 1000, gems: 10 }, { coins: 600, gems: 5 }, { coins: 300, gems: 3 }]
/** Called by the timer: rewards last week's top 3 guilds once. */
export async function closeGuildWar() {
  const last = kstWeekKey(new Date(Date.now() - WEEK_MS))
  if (live.guildWarDone.includes(last)) return
  const top = (await warStandings(last)).slice(0, 3)
  for (const [i, g] of top.entries()) {
    const prize = WAR_PRIZES[i]
    const members = await prisma.guildMember.findMany({ where: { guildId: g.id }, select: { userId: true } })
    for (const m of members) {
      await prisma.$transaction(async (tx) => {
        await tx.mail.create({ data: { userId: m.userId, type: 'REWARD', title: `⚔️ 길드전 ${i + 1}위 보상`, body: `${g.name} 길드가 지난주 길드전 ${i + 1}위를 했어요!`, coins: prize.coins } })
        await changeGems(tx, m.userId, prize.gems)
        await notify(tx, m.userId, 'GUILD', `⚔️ 길드전 ${i + 1}위!`, '우편함에서 보상을 받아 가세요.')
      })
    }
    if (i === 0) await prisma.guild.update({ where: { id: g.id }, data: { trophies: { increment: 1 } } })
  }
  await setLive('guildWarDone', [...live.guildWarDone, last].slice(-20))
}
