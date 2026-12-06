import { existsSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { BattlePlayerInfo } from '../../../shared/battle.ts'
import { kstDateKey } from '../../../shared/progression.ts'
import { prisma } from '../db.ts'
import { recentErrors } from '../http.ts'
import { activeBattles } from '../game/matches.ts'
import { live } from './config.ts'
import { changeGems, grant, notify } from './economy.ts'
import { emitAll, emitToUser } from './hub.ts'
import { VISION_MODEL, aiAvailable } from './ai.ts'

/** 감시·자동화: alerts for ree1203, the overload queue, test-mode battles, drawing checks and automatic gifts. */

const DATA = path.resolve(import.meta.dirname, '../../data')
const RUNNING = path.join(DATA, 'running.flag')

async function tellSupers(title: string, body: string) {
  const supers = await prisma.user.findMany({ where: { role: 'SUPER_ADMIN', deletedAt: null }, select: { id: true } })
  for (const s of supers) {
    await notify(prisma, s.id, 'ADMIN', title, body)
    emitToUser(s.id, 'admin:warning', { title, body })
  }
}

// ── 접속 차단 목록 ──
export function isIpBanned(ip: string | undefined) {
  if (!ip) return false
  const clean = ip.replace(/^::ffff:/, '')
  const now = Date.now()
  return live.ipBans.some((b) => (b.ip === clean || (b.ip.endsWith('*') && clean.startsWith(b.ip.slice(0, -1)))) && (!b.until || Date.parse(b.until) > now))
}

// ── 서버 부하 보호: when too many battles are running, new ones wait in line ──
const waiting = new Map<number, number>()
/** 0 = go ahead; otherwise the player's place in line. */
export function queueSpot(userId: number) {
  const now = Date.now()
  for (const [id, t] of waiting) if (now - t > 30_000) waiting.delete(id) // gave up
  if (activeBattles().length < live.load.maxBattles) {
    const first = [...waiting.entries()].sort((a, b) => a[1] - b[1])[0]
    if (!first || first[0] === userId) { waiting.delete(userId); return 0 }
  }
  if (!waiting.has(userId)) waiting.set(userId, now)
  else waiting.set(userId, Math.min(waiting.get(userId)!, now))
  return [...waiting.entries()].sort((a, b) => a[1] - b[1]).findIndex(([id]) => id === userId) + 1
}

// ── 미리 보기 서버: staff/tester-only battles use the preview balance & AI ──
export async function tuningFor(players: BattlePlayerInfo[]) {
  const humans = players.filter((p) => p.userId)
  if (live.preview.on && humans.length) {
    const ids = humans.map((p) => p.userId!)
    const staff = await prisma.user.count({ where: { id: { in: ids }, role: { not: 'USER' } } })
    const testers = await prisma.userTag.count({ where: { userId: { in: ids }, tag: '테스터' } })
    const ok = await Promise.all(ids.map(async (id) => (await prisma.user.findUnique({ where: { id }, select: { role: true } }))?.role !== 'USER' || Boolean(await prisma.userTag.findUnique({ where: { userId_tag: { userId: id, tag: '테스터' } } }))))
    if (ok.every(Boolean) && staff + testers > 0) return { balance: { ...live.balance, ...live.preview.balance }, ai: { ...live.ai, ...live.preview.ai } as Record<string, Record<string, number>> }
  }
  return { balance: live.balance, ai: live.ai as Record<string, Record<string, number>> }
}

// ── 그림 자동 검사: the local AI looks at new drawings one at a time ──
const checkQueue: number[] = []
let checking = false
export function checkDrawing(weaponId: number) {
  checkQueue.push(weaponId)
  void runChecks()
}
async function runChecks() {
  if (checking) return
  checking = true
  try {
    while (checkQueue.length) {
      const id = checkQueue.shift()!
      if (!(await aiAvailable())) { checkQueue.length = 0; break }
      const w = await prisma.weapon.findUnique({ where: { id }, select: { previewPng: true } })
      const png = w?.previewPng?.replace(/^data:image\/png;base64,/, '')
      if (!png) continue
      try {
        const r = await fetch((process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434') + '/api/chat', {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(90_000),
          body: JSON.stringify({
            model: VISION_MODEL, stream: false, format: 'json', keep_alive: '5m', options: { temperature: 0, num_predict: 80 },
            messages: [{ role: 'user', images: [png], content: 'This is a drawing made by a player in a kids-friendly game. Answer in JSON {"bad": true|false, "reason": "short Korean reason"}. bad=true only if it clearly shows sexual content, private body parts, gore, hate symbols (e.g. swastika) or written insults/slurs. Normal weapons, monsters, blood-free fights are NOT bad.' }],
          }),
        })
        const j = (await r.json()) as { message?: { content?: string } }
        const v = JSON.parse(j.message?.content ?? '{}') as { bad?: boolean; reason?: string }
        if (v.bad) {
          await prisma.weapon.update({ where: { id }, data: { flagged: true, flagReason: String(v.reason ?? 'AI가 확인을 요청했어요').slice(0, 100) } })
          await tellSupers('🤖 그림 자동 검사: 확인이 필요한 그림', `무기 #${id} · ${v.reason ?? ''}`)
        }
      } catch { /* AI busy or broken answer: skip this one */ }
    }
  } finally {
    checking = false
  }
}

// ── 기념일 · 돌아온 회원 자동 선물 ──
async function gift(userId: number, key: string, coins: number, gems: number, title: string, body: string) {
  await prisma.$transaction(async (tx) => {
    const g = await grant(tx, userId, key, 0, 0, title)
    if (!g.granted) return
    if (coins) await tx.mail.create({ data: { userId, type: 'REWARD', title, body, coins, expiresAt: new Date(Date.now() + 30 * 86_400_000) } })
    if (gems) await changeGems(tx, userId, gems)
    await notify(tx, userId, 'REWARD', title, body)
  })
}
export async function comebackGift(userId: number, prevLast: Date | null) {
  const c = live.comeback
  if (!c.on || !prevLast || Date.now() - prevLast.getTime() < c.days * 86_400_000) return
  await gift(userId, `comeback:${kstDateKey().slice(0, 7)}`, c.coins, c.gems, '🎉 돌아온 걸 환영해요!', `오랜만이에요! 환영 선물로 코인 ${c.coins}개${c.gems ? `와 보석 ${c.gems}개` : ''}를 준비했어요.`)
}
/** Players with a saved login don't log in again: count a visit once a day. */
export async function touchActivity(userId: number, last: Date | null) {
  if (last && Date.now() - last.getTime() < 6 * 3600_000) return
  await comebackGift(userId, last)
  await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } })
}
async function anniversaries() {
  const a = live.anniversary
  if (!a.on) return
  for (const [days, cfg, label] of [[100, a.d100, '가입 100일'], [365, a.y1, '가입 1주년']] as const) {
    const from = new Date(Date.now() - (days + 1) * 86_400_000), to = new Date(Date.now() - days * 86_400_000)
    const users = await prisma.user.findMany({ where: { deletedAt: null, createdAt: { gte: from, lt: to } }, select: { id: true } })
    for (const u of users) await gift(u.id, `anniv:${days}`, cfg.coins, cfg.gems, `🎂 ${label} 축하해요!`, `컬러워즈와 함께한 ${label}이에요. 작은 선물을 보내요!`)
  }
}

// ── 운영진 로그인 기록: warn when an admin signs in from a new place ──
export async function adminLoginWatch(adminId: number, ip: string) {
  const seen = await prisma.loginHistory.count({ where: { userId: adminId, ip, success: true, userAgent: { startsWith: 'ADMIN' } } })
  if (seen <= 1 && ip) {
    const u = await prisma.user.findUnique({ where: { id: adminId }, select: { nickname: true } })
    await tellSupers('🔑 처음 보는 곳에서 관리자 로그인', `${u?.nickname ?? adminId}님이 새 접속 주소(${ip.replace(/\.\d+$/, '.*')})에서 관리자 센터에 들어왔어요.`)
  }
}

// ── 이상 상황 자동 알림 (every 5 minutes) ──
const sentAt = new Map<string, number>()
async function warnOnce(kind: string, title: string, body: string) {
  if (Date.now() - (sentAt.get(kind) ?? 0) < 3600_000) return
  sentAt.set(kind, Date.now())
  await tellSupers(title, body)
}
async function watch() {
  const hour = new Date(Date.now() - 3600_000)
  const errors = recentErrors.filter((e) => Date.parse(e.at) > hour.getTime()).length
  if (live.alerts.errorsPerHour && errors >= live.alerts.errorsPerHour) await warnOnce('errors', '⚠️ 서버 오류가 많아요', `최근 1시간 동안 오류 ${errors}건. 관리자 센터 → 스위치·안전 → 서버 오류 기록을 확인해 주세요.`)
  const reports = await prisma.report.count({ where: { createdAt: { gte: hour } } })
  if (live.alerts.reportsPerHour && reports >= live.alerts.reportsPerHour) await warnOnce('reports', '🚨 신고가 몰리고 있어요', `최근 1시간 동안 신고 ${reports}건이 들어왔어요.`)
  const dayStart = new Date(Date.parse(kstDateKey() + 'T00:00:00+09:00'))
  const issued = await prisma.coinTransaction.aggregate({ where: { createdAt: { gte: dayStart }, amount: { gt: 0 }, NOT: { refType: 'admin' } }, _sum: { amount: true } })
  const coins = issued._sum.amount ?? 0
  if (live.alerts.coinsPerDay && coins >= live.alerts.coinsPerDay) await warnOnce('coins-' + kstDateKey(), '📉 경제 경보: 오늘 코인이 많이 풀렸어요', `오늘 풀린 코인 ${coins.toLocaleString()}개 (한도 ${live.alerts.coinsPerDay.toLocaleString()}). 보상 설정이나 의심 계정을 확인해 주세요.`)
}

// ── 공지 예약 ──
async function scheduledAlerts() {
  const due = live.scheduledAlerts.filter((a) => !a.sent && Date.parse(a.at) <= Date.now())
  if (!due.length) return
  for (const a of due) emitAll('admin:alert', { title: a.title, message: a.message, level: a.level, at: new Date().toISOString() })
  live.scheduledAlerts = live.scheduledAlerts.map((a) => (due.includes(a) ? { ...a, sent: true } : a))
  await prisma.gameConfig.upsert({ where: { key: 'live.scheduledAlerts' }, create: { key: 'live.scheduledAlerts', value: JSON.stringify(live.scheduledAlerts) }, update: { value: JSON.stringify(live.scheduledAlerts) } })
}

// ── 임시 운영자: roles end on time ──
async function expireRoles() {
  const done = await prisma.user.findMany({ where: { roleExpiresAt: { lte: new Date() } }, select: { id: true, nickname: true } })
  for (const u of done) {
    await prisma.user.update({ where: { id: u.id }, data: { role: 'USER', roleExpiresAt: null } })
    await prisma.session.deleteMany({ where: { userId: u.id, kind: 'ADMIN' } })
    await notify(prisma, u.id, 'SYSTEM', '임시 운영자 기간이 끝났어요', '그동안 도와줘서 고마워요!')
  }
  if (done.length) await tellSupers('⏳ 임시 운영자 기간 끝', done.map((d) => d.nickname).join(', '))
}

let lastDay = ''
export function startMonitor() {
  // a crash (no clean exit) since the last start → tell ree1203
  if (existsSync(RUNNING)) setTimeout(() => void tellSupers('🔁 서버가 예고 없이 꺼졌다가 다시 켜졌어요', '서버 지킴이가 다시 켰어요. 관리자 센터 → 서버 오류 기록을 확인해 보세요.').catch(() => {}), 20_000)
  try { writeFileSync(RUNNING, new Date().toISOString()) } catch { /* ignore */ }
  process.on('exit', () => { try { rmSync(RUNNING, { force: true }) } catch { /* ignore */ } })
  process.on('uncaughtException', (e) => { recordProcessError(e); console.error('[uncaught]', e) })
  process.on('unhandledRejection', (e) => { recordProcessError(e); console.error('[unhandled]', e) })
  setInterval(() => void watch().catch(() => {}), 5 * 60_000)
  setInterval(() => void scheduledAlerts().catch(() => {}), 20_000)
  setInterval(() => void expireRoles().catch(() => {}), 5 * 60_000)
  setInterval(() => {
    const d = kstDateKey()
    if (d === lastDay) return
    lastDay = d
    void anniversaries().catch((e) => console.error('[anniversary]', e))
    void import('../routes/guilds.ts').then((g) => g.closeGuildWar()).catch((e) => console.error('[guild war]', e))
    void import('../routes/gallery.ts').then((g) => g.closeThemeContest()).catch((e) => console.error('[theme contest]', e))
  }, 15 * 60_000)
}
function recordProcessError(e: unknown) {
  void import('../http.ts').then((h) => h.recordError('process', e))
}
