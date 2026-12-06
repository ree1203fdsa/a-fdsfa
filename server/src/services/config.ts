import { HttpError } from '../http.ts'
import { DEFAULT_BATTLE, DEFAULT_REWARDS, type BattleConfig, type RewardConfig } from '../../../shared/progression.ts'
import { prisma, parseJson } from '../db.ts'

const cache = new Map<string, unknown>()

async function get<T extends object>(key: string, fallback: T): Promise<T> {
  if (cache.has(key)) return cache.get(key) as T
  const row = await prisma.gameConfig.findUnique({ where: { key } })
  const value = { ...fallback, ...parseJson<Partial<T>>(row?.value, {}) } as T
  cache.set(key, value)
  return value
}

async function set<T extends object>(key: string, value: T) {
  await prisma.gameConfig.upsert({ where: { key }, create: { key, value: JSON.stringify(value) }, update: { value: JSON.stringify(value) } })
  cache.set(key, value)
}

export const getRewards = () => get<RewardConfig>('rewards', DEFAULT_REWARDS)
export const setRewards = (v: RewardConfig) => set('rewards', v)
const ORIGINAL_MAPS = ['arena', 'forest', 'desert', 'ice', 'space']
/** Battle settings; a saved list that predates the newer maps gets them added automatically. */
export const getBattle = async () => {
  const cfg = await get<BattleConfig>('battle', DEFAULT_BATTLE)
  const saved = cfg.enabledMaps ?? []
  const newer = DEFAULT_BATTLE.enabledMaps.filter((m) => !ORIGINAL_MAPS.includes(m))
  if (saved.length && saved.every((m) => ORIGINAL_MAPS.includes(m)) && !newer.some((m) => saved.includes(m))) {
    return { ...cfg, enabledMaps: [...saved, ...newer] }
  }
  return cfg
}
export const setBattle = (v: BattleConfig) => set('battle', v)

// ── 점검 모드 ──
export interface Maintenance { on: boolean; message: string; since: string | null }
const DEFAULT_MAINTENANCE: Maintenance = { on: false, message: '더 재미있는 게임을 위해 점검 중이에요. 잠시 후 다시 들어와 주세요!', since: null }
export const getMaintenance = () => get<Maintenance>('maintenance', DEFAULT_MAINTENANCE)
export const setMaintenance = (v: Maintenance) => set('maintenance', v)

// ── 관리자가 바꾸는 운영 설정 (메모리에 들고 있다가 바로 반영) ──
export interface WeaponBalance { damage: number; speed: number; defense: number }
export interface AiTuning { reaction?: number; aimError?: number; attackRate?: number; block?: number; dodge?: number }
export interface ThemeOverride { word: string; emoji: string; hint: string }
export interface Banner { id: string; emoji: string; title: string; text: string; link: string; color: string; active: boolean }
export interface AutoSanction { reports: number; minutes: number }
export interface ServerSchedule { restartHour: number | null; maintenance: { startAt: string; endAt: string; message: string } | null }

export const live = {
  balance: {} as Record<string, WeaponBalance>,
  ai: {} as Record<string, AiTuning>,
  themes: {} as Record<string, ThemeOverride>,
  banners: [] as Banner[],
  words: [] as string[],
  autoSanction: { reports: 3, minutes: 60 } as AutoSanction,
  season: {} as Record<string, { coins?: number; xp?: number; gems?: number }>,
  schedule: { restartHour: null, maintenance: null } as ServerSchedule,
  admin2fa: false,
  /** 기능 스위치 */
  features: { ranked: true, raid: true, paint: true, practice: true, minigames: true, shop: true, coupons: true, mapMaker: true, guild: true, chat: true, replays: true } as Record<string, boolean>,
  /** 금액 기준 승인: an approval-tier action at or under this amount runs right away (0 = always ask) */
  thresholds: { 'user.coins': 1000, 'reward.bulk': 0 } as Record<string, number>,
  /** 이상 상황 자동 알림 */
  alerts: { reportsPerHour: 10, errorsPerHour: 20, coinsPerDay: 300000 },
  replyTemplates: [] as { id: string; title: string; text: string }[],
  scheduledAlerts: [] as { id: string; at: string; title: string; message: string; level: 'info' | 'warning' | 'danger'; sent: boolean }[],
  /** 확률·보상 조절판 */
  rewardsPlus: { attendance: [50, 60, 70, 80, 100, 120, 500], attendanceGems7: 10, minigamePerPoint: { stroop: 4, pop: 3, memory: 15 } as Record<string, number>, minigameMax: 100, minigameDaily: 3, themeCoins: 200, raidCoins: 300, raidGems: 5 },
  /** 미리 보기: balance / AI used only in battles where every player is staff or tagged 테스터 */
  preview: { on: false, balance: {} as Record<string, WeaponBalance>, ai: {} as Record<string, AiTuning> },
  anniversary: { on: true, d100: { coins: 1000, gems: 10 }, y1: { coins: 5000, gems: 50 } },
  comeback: { on: true, days: 30, coins: 1000, gems: 5 },
  ipBans: [] as { ip: string; reason: string; until: string | null }[],
  load: { maxBattles: 40 },
  seasonClosed: [] as string[],
  guildWarDone: [] as string[],
  themeWinDone: [] as string[],
  /** 조절 값: numbers that used to be fixed in the code (changed in 👑 모든 설정). */
  tuning: {
    inviteCoins: 300, inviteGems: 3, inviteMax: 10,
    galleryHideReports: 3,
    rankBotAfterSec: 30, rankBotNowSec: 10, rankLeavePenalty: true,
    freeEraserWeapons: 3,
    themeWinCoins: 500, themeWinGems: 5,
    practiceChallengeSec: 10, practiceHpRegen: 20, practiceSpRegen: 14,
    items: true, itemEverySec: 10, fever: true,
  },
}

export const FEATURE_OFF_MSG = '지금은 잠시 쉬고 있는 기능이에요. 조금 뒤에 다시 와 주세요!'

/** Clears cached config values (after importing settings). */
export function clearConfigCache() {
  cache.clear()
}

/** 기능 스위치 check: throws a friendly error when the feature is turned off. */
export function requireFeature(key: string) {
  if (live.features[key] === false) throw new HttpError(503, FEATURE_OFF_MSG, 'FEATURE_OFF')
}
export type LiveKey = keyof typeof live
/** The values every live setting starts with (for "되돌리기 (처음 값)"). */
export const LIVE_DEFAULTS: typeof live = JSON.parse(JSON.stringify(live))

export async function loadLiveConfig() {
  const rows = await prisma.gameConfig.findMany({ where: { key: { startsWith: 'live.' } } })
  for (const r of rows) {
    const k = r.key.slice(5) as LiveKey
    if (!(k in live)) continue
    const v = parseJson<unknown>(r.value, live[k])
    const d = live[k] as unknown
    ;(live as Record<string, unknown>)[k] = d && typeof d === 'object' && !Array.isArray(d) && v && typeof v === 'object' && !Array.isArray(v) ? { ...d, ...v } : v
  }
}

export async function setLive<K extends LiveKey>(k: K, v: (typeof live)[K]) {
  const key = 'live.' + k
  await prisma.gameConfig.upsert({ where: { key }, create: { key, value: JSON.stringify(v) }, update: { value: JSON.stringify(v) } })
  live[k] = v
}
