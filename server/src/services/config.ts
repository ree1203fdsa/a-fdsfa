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
}
type LiveKey = keyof typeof live

export async function loadLiveConfig() {
  const rows = await prisma.gameConfig.findMany({ where: { key: { startsWith: 'live.' } } })
  for (const r of rows) {
    const k = r.key.slice(5) as LiveKey
    if (k in live) (live as Record<string, unknown>)[k] = parseJson(r.value, live[k])
  }
}

export async function setLive<K extends LiveKey>(k: K, v: (typeof live)[K]) {
  const key = 'live.' + k
  await prisma.gameConfig.upsert({ where: { key }, create: { key, value: JSON.stringify(v) }, update: { value: JSON.stringify(v) } })
  live[k] = v
}
