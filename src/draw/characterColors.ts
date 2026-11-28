import type { Stroke } from '@shared/weapon'
import { drawStrokes } from './render'

/** Body-part boxes of the drawing guide, in canvas units (0..1000). */
export const GUIDE = {
  hair: { x: 330, y: 50, w: 340, h: 150, label: '머리카락' },
  face: { x: 350, y: 200, w: 300, h: 175, label: '얼굴' },
  shirt: { x: 270, y: 390, w: 460, h: 255, label: '옷' },
  pants: { x: 330, y: 650, w: 340, h: 200, label: '바지' },
  shoes: { x: 310, y: 855, w: 380, h: 95, label: '신발' },
} as const
export type Part = keyof typeof GUIDE

const SIZE = 250
const toHex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')

export interface DrawingRead {
  colors: Partial<Record<Part, string>>
  /** Simple shape hints when the AI is not available. */
  hairStyle?: string
  /** How much of each part has ink (0..1) — used to tell if the player drew something there. */
  coverage: Record<Part, number>
}

/** Reads the main colour of each body part and a rough hairstyle straight from the strokes. */
export function readDrawing(strokes: Stroke[]): DrawingRead {
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  const g = c.getContext('2d', { willReadFrequently: true })!
  drawStrokes(g, strokes, SIZE)
  const data = g.getImageData(0, 0, SIZE, SIZE).data
  const k = SIZE / 1000

  const at = (x: number, y: number) => {
    const i = (Math.floor(y) * SIZE + Math.floor(x)) * 4
    return [data[i], data[i + 1], data[i + 2], data[i + 3]] as const
  }

  const colors: DrawingRead['colors'] = {}
  const coverage = {} as Record<Part, number>
  for (const [part, box] of Object.entries(GUIDE) as [Part, (typeof GUIDE)[Part]][]) {
    // bucket colours (5 bits per channel); dark outline ink is counted separately
    const buckets = new Map<number, { n: number; r: number; g: number; b: number }>()
    let ink = 0
    let dark = 0
    let total = 0
    for (let y = box.y * k; y < (box.y + box.h) * k; y++) {
      for (let x = box.x * k; x < (box.x + box.w) * k; x++) {
        total++
        const [r, gg, b, a] = at(x, y)
        if (a < 60) continue
        ink++
        if (r + gg + b < 120) {
          dark++
          continue
        }
        const key = ((r >> 3) << 10) | ((gg >> 3) << 5) | (b >> 3)
        const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
        e.n++
        e.r += r
        e.g += gg
        e.b += b
        buckets.set(key, e)
      }
    }
    coverage[part] = total ? ink / total : 0
    let best: { n: number; r: number; g: number; b: number } | null = null
    for (const e of buckets.values()) if (!best || e.n > best.n) best = e
    // Use a real colour when there is a meaningful amount of it; otherwise a mostly-black part is black.
    if (best && best.n >= Math.max(12, dark * 0.15)) colors[part] = toHex(Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n))
    else if (dark > 20) colors[part] = '#1c1c24'
  }

  // Rough hairstyle: hair hanging beside the face → long; ink well above the head box → spiky/mohawk.
  let side = 0
  let above = 0
  let aboveCenter = 0
  for (let y = 200 * k; y < 420 * k; y++) {
    for (const x0 of [250, 650]) for (let x = x0 * k; x < (x0 + 100) * k; x++) if (at(x, y)[3] > 60) side++
  }
  for (let y = 0; y < 50 * k; y++) {
    for (let x = 300 * k; x < 700 * k; x++) {
      if (at(x, y)[3] > 60) {
        above++
        if (x > 440 * k && x < 560 * k) aboveCenter++
      }
    }
  }
  let hairStyle: string | undefined
  if (side > 120) hairStyle = 'long'
  else if (above > 40 && aboveCenter / above > 0.7) hairStyle = 'mohawk'
  else if (above > 40) hairStyle = 'spiky'
  else if (coverage.hair > 0.05) hairStyle = 'short'

  return { colors, hairStyle, coverage }
}
