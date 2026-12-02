import { promises as fs } from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { promisify } from 'node:util'
import { Router, type Request } from 'express'
import { z } from 'zod'
import { PAPERS, TOOLS } from '../../../shared/constants.ts'
import { kstDateKey, kstMonthKey } from '../../../shared/progression.ts'
import { PAINT_GRID } from '../../../shared/battle.ts'
import { filterChat } from '../../../shared/text.ts'
import { loadPermissions, requirePerm } from '../auth.ts'
import { prisma, parseJson } from '../db.ts'
import { bad, forbidden, idParam, notFound, parse, recentErrors } from '../http.ts'
import { gate, loadTiers } from '../services/approvals.ts'
import { clearConfigCache, getRewards, live, loadLiveConfig, setLive } from '../services/config.ts'
import { adminLog, changeGems, notify } from '../services/economy.ts'
import { emitToUser } from '../services/hub.ts'
import { muteUser } from '../realtime/moderation.ts'
import { setExtraBanned } from '../../../shared/text.ts'

/** 관리자 센터 2차 추가 기능 */
export const adminMoreRouter = Router()
const me = (req: Request) => req.admin!
const superOnly = (req: Request) => { if (me(req).role !== 'SUPER_ADMIN') throw forbidden('최고 관리자(ree1203)만 할 수 있어요.') }
const DAY = 86_400_000

// ───────────── 🎚️ 기능 스위치 · 금액 규칙 · 알림 기준 · IP 차단 · 부하 · 오류 ─────────────
adminMoreRouter.get('/safety', (_req, res) => {
  res.json({ features: live.features, thresholds: live.thresholds, alerts: live.alerts, ipBans: live.ipBans, load: live.load })
})
adminMoreRouter.put('/features', requirePerm('server'), gate('feature.toggle'), async (req, res) => {
  const { features } = parse(z.object({ features: z.record(z.string(), z.boolean()) }), req.body)
  const before = live.features
  await setLive('features', { ...live.features, ...features })
  await adminLog(prisma, me(req).id, `기능 스위치: ${Object.entries(features).map(([k, v]) => `${k} ${v ? '켜기' : '끄기'}`).join(', ')}`, 'CONFIG', 'features', '', { method: 'PUT', path: '/features', body: { features: before } })
  res.json({ ok: true })
})
adminMoreRouter.put('/thresholds', gate('amount.rules'), async (req, res) => {
  superOnly(req)
  const { thresholds } = parse(z.object({ thresholds: z.record(z.string(), z.number().int().min(0).max(1_000_000)) }), req.body)
  await setLive('thresholds', thresholds)
  await adminLog(prisma, me(req).id, '금액 기준 승인 규칙 변경', 'CONFIG', 'thresholds', JSON.stringify(thresholds))
  res.json({ ok: true })
})
adminMoreRouter.put('/alerts', gate('alerts.edit'), async (req, res) => {
  superOnly(req)
  const b = parse(z.object({ reportsPerHour: z.number().int().min(0), errorsPerHour: z.number().int().min(0), coinsPerDay: z.number().int().min(0) }), req.body)
  await setLive('alerts', b)
  res.json({ ok: true })
})
adminMoreRouter.put('/ip-bans', requirePerm('users.ban'), gate('ip.ban'), async (req, res) => {
  const { ipBans } = parse(z.object({ ipBans: z.array(z.object({ ip: z.string().trim().regex(/^[0-9a-fA-F:.*]{3,45}$/, '접속 주소 형식이 달라요.'), reason: z.string().max(100), until: z.string().nullable() })).max(500) }), req.body)
  await setLive('ipBans', ipBans)
  await adminLog(prisma, me(req).id, `접속 차단 목록 ${ipBans.length}개`, 'CONFIG', 'ipBans', ipBans.map((b) => b.ip).join(', '))
  res.json({ ok: true })
})
adminMoreRouter.put('/load', requirePerm('server'), gate('server.load'), async (req, res) => {
  const { maxBattles } = parse(z.object({ maxBattles: z.number().int().min(1).max(500) }), req.body)
  await setLive('load', { maxBattles })
  await adminLog(prisma, me(req).id, `서버 부하 보호: 동시 전투 ${maxBattles}개`, 'CONFIG', 'load')
  res.json({ ok: true })
})
adminMoreRouter.get('/errors', requirePerm('server'), (_req, res) => { res.json({ errors: [...recentErrors].reverse() }) })

// ───────────── 👥 운영진: 임시 운영자 · 활동 통계 · 메모판 · 로그인 기록 ─────────────
adminMoreRouter.get('/staff-info', requirePerm('dashboard'), async (_req, res) => {
  const staff = await prisma.user.findMany({ where: { role: { not: 'USER' }, deletedAt: null }, select: { id: true, nickname: true, role: true, roleExpiresAt: true } })
  const since = new Date(Date.now() - 30 * DAY)
  const logs = await prisma.adminLog.findMany({ where: { createdAt: { gte: since } }, select: { adminId: true, action: true } })
  const asks = await prisma.approvalRequest.groupBy({ by: ['requesterId'], where: { createdAt: { gte: since } }, _count: { id: true } })
  const cat = (a: string) => (a.includes('신고') || a.includes('문의') ? 'reports' : a.includes('공지') || a.includes('알림') ? 'notices' : a.includes('정지') || a.includes('채팅') || a.includes('내보내') ? 'moderation' : a.includes('로그인') ? 'logins' : 'other')
  const stats = staff.map((s) => {
    const mine = logs.filter((l) => l.adminId === s.id)
    const by: Record<string, number> = {}
    for (const l of mine) by[cat(l.action)] = (by[cat(l.action)] ?? 0) + 1
    return { ...s, total: mine.length, ...by, approvals: asks.find((a) => a.requesterId === s.id)?._count.id ?? 0 }
  })
  const memos = await prisma.staffMemo.findMany({ orderBy: [{ pinned: 'desc' }, { id: 'desc' }], take: 100 })
  const logins = await prisma.loginHistory.findMany({ where: { userAgent: { startsWith: 'ADMIN' } }, orderBy: { id: 'desc' }, take: 80 })
  const nick = (id: number | null) => staff.find((s) => s.id === id)?.nickname ?? `#${id}`
  res.json({ stats, memos: memos.map((m) => ({ ...m, admin: nick(m.adminId) })), logins: logins.map((l) => ({ at: l.createdAt, admin: l.userId ? nick(l.userId) : l.username, ip: l.ip, success: l.success, reason: l.reason })) })
})
adminMoreRouter.post('/staff/:id/temp-role', gate('staff.temp'), async (req, res) => {
  superOnly(req)
  const id = parse(idParam, req.params.id)
  const { role, days } = parse(z.object({ role: z.enum(['MODERATOR', 'OPERATOR', 'ADMIN']), days: z.number().int().min(1).max(365) }), req.body)
  const until = new Date(Date.now() + days * DAY)
  await prisma.user.update({ where: { id }, data: { role, roleExpiresAt: until } })
  await notify(prisma, id, 'SYSTEM', `임시 운영자가 됐어요 (${days}일)`, `${until.toLocaleDateString('ko-KR')}까지 운영을 도와줘요!`)
  await adminLog(prisma, me(req).id, `임시 운영자 ${role} ${days}일`, 'USER', id)
  res.json({ ok: true })
})
adminMoreRouter.post('/memos', gate('staff.memo'), async (req, res) => {
  const { text } = parse(z.object({ text: z.string().trim().min(1).max(500) }), req.body)
  await prisma.staffMemo.create({ data: { adminId: me(req).id, text } })
  res.json({ ok: true })
})
adminMoreRouter.patch('/memos/:id', gate('staff.memo'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const b = parse(z.object({ pinned: z.boolean().optional(), remove: z.boolean().optional() }), req.body)
  if (b.remove) await prisma.staffMemo.delete({ where: { id } })
  else await prisma.staffMemo.update({ where: { id }, data: { pinned: b.pinned } })
  res.json({ ok: true })
})

// ───────────── 📥 처리함: 여러 명 · 답변 문구 · 예약 알림 · 휴지통 · AI 검사 · 1:1 메시지 ─────────────
adminMoreRouter.post('/users-bulk', requirePerm('users.suspend'), gate('user.bulk'), async (req, res) => {
  const b = parse(z.object({ ids: z.array(z.number().int()).min(1).max(500), action: z.enum(['suspend', 'unsuspend', 'tag', 'untag', 'mute', 'message']), days: z.number().int().min(1).max(365).optional(), tag: z.string().max(12).optional(), minutes: z.number().int().min(1).max(10080).optional(), text: z.string().max(500).optional(), reason: z.string().max(200).default('') }), req.body)
  const users = await prisma.user.findMany({ where: { id: { in: b.ids }, role: 'USER' }, select: { id: true } })
  for (const { id } of users) {
    if (b.action === 'suspend') { await prisma.user.update({ where: { id }, data: { status: 'SUSPENDED', suspendedUntil: new Date(Date.now() + (b.days ?? 1) * DAY), statusReason: b.reason } }); await prisma.session.deleteMany({ where: { userId: id, kind: 'GAME' } }) }
    if (b.action === 'unsuspend') await prisma.user.update({ where: { id }, data: { status: 'ACTIVE', suspendedUntil: null, statusReason: null } })
    if (b.action === 'tag' && b.tag) await prisma.userTag.upsert({ where: { userId_tag: { userId: id, tag: b.tag } }, create: { userId: id, tag: b.tag }, update: {} })
    if (b.action === 'untag' && b.tag) await prisma.userTag.deleteMany({ where: { userId: id, tag: b.tag } })
    if (b.action === 'mute') muteUser(id, b.minutes ?? 30)
    if (b.action === 'message' && b.text) { await prisma.staffMessage.create({ data: { userId: id, adminId: me(req).id, text: b.text } }); await notify(prisma, id, 'SYSTEM', '📨 운영팀 메시지가 왔어요', b.text.slice(0, 60)) }
  }
  await adminLog(prisma, me(req).id, `여러 명 처리: ${b.action} ${users.length}명`, 'USER', 'bulk', JSON.stringify({ ...b, ids: users.map((u) => u.id) }).slice(0, 500))
  res.json({ ok: true, count: users.length })
})
adminMoreRouter.get('/reply-templates', (_req, res) => { res.json({ templates: live.replyTemplates }) })
adminMoreRouter.put('/reply-templates', gate('reply.templates'), async (req, res) => {
  const { templates } = parse(z.object({ templates: z.array(z.object({ id: z.string().max(20), title: z.string().trim().min(1).max(30), text: z.string().trim().min(1).max(1000) })).max(50) }), req.body)
  await setLive('replyTemplates', templates)
  res.json({ ok: true })
})
adminMoreRouter.get('/scheduled-alerts', (_req, res) => { res.json({ alerts: live.scheduledAlerts }) })
adminMoreRouter.put('/scheduled-alerts', requirePerm('notices'), gate('alert.schedule'), async (req, res) => {
  const { alerts } = parse(z.object({ alerts: z.array(z.object({ id: z.string().max(20), at: z.string(), title: z.string().trim().min(1).max(40), message: z.string().trim().min(1).max(300), level: z.enum(['info', 'warning', 'danger']), sent: z.boolean() })).max(50) }), req.body)
  await setLive('scheduledAlerts', alerts)
  await adminLog(prisma, me(req).id, `알림 예약 ${alerts.filter((a) => !a.sent).length}개`, 'NOTICE', 'scheduled')
  res.json({ ok: true })
})
const TRASH = {
  weapon: { label: '무기', model: () => prisma.weapon, name: 'name' },
  notice: { label: '공지', model: () => prisma.notice, name: 'title' },
  event: { label: '이벤트', model: () => prisma.gameEvent, name: 'title' },
  mission: { label: '미션', model: () => prisma.mission, name: 'title' },
  contest: { label: '무기 대회', model: () => prisma.contest, name: 'title' },
} as const
adminMoreRouter.get('/trash', requirePerm('weapons.moderate'), async (_req, res) => {
  const since = new Date(Date.now() - 30 * DAY)
  const out = []
  for (const [kind, t] of Object.entries(TRASH)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = await (t.model() as any).findMany({ where: { deletedAt: { gte: since } }, orderBy: { deletedAt: 'desc' }, take: 100 })
    for (const r of rows as Record<string, unknown>[]) out.push({ kind, label: t.label, id: r.id, name: String(r[t.name] ?? ''), deletedAt: r.deletedAt })
  }
  res.json({ items: out })
})
adminMoreRouter.post('/trash/:kind/:id/restore', requirePerm('weapons.moderate'), gate('trash.restore'), async (req, res) => {
  const t = TRASH[req.params.kind as keyof typeof TRASH]
  if (!t) throw notFound('없는 종류예요.')
  const id = parse(idParam, req.params.id)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (t.model() as any).update({ where: { id }, data: { deletedAt: null } })
  await adminLog(prisma, me(req).id, `휴지통에서 되살리기: ${t.label}`, 'TRASH', `${req.params.kind}:${id}`)
  res.json({ ok: true })
})
adminMoreRouter.get('/flagged', requirePerm('weapons.moderate'), async (_req, res) => {
  const rows = await prisma.weapon.findMany({ where: { flagged: true, deletedAt: null }, orderBy: { id: 'desc' }, take: 50, include: { user: { select: { nickname: true } } } })
  res.json({ weapons: rows.map((w) => ({ id: w.id, name: w.name, owner: w.user.nickname, reason: w.flagReason, previewPng: w.previewPng, hidden: w.hidden })) })
})
adminMoreRouter.post('/flagged/:id', requirePerm('weapons.moderate'), gate('ai.flag'), async (req, res) => {
  const id = parse(idParam, req.params.id)
  const { hide } = parse(z.object({ hide: z.boolean() }), req.body)
  await prisma.weapon.update({ where: { id }, data: { flagged: false, ...(hide ? { hidden: true, hiddenReason: 'AI 자동 검사 후 운영진 확인' } : {}) } })
  await adminLog(prisma, me(req).id, hide ? 'AI 검사 그림 숨기기' : 'AI 검사 그림 괜찮음', 'WEAPON', id)
  res.json({ ok: true })
})
adminMoreRouter.get('/messages', requirePerm('support'), async (_req, res) => {
  const rows = await prisma.staffMessage.findMany({ orderBy: { id: 'desc' }, take: 500 })
  const threads = new Map<number, { userId: number; last: string; at: Date; unread: number }>()
  for (const m of rows) {
    const t = threads.get(m.userId) ?? { userId: m.userId, last: m.text, at: m.createdAt, unread: 0 }
    if (m.fromUser && !m.readAt) t.unread++
    threads.set(m.userId, t)
  }
  const users = await prisma.user.findMany({ where: { id: { in: [...threads.keys()] } }, select: { id: true, nickname: true } })
  res.json({ threads: [...threads.values()].map((t) => ({ ...t, nickname: users.find((u) => u.id === t.userId)?.nickname ?? '' })) })
})
adminMoreRouter.get('/messages/:userId', requirePerm('support'), async (req, res) => {
  const userId = parse(idParam, req.params.userId)
  const rows = await prisma.staffMessage.findMany({ where: { userId }, orderBy: { id: 'asc' }, take: 300 })
  await prisma.staffMessage.updateMany({ where: { userId, fromUser: true, readAt: null }, data: { readAt: new Date() } })
  res.json({ messages: rows })
})
adminMoreRouter.post('/messages/:userId', requirePerm('support'), gate('message.send'), async (req, res) => {
  const userId = parse(idParam, req.params.userId)
  const { text } = parse(z.object({ text: z.string().trim().min(1).max(1000) }), req.body)
  if (!(await prisma.user.findUnique({ where: { id: userId } }))) throw notFound('회원을 찾을 수 없어요.')
  await prisma.staffMessage.create({ data: { userId, adminId: me(req).id, text: filterChat(text) } })
  await notify(prisma, userId, 'SYSTEM', '📨 운영팀 메시지가 왔어요', text.slice(0, 60))
  emitToUser(userId, 'staff:message', {})
  await adminLog(prisma, me(req).id, '1:1 운영 메시지', 'USER', userId, text.slice(0, 100))
  res.json({ ok: true })
})
adminMoreRouter.get('/nicknames/:userId', requirePerm('users.view'), async (req, res) => {
  const userId = parse(idParam, req.params.userId)
  res.json({ history: await prisma.nicknameHistory.findMany({ where: { userId }, orderBy: { id: 'desc' } }) })
})

// ───────────── 🧭 분석: 흐름 · 재방문 · 시간대 · 맵 열지도 ─────────────
async function activeDays(since: Date) {
  const days = new Map<number, Set<string>>()
  const add = (id: number | null, d: Date) => { if (!id) return; if (!days.has(id)) days.set(id, new Set()); days.get(id)!.add(kstDateKey(d)) }
  for (const r of await prisma.loginHistory.findMany({ where: { createdAt: { gte: since }, success: true }, select: { userId: true, createdAt: true } })) add(r.userId, r.createdAt)
  for (const r of await prisma.matchParticipant.findMany({ where: { createdAt: { gte: since } }, select: { userId: true, createdAt: true } })) add(r.userId, r.createdAt)
  for (const r of await prisma.coinTransaction.findMany({ where: { createdAt: { gte: since } }, select: { userId: true, createdAt: true } })) add(r.userId, r.createdAt)
  return days
}
adminMoreRouter.get('/analytics/funnel', async (req, res) => {
  const days = Math.max(7, Math.min(180, Number(req.query.days) || 60))
  const since = new Date(Date.now() - days * DAY)
  const users = await prisma.user.findMany({ where: { createdAt: { gte: since }, deletedAt: null, role: 'USER' }, select: { id: true, createdAt: true, tutorialDone: true, weaponsCreated: true, totalGames: true } })
  const act = await activeDays(since)
  const back = (u: { id: number; createdAt: Date }) => [...(act.get(u.id) ?? [])].some((d) => d > kstDateKey(new Date(u.createdAt.getTime() + 6 * DAY)))
  const steps = [
    ['가입', users.length],
    ['튜토리얼 완료', users.filter((u) => u.tutorialDone).length],
    ['첫 무기 만들기', users.filter((u) => u.weaponsCreated > 0).length],
    ['첫 전투', users.filter((u) => u.totalGames > 0).length],
    ['전투 5판 이상', users.filter((u) => u.totalGames >= 5).length],
    ['일주일 뒤에도 접속', users.filter(back).length],
  ]
  res.json({ days, steps: steps.map(([name, count]) => ({ name, count })) })
})
adminMoreRouter.get('/analytics/retention', async (_req, res) => {
  const since = new Date(Date.now() - 45 * DAY)
  const users = await prisma.user.findMany({ where: { createdAt: { gte: since }, deletedAt: null, role: 'USER' }, select: { id: true, createdAt: true } })
  const act = await activeDays(since)
  const byDay = new Map<string, { date: string; users: number; d1: number; d7: number; d30: number }>()
  for (const u of users) {
    const d = kstDateKey(u.createdAt)
    const row = byDay.get(d) ?? { date: d, users: 0, d1: 0, d7: 0, d30: 0 }
    row.users++
    const set = act.get(u.id) ?? new Set()
    const on = (n: number) => set.has(kstDateKey(new Date(u.createdAt.getTime() + n * DAY)))
    if (on(1)) row.d1++
    if ([...Array(3)].some((_, i) => on(6 + i))) row.d7++
    if ([...Array(5)].some((_, i) => on(28 + i))) row.d30++
    byDay.set(d, row)
  }
  res.json({ cohorts: [...byDay.values()].sort((a, b) => b.date.localeCompare(a.date)) })
})
adminMoreRouter.get('/analytics/hours', async (_req, res) => {
  const since = new Date(Date.now() - 30 * DAY)
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0) as number[])
  for (const m of await prisma.match.findMany({ where: { startedAt: { gte: since } }, select: { startedAt: true } })) {
    const k = new Date(m.startedAt.getTime() + 9 * 3600_000)
    grid[k.getUTCDay()][k.getUTCHours()]++
  }
  res.json({ grid })
})
const gunzip = promisify(zlib.gunzip)
adminMoreRouter.get('/analytics/mapheat', async (req, res) => {
  const mapId = String(req.query.mapId ?? 'arena')
  const matches = await prisma.match.findMany({ where: { mapId }, orderBy: { id: 'desc' }, take: 40, select: { id: true } })
  const N = PAINT_GRID
  const walk = Array(N * N).fill(0) as number[], deaths = Array(N * N).fill(0) as number[]
  let half = 18, used = 0
  for (const { id } of matches) {
    const file = path.resolve(import.meta.dirname, '../../data/replays', `${id}.json.gz`)
    const buf = await fs.readFile(file).catch(() => null)
    if (!buf) continue
    const rep = JSON.parse((await gunzip(buf)).toString('utf8')) as { init: { customMap?: { half: number } }; frames: [number, { players: { id: string; x: number; z: number; alive: boolean }[] }][]; events: [number, { e: string; to?: string }[]][] }
    half = rep.init.customMap?.half ?? (await import('../../../shared/maps.ts')).MAPS[mapId]?.half ?? 18
    const cell = (x: number, z: number) => Math.max(0, Math.min(N - 1, Math.floor(((z + half) / (half * 2)) * N))) * N + Math.max(0, Math.min(N - 1, Math.floor(((x + half) / (half * 2)) * N)))
    rep.frames.forEach(([, s], i) => { if (i % 15 === 0) for (const p of s.players) if (p.alive) walk[cell(p.x, p.z)]++ })
    for (const [t, list] of rep.events) for (const e of list) if (e.e === 'kill' && e.to) {
      const f = rep.frames.reduce((best, fr) => (Math.abs(fr[0] - t) < Math.abs(best[0] - t) ? fr : best), rep.frames[0])
      const p = f[1].players.find((x) => x.id === e.to)
      if (p) deaths[cell(p.x, p.z)]++
    }
    used++
  }
  res.json({ mapId, replays: used, grid: N, walk, deaths })
})

// ───────────── 🎛️ 조절판 · 미리 보기 · 시즌 마감 · 도구·종이 · 자동 선물 · 설정 파일 ─────────────
adminMoreRouter.get('/rewards-plus', requirePerm('game'), async (_req, res) => {
  res.json({ rewardsPlus: live.rewardsPlus, battle: await getRewards() })
})
adminMoreRouter.put('/rewards-plus', requirePerm('game'), gate('rewards.plus'), async (req, res) => {
  const b = parse(z.object({ attendance: z.array(z.number().int().min(0).max(100000)).length(7), attendanceGems7: z.number().int().min(0).max(1000), minigamePerPoint: z.record(z.string(), z.number().min(0).max(1000)), minigameMax: z.number().int().min(0).max(100000), minigameDaily: z.number().int().min(0).max(50), themeCoins: z.number().int().min(0).max(100000), raidCoins: z.number().int().min(0).max(100000), raidGems: z.number().int().min(0).max(1000) }), req.body)
  const before = live.rewardsPlus
  await setLive('rewardsPlus', b)
  await adminLog(prisma, me(req).id, '확률·보상 조절판 변경', 'CONFIG', 'rewardsPlus', JSON.stringify(b), { method: 'PUT', path: '/rewards-plus', body: before })
  res.json({ ok: true })
})
adminMoreRouter.get('/preview', requirePerm('game'), (_req, res) => { res.json({ preview: live.preview, live: { balance: live.balance, ai: live.ai } }) })
adminMoreRouter.put('/preview', requirePerm('game'), gate('preview.edit'), async (req, res) => {
  const m = z.number().min(0.5).max(1.5)
  const b = parse(z.object({ on: z.boolean(), balance: z.record(z.string(), z.object({ damage: m, speed: m, defense: m })), ai: z.record(z.string(), z.record(z.string(), z.number().min(0).max(2))) }), req.body)
  await setLive('preview', b)
  await adminLog(prisma, me(req).id, `시험 모드 ${b.on ? '켜기' : '끄기'}`, 'CONFIG', 'preview')
  res.json({ ok: true })
})
adminMoreRouter.post('/preview/apply', requirePerm('game'), gate('preview.apply'), async (req, res) => {
  const beforeB = live.balance, beforeA = live.ai
  await setLive('balance', { ...live.balance, ...live.preview.balance })
  await setLive('ai', { ...live.ai, ...live.preview.ai })
  await setLive('preview', { ...live.preview, on: false })
  await adminLog(prisma, me(req).id, '시험 설정을 모두에게 적용', 'CONFIG', 'preview', '', { method: 'PUT', path: '/balance', body: { balance: beforeB } })
  void beforeA
  res.json({ ok: true })
})
const SEASON_PRIZES = [[3000, 50], [2000, 30], [1000, 20], [500, 5], [500, 5], [500, 5], [500, 5], [500, 5], [500, 5], [500, 5]]
async function seasonTop(key: string) {
  const [y, m] = key.split('-').map(Number)
  const start = new Date(Date.UTC(y, m - 1, 1) - 9 * 3600_000), end = new Date(Date.UTC(y, m, 1) - 9 * 3600_000)
  const rows = await prisma.matchParticipant.groupBy({ by: ['userId'], where: { userId: { not: null }, validParticipation: true, createdAt: { gte: start, lt: end } }, _sum: { score: true }, orderBy: { _sum: { score: 'desc' } }, take: 10 })
  const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId!) } }, select: { id: true, nickname: true } })
  return rows.map((r, i) => ({ rank: i + 1, userId: r.userId!, nickname: users.find((u) => u.id === r.userId)?.nickname ?? '', score: r._sum.score ?? 0, coins: SEASON_PRIZES[i][0], gems: SEASON_PRIZES[i][1] }))
}
adminMoreRouter.get('/season-close', requirePerm('game'), async (_req, res) => {
  const prev = kstMonthKey(new Date(Date.parse(kstMonthKey() + '-01T00:00:00+09:00') - DAY))
  res.json({ key: prev, closed: live.seasonClosed.includes(prev), top: await seasonTop(prev) })
})
adminMoreRouter.post('/season-close', requirePerm('game'), gate('season.close'), async (req, res) => {
  const { key } = parse(z.object({ key: z.string().regex(/^\d{4}-\d{2}$/) }), req.body)
  if (live.seasonClosed.includes(key)) throw bad('이미 마감한 시즌이에요.')
  if (key >= kstMonthKey()) throw bad('끝난 시즌만 마감할 수 있어요.')
  const top = await seasonTop(key)
  for (const t of top) {
    await prisma.$transaction(async (tx) => {
      await tx.mail.create({ data: { userId: t.userId, type: 'REWARD', title: `🏆 ${key} 시즌 ${t.rank}위 보상`, body: '지난 시즌 랭킹 보상이에요. 축하해요!', coins: t.coins } })
      if (t.gems) await changeGems(tx, t.userId, t.gems)
      await notify(tx, t.userId, 'REWARD', `🏆 시즌 ${t.rank}위 보상이 왔어요`, '우편함에서 받아 가세요.')
    })
  }
  await setLive('seasonClosed', [...live.seasonClosed, key])
  await adminLog(prisma, me(req).id, `시즌 마감 ${key} (${top.length}명 보상)`, 'SEASON', key)
  res.json({ ok: true, rewarded: top.length })
})
adminMoreRouter.get('/tools-papers', requirePerm('shop'), async (_req, res) => {
  const items = await prisma.item.findMany({ where: { category: 'TOOL' }, select: { id: true, name: true, price: true, onSale: true } })
  const papers = await prisma.paper.findMany({ orderBy: { sortOrder: 'asc' } })
  res.json({ tools: TOOLS.map((t) => ({ ...items.find((i) => i.id === t.itemId), toolId: t.id, desc: t.desc })), papers: papers.map((p) => ({ id: p.id, name: p.name, unlockLevel: p.unlockLevel, default: PAPERS.find((x) => x.id === p.id)?.unlockLevel })) })
})
adminMoreRouter.patch('/tools/:itemId', requirePerm('shop'), gate('tools.edit'), async (req, res) => {
  const b = parse(z.object({ price: z.number().int().min(0).max(1_000_000).optional(), onSale: z.boolean().optional() }), req.body)
  const id = String(req.params.itemId)
  const before = await prisma.item.findUnique({ where: { id } })
  if (!before || before.category !== 'TOOL') throw notFound('그림 도구가 아니에요.')
  await prisma.item.update({ where: { id }, data: b })
  await adminLog(prisma, me(req).id, `그림 도구 수정 ${before.name}`, 'ITEM', id, JSON.stringify(b), { method: 'PATCH', path: `/tools/${id}`, body: { price: before.price, onSale: before.onSale } })
  res.json({ ok: true })
})
adminMoreRouter.patch('/papers/:id', requirePerm('shop'), gate('tools.edit'), async (req, res) => {
  const { unlockLevel } = parse(z.object({ unlockLevel: z.number().int().min(1).max(99) }), req.body)
  const id = String(req.params.id)
  const before = await prisma.paper.findUnique({ where: { id } })
  if (!before) throw notFound('없는 종이예요.')
  await prisma.paper.update({ where: { id }, data: { unlockLevel } })
  await adminLog(prisma, me(req).id, `종이 열리는 레벨 ${before.name}: ${before.unlockLevel} → ${unlockLevel}`, 'PAPER', id, '', { method: 'PATCH', path: `/papers/${id}`, body: { unlockLevel: before.unlockLevel } })
  res.json({ ok: true })
})
adminMoreRouter.get('/gifts', requirePerm('users.economy'), (_req, res) => { res.json({ anniversary: live.anniversary, comeback: live.comeback }) })
adminMoreRouter.put('/gifts', requirePerm('users.economy'), gate('gifts.edit'), async (req, res) => {
  const g = z.object({ coins: z.number().int().min(0).max(100000), gems: z.number().int().min(0).max(1000) })
  const b = parse(z.object({ anniversary: z.object({ on: z.boolean(), d100: g, y1: g }), comeback: z.object({ on: z.boolean(), days: z.number().int().min(7).max(365) }).merge(g) }), req.body)
  await setLive('anniversary', b.anniversary)
  await setLive('comeback', b.comeback)
  await adminLog(prisma, me(req).id, '기념일·복귀 자동 선물 설정', 'CONFIG', 'gifts', JSON.stringify(b))
  res.json({ ok: true })
})
adminMoreRouter.get('/config-export', requirePerm('server'), async (req, res) => {
  const rows = await prisma.gameConfig.findMany()
  await adminLog(prisma, me(req).id, '설정 내보내기', 'CONFIG', 'export')
  res.json({ exportedAt: new Date().toISOString(), version: 1, rows: rows.map((r) => ({ key: r.key, value: parseJson(r.value, r.value) })) })
})
adminMoreRouter.post('/config-import', requirePerm('server'), gate('config.import'), async (req, res) => {
  superOnly(req)
  const { rows } = parse(z.object({ rows: z.array(z.object({ key: z.string().max(60), value: z.unknown() })).max(200) }), req.body)
  for (const r of rows) {
    const value = typeof r.value === 'string' ? r.value : JSON.stringify(r.value)
    await prisma.gameConfig.upsert({ where: { key: r.key }, create: { key: r.key, value }, update: { value } })
  }
  clearConfigCache()
  await loadLiveConfig()
  setExtraBanned(live.words)
  await loadTiers()
  await loadPermissions()
  await adminLog(prisma, me(req).id, `설정 가져오기 ${rows.length}개`, 'CONFIG', 'import')
  res.json({ ok: true, count: rows.length })
})
