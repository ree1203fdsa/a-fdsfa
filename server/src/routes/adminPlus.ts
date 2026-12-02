import { Router, type Request } from 'express'
import { z } from 'zod'
import { AI_DIFFICULTIES, WEAPON_INFO, WEAPON_TYPES } from '../../../shared/constants.ts'
import { kstDateKey } from '../../../shared/progression.ts'
import { SEASON_REWARDS, currentSeason } from '../../../shared/season.ts'
import { themeOf } from '../../../shared/dailyTheme.ts'
import { setExtraBanned } from '../../../shared/text.ts'
import { recoveryCode, requirePerm, sha256 } from '../auth.ts'
import { prisma, parseJson } from '../db.ts'
import { bad, forbidden, idParam, notFound, parse } from '../http.ts'
import { ADMIN_ACTIONS, decide, gate, runUndo, saveTiers, tierTable, type ActionKey } from '../services/approvals.ts'
import { live, setLive } from '../services/config.ts'
import { adminLog, changeGems, notify } from '../services/economy.ts'
import { backupStatus, runBackup } from '../services/firebaseBackup.ts'
import { kickUser } from '../services/hub.ts'
import { listBackups, localBackup, perf, scheduleRestore } from '../services/ops.ts'
import { activeBattles } from '../game/matches.ts'
import { activeRooms, closeRoomByCode } from '../realtime/rooms.ts'
import { onlineUsers } from '../realtime/presence.ts'
import { deleteLobbyMessage, lobbyHistory } from '../realtime/lobby.ts'
import { muteUser, mutedUntilOf } from '../realtime/moderation.ts'
import { addStars } from './season.ts'
import type { Server } from 'socket.io'

/** 관리자 센터 추가 기능 (all under /api/admin, after the dashboard permission check). */
export const adminPlusRouter = Router()
const me = (req: Request) => req.admin!
const superOnly = (req: Request) => { if (me(req).role !== 'SUPER_ADMIN') throw forbidden('최고 관리자(ree1203)만 할 수 있어요.') }
let ioRef: Server | null = null
export const setAdminIo = (io: Server) => { ioRef = io }
const DAY = 86_400_000
const kstDay = (d: Date) => kstDateKey(d)

// ───────────── 승인 요청 · 등급표 ─────────────
adminPlusRouter.get('/approvals', async (req, res) => {
  const status = String(req.query.status ?? 'PENDING')
  const rows = await prisma.approvalRequest.findMany({ where: status === 'ALL' ? {} : { status }, orderBy: { id: 'desc' }, take: 100 })
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => [r.requesterId, r.decidedById ?? 0]))] } }, select: { id: true, nickname: true, role: true } })
  const nick = (id: number | null) => users.find((u) => u.id === id)?.nickname ?? ''
  res.json({
    pending: await prisma.approvalRequest.count({ where: { status: 'PENDING' } }),
    rows: rows.map((r) => ({ ...r, actionName: ADMIN_ACTIONS[r.actionKey as ActionKey]?.name ?? r.actionKey, requester: nick(r.requesterId), decider: nick(r.decidedById) })),
  })
})
adminPlusRouter.post('/approvals/:id/:decision', async (req, res) => {
  superOnly(req)
  const id = parse(idParam, req.params.id)
  const approve = req.params.decision === 'approve'
  const { reason } = parse(z.object({ reason: z.string().max(200).default('') }), req.body ?? {})
  res.json(await decide(id, me(req).id, approve, reason))
})
adminPlusRouter.get('/tiers', (_req, res) => { res.json({ actions: tierTable() }) })
adminPlusRouter.put('/tiers', gate('perm.edit'), async (req, res) => {
  superOnly(req)
  const { tiers } = parse(z.object({ tiers: z.record(z.string(), z.string()) }), req.body)
  await saveTiers(tiers)
  await adminLog(prisma, me(req).id, '관리자 일 등급표 변경', 'CONFIG', 'adminTiers', JSON.stringify(tiers))
  res.json({ actions: tierTable() })
})

// ───────────── 📈 통계 대시보드 ─────────────
adminPlusRouter.get('/stats', async (req, res) => {
  const days = Math.max(7, Math.min(90, Number(req.query.days) || 30))
  const since = new Date(Date.now() - days * DAY)
  const [users, matches, parts, coins, logins] = await Promise.all([
    prisma.user.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
    prisma.match.findMany({ where: { startedAt: { gte: since } }, select: { startedAt: true, mapId: true } }),
    prisma.matchParticipant.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, userId: true, weaponSnapshot: true, result: true } }),
    prisma.coinTransaction.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, amount: true, refType: true, reason: true, userId: true } }),
    prisma.loginHistory.findMany({ where: { createdAt: { gte: since }, success: true }, select: { createdAt: true, userId: true } }),
  ])
  const series: Record<string, { date: string; signups: number; active: Set<number>; matches: number; coinsIn: number; coinsOut: number }> = {}
  for (let i = days - 1; i >= 0; i--) { const d = kstDay(new Date(Date.now() - i * DAY)); series[d] = { date: d, signups: 0, active: new Set(), matches: 0, coinsIn: 0, coinsOut: 0 } }
  for (const u of users) series[kstDay(u.createdAt)] && series[kstDay(u.createdAt)].signups++
  for (const m of matches) series[kstDay(m.startedAt)] && series[kstDay(m.startedAt)].matches++
  for (const p of parts) if (p.userId) series[kstDay(p.createdAt)]?.active.add(p.userId)
  for (const l of logins) if (l.userId) series[kstDay(l.createdAt)]?.active.add(l.userId)
  const sources: Record<string, { in: number; out: number }> = {}
  for (const c of coins) {
    const s = series[kstDay(c.createdAt)]
    if (s) { if (c.amount > 0) s.coinsIn += c.amount; else s.coinsOut -= c.amount }
    s?.active.add(c.userId)
    const group = c.refType === 'item' ? '상점 구매' : c.refType === 'admin' ? '운영 지급·회수' : c.refType === 'gems' ? '보석 바꾸기' : c.reason.includes('대전') ? '전투 보상' : c.reason.includes('미션') ? '미션' : c.reason.includes('출석') ? '출석' : c.reason.includes('시즌') ? '시즌 패스' : c.reason.includes('미니게임') ? '미니게임' : c.reason.includes('쿠폰') ? '쿠폰' : '기타'
    sources[group] ??= { in: 0, out: 0 }
    if (c.amount > 0) sources[group].in += c.amount; else sources[group].out -= c.amount
  }
  const weapons: Record<string, { uses: number; wins: number }> = {}
  for (const p of parts) {
    if (!p.userId) continue
    const t = parseJson<{ type?: string }>(p.weaponSnapshot, {}).type
    if (!t) continue
    weapons[t] ??= { uses: 0, wins: 0 }
    weapons[t].uses++
    if (p.result === 'WIN') weapons[t].wins++
  }
  const maps: Record<string, number> = {}
  for (const m of matches) maps[m.mapId] = (maps[m.mapId] ?? 0) + 1
  res.json({
    days,
    totals: { users: await prisma.user.count({ where: { deletedAt: null } }), weapons: await prisma.weapon.count({ where: { deletedAt: null } }), matches: await prisma.match.count() },
    series: Object.values(series).map((s) => ({ ...s, active: s.active.size })),
    weapons: Object.entries(weapons).map(([type, w]) => ({ type, name: WEAPON_INFO[type as keyof typeof WEAPON_INFO]?.name ?? type, emoji: WEAPON_INFO[type as keyof typeof WEAPON_INFO]?.emoji ?? '', ...w })).sort((a, b) => b.uses - a.uses),
    maps: Object.entries(maps).map(([mapId, plays]) => ({ mapId, plays })).sort((a, b) => b.plays - a.plays),
    sources: Object.entries(sources).map(([group, v]) => ({ group, ...v })).sort((a, b) => b.in + b.out - (a.in + a.out)),
  })
})

// ───────────── ⚖️ 무기 밸런스 · 🤖 AI 난이도 · 🌈 시즌 ─────────────
adminPlusRouter.get('/balance', requirePerm('game'), async (_req, res) => {
  const since = new Date(Date.now() - 30 * DAY)
  const parts = await prisma.matchParticipant.findMany({ where: { createdAt: { gte: since }, OR: [{ validParticipation: true }, { userId: null }] }, select: { weaponSnapshot: true, result: true, damage: true } })
  const stat: Record<string, { uses: number; wins: number; damage: number }> = {}
  for (const p of parts) {
    const t = parseJson<{ type?: string }>(p.weaponSnapshot, {}).type
    if (!t) continue
    stat[t] ??= { uses: 0, wins: 0, damage: 0 }
    stat[t].uses++
    stat[t].damage += p.damage
    if (p.result === 'WIN') stat[t].wins++
  }
  const total = Object.values(stat).reduce((a, s) => a + s.uses, 0) || 1
  res.json({
    weapons: WEAPON_TYPES.map((t) => ({
      type: t, name: WEAPON_INFO[t].name, emoji: WEAPON_INFO[t].emoji, uses: stat[t]?.uses ?? 0,
      useRate: Math.round(((stat[t]?.uses ?? 0) / total) * 1000) / 10,
      winRate: stat[t]?.uses ? Math.round((stat[t].wins / stat[t].uses) * 1000) / 10 : null,
      avgDamage: stat[t]?.uses ? Math.round(stat[t].damage / stat[t].uses) : null,
      mult: live.balance[t] ?? { damage: 1, speed: 1, defense: 1 },
    })),
    ai: AI_DIFFICULTIES.map((d) => ({ difficulty: d, ...live.ai[d] })),
  })
})
const mult = z.number().min(0.5).max(1.5)
adminPlusRouter.put('/balance', requirePerm('game'), gate('game.balance'), async (req, res) => {
  const { balance } = parse(z.object({ balance: z.record(z.string(), z.object({ damage: mult, speed: mult, defense: mult })) }), req.body)
  const before = live.balance
  await setLive('balance', Object.fromEntries(Object.entries(balance).filter(([t]) => (WEAPON_TYPES as readonly string[]).includes(t))))
  await adminLog(prisma, me(req).id, '무기 밸런스 배율 변경', 'CONFIG', 'balance', JSON.stringify(balance), { method: 'PUT', path: '/balance', body: { balance: before } })
  res.json({ ok: true })
})
const tune = z.number().min(0).max(1)
adminPlusRouter.put('/ai', requirePerm('game'), gate('game.ai'), async (req, res) => {
  const { ai } = parse(z.object({ ai: z.record(z.string(), z.object({ reaction: z.number().min(0.05).max(2).optional(), aimError: tune.optional(), attackRate: tune.optional(), block: tune.optional(), dodge: tune.optional() })) }), req.body)
  const before = live.ai
  await setLive('ai', ai)
  await adminLog(prisma, me(req).id, 'AI 난이도 조절', 'CONFIG', 'ai', JSON.stringify(ai), { method: 'PUT', path: '/ai', body: { ai: before } })
  res.json({ ok: true })
})
adminPlusRouter.get('/season-admin', requirePerm('game'), async (_req, res) => {
  const season = currentSeason()
  const top = await prisma.seasonPass.findMany({ where: { seasonKey: season.key }, orderBy: { stars: 'desc' }, take: 20 })
  const users = await prisma.user.findMany({ where: { id: { in: top.map((t) => t.userId) } }, select: { id: true, nickname: true } })
  res.json({ season, rewards: SEASON_REWARDS.map((r) => ({ ...r, ...live.season[r.tier] })), top: top.map((t) => ({ userId: t.userId, nickname: users.find((u) => u.id === t.userId)?.nickname, stars: t.stars })) })
})
adminPlusRouter.put('/season-admin/rewards', requirePerm('game'), gate('season.edit'), async (req, res) => {
  const { rewards } = parse(z.object({ rewards: z.record(z.string(), z.object({ coins: z.number().int().min(0).max(100000).optional(), xp: z.number().int().min(0).max(100000).optional(), gems: z.number().int().min(0).max(1000).optional() })) }), req.body)
  const before = live.season
  await setLive('season', rewards)
  await adminLog(prisma, me(req).id, '시즌 보상 수정', 'CONFIG', 'season', JSON.stringify(rewards), { method: 'PUT', path: '/season-admin/rewards', body: { rewards: before } })
  res.json({ ok: true })
})
adminPlusRouter.post('/season-admin/stars', requirePerm('game'), gate('season.edit'), async (req, res) => {
  const { userId, stars, reason } = parse(z.object({ userId: z.number().int(), stars: z.number().int().min(-500).max(500).refine((v) => v !== 0), reason: z.string().trim().min(2, '사유를 적어 주세요.').max(100) }), req.body)
  const key = currentSeason().key
  if (stars > 0) await prisma.$transaction((tx) => addStars(tx, userId, stars))
  else {
    const row = await prisma.seasonPass.findUnique({ where: { userId_seasonKey: { userId, seasonKey: key } } })
    if (row) await prisma.seasonPass.update({ where: { id: row.id }, data: { stars: Math.max(0, row.stars + stars) } })
  }
  await adminLog(prisma, me(req).id, `시즌 별 ${stars > 0 ? '지급' : '회수'} ${stars}`, 'USER', userId, reason, { method: 'POST', path: '/season-admin/stars', body: { userId, stars: -stars, reason: `되돌리기: ${reason}` } })
  res.json({ ok: true })
})

// ───────────── 🎨 오늘의 주제 ─────────────
adminPlusRouter.get('/themes', requirePerm('game'), (_req, res) => {
  const out = []
  for (let i = -1; i < 21; i++) {
    const date = kstDateKey(new Date(Date.now() + i * DAY))
    out.push({ date, auto: themeOf(date), override: live.themes[date] ?? null })
  }
  res.json({ days: out })
})
adminPlusRouter.put('/themes/:date', requirePerm('game'), gate('theme.edit'), async (req, res) => {
  const date = String(req.params.date)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad('날짜 형식이 달라요.')
  const body = parse(z.object({ word: z.string().trim().max(20), emoji: z.string().trim().max(8).default('🎨'), hint: z.string().trim().max(60).default('') }), req.body)
  const next = { ...live.themes }
  if (body.word) next[date] = body
  else delete next[date]
  // keep only recent/future days
  const cutoff = kstDateKey(new Date(Date.now() - 7 * DAY))
  for (const k of Object.keys(next)) if (k < cutoff) delete next[k]
  await setLive('themes', next)
  await adminLog(prisma, me(req).id, body.word ? `오늘의 주제 지정 ${date}: ${body.word}` : `오늘의 주제 자동으로 ${date}`, 'CONFIG', 'themes')
  res.json({ ok: true })
})

// ───────────── 🔴 실시간 운영실 ─────────────
adminPlusRouter.get('/live', async (_req, res) => {
  const online = onlineUsers()
  const users = await prisma.user.findMany({ where: { id: { in: online.map((o) => o.id) } }, select: { id: true, nickname: true, level: true, role: true } })
  res.json({
    online: online.map((o) => ({ ...o, ...users.find((u) => u.id === o.id), muted: mutedUntilOf(o.id) })),
    rooms: activeRooms().map((r) => ({ code: r.code, status: r.status, mapId: r.mapId, members: r.members.map((m) => m.nickname), isPublic: r.isPublic, party: r.party })),
    battles: activeBattles().map((b) => {
      const s = b.snapshot()
      return { matchId: b.matchId, mode: b.mode, rule: b.rule, mapId: b.map.id, mapName: b.map.name, remaining: s.remaining, score: s.score, practice: b.practice, players: b.fighters.map((f) => ({ id: f.id, name: f.info.name, team: f.team, bot: f.info.bot, hp: Math.round((f.hp / f.maxHp) * 100), alive: f.alive, kills: f.kills })) }
    }),
  })
})
adminPlusRouter.get('/live/battles/:id', async (req, res) => {
  const id = parse(idParam, req.params.id)
  const b = activeBattles().find((x) => x.matchId === id)
  if (!b) throw notFound('끝난 전투예요.')
  const s = b.snapshot()
  res.json({ half: b.map.half, obstacles: b.map.obstacles, players: b.fighters.map((f) => ({ id: f.id, name: f.info.name, team: f.team, boss: f.info.boss ?? false })), snap: s })
})
adminPlusRouter.post('/live/rooms/:code/close', gate('live.closeRoom'), async (req, res) => {
  const code = String(req.params.code)
  if (!ioRef || !(await closeRoomByCode(ioRef, code))) throw notFound('없는 방이에요.')
  await adminLog(prisma, me(req).id, '방 해산', 'ROOM', code)
  res.json({ ok: true })
})
adminPlusRouter.post('/live/kick/:id', requirePerm('users.suspend'), gate('user.kick'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const u = await prisma.user.findUnique({ where: { id } })
  if (!u) throw notFound('회원을 찾을 수 없어요.')
  if (u.role !== 'USER' && me(req).role !== 'SUPER_ADMIN') throw forbidden('운영진은 내보낼 수 없어요.')
  kickUser(id)
  await adminLog(prisma, me(req).id, '접속자 내보내기', 'USER', id)
  res.json({ ok: true })
})
adminPlusRouter.post('/live/mute/:id', requirePerm('users.suspend'), gate('user.mute'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const { minutes } = parse(z.object({ minutes: z.number().int().min(0).max(10080) }), req.body)
  muteUser(id, minutes)
  if (minutes) await notify(prisma, id, 'SECURITY', `운영진이 채팅을 ${minutes}분 동안 막았어요`, '바른 말을 써 주세요.')
  await adminLog(prisma, me(req).id, minutes ? `채팅 금지 ${minutes}분` : '채팅 금지 풀기', 'USER', id)
  res.json({ ok: true })
})

// ───────────── 💬 채팅 관리 ─────────────
adminPlusRouter.get('/chat', requirePerm('reports'), async (req, res) => {
  const q = String(req.query.q ?? '').trim()
  const lobby = lobbyHistory().filter((m) => !q || m.text.includes(q) || m.nickname.includes(q)).slice(-150).reverse()
  const guild = await prisma.guildMessage.findMany({ where: q ? { text: { contains: q } } : {}, orderBy: { id: 'desc' }, take: 100, include: { user: { select: { nickname: true } }, guild: { select: { name: true } } } })
  res.json({ lobby, guild: guild.map((g) => ({ id: g.id, userId: g.userId, nickname: g.user.nickname, guild: g.guild.name, text: g.text, at: g.createdAt })) })
})
adminPlusRouter.delete('/chat/:kind/:id', requirePerm('reports'), gate('chat.manage'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  if (req.params.kind === 'lobby') { if (!deleteLobbyMessage(id)) throw notFound('없는 메시지예요.') }
  else await prisma.guildMessage.delete({ where: { id } })
  await adminLog(prisma, me(req).id, '채팅 메시지 지우기', 'CHAT', `${req.params.kind}:${id}`)
  res.json({ ok: true })
})

// ───────────── 👤 회원 상세 카드 · 태그 · 메모 · 복구 ─────────────
adminPlusRouter.get('/member/:id', requirePerm('users.view'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const u = await prisma.user.findUnique({ where: { id } })
  if (!u) throw notFound('회원을 찾을 수 없어요.')
  const [tags, notes, logins, coins, weapons, matches, reportsOn, reportsBy, season, coupons, resets] = await Promise.all([
    prisma.userTag.findMany({ where: { userId: id } }),
    prisma.adminNote.findMany({ where: { userId: id }, orderBy: { id: 'desc' }, take: 30 }),
    prisma.loginHistory.findMany({ where: { userId: id }, orderBy: { id: 'desc' }, take: 15 }),
    prisma.coinTransaction.findMany({ where: { userId: id }, orderBy: { id: 'desc' }, take: 40 }),
    prisma.weapon.findMany({ where: { userId: id, deletedAt: null }, select: { id: true, name: true, type: true, level: true, hidden: true, createdAt: true }, orderBy: { id: 'desc' }, take: 30 }),
    prisma.matchParticipant.findMany({ where: { userId: id }, orderBy: { id: 'desc' }, take: 20 }),
    prisma.report.findMany({ where: { targetUserId: id }, orderBy: { id: 'desc' }, take: 20 }),
    prisma.report.count({ where: { reporterId: id } }),
    prisma.seasonPass.findUnique({ where: { userId_seasonKey: { userId: id, seasonKey: currentSeason().key } } }),
    prisma.couponUse.findMany({ where: { userId: id }, orderBy: { id: 'desc' }, take: 10 }),
    prisma.passwordResetRequest.findMany({ where: { userId: id }, orderBy: { id: 'desc' }, take: 5 }),
  ])
  const admins = await prisma.user.findMany({ where: { id: { in: notes.map((n) => n.adminId) } }, select: { id: true, nickname: true } })
  res.json({
    user: { id: u.id, username: u.username, nickname: u.nickname, email: u.email, emailVerified: u.emailVerified, level: u.level, xp: u.xp, coins: u.coins, gems: u.gems, role: u.role, status: u.status, suspendedUntil: u.suspendedUntil, statusReason: u.statusReason, totalGames: u.totalGames, wins: u.wins, losses: u.losses, failedLogins: u.failedLogins, lockedUntil: u.lockedUntil, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, hasRecovery: Boolean(u.recoveryCodeHash) },
    tags: tags.map((t) => t.tag),
    notes: notes.map((n) => ({ ...n, admin: admins.find((a) => a.id === n.adminId)?.nickname ?? '' })),
    logins: logins.map((l) => ({ at: l.createdAt, ip: l.ip, success: l.success, reason: l.reason, suspicious: l.suspicious })),
    coins, weapons,
    matches: matches.map((m) => ({ matchId: m.matchId, result: m.result, kills: m.kills, damage: m.damage, score: m.score, at: m.createdAt })),
    reportsOn, reportsBy, stars: season?.stars ?? 0, coupons, resets, muted: mutedUntilOf(id),
  })
})
adminPlusRouter.post('/member/:id/tags', requirePerm('users.view'), gate('user.tag'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const { tag, on } = parse(z.object({ tag: z.string().trim().min(1).max(12), on: z.boolean() }), req.body)
  if (on) await prisma.userTag.upsert({ where: { userId_tag: { userId: id, tag } }, create: { userId: id, tag }, update: {} })
  else await prisma.userTag.deleteMany({ where: { userId: id, tag } })
  await adminLog(prisma, me(req).id, `태그 ${on ? '붙이기' : '떼기'}: ${tag}`, 'USER', id)
  res.json({ ok: true })
})
adminPlusRouter.post('/member/:id/notes', requirePerm('users.view'), gate('user.tag'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const { text } = parse(z.object({ text: z.string().trim().min(1, '메모를 적어 주세요.').max(300) }), req.body)
  await prisma.adminNote.create({ data: { userId: id, adminId: me(req).id, text } })
  res.json({ ok: true })
})
adminPlusRouter.get('/tags', requirePerm('users.view'), async (_req, res) => {
  const rows = await prisma.userTag.groupBy({ by: ['tag'], _count: { tag: true } })
  res.json({ tags: rows.map((r) => ({ tag: r.tag, count: r._count.tag })) })
})
/** 계정 복구 도우미: a fresh one-time recovery code for the player (shown once). */
adminPlusRouter.post('/member/:id/recovery-code', requirePerm('users.password'), gate('user.recovery'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const u = await prisma.user.findUnique({ where: { id } })
  if (!u) throw notFound('회원을 찾을 수 없어요.')
  const code = recoveryCode()
  await prisma.user.update({ where: { id }, data: { recoveryCodeHash: sha256(code), failedLogins: 0, lockedUntil: null } })
  await adminLog(prisma, me(req).id, '복구 코드 새로 발급', 'USER', id)
  res.json({ code })
})

// ───────────── 🔍 의심 계정 찾기 ─────────────
adminPlusRouter.get('/suspicious', requirePerm('users.view'), async (_req, res) => {
  const since = new Date(Date.now() - 30 * DAY)
  const logins = await prisma.loginHistory.findMany({ where: { createdAt: { gte: since }, success: true, ip: { not: null } }, select: { ip: true, userId: true } })
  const byIp = new Map<string, Set<number>>()
  for (const l of logins) if (l.userId && l.ip) { if (!byIp.has(l.ip)) byIp.set(l.ip, new Set()); byIp.get(l.ip)!.add(l.userId) }
  const sameIp = [...byIp.entries()].filter(([, s]) => s.size >= 3).map(([ip, s]) => ({ ip: ip.replace(/\.\d+$/, '.*'), userIds: [...s] }))
  const day = new Date(Date.now() - DAY)
  const spikes = await prisma.coinTransaction.groupBy({ by: ['userId'], where: { createdAt: { gte: day }, amount: { gt: 0 }, NOT: { refType: 'admin' } }, _sum: { amount: true } })
  const coinSpike = spikes.filter((s) => (s._sum.amount ?? 0) >= 5000).map((s) => ({ userId: s.userId, coins24h: s._sum.amount ?? 0 }))
  const players = await prisma.user.findMany({ where: { deletedAt: null, totalGames: { gte: 10 } }, select: { id: true, wins: true, totalGames: true } })
  const highWin = players.filter((p) => p.wins / p.totalGames >= 0.9).map((p) => ({ userId: p.id, winRate: Math.round((p.wins / p.totalGames) * 100), games: p.totalGames }))
  const locked = await prisma.user.findMany({ where: { OR: [{ failedLogins: { gte: 5 } }, { lockedUntil: { gt: new Date() } }] }, select: { id: true, failedLogins: true } })
  const reported = await prisma.report.groupBy({ by: ['targetUserId'], where: { status: 'PENDING', targetUserId: { not: null } }, _count: { id: true } })
  const manyReports = reported.filter((r) => r._count.id >= 3).map((r) => ({ userId: r.targetUserId!, reports: r._count.id }))
  const ids = [...new Set([...sameIp.flatMap((s) => s.userIds), ...coinSpike.map((c) => c.userId), ...highWin.map((h) => h.userId), ...locked.map((l) => l.id), ...manyReports.map((m) => m.userId)])]
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, nickname: true, level: true, status: true } })
  res.json({ users, sameIp, coinSpike, highWin, locked: locked.map((l) => ({ userId: l.id, failedLogins: l.failedLogins })), manyReports })
})

// ───────────── 📤 단체 보상 ─────────────
const audience = z.object({ all: z.boolean().default(false), minLevel: z.coerce.number().int().min(1).optional(), maxLevel: z.coerce.number().int().min(1).optional(), tag: z.string().max(12).optional(), activeDays: z.coerce.number().int().min(1).max(365).optional() })
async function audienceIds(a: z.infer<typeof audience>) {
  const where: Record<string, unknown> = { deletedAt: null, status: { not: 'BANNED' } }
  if (a.minLevel || a.maxLevel) where.level = { ...(a.minLevel ? { gte: a.minLevel } : {}), ...(a.maxLevel ? { lte: a.maxLevel } : {}) }
  if (a.activeDays) where.lastLoginAt = { gte: new Date(Date.now() - a.activeDays * DAY) }
  let ids = (await prisma.user.findMany({ where, select: { id: true } })).map((u) => u.id)
  if (a.tag) {
    const tagged = new Set((await prisma.userTag.findMany({ where: { tag: a.tag } })).map((t) => t.userId))
    ids = ids.filter((id) => tagged.has(id))
  }
  if (!a.all && !a.minLevel && !a.maxLevel && !a.tag && !a.activeDays) throw bad('받을 사람 조건을 하나 이상 골라 주세요.')
  return ids
}
adminPlusRouter.get('/rewards/preview', requirePerm('users.economy'), async (req, res) => {
  const ids = await audienceIds(parse(audience, { ...req.query, all: req.query.all === 'true' }))
  res.json({ count: ids.length })
})
adminPlusRouter.post('/rewards/bulk', requirePerm('users.economy'), gate('reward.bulk'), async (req, res) => {
  const body = parse(audience.extend({ coins: z.number().int().min(0).max(100000).default(0), xp: z.number().int().min(0).max(100000).default(0), gems: z.number().int().min(0).max(1000).default(0), title: z.string().trim().min(1, '제목을 적어 주세요.').max(40), message: z.string().trim().max(300).default('') }), req.body)
  if (!body.coins && !body.xp && !body.gems) throw bad('보상을 하나 이상 넣어 주세요.')
  const ids = await audienceIds(body)
  for (const userId of ids) {
    await prisma.$transaction(async (tx) => {
      if (body.coins || body.xp) await tx.mail.create({ data: { userId, type: 'REWARD', title: body.title, body: body.message, coins: body.coins, xp: body.xp, expiresAt: new Date(Date.now() + 30 * DAY) } })
      if (body.gems) await changeGems(tx, userId, body.gems)
      await notify(tx, userId, 'REWARD', `🎁 ${body.title}`, body.message || '우편함에서 보상을 받아 가세요.')
    })
  }
  await adminLog(prisma, me(req).id, `단체 보상 ${ids.length}명`, 'REWARD', 'bulk', JSON.stringify({ ...body, count: ids.length }))
  res.json({ ok: true, count: ids.length })
})

// ───────────── 🎁 쿠폰 코드 ─────────────
adminPlusRouter.get('/coupons', requirePerm('shop'), async (_req, res) => {
  res.json({ coupons: await prisma.coupon.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }) })
})
adminPlusRouter.post('/coupons', requirePerm('shop'), gate('coupon.edit'), async (req, res) => {
  const b = parse(z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{4,20}$/, '쿠폰 코드는 영문 대문자·숫자 4~20자예요.'), title: z.string().trim().max(40).default(''), coins: z.number().int().min(0).max(100000).default(0), gems: z.number().int().min(0).max(1000).default(0), xp: z.number().int().min(0).max(100000).default(0), itemId: z.string().max(60).nullable().optional(), maxUses: z.number().int().min(1).nullable().optional(), startsAt: z.coerce.date().nullable().optional(), endsAt: z.coerce.date().nullable().optional() }), req.body)
  if (await prisma.coupon.findUnique({ where: { code: b.code } })) throw bad('이미 있는 쿠폰 코드예요.')
  const c = await prisma.coupon.create({ data: { ...b, itemId: b.itemId || null } })
  await adminLog(prisma, me(req).id, `쿠폰 만들기 ${b.code}`, 'COUPON', b.code, JSON.stringify(b), { method: 'PATCH', path: `/coupons/${b.code}`, body: { active: false } })
  res.json({ coupon: c })
})
adminPlusRouter.patch('/coupons/:code', requirePerm('shop'), gate('coupon.edit'), async (req, res) => {
  const { active } = parse(z.object({ active: z.boolean() }), req.body)
  await prisma.coupon.update({ where: { code: String(req.params.code) }, data: { active } })
  await adminLog(prisma, me(req).id, `쿠폰 ${active ? '켜기' : '끄기'} ${req.params.code}`, 'COUPON', String(req.params.code))
  res.json({ ok: true })
})

// ───────────── 🖼️ 배너 · 🚫 금지어 · 🗺️ 유저 맵 ─────────────
adminPlusRouter.get('/banners', requirePerm('notices'), (_req, res) => { res.json({ banners: live.banners }) })
adminPlusRouter.put('/banners', requirePerm('notices'), gate('banner.edit'), async (req, res) => {
  const { banners } = parse(z.object({ banners: z.array(z.object({ id: z.string().max(20), emoji: z.string().max(8), title: z.string().trim().min(1).max(30), text: z.string().trim().max(60), link: z.string().max(60).regex(/^(\/[\w\-/?=&]*)?$/, '링크는 /shop 처럼 게임 안 주소만 쓸 수 있어요.'), color: z.string().max(20), active: z.boolean() })).max(8) }), req.body)
  await setLive('banners', banners)
  await adminLog(prisma, me(req).id, '메인 배너 변경', 'CONFIG', 'banners')
  res.json({ ok: true })
})
adminPlusRouter.get('/words', requirePerm('reports'), (_req, res) => { res.json({ words: live.words, autoSanction: live.autoSanction }) })
adminPlusRouter.put('/words', requirePerm('reports'), gate('words.edit'), async (req, res) => {
  const b = parse(z.object({ words: z.array(z.string().trim().min(1).max(20)).max(500), autoSanction: z.object({ reports: z.number().int().min(0).max(50), minutes: z.number().int().min(0).max(10080) }) }), req.body)
  await setLive('words', [...new Set(b.words)])
  await setLive('autoSanction', b.autoSanction)
  setExtraBanned(live.words)
  await adminLog(prisma, me(req).id, '금지어·자동 제재 변경', 'CONFIG', 'words', `${b.words.length}개, 신고 ${b.autoSanction.reports}건 → ${b.autoSanction.minutes}분`)
  res.json({ ok: true })
})
adminPlusRouter.get('/maps-admin', requirePerm('weapons.moderate'), async (_req, res) => {
  const maps = await prisma.customMap.findMany({ where: { isPublic: true }, orderBy: [{ featured: 'desc' }, { plays: 'desc' }], take: 200, include: { user: { select: { nickname: true } } } })
  res.json({ maps: maps.map((m) => ({ id: m.id, name: m.name, theme: m.theme, plays: m.plays, hidden: m.hidden, featured: m.featured, owner: m.user.nickname, updatedAt: m.updatedAt })) })
})
adminPlusRouter.patch('/maps-admin/:id', requirePerm('weapons.moderate'), gate('map.manage'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const b = parse(z.object({ hidden: z.boolean().optional(), featured: z.boolean().optional() }), req.body)
  const before = await prisma.customMap.findUnique({ where: { id } })
  if (!before) throw notFound('맵을 찾을 수 없어요.')
  await prisma.customMap.update({ where: { id }, data: b })
  await adminLog(prisma, me(req).id, `유저 맵 ${b.hidden !== undefined ? (b.hidden ? '숨기기' : '보이기') : b.featured ? '추천' : '추천 해제'}`, 'MAP', id, '', { method: 'PATCH', path: `/maps-admin/${id}`, body: { hidden: before.hidden, featured: before.featured } })
  res.json({ ok: true })
})

// ───────────── 📮 설문 · 📝 업데이트 소식 ─────────────
adminPlusRouter.get('/surveys', requirePerm('notices'), async (_req, res) => {
  const list = await prisma.survey.findMany({ orderBy: { id: 'desc' }, take: 30 })
  const out = []
  for (const s of list) {
    const counts = await prisma.surveyAnswer.groupBy({ by: ['choice'], where: { surveyId: s.id }, _count: { choice: true } })
    const options = parseJson<string[]>(s.options, [])
    out.push({ ...s, options, results: options.map((_, i) => counts.find((c) => c.choice === i)?._count.choice ?? 0) })
  }
  res.json({ surveys: out })
})
adminPlusRouter.post('/surveys', requirePerm('notices'), gate('survey.edit'), async (req, res) => {
  const b = parse(z.object({ question: z.string().trim().min(2).max(100), options: z.array(z.string().trim().min(1).max(30)).min(2).max(6), endsAt: z.coerce.date().nullable().optional() }), req.body)
  const s = await prisma.survey.create({ data: { question: b.question, options: JSON.stringify(b.options), endsAt: b.endsAt ?? null } })
  await adminLog(prisma, me(req).id, '설문 만들기', 'SURVEY', s.id, b.question)
  res.json({ ok: true })
})
adminPlusRouter.patch('/surveys/:id', requirePerm('notices'), gate('survey.edit'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const { active } = parse(z.object({ active: z.boolean() }), req.body)
  await prisma.survey.update({ where: { id }, data: { active } })
  res.json({ ok: true })
})
adminPlusRouter.get('/patch-notes', requirePerm('notices'), async (_req, res) => {
  res.json({ notes: await prisma.patchNote.findMany({ orderBy: { id: 'desc' }, take: 30 }) })
})
adminPlusRouter.post('/patch-notes', requirePerm('notices'), gate('patch.edit'), async (req, res) => {
  const b = parse(z.object({ title: z.string().trim().min(2).max(60), body: z.string().trim().min(2).max(3000) }), req.body)
  const n = await prisma.patchNote.create({ data: b })
  await adminLog(prisma, me(req).id, '업데이트 소식 올리기', 'PATCH', n.id, b.title)
  res.json({ ok: true })
})
adminPlusRouter.patch('/patch-notes/:id', requirePerm('notices'), gate('patch.edit'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const { published } = parse(z.object({ published: z.boolean() }), req.body)
  await prisma.patchNote.update({ where: { id }, data: { published } })
  res.json({ ok: true })
})

// ───────────── 🏟️ 토너먼트 ─────────────
interface Match { a: string | null; b: string | null; winner: string | null }
function makeBracket(players: string[]): Match[][] {
  let size = 2
  while (size < players.length) size *= 2
  const seeded = [...players, ...Array(size - players.length).fill(null)] as (string | null)[]
  const rounds: Match[][] = [[]]
  for (let i = 0; i < size; i += 2) {
    const a = seeded[i], b = seeded[i + 1]
    rounds[0].push({ a, b, winner: a && !b ? a : !a && b ? b : null })
  }
  for (let n = size / 4; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, () => ({ a: null, b: null, winner: null })))
  return advance(rounds)
}
function advance(rounds: Match[][]) {
  for (let r = 0; r < rounds.length - 1; r++) {
    rounds[r].forEach((m, i) => {
      const next = rounds[r + 1][Math.floor(i / 2)]
      if (i % 2 === 0) next.a = m.winner
      else next.b = m.winner
    })
  }
  return rounds
}
adminPlusRouter.get('/tournaments', requirePerm('contests'), async (_req, res) => {
  const list = await prisma.tournament.findMany({ orderBy: { id: 'desc' }, take: 20 })
  res.json({ tournaments: list.map((t) => ({ ...t, players: parseJson<string[]>(t.players, []), bracket: parseJson<Match[][]>(t.bracket, []) })) })
})
adminPlusRouter.post('/tournaments', requirePerm('contests'), gate('contest.edit'), async (req, res) => {
  const b = parse(z.object({ title: z.string().trim().min(2).max(40), players: z.array(z.string().trim().min(1).max(12)).min(2).max(32), rewardCoins: z.number().int().min(0).max(100000).default(1000), rewardGems: z.number().int().min(0).max(1000).default(10) }), req.body)
  const players = [...new Set(b.players)].sort(() => Math.random() - 0.5)
  const t = await prisma.tournament.create({ data: { title: b.title, players: JSON.stringify(players), bracket: JSON.stringify(makeBracket(players)), rewardCoins: b.rewardCoins, rewardGems: b.rewardGems } })
  await adminLog(prisma, me(req).id, `토너먼트 만들기 ${b.title}`, 'TOURNAMENT', t.id)
  res.json({ ok: true })
})
adminPlusRouter.post('/tournaments/:id/result', requirePerm('contests'), gate('contest.edit'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const b = parse(z.object({ round: z.number().int().min(0), match: z.number().int().min(0), winner: z.string().nullable() }), req.body)
  const t = await prisma.tournament.findUnique({ where: { id } })
  if (!t || t.status === 'REWARDED') throw notFound('진행 중인 토너먼트가 아니에요.')
  const rounds = parseJson<Match[][]>(t.bracket, [])
  const m = rounds[b.round]?.[b.match]
  if (!m || (b.winner && b.winner !== m.a && b.winner !== m.b)) throw bad('그 경기에 없는 선수예요.')
  m.winner = b.winner
  // later rounds that depended on this match start over
  for (let r = b.round + 1; r < rounds.length; r++) for (const x of rounds[r]) x.winner = null
  advance(rounds)
  const champion = rounds.at(-1)?.[0]?.winner ?? null
  await prisma.tournament.update({ where: { id }, data: { bracket: JSON.stringify(rounds), winner: champion, status: champion ? 'DONE' : 'RUNNING' } })
  res.json({ ok: true, champion })
})
adminPlusRouter.post('/tournaments/:id/reward', requirePerm('contests'), gate('tournament.reward'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const t = await prisma.tournament.findUnique({ where: { id } })
  if (!t || t.status !== 'DONE' || !t.winner) throw bad('우승자가 정해진 토너먼트만 보상을 줄 수 있어요.')
  const u = await prisma.user.findFirst({ where: { nickname: t.winner, deletedAt: null } })
  if (!u) throw notFound(`"${t.winner}" 닉네임의 회원을 찾을 수 없어요.`)
  await prisma.$transaction(async (tx) => {
    await tx.mail.create({ data: { userId: u.id, type: 'REWARD', title: `🏆 ${t.title} 우승!`, body: '토너먼트 우승을 축하해요!', coins: t.rewardCoins } })
    if (t.rewardGems) await changeGems(tx, u.id, t.rewardGems)
    await notify(tx, u.id, 'REWARD', `🏆 ${t.title} 우승 보상`, '우편함에서 보상을 받아 가세요.')
    await tx.tournament.update({ where: { id }, data: { status: 'REWARDED' } })
  })
  await adminLog(prisma, me(req).id, `토너먼트 우승 보상 ${t.winner}`, 'TOURNAMENT', id)
  res.json({ ok: true })
})

// ───────────── ☁️ 백업 · 복원 · ⏰ 서버 일정 · 📊 성능 ─────────────
adminPlusRouter.get('/backups', requirePerm('server'), async (_req, res) => {
  res.json({ local: await listBackups(), firebase: backupStatus })
})
adminPlusRouter.post('/backups/now', requirePerm('server'), gate('backup.now'), async (req, res) => {
  const file = await localBackup('manual')
  void runBackup().catch(() => {})
  await adminLog(prisma, me(req).id, '지금 백업하기', 'SERVER', file)
  res.json({ ok: true, file })
})
adminPlusRouter.post('/backups/restore', requirePerm('server'), gate('backup.restore'), async (req, res) => {
  superOnly(req)
  const { file, confirm } = parse(z.object({ file: z.string().max(80), confirm: z.literal('되돌리기') }), req.body)
  await adminLog(prisma, me(req).id, `백업으로 되돌리기: ${file}`, 'SERVER', file)
  await localBackup('before-restore').catch(() => {})
  res.json({ ok: true, confirm })
  await scheduleRestore(file)
})
adminPlusRouter.get('/schedule', requirePerm('server'), (_req, res) => { res.json(live.schedule) })
adminPlusRouter.put('/schedule', requirePerm('server'), gate('server.schedule'), async (req, res) => {
  superOnly(req)
  const b = parse(z.object({ restartHour: z.number().int().min(0).max(23).nullable(), maintenance: z.object({ startAt: z.string(), endAt: z.string(), message: z.string().trim().min(1).max(200) }).nullable() }), req.body)
  if (b.maintenance && !(Date.parse(b.maintenance.endAt) > Date.parse(b.maintenance.startAt))) throw bad('점검 끝 시간이 시작보다 뒤여야 해요.')
  await setLive('schedule', b)
  await adminLog(prisma, me(req).id, '서버 일정 변경', 'SERVER', 'schedule', JSON.stringify(b))
  res.json({ ok: true })
})
adminPlusRouter.get('/perf', requirePerm('server'), (_req, res) => { res.json({ samples: perf }) })

// ───────────── 🧾 관리자 기록 검색 · 되돌리기 ─────────────
adminPlusRouter.get('/logs/search', requirePerm('logs'), async (req, res) => {
  const q = parse(z.object({ q: z.string().max(40).optional(), adminId: z.coerce.number().int().optional(), from: z.string().optional(), to: z.string().optional(), page: z.coerce.number().int().min(1).default(1) }), req.query)
  const where: Record<string, unknown> = {}
  if (q.q) where.OR = [{ action: { contains: q.q } }, { detail: { contains: q.q } }, { targetId: q.q }]
  if (q.adminId) where.adminId = q.adminId
  if (q.from || q.to) where.createdAt = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to + 'T23:59:59') } : {}) }
  const rows = await prisma.adminLog.findMany({ where, orderBy: { id: 'desc' }, skip: (q.page - 1) * 50, take: 50, include: { admin: { select: { nickname: true, role: true } } } })
  res.json({ rows: rows.map((r) => ({ id: r.id, at: r.createdAt, admin: r.admin.nickname, role: r.admin.role, action: r.action, targetType: r.targetType, targetId: r.targetId, detail: r.detail, canUndo: Boolean(r.undo) && !r.undoneAt, undoneAt: r.undoneAt })) })
})
adminPlusRouter.post('/logs/:id/undo', requirePerm('logs'), gate('log.undo'), async (req, res) => {
  superOnly(req)
  const id = parse(idParam, req.params.id)
  const row = await prisma.adminLog.findUnique({ where: { id } })
  if (!row?.undo || row.undoneAt) throw bad('되돌릴 수 없는 기록이에요.')
  const r = await runUndo(JSON.parse(row.undo), me(req).id)
  if (!r.ok) throw bad(`되돌리지 못했어요: ${r.text.slice(0, 120)}`)
  await prisma.adminLog.update({ where: { id }, data: { undoneAt: new Date() } })
  await adminLog(prisma, me(req).id, `되돌리기: ${row.action}`, row.targetType ?? undefined, row.targetId ?? undefined)
  res.json({ ok: true })
})

// ───────────── 🔐 관리자 2단계 로그인 ─────────────
adminPlusRouter.get('/2fa', (req, res) => { res.json({ on: live.admin2fa, myEmail: me(req).email, myEmailVerified: me(req).emailVerified }) })
adminPlusRouter.put('/2fa', gate('admin.2fa'), async (req, res) => {
  superOnly(req)
  const { on } = parse(z.object({ on: z.boolean() }), req.body)
  if (on && !(me(req).email && me(req).emailVerified)) throw bad('먼저 게임 설정 → 계정에서 내 이메일을 인증해 주세요. 인증 메일이 이 주소로 가요.')
  await setLive('admin2fa', on)
  await adminLog(prisma, me(req).id, `관리자 2단계 로그인 ${on ? '켜기' : '끄기'}`, 'CONFIG', 'admin2fa')
  res.json({ ok: true })
})
