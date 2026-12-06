import type { Server } from 'socket.io'
import type { BattlePlayerInfo } from '../../../shared/battle.ts'
import { AI_DIFFICULTIES, WEAPON_TYPES, type AiDifficulty } from '../../../shared/constants.ts'
import { MAPS } from '../../../shared/maps.ts'
import { tierOfRp } from '../../../shared/rank.ts'
import { adminPlay } from '../auth.ts'
import { prisma } from '../db.ts'
import { live } from '../services/config.ts'
import { emitToUser } from '../services/hub.ts'
import { botAvatar, botWeapon, inBattle, launchBattle, playerAvatar, playerLook, playerWeapon } from './matches.ts'

/**
 * 랭크전 matchmaking: players wait in one queue; two players whose RP are close enough are paired
 * (the allowed gap grows the longer they wait). After 30 seconds with nobody, an AI of the player's tier steps in.
 */
interface Waiting { userId: number; rp: number; since: number; botNow?: boolean }
const queue = new Map<number, Waiting>()
let ioRef: Server | null = null
let timer: ReturnType<typeof setInterval> | null = null
/** Players who asked to hear when someone starts looking for a ranked match. */
const watchers = new Map<number, number>() // userId → last time we told them
const WATCH_GAP_MS = 120_000

export function rankQueueSize() {
  return queue.size
}
export function joinRank(io: Server, userId: number, rp: number) {
  ioRef = io
  const alone = ![...queue.keys()].some((id) => id !== userId)
  queue.set(userId, { userId, rp, since: Date.now() })
  if (alone) tellWatchers(userId)
  timer ??= setInterval(() => void tick().catch((e) => console.error('[ranked]', e)), 2000)
  return queue.size
}
export function leaveRank(userId: number) {
  queue.delete(userId)
}
/** "Play the AI now" after waiting a while. */
export function rankBotNow(userId: number) {
  const w = queue.get(userId)
  if (!w || Date.now() - w.since < live.tuning.rankBotNowSec * 1000) return false
  w.botNow = true
  void tick().catch((e) => console.error('[ranked]', e))
  return true
}
export function watchRank(userId: number, on: boolean) {
  if (on) { if (!watchers.has(userId)) watchers.set(userId, 0) } else watchers.delete(userId)
}
/** Someone started searching while nobody else was waiting: tell the players who asked. */
function tellWatchers(except: number) {
  const now = Date.now()
  for (const [id, last] of watchers) {
    if (id === except || queue.has(id) || inBattle(id) || now - last < WATCH_GAP_MS) continue
    watchers.set(id, now)
    emitToUser(id, 'rank:someone', {})
  }
}

async function player(userId: number): Promise<BattlePlayerInfo | null> {
  const u = await prisma.user.findUnique({ where: { id: userId } })
  if (!u) return null
  return { id: 'p' + userId, userId, name: u.nickname, level: u.level, team: 'RED', bot: false, staff: adminPlay(u), look: await playerLook(userId), avatar: await playerAvatar(userId), weapon: await playerWeapon(userId) }
}

async function start(players: BattlePlayerInfo[], difficulty: AiDifficulty | null, vsBot: boolean) {
  if (!ioRef) return
  const maps = Object.keys(MAPS)
  const mapId = maps[Math.floor(Math.random() * maps.length)]
  await launchBattle(ioRef, { mode: vsBot ? 'AI' : 'FRIEND', mapId, difficulty, players, ranked: vsBot ? 'bot' : 'pvp' })
}

async function tick() {
  if (!queue.size) { if (timer) clearInterval(timer); timer = null; return }
  const now = Date.now()
  for (const w of [...queue.values()]) if (inBattle(w.userId)) queue.delete(w.userId)
  const list = [...queue.values()].sort((a, b) => a.rp - b.rp)
  const used = new Set<number>()
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i], b = list[i + 1]
    if (used.has(a.userId) || used.has(b.userId)) continue
    const window = 150 + (Math.min(now - a.since, now - b.since) / 1000) * 25
    if (Math.abs(a.rp - b.rp) > window) continue
    used.add(a.userId); used.add(b.userId)
    queue.delete(a.userId); queue.delete(b.userId)
    const [pa, pb] = await Promise.all([player(a.userId), player(b.userId)])
    if (!pa || !pb) continue
    pb.team = 'BLUE'
    await start([pa, pb], null, false)
  }
  // nobody close enough for a while: an AI of the same tier
  for (const w of [...queue.values()]) {
    if ((now - w.since < live.tuning.rankBotAfterSec * 1000 && !w.botNow) || live.features.ranked === false) continue
    queue.delete(w.userId)
    const p = await player(w.userId)
    if (!p) continue
    const diff = tierOfRp(w.rp).ai as AiDifficulty
    const seed = Math.floor(Math.random() * 1000)
    const bot: BattlePlayerInfo = { id: 'b0', userId: null, name: `랭크 연습 상대`, level: 1 + AI_DIFFICULTIES.indexOf(diff) * 8, team: 'BLUE', bot: true, look: [], avatar: botAvatar(seed), weapon: botWeapon(WEAPON_TYPES[seed % WEAPON_TYPES.length], seed) }
    emitToUser(w.userId, 'rank:bot', { tier: tierOfRp(w.rp).name })
    await start([p, bot], diff, true)
  }
  for (const w of queue.values()) emitToUser(w.userId, 'rank:waiting', { seconds: Math.floor((now - w.since) / 1000), queue: queue.size })
}
