import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzip, gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import type { BattleEvent, BattleInit, BattleResult, BattleSnapshot } from '../../../shared/battle.ts'

/**
 * 리플레이: every battle with a real player is recorded (snapshots + events with their time)
 * and saved gzipped to server/data/replays/<matchId>.json.gz when it ends. Only the newest files are kept.
 */
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/replays')
const KEEP = 300
const gz = promisify(gzip)
const gunz = promisify(gunzip)

export type ReplayInit = Omit<BattleInit, 'you' | 'spectator'>
export interface ReplayData {
  v: 1
  init: ReplayInit
  /** [ms since start, snapshot] */
  frames: [number, BattleSnapshot][]
  events: [number, BattleEvent[]][]
  result: BattleResult | null
}

const live = new Map<number, { start: number; data: ReplayData }>()

export function startRecording(matchId: number, init: ReplayInit) {
  live.set(matchId, { start: 0, data: { v: 1, init, frames: [], events: [], result: null } })
}

export function recordEmit(matchId: number, event: string, payload: unknown) {
  const r = live.get(matchId)
  if (!r) return
  if (!r.start) r.start = Date.now()
  const t = Date.now() - r.start
  if (event === 'battle:state') r.data.frames.push([t, payload as BattleSnapshot])
  else if (event === 'battle:events') {
    // only what the replay can show (hits, knockouts, specials, emotes)
    const list = (payload as BattleEvent[]).filter((e) => e.e === 'hit' || e.e === 'kill' || e.e === 'special' || e.e === 'emote')
    if (list.length) r.data.events.push([t, list])
  }
}

export async function saveReplay(matchId: number, result: BattleResult, keep: boolean) {
  const r = live.get(matchId)
  live.delete(matchId)
  if (!r || !keep || r.data.frames.length < 30) return
  r.data.result = result
  try {
    await fs.mkdir(DIR, { recursive: true })
    await fs.writeFile(path.join(DIR, `${matchId}.json.gz`), await gz(JSON.stringify(r.data)))
    // keep only the newest replays
    const files = (await fs.readdir(DIR)).filter((f) => f.endsWith('.json.gz'))
    if (files.length > KEEP) {
      const ids = files.map((f) => Number(f.split('.')[0])).filter(Number.isFinite).sort((a, b) => a - b)
      for (const id of ids.slice(0, ids.length - KEEP)) await fs.rm(path.join(DIR, `${id}.json.gz`), { force: true })
    }
  } catch (e) {
    console.error('[replay] save failed', e)
  }
}

export async function hasReplay(matchId: number) {
  return fs.access(path.join(DIR, `${matchId}.json.gz`)).then(() => true, () => false)
}

export async function loadReplay(matchId: number): Promise<ReplayData | null> {
  try {
    return JSON.parse((await gunz(await fs.readFile(path.join(DIR, `${matchId}.json.gz`)))).toString('utf8')) as ReplayData
  } catch {
    return null
  }
}
