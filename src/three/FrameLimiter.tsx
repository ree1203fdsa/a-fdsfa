import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'

/**
 * For menu backgrounds: use with <Canvas frameloop="demand">. Redraws at most `fps` times a second
 * (and not at all while the tab is hidden) so idle 3D screens don't run the GPU flat out.
 */
export function FrameLimiter({ fps = 30 }: { fps?: number }) {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    let raf = 0
    let last = 0
    const step = 1000 / fps
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      if (document.hidden || t - last < step - 1) return
      last = t
      invalidate()
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [fps, invalidate])
  return null
}
