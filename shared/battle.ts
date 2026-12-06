import type { MapDef } from './maps.ts'
import type { Avatar } from './avatar.ts'
import type { AiDifficulty, Team, WeaponType } from './constants.ts'
import type { ModelParams, Stroke } from './weapon.ts'

export const TICK_HZ = 30
export const SNAPSHOT_EVERY = 2
export const PLAYER_RADIUS = 0.45
export const MAX_HP = 100
export const WALK_SPEED = 4.6
export const RUN_SPEED = 7.2
export const JUMP_VELOCITY = 7.5
export const GRAVITY = 22
export const DODGE_DISTANCE = 4.5
export const DODGE_TIME = 0.25
export const DODGE_COOLDOWN = 2.5
/** 미끄러지기 (C): a low, fast ground slide that slows down over its length. */
export const SLIDE_TIME = 0.7
export const SLIDE_SPEED = 14
export const SLIDE_COOLDOWN = 1.1
export const STRONG_HOLD = 0.55
export const COMBO_WINDOW = 1.2

/** 아이템 상자: power-ups that drop on the field during a battle. */
export const ITEM_KINDS = {
  heal: { emoji: '💚', name: '회복', desc: '체력 +35', color: '#4ade80' },
  power: { emoji: '💪', name: '힘 UP', desc: '6초 동안 공격력 1.4배', color: '#ff6b3d' },
  speed: { emoji: '⚡', name: '속도 UP', desc: '6초 동안 1.35배 빨라져요', color: '#ffd23f' },
  charge: { emoji: '✨', name: '필살 충전', desc: '특수 게이지 +50', color: '#b98cff' },
  shield: { emoji: '🛡️', name: '보호막', desc: '3초 동안 받는 피해 70% 감소', color: '#5ac8ff' },
} as const
export type ItemKind = keyof typeof ITEM_KINDS
export const ITEM_BUFF_SEC = 6
/** 피버 타임: the last seconds of a team battle, everyone hits harder. */
export const FEVER_SEC = 30
export const FEVER_DAMAGE = 1.3

/** What the client sends ~30 times a second. Positions are never sent; the server simulates them. */
export interface BattleInput {
  seq: number
  /** Desired move direction in world space, length ≤ 1. */
  mx: number
  mz: number
  /** Facing (radians, 0 = +Z). */
  yaw: number
  attack: boolean
  block: boolean
  jump: boolean
  run: boolean
  special: boolean
  dodge: boolean
  slide?: boolean
}

export interface BattleWeaponInfo {
  name: string
  type: WeaponType
  strokes: Stroke[]
  paperId: string
  params: ModelParams
  stats: { attack: number; speed: number; area: number; range: number; weight: number; defense: number }
  /** Saved weapon id (absent for practice/bot weapons) and its upgrade level. */
  weaponId?: number
  level?: number
  /** 무기 진화 단계 */
  evolved?: number
}

export interface BattlePlayerInfo {
  id: string
  userId: number | null
  name: string
  level: number
  team: Team
  bot: boolean
  /** Staff playing in admin mode: shown with a badge, invincible, special always ready, no rewards. */
  staff?: boolean
  look: { slot: string | null; effect: Record<string, unknown> }[]
  /** Base look from 캐릭터 만들기 (cosmetics in `look` are drawn on top). */
  avatar?: Avatar
  weapon: BattleWeaponInfo
  /** 연습장 target dummy: never moves, attacks or falls */
  dummy?: boolean
  /** 보스 레이드: the giant paint monster */
  boss?: boolean
}

export interface BattleInit {
  /** 'paint' = 색칠 땅따먹기 (most floor painted wins, knocked-out players come back) */
  rule?: BattleRule
  /** 연습장: no rewards, no records, dummies to hit */
  practice?: boolean
  /** 랭크전 */
  ranked?: boolean
  /** 스토리 모드 stage */
  story?: number
  /** 주간 이벤트 규칙 */
  mutator?: string
  matchId: number
  mode: 'AI' | 'FRIEND'
  mapId: string
  durationSec: number
  difficulty: AiDifficulty | null
  you: string
  players: BattlePlayerInfo[]
  /** Watching a friend's battle: `you` is the player the camera follows, inputs are ignored. */
  spectator?: boolean
  /** Player-drawn map (mapId starts with "custom:"). */
  customMap?: MapDef
}

/** Compact per-player state in a snapshot. */
export interface PlayerSnap {
  id: string
  x: number
  y: number
  z: number
  yaw: number
  hp: number
  sp: number
  alive: boolean
  /** Animation state flags. */
  act: 'idle' | 'move' | 'run' | 'attack' | 'strong' | 'block' | 'dodge' | 'slide' | 'special' | 'stun' | 'dead'
  /** Seconds since current action started (for animation). */
  at: number
  ammo: number
  mag: number
  reload: number
  shield: number
  /** active power-ups: 'p' = 힘, 's' = 속도 */
  buff?: string
}

export interface ProjectileSnap {
  id: number
  x: number
  y: number
  z: number
  kind: 'bullet' | 'arrow' | 'orb' | 'bomb'
  team: Team
}

/** 색칠 땅따먹기: the floor is a PAINT_GRID×PAINT_GRID board; a snapshot carries it as '0'/'1'(RED)/'2'(BLUE) chars. */
export const PAINT_GRID = 24
export type BattleRule = 'team' | 'paint' | 'raid'

export interface BattleSnapshot {
  t: number
  remaining: number
  score: { RED: number; BLUE: number }
  paint?: string
  players: PlayerSnap[]
  projectiles: ProjectileSnap[]
  items?: { id: number; x: number; z: number; kind: ItemKind }[]
  fever?: boolean
}

export type BattleEvent =
  | { e: 'hit'; from: string; to: string; dmg: number; x: number; y: number; z: number; blocked: boolean; crit: boolean }
  | { e: 'kill'; from: string; to: string }
  | { e: 'special'; who: string; kind: string; x: number; z: number; r: number }
  | { e: 'heal'; who: string; to: string; amount: number }
  | { e: 'swing'; who: string; strong: boolean }
  | { e: 'shot'; who: string }
  | { e: 'disconnect'; who: string }
  | { e: 'reconnect'; who: string }
  | { e: 'emote'; who: string; i: number }
  | { e: 'pickup'; who: string; kind: ItemKind; x: number; z: number }
  | { e: 'item'; kind: ItemKind; x: number; z: number }
  | { e: 'fever' }

/** Fixed battle emotes (sent by index, so no free text reaches other players). */
export const EMOTES = ['👍', '😂', '😡', '😭', '😎', '🔥', '❤️', '👋', 'GG', '🙏'] as const

export interface BattleResultPlayer {
  id: string
  userId: number | null
  name: string
  team: Team
  bot: boolean
  kills: number
  deaths: number
  damage: number
  score: number
}

export interface BattleResult {
  matchId: number
  winner: Team | 'DRAW'
  reason: 'elimination' | 'time' | 'abandon'
  score: { RED: number; BLUE: number }
  durationSec: number
  players: BattleResultPlayer[]
  /** Filled per receiving player. */
  reward?: { coins: number; xp: number; levelUps: number[]; valid: boolean; result: 'WIN' | 'LOSS' | 'DRAW'; stars?: number; themed?: boolean; rank?: { before: number; after: number; delta: number } }
}

export function sanitizeInput(raw: unknown): BattleInput | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
  let mx = num(r.mx), mz = num(r.mz)
  const len = Math.hypot(mx, mz)
  if (len > 1) { mx /= len; mz /= len }
  return {
    seq: Math.floor(num(r.seq)), mx, mz, yaw: num(r.yaw) % (Math.PI * 2),
    attack: r.attack === true, block: r.block === true, jump: r.jump === true, run: r.run === true, special: r.special === true, dodge: r.dodge === true, slide: r.slide === true,
  }
}
