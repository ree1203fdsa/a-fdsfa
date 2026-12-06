import { STAGES } from '../../../shared/story.ts'
import { MUTATOR_COIN_BONUS, evolveBonus, weeklyMutator } from '../../../shared/mutators.ts'
import { bumpStats, checkAchievements } from '../routes/achievements.ts'
import { rankDelta, tierOfRp } from '../../../shared/rank.ts'
import { joinRank, leaveRank, rankBotNow, watchRank } from './ranked.ts'
import { live, FEATURE_OFF_MSG } from '../services/config.ts'
import { queueSpot, tuningFor } from '../services/monitor.ts'
import { kstDateKey } from '../../../shared/progression.ts'
import type { Server, Socket } from 'socket.io'
import { sanitizeInput, type BattleRule, type BattleInit, type BattlePlayerInfo, type BattleResult, type BattleWeaponInfo } from '../../../shared/battle.ts'
import { AI_DIFFICULTIES, PALETTE, WEAPON_INFO, WEAPON_TYPES, type AiDifficulty, type Team, type WeaponType } from '../../../shared/constants.ts'
import { MAPS, type MapDef } from '../../../shared/maps.ts'
import { customMapFor } from '../routes/maps.ts'
import { addStars } from '../routes/season.ts'
import { recordEmit, saveReplay, startRecording } from './replay.ts'
import { SEASON_STARS } from '../../../shared/season.ts'
import { THEME_REWARD } from '../../../shared/dailyTheme.ts'
import { weaponLevel, weaponLevelBonus, weaponXpFor } from '../../../shared/progression.ts'
import { randomAvatar, sanitizeAvatar } from '../../../shared/avatar.ts'
import { analyzeStrokes, autoModelParams, computeStats, presetStrokes, type ModelParams, type Stroke } from '../../../shared/weapon.ts'
import { prisma, parseJson } from '../db.ts'
import { getBattle, getRewards } from '../services/config.ts'
import { grant, notify, changeGems } from '../services/economy.ts'
import { progress } from '../services/missions.ts'
import { Battle } from './engine.ts'
import { think } from './ai.ts'
import { setStatus } from '../realtime/presence.ts'
import { adminPlay, isStaff } from '../auth.ts'
import { areFriends } from '../routes/friends.ts'

const battles = new Map<number, Battle>()
const userBattle = new Map<number, { matchId: number; fighterId: string }>()
const RECONNECT_GRACE_MS = 30_000
const disconnectTimers = new Map<number, ReturnType<typeof setTimeout>>()

export function activeBattles() {
  return [...battles.values()]
}

const BOT_NAMES = ['AI 토끼', 'AI 여우', 'AI 곰돌이', 'AI 펭귄', 'AI 고양이', 'AI 다람쥐', 'AI 부엉이', 'AI 판다']

export function botWeapon(type: WeaponType, seed: number): BattleWeaponInfo {
  const strokes = presetStrokes(type, PALETTE[2 + (seed % 10)], PALETTE[10 + (seed % 3)])
  const f = analyzeStrokes(strokes)
  const s = computeStats(type, f, 1)
  return { name: `연습용 ${WEAPON_INFO[type].name}`, type, strokes, paperId: 'white', params: autoModelParams(f), stats: { attack: s.attack, speed: s.speed, area: s.area, range: s.range, weight: s.weight, defense: s.defense } }
}

/** The player's equipped weapon, or a practice sword if they have none yet. */
export async function playerWeapon(userId: number): Promise<BattleWeaponInfo> {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  const w = u.equippedWeaponId ? await prisma.weapon.findFirst({ where: { id: u.equippedWeaponId, userId, deletedAt: null } }) : null
  if (!w) return { ...botWeapon('sword', userId), name: '연습용 검' }
  // upgraded weapons hit a little harder and block a little better
  const bonus = weaponLevelBonus(w.level) * evolveBonus(w.evolved)
  return {
    name: w.name, type: w.type as WeaponType, strokes: parseJson<Stroke[]>(w.strokes, []), paperId: w.paperId,
    params: parseJson<ModelParams>(w.modelParams, { angle: 0, flip: false, thickness: 1, scale: 1 }),
    stats: { attack: Math.min(100, Math.round(w.attack * bonus)), speed: w.speed, area: w.area, range: w.range, weight: w.weight, defense: Math.min(100, Math.round(w.defense * bonus)) },
    weaponId: w.id, level: w.level, evolved: w.evolved,
  }
}

export async function playerLook(userId: number) {
  const items = await prisma.userItem.findMany({ where: { userId, equipped: true, item: { category: 'COSMETIC' } }, include: { item: true } })
  return items.map((i) => ({ slot: i.item.slot, effect: { ...parseJson<Record<string, unknown>>(i.item.effect, {}), ...(i.dyeColor ? { color: i.dyeColor } : {}) } }))
}

export async function playerAvatar(userId: number) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { avatar: true } })
  return sanitizeAvatar(parseJson(u?.avatar ?? '{}', {}))
}

/** Deterministic random look for an AI bot. */
export function botAvatar(seed: number) {
  let x = seed * 9301 + 49297
  return randomAvatar(() => ((x = (x * 9301 + 49297) % 233280) / 233280))
}

export function inBattle(userId: number) {
  return userBattle.has(userId)
}

/** Builds a battle, wires it to sockets, and starts it once every human is ready (or after 8s). */
/** 보스 레이드: the giant paint monster. */
export function bossInfo(difficulty: AiDifficulty | null): BattlePlayerInfo {
  return { id: 'boss', userId: null, name: '물감 괴물', level: 40 + AI_DIFFICULTIES.indexOf(difficulty ?? 'normal') * 10, team: 'BLUE', bot: true, boss: true, look: [], avatar: botAvatar(666), weapon: botWeapon('hammer', 666) }
}

export async function launchBattle(io: Server, opts: {
  mode: 'AI' | 'FRIEND'; mapId: string; difficulty: AiDifficulty | null; roomId?: number; players: BattlePlayerInfo[]; onDone?: () => void; map?: MapDef; rule?: BattleRule; practice?: boolean; durationSec?: number; ranked?: 'pvp' | 'bot'; mutator?: string; story?: number
}) {
  if (opts.mutator === 'hammer') for (const p of opts.players) if (!p.boss && !p.dummy) p.weapon = { ...botWeapon('hammer', p.userId ?? 7), name: '이벤트 망치' }
  const cfg = await getBattle()
  const match = await prisma.match.create({ data: { mode: opts.mode, mapId: opts.mapId, aiDifficulty: opts.difficulty, roomId: opts.roomId } })
  const room = 'battle:' + match.id
  const tuning = await tuningFor(opts.players)
  const battle = new Battle({
    tuning,
    mutator: opts.mutator,
    matchId: match.id, mode: opts.mode, mapId: opts.mapId, durationSec: opts.durationSec ?? cfg.durationSec, difficulty: opts.difficulty, players: opts.players, map: opts.map, rule: opts.rule,
    hooks: {
      think,
      emit: (event, data) => {
        recordEmit(match.id, event, data)
        io.to(room).emit(event, data)
      },
      onEnd: (result) => void saveReplay(match.id, result, !battle.practice && opts.players.some((p) => p.userId)).then(() => finishMatch(io, battle, result).catch((e) => console.error('[finishMatch]', e)).finally(() => opts.onDone?.())),
    },
  })
  battle.damageScale = cfg.damageScale ?? 1
  battle.practice = Boolean(opts.practice)
  battle.ranked = opts.ranked ?? null
  battle.story = opts.story ?? null
  battle.hpScale = cfg.hpScale ?? 1
  battles.set(match.id, battle)
  startRecording(match.id, { matchId: match.id, mode: opts.mode, mapId: battle.map.id, durationSec: opts.durationSec ?? cfg.durationSec, difficulty: opts.difficulty, players: opts.players, ...(opts.map ? { customMap: opts.map } : {}), ...(opts.rule && opts.rule !== 'team' ? { rule: opts.rule } : {}) })
  for (const p of opts.players) {
    if (!p.userId) continue
    userBattle.set(p.userId, { matchId: match.id, fighterId: p.id })
    setStatus(p.userId, 'playing')
  }
  const sockets = await io.fetchSockets()
  for (const s of sockets) if (opts.players.some((p) => p.userId === s.data.userId)) s.join(room)
  for (const p of opts.players) {
    if (!p.userId) continue
    const init: BattleInit = { matchId: match.id, mode: opts.mode, mapId: battle.map.id, durationSec: cfg.durationSec, difficulty: opts.difficulty, you: p.id, players: opts.players, ...(opts.map ? { customMap: opts.map } : {}), ...(opts.rule && opts.rule !== 'team' ? { rule: opts.rule } : {}), ...(opts.practice ? { practice: true, durationSec: opts.durationSec ?? cfg.durationSec } : {}), ...(opts.ranked ? { ranked: true } : {}), ...(opts.mutator ? { mutator: opts.mutator } : {}), ...(opts.story ? { story: opts.story } : {}) }
    io.to('user:' + p.userId).emit('battle:init', init)
  }
  const ready = new Set<number>()
  const begin = () => {
    if (battle.started || battle.ended) return
    io.to(room).emit('battle:countdown', 3)
    setTimeout(() => battle.start(), 3000)
  }
  ;(battle as Battle & { markReady?: (uid: number) => void }).markReady = (uid: number) => {
    ready.add(uid)
    if (opts.players.filter((p) => p.userId).every((p) => ready.has(p.userId!))) begin()
  }
  setTimeout(begin, 8000)
  return match.id
}

async function finishMatch(io: Server, battle: Battle, result: BattleResult) {
  battles.delete(battle.matchId)
  const rewards = await getRewards()
  const now = new Date()
  const events = await prisma.gameEvent.findMany({ where: { deletedAt: null, active: true, startAt: { lte: now }, endAt: { gt: now } } })
  const coinBonus = events.reduce((m, e) => Math.max(m, e.coinBonus), 1)
  const aiMul = battle.mode === 'AI' ? rewards.aiMultiplier[battle.difficulty ?? 'normal'] ?? 1 : 1
  const humans = result.players.filter((p) => p.userId)
  const humanIds = humans.map((h) => h.userId!)

  await prisma.match.update({
    where: { id: battle.matchId },
    data: { status: result.reason === 'abandon' ? 'ABORTED' : 'FINISHED', winner: result.winner, redScore: result.score.RED, blueScore: result.score.BLUE, durationSec: result.durationSec, endReason: result.reason, endedAt: now },
  })

  for (const p of result.players) {
    const f = battle.fighter(p.id)!
    const outcome: 'WIN' | 'LOSS' | 'DRAW' = result.winner === 'DRAW' ? 'DRAW' : result.winner === p.team ? 'WIN' : 'LOSS'
    // Counted only if the player was connected and actually played (not AFK, not an aborted match).
    const valid = Boolean(p.userId) && !battle.practice && !f.info.staff && result.reason !== 'abandon' && f.connected && result.durationSec >= 15 && f.inputs >= result.durationSec * 3 && f.lastActiveAt > 0
    let coins = 0, xp = 0, levelUps: number[] = []
    let themed = false
    let rank: { before: number; after: number; delta: number } | undefined
    if (p.userId) {
      const friendsInMatch = battle.mode === 'FRIEND' && humanIds.length > 1
        ? await prisma.friendship.count({ where: { status: 'ACCEPTED', OR: humanIds.filter((h) => h !== p.userId).flatMap((o) => [{ requesterId: p.userId!, addresseeId: o }, { requesterId: o, addresseeId: p.userId! }]) } })
        : 0
      if (valid) {
        const base = outcome === 'WIN' ? [rewards.winCoins, rewards.winXp] : outcome === 'LOSS' ? [rewards.lossCoins, rewards.lossXp] : [rewards.drawCoins, rewards.drawXp]
        coins = Math.round((rewards.participateCoins + base[0]) * aiMul * coinBonus)
        // 오늘의 그림 주제 weapon: coins ×1.5 and a bonus season star
        const wid = f.info.weapon.weaponId
        themed = Boolean(wid && (await prisma.weapon.findFirst({ where: { id: wid, userId: p.userId, theme: kstDateKey() }, select: { id: true } })))
        if (themed) coins = Math.round(coins * THEME_REWARD.battleCoinMul)
        if (battle.mutator) coins = Math.round(coins * MUTATOR_COIN_BONUS)
        // 보스 레이드 win: a big bonus
        if (battle.rule === 'raid' && outcome === 'WIN') { coins += live.rewardsPlus.raidCoins; xp += 150 }
        xp = Math.round((rewards.participateXp + base[1]) * aiMul + (friendsInMatch ? rewards.friendPlayXp : 0))
      }
      const r = await prisma.$transaction(async (tx) => {
        await tx.matchParticipant.create({
          data: {
            matchId: battle.matchId, userId: p.userId, team: p.team, weaponSnapshot: JSON.stringify({ name: f.info.weapon.name, type: f.type, stats: f.info.weapon.stats }),
            kills: p.kills, deaths: p.deaths, damage: p.damage, score: p.score, result: outcome, validParticipation: valid, coinsEarned: coins, xpEarned: xp,
          },
        })
        // 랭크전 탈주: leaving, going AFK or disconnecting still counts as a loss for rank points
        if (!valid && battle.ranked && !f.info.staff && live.tuning.rankLeavePenalty) {
          const u0 = await tx.user.findUniqueOrThrow({ where: { id: p.userId! }, select: { rankPoints: true } })
          const after = Math.max(0, u0.rankPoints + rankDelta('LOSS', u0.rankPoints, battle.ranked === 'bot'))
          await tx.user.update({ where: { id: p.userId! }, data: { rankPoints: after, rankGames: { increment: 1 } } })
          rank = { before: u0.rankPoints, after, delta: after - u0.rankPoints }
          await notify(tx, p.userId!, 'SYSTEM', '랭크전을 중간에 나가서 점수가 깎였어요', `랭크 점수 ${after - u0.rankPoints}점. 랭크전은 끝까지 함께해 주세요!`)
        }
        if (!valid) return { levelUps: [] as number[] }
        // 무기 강화: the weapon used gains XP
        const wid = f.info.weapon.weaponId
        if (wid) {
          const w = await tx.weapon.findFirst({ where: { id: wid, userId: p.userId!, deletedAt: null } })
          if (w) {
            const nextXp = w.xp + weaponXpFor(outcome)
            const lv = weaponLevel(nextXp).level
            await tx.weapon.update({ where: { id: w.id }, data: { xp: nextXp, level: lv } })
            if (lv > w.level) await notify(tx, p.userId!, 'LEVEL_UP', `⭐ ${w.name} 무기가 Lv.${lv}로 강해졌어요!`, `공격력과 방어력이 조금 올랐어요.${lv >= 3 ? ' 이제 반짝이 효과도 생겨요!' : ''}`)
          }
        }
        await tx.user.update({
          where: { id: p.userId! },
          data: {
            totalGames: { increment: 1 }, battleScore: { increment: p.score },
            ...(outcome === 'WIN' ? { wins: { increment: 1 } } : outcome === 'LOSS' ? { losses: { increment: 1 } } : { draws: { increment: 1 } }),
          },
        })
        const g = await grant(tx, p.userId!, `match:${battle.matchId}`, coins, xp, `${battle.mode === 'AI' ? 'AI 대전' : '친구 대전'} ${outcome === 'WIN' ? '승리' : outcome === 'LOSS' ? '참여' : '무승부'}`)
        await progress(tx, p.userId!, 'PLAY_GAMES', 1)
        await payInvite(tx, p.userId!)
        if (battle.story && outcome === 'WIN') {
          const st = STAGES.find((x) => x.id === battle.story)
          const u1 = await tx.user.findUniqueOrThrow({ where: { id: p.userId! }, select: { storyCleared: true } })
          if (st && u1.storyCleared < st.id) {
            await tx.user.update({ where: { id: p.userId! }, data: { storyCleared: st.id } })
            const g2 = await grant(tx, p.userId!, `story:${st.id}`, st.coins, 0, `스토리 ${st.id}단계 첫 클리어`)
            if (g2.granted) { coins += st.coins; if (st.gems) await changeGems(tx, p.userId!, st.gems) }
            await notify(tx, p.userId!, 'REWARD', `📖 스토리 ${st.id}단계 "${st.title}" 클리어!`, st.outro)
          }
        }
        if (battle.ranked && p.userId) {
          const u0 = await tx.user.findUniqueOrThrow({ where: { id: p.userId }, select: { rankPoints: true } })
          const d = rankDelta(outcome, u0.rankPoints, battle.ranked === 'bot')
          const after = Math.max(0, u0.rankPoints + d)
          await tx.user.update({ where: { id: p.userId }, data: { rankPoints: after, rankGames: { increment: 1 } } })
          rank = { before: u0.rankPoints, after, delta: after - u0.rankPoints }
          if (tierOfRp(after).id !== tierOfRp(u0.rankPoints).id) await notify(tx, p.userId, 'REWARD', after > u0.rankPoints ? `🏆 ${tierOfRp(after).name} 티어 달성!` : `${tierOfRp(after).name} 티어로 내려갔어요`, after > u0.rankPoints ? '축하해요! 더 높은 곳으로!' : '다시 올라가 봐요!')
        }
        if (battle.rule === 'raid' && outcome === 'WIN' && live.rewardsPlus.raidGems) await changeGems(tx, p.userId!, live.rewardsPlus.raidGems)
        await addStars(tx, p.userId!, SEASON_STARS[outcome] + (themed ? THEME_REWARD.battleStars : 0))
        if (outcome === 'WIN') await progress(tx, p.userId!, 'WIN_GAMES', 1)
        if (battle.mode === 'AI') await progress(tx, p.userId!, 'AI_GAMES', 1)
        if (friendsInMatch) await progress(tx, p.userId!, 'PLAY_WITH_FRIENDS', 1)
        // Opponents' weapon types count as "discovered" in the codex.
        for (const o of battle.fighters.filter((x) => x.team !== p.team)) {
          const key = 'type:' + o.type
          const has = await tx.userCodex.findUnique({ where: { userId_entryKey: { userId: p.userId!, entryKey: key } } })
          if (!has) await tx.userCodex.create({ data: { userId: p.userId!, entryKey: key, source: 'BATTLE' } })
        }
        return { levelUps: g.levelUps }
      })
      levelUps = r.levelUps
      if (valid) {
        const share = battle.rule === 'paint' ? battle.paintShare()[p.team] : 0
        void bumpStats(p.userId, { kills: p.kills, raidWins: battle.rule === 'raid' && outcome === 'WIN' ? 1 : 0, paintWins: battle.rule === 'paint' && outcome === 'WIN' ? 1 : 0, paint90: share >= 90 ? 1 : 0, rankWins: battle.ranked && outcome === 'WIN' ? 1 : 0 })
          .then(() => checkAchievements(p.userId!)).catch(() => {})
      }
      userBattle.delete(p.userId)
      if (battle.mode === 'AI') setStatus(p.userId, 'online')
      io.to('user:' + p.userId).emit('battle:end', { ...result, reward: { coins, xp, levelUps, valid, result: outcome, stars: valid ? SEASON_STARS[outcome] + (themed ? THEME_REWARD.battleStars : 0) : 0, themed, rank } } satisfies BattleResult)
      if (!valid && result.reason !== 'abandon' && !f.info.staff && !battle.practice) {
        await notify(prisma, p.userId, 'REWARD', '전투 보상을 받지 못했어요', '전투에 거의 참여하지 않았거나 연결이 끊겨서 보상이 지급되지 않았어요.')
      }
    } else {
      await prisma.matchParticipant.create({
        data: { matchId: battle.matchId, botName: p.name, team: p.team, weaponSnapshot: JSON.stringify({ type: f.type }), kills: p.kills, deaths: p.deaths, damage: p.damage, score: p.score, result: outcome },
      })
    }
  }
  // spectators get the plain result (no rewards)
  io.to('watch:' + battle.matchId).emit('battle:watch-end', result)
  io.in('watch:' + battle.matchId).socketsLeave(['watch:' + battle.matchId, 'battle:' + battle.matchId])
  io.in('battle:' + battle.matchId).socketsLeave('battle:' + battle.matchId)
}

export function setupBattleSockets(io: Server, socket: Socket) {
  const userId = socket.data.userId as number

  // Rejoin a running battle after a refresh/reconnect.
  const current = userBattle.get(userId)
  if (current) {
    const b = battles.get(current.matchId)
    if (b && !b.ended) {
      socket.join('battle:' + b.matchId)
      clearTimeout(disconnectTimers.get(userId))
      b.setConnected(current.fighterId, true)
    }
  }

  // 스토리 모드
  socket.on('story:start', async (raw: unknown, ack?: (r: { ok: boolean; error?: string }) => void) => {
    const reply = typeof ack === 'function' ? ack : () => {}
    try {
      if (userBattle.has(userId)) return reply({ ok: false, error: '이미 진행 중인 전투가 있어요.' })
      const id = Number((raw as { stage?: number })?.stage)
      const st = STAGES.find((x) => x.id === id)
      const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
      if (!st) return reply({ ok: false, error: '없는 스테이지예요.' })
      if (st.id > u.storyCleared + 1) return reply({ ok: false, error: '앞 스테이지를 먼저 깨야 해요.' })
      const players: BattlePlayerInfo[] = [
        { id: 'p' + userId, userId, name: u.nickname, level: u.level, team: 'RED', bot: false, staff: adminPlay(u), look: await playerLook(userId), avatar: await playerAvatar(userId), weapon: await playerWeapon(userId) },
      ]
      const lv = 1 + AI_DIFFICULTIES.indexOf(st.difficulty) * 8
      if (st.ally) players.push({ id: 'b9', userId: null, name: '색깔 요정', level: lv, team: 'RED', bot: true, look: [], avatar: botAvatar(42), weapon: botWeapon('staff', 42) })
      if (st.boss) players.push({ ...bossInfo(st.difficulty), name: st.id === 12 ? '물감 괴물' : '숲의 수호자' })
      else st.enemies.forEach((t, i) => players.push({ id: 'b' + i, userId: null, name: ['회색 기사', '회색 병사', '얼음 마법사', '그림자'][i % 4], level: lv, team: 'BLUE', bot: true, look: [], avatar: botAvatar(200 + i + st.id * 7), weapon: botWeapon(t, 200 + i) }))
      await launchBattle(io, { mode: 'AI', mapId: st.mapId, difficulty: st.difficulty, players, rule: st.rule ?? 'team', story: st.id })
      reply({ ok: true })
    } catch (e) {
      console.error('[story:start]', e)
      reply({ ok: false, error: '스테이지를 시작하지 못했어요.' })
    }
  })

  // 랭크전 matchmaking
  socket.on('rank:join', async (_raw: unknown, ack?: (r: { ok: boolean; error?: string; rp?: number }) => void) => {
    const reply = typeof ack === 'function' ? ack : () => {}
    if (live.features.ranked === false) return reply({ ok: false, error: FEATURE_OFF_MSG })
    if (userBattle.has(userId)) return reply({ ok: false, error: '이미 진행 중인 전투가 있어요.' })
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { rankPoints: true } })
    joinRank(io, userId, u?.rankPoints ?? 0)
    reply({ ok: true, rp: u?.rankPoints ?? 0 })
  })
  socket.on('rank:leave', () => leaveRank(userId))
  socket.on('rank:bot-now', (_raw: unknown, ack?: (r: { ok: boolean }) => void) => {
    const ok = rankBotNow(userId)
    if (typeof ack === 'function') ack({ ok })
  })
  socket.on('rank:watch', (raw: unknown) => watchRank(userId, Boolean((raw as { on?: unknown } | null)?.on)))
  socket.on('disconnect', () => { leaveRank(userId); watchRank(userId, false) })

  // 연습장: me vs three target dummies, 10 minutes, nothing recorded
  socket.on('battle:start-practice', async (_raw: unknown, ack?: (r: { ok: boolean; error?: string }) => void) => {
    const reply = typeof ack === 'function' ? ack : () => {}
    try {
      if (userBattle.has(userId)) return reply({ ok: false, error: '이미 진행 중인 전투가 있어요.' })
      if (live.features.practice === false) return reply({ ok: false, error: FEATURE_OFF_MSG })
      const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
      const players: BattlePlayerInfo[] = [
        { id: 'p' + userId, userId, name: u.nickname, level: u.level, team: 'RED', bot: false, staff: adminPlay(u), look: await playerLook(userId), avatar: await playerAvatar(userId), weapon: await playerWeapon(userId) },
      ]
      const kinds: WeaponType[] = ['shield', 'hammer', 'sword']
      kinds.forEach((t, i) => players.push({ id: `d${i}`, userId: null, name: `허수아비 ${i + 1}`, level: 1, team: 'BLUE', bot: true, dummy: true, look: [], avatar: botAvatar(100 + i), weapon: botWeapon(t, 100 + i) }))
      await launchBattle(io, { mode: 'AI', mapId: 'arena', difficulty: null, players, practice: true, durationSec: 600 })
      void bumpStats(userId, { practices: 1 })
      reply({ ok: true })
    } catch (e) {
      console.error('[battle:start-practice]', e)
      reply({ ok: false, error: '연습장을 열지 못했어요.' })
    }
  })

  socket.on('battle:start-ai', async (raw: unknown, ack?: (r: { ok: boolean; error?: string; matchId?: number }) => void) => {
    const reply = typeof ack === 'function' ? ack : () => {}
    try {
      if (userBattle.has(userId)) return reply({ ok: false, error: '이미 진행 중인 전투가 있어요.' })
      const o = (raw ?? {}) as { difficulty?: string; mapId?: string; teamSize?: number; rule?: string; mutator?: boolean }
      if (o.rule === 'raid' && live.features.raid === false) return reply({ ok: false, error: FEATURE_OFF_MSG })
      if (o.rule === 'paint' && live.features.paint === false) return reply({ ok: false, error: FEATURE_OFF_MSG })
      const q = queueSpot(userId)
      if (q) return reply({ ok: false, error: `지금 사람이 많아요. 대기 ${q}번째예요.`, queue: q } as { ok: boolean; error: string })
      const difficulty = (AI_DIFFICULTIES as readonly string[]).includes(o.difficulty ?? '') ? (o.difficulty as AiDifficulty) : 'normal'
      const cfg = await getBattle()
      const maps = cfg.enabledMaps.filter((m) => MAPS[m])
      const custom = o.mapId?.startsWith('custom:') ? await customMapFor(o.mapId, userId) : null
      if (o.mapId?.startsWith('custom:') && !custom) return reply({ ok: false, error: '그 맵을 쓸 수 없어요. 지워졌거나 비공개가 되었어요.' })
      const mapId = custom ? custom.id : o.mapId === 'random' || !o.mapId || !maps.includes(o.mapId) ? maps[Math.floor(Math.random() * maps.length)] : o.mapId
      const teamSize = o.teamSize === 1 ? 1 : 2
      const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
      const players: BattlePlayerInfo[] = [
        { id: 'p' + userId, userId, name: u.nickname, level: u.level, team: 'RED', bot: false, staff: adminPlay(u), look: await playerLook(userId), avatar: await playerAvatar(userId), weapon: await playerWeapon(userId) },
      ]
      const pool = [...WEAPON_TYPES].sort(() => Math.random() - 0.5)
      const names = [...BOT_NAMES].sort(() => Math.random() - 0.5)
      const addBot = (team: Team, i: number) => {
        const seed = Math.floor(Math.random() * 1000)
        players.push({ id: `b${i}`, userId: null, name: names[i], level: 1 + AI_DIFFICULTIES.indexOf(difficulty) * 8, team, bot: true, look: [], avatar: botAvatar(seed), weapon: botWeapon(pool[i % pool.length], seed) })
      }
      let i = 0
      if (teamSize === 2) addBot('RED', i++)
      if (o.rule === 'raid') players.push(bossInfo(difficulty))
      else for (let k = 0; k < teamSize; k++) addBot('BLUE', i++)
      const matchId = await launchBattle(io, { mode: 'AI', mapId, difficulty, players, rule: o.rule === 'paint' ? 'paint' : o.rule === 'raid' ? 'raid' : 'team', ...(o.mutator ? { mutator: weeklyMutator().id } : {}), ...(custom ? { map: custom } : {}) })
      reply({ ok: true, matchId })
    } catch (e) {
      console.error('[battle:start-ai]', e)
      reply({ ok: false, error: '전투를 시작하지 못했어요.' })
    }
  })

  // 연습장 10초 도전: the server counts the damage, so the score can't be faked
  socket.on('practice:challenge', (_raw: unknown, ack?: (r: { ok: boolean; error?: string; score?: number; best?: number; record?: boolean }) => void) => {
    const reply = typeof ack === 'function' ? ack : () => {}
    const cur = userBattle.get(userId)
    const b = cur && battles.get(cur.matchId)
    if (!cur || !b || !b.practice) return reply({ ok: false, error: '연습장에서만 할 수 있어요.' })
    if (b.challenge && b.time <= b.challenge.until + 0.5) return reply({ ok: false, error: '이미 도전 중이에요.' })
    b.challenge = { who: cur.fighterId, until: b.time + 3 + live.tuning.practiceChallengeSec, dmg: 0 }
    // the first 3 seconds are a countdown: damage only counts once the timer starts
    setTimeout(() => { if (b.challenge) b.challenge.dmg = 0 }, 3000)
    setTimeout(async () => {
      const score = b.challenge?.dmg ?? 0
      b.challenge = null
      try {
        const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { stats: true } })
        const s = parseJson<Record<string, number>>(u.stats, {})
        const record = score > (s.practiceBest ?? 0)
        if (record) {
          s.practiceBest = score
          await prisma.user.update({ where: { id: userId }, data: { stats: JSON.stringify(s) } })
          void checkAchievements(userId).catch(() => {})
        }
        reply({ ok: true, score, best: s.practiceBest ?? score, record })
      } catch {
        reply({ ok: true, score, best: score, record: false })
      }
    }, (3 + live.tuning.practiceChallengeSec) * 1000 + 150)
  })

  socket.on('battle:ready', () => {
    const cur = userBattle.get(userId)
    const b = cur && (battles.get(cur.matchId) as (Battle & { markReady?: (uid: number) => void }) | undefined)
    b?.markReady?.(userId)
  })

  socket.on('battle:sync', (ack?: (r: unknown) => void) => {
    // Lets a refreshed page fetch the init payload of the battle it belongs to.
    const cur = userBattle.get(userId)
    const b = cur && battles.get(cur.matchId)
    if (typeof ack !== 'function') return
    if (!cur || !b || b.ended) return ack(null)
    socket.join('battle:' + b.matchId)
    ack({ matchId: b.matchId, mode: b.mode, mapId: b.map.id, durationSec: b.durationSec, difficulty: b.difficulty, you: cur.fighterId, players: b.fighters.map((f) => f.info), ...(b.map.id.startsWith('custom:') ? { customMap: b.map } : {}), ...(b.rule !== 'team' ? { rule: b.rule } : {}), ...(b.practice ? { practice: true, durationSec: b.durationSec } : {}), ...(b.ranked ? { ranked: true } : {}), ...(b.mutator ? { mutator: b.mutator } : {}), ...(b.story ? { story: b.story } : {}) } satisfies BattleInit)
  })

  socket.on('battle:input', (raw: unknown) => {
    const cur = userBattle.get(userId)
    const b = cur && battles.get(cur.matchId)
    const input = sanitizeInput(raw)
    if (b && input) b.setInput(cur.fighterId, input)
  })

  // 관전: friends (or staff) can watch a battle a friend is in.
  socket.on('battle:spectate', async (raw: unknown, ack?: (r: { ok: boolean; error?: string; init?: BattleInit }) => void) => {
    const reply = typeof ack === 'function' ? ack : () => {}
    try {
      const friendId = Number(raw)
      if (!Number.isInteger(friendId) || friendId === userId) return reply({ ok: false, error: '관전할 친구를 찾을 수 없어요.' })
      if (userBattle.has(userId)) return reply({ ok: false, error: '전투 중에는 관전할 수 없어요.' })
      const me = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } })
      if (!(await areFriends(userId, friendId)) && !isStaff(me?.role ?? 'USER')) return reply({ ok: false, error: '친구의 전투만 관전할 수 있어요.' })
      const cur = userBattle.get(friendId)
      const b = cur && battles.get(cur.matchId)
      if (!cur || !b || b.ended) return reply({ ok: false, error: '친구가 지금 전투 중이 아니에요.' })
      socket.join(['battle:' + b.matchId, 'watch:' + b.matchId])
      reply({ ok: true, init: { matchId: b.matchId, mode: b.mode, mapId: b.map.id, durationSec: b.durationSec, difficulty: b.difficulty, you: cur.fighterId, players: b.fighters.map((f) => f.info), spectator: true, ...(b.map.id.startsWith('custom:') ? { customMap: b.map } : {}), ...(b.rule !== 'team' ? { rule: b.rule } : {}), ...(b.practice ? { practice: true, durationSec: b.durationSec } : {}), ...(b.ranked ? { ranked: true } : {}), ...(b.mutator ? { mutator: b.mutator } : {}), ...(b.story ? { story: b.story } : {}) } })
    } catch {
      reply({ ok: false, error: '관전을 시작하지 못했어요.' })
    }
  })

  socket.on('battle:unwatch', (raw: unknown) => {
    const matchId = Number(raw)
    if (Number.isInteger(matchId) && !userBattle.has(userId)) socket.leave('battle:' + matchId), socket.leave('watch:' + matchId)
  })

  socket.on('battle:emote', (i: unknown) => {
    const cur = userBattle.get(userId)
    const b = cur && battles.get(cur.matchId)
    if (b && typeof i === 'number') b.emote(cur.fighterId, i)
  })

  socket.on('battle:leave', () => {
    const cur = userBattle.get(userId)
    const b = cur && battles.get(cur.matchId)
    if (!cur || !b) return
    // Leaving on purpose forfeits: the character drops out and no reward is paid.
    b.setConnected(cur.fighterId, false)
    const f = b.fighter(cur.fighterId)
    if (f && f.alive) {
      f.hp = 0
      f.alive = false
      f.act = 'dead'
    }
    leftOrAbandon(b)
  })

  socket.on('disconnect', () => {
    const cur = userBattle.get(userId)
    const b = cur && battles.get(cur.matchId)
    if (!cur || !b || b.ended) return
    b.setConnected(cur.fighterId, false)
    disconnectTimers.set(userId, setTimeout(() => leftOrAbandon(b), RECONNECT_GRACE_MS))
  })
}

/** An AI match with no connected human ends without rewards; a friend match keeps going. */
function leftOrAbandon(b: Battle) {
  if (b.ended) return
  const humans = b.fighters.filter((f) => !f.info.bot)
  if (humans.every((f) => !f.connected)) b.finish('DRAW', 'abandon')
}

/** 친구 초대 보상: after the invited player's first finished battle, both get coins and gems (once). */
async function payInvite(tx: Parameters<typeof grant>[0], userId: number) {
  const u = await tx.user.findUnique({ where: { id: userId }, select: { invitedBy: true, inviteRewarded: true, nickname: true } })
  if (!u?.invitedBy || u.inviteRewarded) return
  await tx.user.update({ where: { id: userId }, data: { inviteRewarded: true } })
  const paid = await tx.user.count({ where: { invitedBy: u.invitedBy, inviteRewarded: true } })
  await grant(tx, userId, `invited:${userId}`, live.tuning.inviteCoins, 0, '친구 초대로 가입 보상')
  await changeGems(tx, userId, live.tuning.inviteGems)
  await notify(tx, userId, 'REWARD', `🎁 초대 보상: 🪙${live.tuning.inviteCoins} · 💎${live.tuning.inviteGems}`, '친구의 초대로 와서 첫 판을 끝냈어요!')
  if (paid > live.tuning.inviteMax) return
  await grant(tx, u.invitedBy, `invite:${userId}`, live.tuning.inviteCoins, 0, `친구 초대 (${u.nickname})`)
  await changeGems(tx, u.invitedBy, live.tuning.inviteGems)
  await notify(tx, u.invitedBy, 'REWARD', `🎁 ${u.nickname}님이 초대로 와서 첫 판을 했어요!`, `초대 보상 🪙${live.tuning.inviteCoins} · 💎${live.tuning.inviteGems}을 받았어요.`)
}
