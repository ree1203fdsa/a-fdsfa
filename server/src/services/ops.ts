import { promises as fs } from 'node:fs'
import path from 'node:path'
import { kstDateKey } from '../../../shared/progression.ts'
import { prisma } from '../db.ts'
import { live, setMaintenance, getMaintenance } from './config.ts'
import { adminLog, notify } from './economy.ts'
import { emitAll, socketCount } from './hub.ts'
import { onlineCount } from '../realtime/presence.ts'
import { activeBattles } from '../game/matches.ts'

/** 운영 도구 timers: performance samples, daily local backups and the server schedule. */

const DATA = path.resolve(import.meta.dirname, '../../data')
export const BACKUP_DIR = path.join(DATA, 'backups')
const KEEP_BACKUPS = 14

// ── 서버 성능 그래프: one sample a minute, last 24 hours ──
export interface PerfSample { t: number; rssMb: number; heapMb: number; sockets: number; online: number; battles: number; dbMs: number }
export const perf: PerfSample[] = []
async function sample() {
  const t0 = Date.now()
  await prisma.$queryRaw`SELECT 1`
  const m = process.memoryUsage()
  perf.push({ t: Date.now(), rssMb: Math.round(m.rss / 1048576), heapMb: Math.round(m.heapUsed / 1048576), sockets: socketCount(), online: onlineCount(), battles: activeBattles().length, dbMs: Date.now() - t0 })
  if (perf.length > 1440) perf.splice(0, perf.length - 1440)
}

// ── 백업 (이 컴퓨터) ──
export async function localBackup(label = 'auto') {
  await fs.mkdir(BACKUP_DIR, { recursive: true })
  const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, '').slice(0, 12)
  // two backups in the same minute (e.g. a quick restart) must not write to the same file
  let file = `colorwars-${stamp}-${label}.db`
  for (let n = 2; await fs.stat(path.join(BACKUP_DIR, file)).then(() => true, () => false); n++) file = `colorwars-${stamp}-${n}-${label}.db`
  await prisma.$executeRawUnsafe(`VACUUM INTO '${path.join(BACKUP_DIR, file).replace(/\\/g, '/').replace(/'/g, "''")}'`)
  const files = (await fs.readdir(BACKUP_DIR)).filter((f) => f.startsWith('colorwars-') && f.endsWith('-auto.db')).sort()
  for (const old of files.slice(0, Math.max(0, files.length - KEEP_BACKUPS))) await fs.rm(path.join(BACKUP_DIR, old), { force: true })
  return file
}
export async function listBackups() {
  await fs.mkdir(BACKUP_DIR, { recursive: true })
  const files = (await fs.readdir(BACKUP_DIR)).filter((f) => f.endsWith('.db'))
  const out = await Promise.all(files.map(async (f) => ({ file: f, bytes: (await fs.stat(path.join(BACKUP_DIR, f))).size, at: (await fs.stat(path.join(BACKUP_DIR, f))).mtime })))
  return out.sort((a, b) => b.at.getTime() - a.at.getTime())
}
/** Puts a backup back: the server restarts and the file is swapped before the database opens. */
export async function scheduleRestore(file: string) {
  const name = path.basename(file)
  await fs.access(path.join(BACKUP_DIR, name))
  await fs.writeFile(path.join(DATA, 'restore.json'), JSON.stringify({ file: name }))
  emitAll('admin:alert', { title: '잠시 서버를 다시 시작해요', message: '운영진이 데이터를 되돌리는 중이에요. 1~5분 뒤에 다시 들어와 주세요.', level: 'warning', at: new Date().toISOString() })
  // the watchdog (작업 스케줄러) starts the server again within 5 minutes
  setTimeout(() => process.exit(0), 1500)
}

// ── 금지어·자동 제재: many fresh reports → short automatic suspension ──
export async function autoSanction(userId: number) {
  const { reports, minutes } = live.autoSanction
  if (!reports || !minutes) return
  const since = new Date(Date.now() - 24 * 3600_000)
  const count = await prisma.report.count({ where: { targetUserId: userId, status: 'PENDING', createdAt: { gte: since } } })
  if (count < reports) return
  const u = await prisma.user.findUnique({ where: { id: userId } })
  if (!u || u.role !== 'USER' || (u.status === 'SUSPENDED' && u.suspendedUntil && u.suspendedUntil > new Date())) return
  const until = new Date(Date.now() + minutes * 60_000)
  await prisma.user.update({ where: { id: userId }, data: { status: 'SUSPENDED', suspendedUntil: until, statusReason: `신고 ${count}건 누적 (자동)` } })
  await prisma.session.deleteMany({ where: { userId, kind: 'GAME' } })
  await notify(prisma, userId, 'SECURITY', '신고가 많이 쌓여 잠시 이용이 정지됐어요', `${minutes}분 뒤에 다시 이용할 수 있어요. 운영팀이 신고 내용을 확인할게요.`)
  const sa = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' }, select: { id: true } })
  if (sa) await adminLog(prisma, sa.id, `자동 제재: 신고 ${count}건 → ${minutes}분 정지`, 'USER', userId, '', { method: 'POST', path: `/users/${userId}/restore`, body: {} })
}

// ── 서버 일정: daily restart hour and a planned maintenance window ──
let restartedOn = ''
let warned = ''
async function scheduleTick() {
  const kst = new Date(Date.now() + 9 * 3600_000)
  const hour = kst.getUTCHours(), minute = kst.getUTCMinutes(), today = kstDateKey()
  const { restartHour, maintenance } = live.schedule
  if (restartHour !== null && restartHour !== undefined) {
    if (hour === (restartHour + 23) % 24 && minute === 55 && warned !== today + 'r') {
      warned = today + 'r'
      emitAll('admin:alert', { title: '5분 뒤 서버를 다시 시작해요', message: '잠깐 연결이 끊겼다가 다시 이어져요.', level: 'info', at: new Date().toISOString() })
    }
    if (hour === restartHour && minute === 0 && restartedOn !== today && process.uptime() > 600) {
      restartedOn = today
      await localBackup('restart').catch(() => {})
      setTimeout(() => process.exit(0), 2000)
    }
  }
  if (maintenance) {
    const now = Date.now(), start = Date.parse(maintenance.startAt), end = Date.parse(maintenance.endAt)
    const m = await getMaintenance()
    if (start - now <= 10 * 60_000 && start > now && warned !== 'm' + maintenance.startAt) {
      warned = 'm' + maintenance.startAt
      emitAll('admin:alert', { title: '곧 점검을 시작해요', message: `${new Date(start).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' })}부터 점검이에요. ${maintenance.message}`, level: 'warning', at: new Date().toISOString() })
    }
    if (now >= start && now < end && !m.on) {
      await setMaintenance({ on: true, message: maintenance.message, since: new Date().toISOString() })
      emitAll('maintenance', { message: maintenance.message, since: new Date().toISOString() })
    }
    if (now >= end && m.on) {
      await setMaintenance({ on: false, message: m.message, since: null })
      emitAll('maintenance', null)
      live.schedule = { ...live.schedule, maintenance: null }
    }
  }
}

let lastDaily = ''
export function startOps() {
  setTimeout(() => void sample().catch(() => {}), 5_000)
  setInterval(() => void sample().catch(() => {}), 60_000)
  setInterval(() => void scheduleTick().catch((e) => console.error('[schedule]', e)), 30_000)
  // one automatic local backup a day
  setInterval(() => {
    const d = kstDateKey()
    if (d === lastDaily) return
    lastDaily = d
    void localBackup('auto').catch((e) => console.error('[backup local]', e))
  }, 10 * 60_000)
  setTimeout(() => { lastDaily = kstDateKey(); void localBackup('auto').catch(() => {}) }, 2 * 60_000)
}
