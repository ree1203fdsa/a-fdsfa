import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

/** Small touches shown between games: tips while loading and paint splats where you tap. */

export const TIPS = [
  '선을 굵게 그릴수록 무기가 묵직해져요.',
  '얼음 위에서는 미끄러지니 방향을 미리 틀어 두세요.',
  '점프대를 밟으면 높이 뛰어올라 공격을 피할 수 있어요.',
  '용암에 오래 서 있으면 체력이 계속 줄어요.',
  '같은 무기로 계속 싸우면 무기 레벨이 올라 더 강해져요.',
  '감정 표현(😊)으로 친구에게 인사해 보세요.',
  '맵 제작소에서 나만의 맵을 그려 친구와 싸울 수 있어요.',
  '매일 출석 체크하면 코인을 받을 수 있어요.',
  '미션을 깨면 코인과 경험치를 함께 받아요.',
  '캐릭터 꾸미기에서 모자, 안경, 날개를 바꿔 보세요.',
  '친구의 전투를 관전하며 작전을 배워 보세요.',
  '시간이 끝나면 점수가 높은 팀이 이겨요.',
  'OST 음악실에서 컬러워즈 노래를 들을 수 있어요.',
  '특수 기술은 게이지가 가득 차면 쓸 수 있어요.',
]

/** A game tip that changes every few seconds. */
export function Tip({ className = '' }: { className?: string }) {
  const [i, setI] = useState(() => Math.floor(Math.random() * TIPS.length))
  useEffect(() => {
    const t = setInterval(() => setI((v) => (v + 1) % TIPS.length), 4000)
    return () => clearInterval(t)
  }, [])
  return (
    <p key={i} className={`animate-fade-up mx-auto max-w-xs text-center text-sm text-white/80 ${className}`}>
      <span className="mr-1 rounded-md bg-[#ffd23f] px-1.5 py-0.5 text-[11px] font-bold text-[#2a1a00]">TIP</span>
      {TIPS[i]}
    </p>
  )
}

const SPLAT_COLORS = ['#ff4d6d', '#ffd23f', '#3ddc84', '#4da3ff', '#b36bff', '#ff8a3d']
// screens where taps are drawing or steering, so no splats there
const NO_SPLAT = ['/battle', '/workshop', '/maps', '/character', '/viewer', '/admin', '/minigames', '/replay']

/** A little paint splat wherever you tap (skipped on drawing and battle screens). */
export function PaintTaps() {
  const { pathname } = useLocation()
  const [splats, setSplats] = useState<{ id: number; x: number; y: number; c: string; r: number }[]>([])
  const seq = useRef(0)
  const off = NO_SPLAT.some((p) => pathname.startsWith(p))

  useEffect(() => {
    if (off) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof HTMLCanvasElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const id = ++seq.current
      const s = { id, x: e.clientX, y: e.clientY, c: SPLAT_COLORS[id % SPLAT_COLORS.length], r: Math.random() * 360 }
      setSplats((v) => [...v.slice(-5), s])
      setTimeout(() => setSplats((v) => v.filter((x) => x.id !== id)), 650)
    }
    window.addEventListener('pointerdown', onDown, { passive: true })
    return () => window.removeEventListener('pointerdown', onDown)
  }, [off])

  if (off || !splats.length) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-[100] overflow-hidden" aria-hidden>
      {splats.map((s) => (
        <svg key={s.id} viewBox="-20 -20 40 40" className="animate-splat absolute size-14" style={{ left: s.x - 28, top: s.y - 28, ['--rot' as string]: `${s.r}deg` }}>
          <path fill={s.c} d="M0-11c4 0 5 4 8 3s5 3 2 6 1 6-3 7-3 5-7 4-6-2-8-4-6-3-4-7-3-6 1-8 6-1 9-1z" />
          <circle cx="13" cy="-9" r="2.2" fill={s.c} />
          <circle cx="-14" cy="8" r="1.8" fill={s.c} />
          <circle cx="9" cy="13" r="1.4" fill={s.c} />
        </svg>
      ))}
    </div>
  )
}

/** Paint drops raining down on a victory. */
export function PaintConfetti({ count = 36 }: { count?: number }) {
  const [drops] = useState(() =>
    Array.from({ length: count }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 1.4,
      dur: 2.2 + Math.random() * 1.6,
      size: 8 + Math.random() * 10,
      c: SPLAT_COLORS[i % SPLAT_COLORS.length],
      round: Math.random() < 0.5,
    })),
  )
  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden>
      {drops.map((d, i) => (
        <span
          key={i}
          className="animate-confetti absolute -top-6 block"
          style={{ left: `${d.left}%`, width: d.size, height: d.round ? d.size : d.size * 1.6, background: d.c, borderRadius: d.round ? '50%' : '40% 40% 50% 50%', animationDelay: `${d.delay}s`, animationDuration: `${d.dur}s` }}
        />
      ))}
    </div>
  )
}

/** Counts a number up from 0 for a little reward "ka-ching". */
export function CountUp({ to, ms = 900, delay = 0 }: { to: number; ms?: number; delay?: number }) {
  const [v, setV] = useState(0)
  useEffect(() => {
    let raf = 0
    const start = performance.now() + delay
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / ms))
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))))
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, ms, delay])
  return <>{v}</>
}
