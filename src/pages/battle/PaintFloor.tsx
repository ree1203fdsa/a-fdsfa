import { useAuth } from '@/stores/auth'
import { useEffect, useMemo } from 'react'
import { DataTexture, LinearFilter, RGBAFormat } from 'three'
import { PAINT_GRID } from '@shared/battle'
import { useBattle } from '@/stores/battle'

const COLORS_CB: Record<string, [number, number, number, number]> = { '0': [0, 0, 0, 0], '1': [230, 159, 0, 205], '2': [0, 114, 178, 205] }
const COLORS_STD: Record<string, [number, number, number, number]> = {
  '0': [0, 0, 0, 0],
  '1': [255, 60, 90, 205],
  '2': [40, 140, 255, 205],
}

/** 색칠 땅따먹기: the painted floor, drawn as a soft coloured layer just above the ground. */
export function PaintFloor({ half }: { half: number }) {
  const paint = useBattle((s) => s.latest?.paint)
  const tex = useMemo(() => {
    const t = new DataTexture(new Uint8Array(PAINT_GRID * PAINT_GRID * 4), PAINT_GRID, PAINT_GRID, RGBAFormat)
    t.magFilter = LinearFilter
    t.minFilter = LinearFilter
    t.needsUpdate = true
    return t
  }, [])

  const cb = Boolean(useAuth((s) => s.user?.settings.colorblind))
  useEffect(() => {
    if (!paint) return
    const COLORS = cb ? COLORS_CB : COLORS_STD
    const d = tex.image.data as Uint8Array
    for (let i = 0; i < PAINT_GRID * PAINT_GRID; i++) {
      // texture rows go bottom-up; grid row 0 is the -Z (far) edge
      const row = Math.floor(i / PAINT_GRID), col = i % PAINT_GRID
      const o = ((PAINT_GRID - 1 - row) * PAINT_GRID + col) * 4
      const c = COLORS[paint[i]] ?? COLORS['0']
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = c[3]
    }
    tex.needsUpdate = true
  }, [paint, tex, cb])

  useEffect(() => () => tex.dispose(), [tex])

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} renderOrder={1}>
      <planeGeometry args={[half * 2, half * 2]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} />
    </mesh>
  )
}
