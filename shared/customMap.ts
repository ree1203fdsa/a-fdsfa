import { MAPS, type MapDef, type Obstacle } from './maps.ts'

/**
 * 맵 그리기: players paint a 24×24 grid seen from above. Each cell is one letter:
 *   . empty   W wall   T tree   R rock   L lava   I ice   P bounce pad
 * Row 0 is the BLUE side (−Z), row 23 the RED side (+Z).
 */
export const GRID = 24
export const HALF = 18
export const CELL = (HALF * 2) / GRID

export const TILE_KINDS = [
  { id: 'W', name: '벽', emoji: '🧱', color: '#2b2f55' },
  { id: 'T', name: '나무', emoji: '🌲', color: '#2f8a3f' },
  { id: 'R', name: '바위', emoji: '🪨', color: '#8a8f9e' },
  { id: 'L', name: '용암', emoji: '🔥', color: '#ff5a10' },
  { id: 'I', name: '얼음', emoji: '❄️', color: '#a9dcff' },
  { id: 'P', name: '점프대', emoji: '🟢', color: '#3ddc84' },
] as const
export type TileId = (typeof TILE_KINDS)[number]['id']

export const MAP_THEMES = ['arena', 'forest', 'desert', 'ice', 'space', 'volcano', 'castle', 'park', 'candy'] as const
export type MapTheme = (typeof MAP_THEMES)[number]

export const LIMITS = { solid: 220, lava: 120, ice: 220, pad: 8 } as const

/** Start areas stay clear so nobody spawns inside a wall. */
export function isSpawnCell(col: number, row: number) {
  return col >= 8 && col <= 15 && (row <= 3 || row >= GRID - 4)
}

export const emptyGrid = () => '.'.repeat(GRID * GRID)

/** Keeps only valid letters, clears the spawn areas and enforces the limits. */
export function sanitizeGrid(raw: unknown): string {
  const src = typeof raw === 'string' ? raw : ''
  const counts = { solid: 0, lava: 0, ice: 0, pad: 0 }
  let out = ''
  for (let i = 0; i < GRID * GRID; i++) {
    let c = src[i] ?? '.'
    if (!'.WTRLIP'.includes(c)) c = '.'
    if (c !== '.' && isSpawnCell(i % GRID, Math.floor(i / GRID))) c = '.'
    const bucket = c === 'W' || c === 'T' || c === 'R' ? 'solid' : c === 'L' ? 'lava' : c === 'I' ? 'ice' : c === 'P' ? 'pad' : null
    if (bucket) {
      if (counts[bucket] >= LIMITS[bucket]) c = '.'
      else counts[bucket]++
    }
    out += c
  }
  return out
}

export function countTiles(grid: string) {
  const counts = { solid: 0, lava: 0, ice: 0, pad: 0 }
  for (const c of grid) {
    if (c === 'W' || c === 'T' || c === 'R') counts.solid++
    else if (c === 'L') counts.lava++
    else if (c === 'I') counts.ice++
    else if (c === 'P') counts.pad++
  }
  return counts
}

const cx = (col: number) => -HALF + (col + 0.5) * CELL
const cz = (row: number) => -HALF + (row + 0.5) * CELL

/** Turns a painted grid into a playable battle map. */
export function gridToMap(id: string, name: string, gridRaw: string, themeRaw: string): MapDef {
  const grid = sanitizeGrid(gridRaw)
  const theme = (MAP_THEMES as readonly string[]).includes(themeRaw) ? themeRaw : 'arena'
  const at = (col: number, row: number) => grid[row * GRID + col]
  const obstacles: Obstacle[] = []

  // walls: merge horizontal runs, then stack identical runs vertically into boxes
  const used = new Set<number>()
  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      if (at(col, row) !== 'W' || used.has(row * GRID + col)) continue
      let w = 1
      while (col + w < GRID && at(col + w, row) === 'W' && !used.has(row * GRID + col + w)) w++
      let h = 1
      outer: while (row + h < GRID) {
        for (let k = 0; k < w; k++) if (at(col + k, row + h) !== 'W' || used.has((row + h) * GRID + col + k)) break outer
        h++
      }
      for (let r = 0; r < h; r++) for (let k = 0; k < w; k++) used.add((row + r) * GRID + col + k)
      obstacles.push({ kind: 'box', x: -HALF + (col + w / 2) * CELL, z: -HALF + (row + h / 2) * CELL, w: w * CELL, d: h * CELL, h: 2.2, style: 'stone' })
    }
  }
  const iceZones: MapDef['iceZones'] = []
  const hazards: NonNullable<MapDef['hazards']> = []
  const pads: NonNullable<MapDef['pads']> = []
  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      const c = at(col, row)
      const x = cx(col), z = cz(row)
      if (c === 'T') obstacles.push({ kind: 'circle', x, z, r: 0.55, h: 4.5, style: 'tree' })
      else if (c === 'R') obstacles.push({ kind: 'circle', x, z, r: 0.7, h: 1.4, style: 'rock' })
      else if (c === 'L') hazards.push({ x, z, r: CELL * 0.72 })
      else if (c === 'I') iceZones.push({ x, z, r: CELL * 0.72 })
      else if (c === 'P') pads.push({ x, z, r: 0.75 })
    }
  }

  const base = MAPS[theme]
  return {
    id, name, desc: '플레이어가 직접 그린 맵이에요.', emoji: '🎨', half: HALF, friction: 12,
    iceZones, hazards, pads, obstacles,
    spawns: { RED: [[-3, HALF - 3], [3, HALF - 3]], BLUE: [[3, -HALF + 3], [-3, -HALF + 3]] },
    theme: base.theme,
  }
}

/** A small starter layout so a new map isn't completely empty. */
export function starterGrid() {
  const g = emptyGrid().split('')
  const put = (col: number, row: number, c: string) => { g[row * GRID + col] = c }
  for (let k = 10; k <= 13; k++) { put(k, 11, 'W'); put(k, 12, 'W') }
  for (const [c, r] of [[4, 6], [19, 17], [5, 17], [18, 6]]) put(c, r, 'T')
  for (const [c, r] of [[7, 9], [16, 14]]) put(c, r, 'R')
  return g.join('')
}
