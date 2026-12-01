import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { MINIGAMES, minigameCoins, type MinigameId } from '@shared/minigames'
import { Button, cx, ScreenHeader } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { sfx } from '@/lib/sound'
import { useAuth } from '@/stores/auth'
import { toast } from '@/stores/toast'

const COLORS = [
  { name: '빨강', hex: '#ff4d6d' },
  { name: '파랑', hex: '#4da3ff' },
  { name: '노랑', hex: '#ffd23f' },
  { name: '초록', hex: '#3ddc84' },
  { name: '보라', hex: '#b36bff' },
  { name: '주황', hex: '#ff8a3d' },
]
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]

/** 미니게임 월드 */
export default function MinigamesPage() {
  const qc = useQueryClient()
  const refresh = useAuth((s) => s.refresh)
  const q = useQuery({ queryKey: ['minigames'], queryFn: () => api.get<{ left: Record<string, number>; daily: number }>('/minigames') })
  const [game, setGame] = useState<MinigameId | null>(null)
  const [done, setDone] = useState<{ score: number; coins: number | null } | null>(null)

  const finish = useCallback(async (id: MinigameId, score: number) => {
    sfx.levelUp()
    setDone({ score, coins: null })
    try {
      const r = await api.post<{ coins: number; left: number }>('/minigames/claim', { game: id, score })
      setDone({ score, coins: r.coins })
      if (r.coins) { sfx.coin(); toast.coin(`🪙 +${r.coins}코인!`) }
      void refresh()
      void qc.invalidateQueries({ queryKey: ['minigames'] })
    } catch (e) {
      setDone({ score, coins: 0 })
      toast.info(errorMessage(e))
    }
  }, [qc, refresh])

  const info = MINIGAMES.find((m) => m.id === game)
  return (
    <div className="pb-10">
      <ScreenHeader title={info ? `${info.emoji} ${info.name}` : '미니게임 월드'} sub="MINI GAMES" onBack={game ? () => { setGame(null); setDone(null) } : undefined} />
      <div className="mx-auto max-w-xl px-3">
        {!game ? (
          <div className="space-y-3">
            <p className="px-1 text-sm text-dim">게임마다 하루 {q.data?.daily ?? 3}번까지 점수만큼 코인을 받아요. (한 번에 최대 100코인)</p>
            {MINIGAMES.map((m) => (
              <button key={m.id} onClick={() => { sfx.click(); setDone(null); setGame(m.id) }} className="panel cut-lg flex w-full items-center gap-4 p-4 text-left active:scale-[0.99]">
                <span className="text-5xl">{m.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-2xl">{m.name}</span>
                  <span className="block text-sm text-dim">{m.desc}</span>
                </span>
                <span className="rounded-lg bg-white/10 px-2 py-1 text-xs font-bold">보상 {q.data?.left[m.id] ?? '-'}번 남음</span>
              </button>
            ))}
          </div>
        ) : done ? (
          <div className="panel cut-lg mt-6 space-y-3 p-6 text-center">
            <p className="text-6xl">🎉</p>
            <p className="font-display text-4xl">{done.score}점!</p>
            <p className="text-dim">{done.coins === null ? '보상을 확인하는 중...' : done.coins ? `🪙 ${done.coins}코인을 받았어요` : '오늘 받을 수 있는 보상은 다 받았어요'}</p>
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => { setGame(null); setDone(null) }}>목록으로</Button>
              <Button className="flex-1" onClick={() => setDone(null)}>한 번 더</Button>
            </div>
          </div>
        ) : game === 'stroop' ? (
          <Stroop onEnd={(s) => finish('stroop', s)} />
        ) : game === 'pop' ? (
          <Pop onEnd={(s) => finish('pop', s)} />
        ) : (
          <Memory onEnd={(s) => finish('memory', s)} />
        )}
      </div>
    </div>
  )
}

function useTimer(sec: number, onEnd: () => void) {
  const [left, setLeft] = useState(sec)
  const end = useRef(onEnd)
  end.current = onEnd
  useEffect(() => {
    const t = setInterval(() => setLeft((v) => {
      if (v <= 1) { clearInterval(t); setTimeout(() => end.current(), 0); return 0 }
      return v - 1
    }), 1000)
    return () => clearInterval(t)
  }, [])
  return left
}

function Bar({ left, total, score }: { left: number; total: number; score: number }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-[#ffd23f] transition-all duration-1000" style={{ width: `${(left / total) * 100}%` }} /></div>
      <span className="font-num font-bold">⏱ {left}</span>
      <span className="font-display text-2xl">{score}점</span>
    </div>
  )
}

/** 색깔 맞히기: tap the INK colour of the word (not what it says). */
function Stroop({ onEnd }: { onEnd: (score: number) => void }) {
  const [score, setScore] = useState(0)
  const scoreRef = useRef(0)
  const left = useTimer(30, () => onEnd(scoreRef.current))
  const make = () => {
    const word = pick(COLORS)
    let ink = pick(COLORS)
    while (ink === word && Math.random() < 0.8) ink = pick(COLORS)
    const opts = [ink, ...COLORS.filter((c) => c !== ink).sort(() => Math.random() - 0.5).slice(0, 3)].sort(() => Math.random() - 0.5)
    return { word, ink, opts }
  }
  const [round, setRound] = useState(make)
  const [shake, setShake] = useState(0)
  const answer = (c: (typeof COLORS)[number]) => {
    if (c === round.ink) { sfx.click(); scoreRef.current++; setScore(scoreRef.current) } else { sfx.error(); setShake(Date.now()); scoreRef.current = Math.max(0, scoreRef.current - 1); setScore(scoreRef.current) }
    setRound(make())
  }
  return (
    <div>
      <Bar left={left} total={30} score={score} />
      <div key={shake} className={cx('panel cut-lg grid h-44 place-items-center', shake > 0 && 'animate-shake')}>
        <p className="font-display text-7xl" style={{ color: round.ink.hex, WebkitTextStroke: '3px #12131c', paintOrder: 'stroke fill' }}>{round.word.name}</p>
      </div>
      <p className="my-2 text-center text-sm text-dim">글자의 <b className="text-white">색깔</b>을 골라요!</p>
      <div className="grid grid-cols-2 gap-2">
        {round.opts.map((c) => (
          <button key={c.name} onClick={() => answer(c)} className="h-16 rounded-2xl border-2 border-[#12131c] font-display text-2xl text-[#12131c] shadow-[0_3px_0_#12131c] active:translate-y-0.5" style={{ background: c.hex }}>{c.name}</button>
        ))}
      </div>
    </div>
  )
}

/** 물감 터뜨리기: tap paint bubbles before they fade. */
function Pop({ onEnd }: { onEnd: (score: number) => void }) {
  const [score, setScore] = useState(0)
  const scoreRef = useRef(0)
  const left = useTimer(30, () => onEnd(scoreRef.current))
  const [bubbles, setBubbles] = useState<{ id: number; x: number; y: number; c: string; r: number; born: number }[]>([])
  const seq = useRef(0)
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now()
      setBubbles((b) => [...b.filter((x) => now - x.born < 1600), { id: ++seq.current, x: 8 + Math.random() * 84, y: 8 + Math.random() * 84, c: pick(COLORS).hex, r: 44 + Math.random() * 26, born: now }])
    }, 520)
    return () => clearInterval(t)
  }, [])
  const pop = (id: number) => {
    sfx.click()
    setBubbles((b) => b.filter((x) => x.id !== id))
    scoreRef.current++
    setScore(scoreRef.current)
  }
  return (
    <div>
      <Bar left={left} total={30} score={score} />
      <div className="panel cut-lg relative h-[60vh] overflow-hidden">
        {bubbles.map((b) => (
          <button key={b.id} onPointerDown={() => pop(b.id)} className="animate-pop-in absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white/70 shadow-lg"
            style={{ left: `${b.x}%`, top: `${b.y}%`, width: b.r, height: b.r, background: `radial-gradient(circle at 30% 30%, #fff8, ${b.c})` }} aria-label="물감 방울" />
        ))}
      </div>
    </div>
  )
}

/** 색 기억하기: watch the sequence light up, then repeat it. */
function Memory({ onEnd }: { onEnd: (score: number) => void }) {
  const pads = COLORS.slice(0, 4)
  const [seq, setSeq] = useState<number[]>(() => [Math.floor(Math.random() * 4)])
  const [lit, setLit] = useState<number | null>(null)
  const [input, setInput] = useState<number[]>([])
  const [showing, setShowing] = useState(true)

  useEffect(() => {
    setShowing(true)
    let i = 0
    const t = setInterval(() => {
      if (i >= seq.length * 2) { clearInterval(t); setLit(null); setShowing(false); return }
      setLit(i % 2 === 0 ? seq[i / 2] : null)
      if (i % 2 === 0) sfx.countdown()
      i++
    }, 380)
    return () => clearInterval(t)
  }, [seq])

  const press = (k: number) => {
    if (showing) return
    const next = [...input, k]
    setLit(k)
    setTimeout(() => setLit(null), 160)
    if (seq[next.length - 1] !== k) { sfx.error(); onEnd(seq.length - 1); return }
    sfx.click()
    if (next.length === seq.length) {
      setInput([])
      setTimeout(() => setSeq((s) => [...s, Math.floor(Math.random() * 4)]), 500)
    } else setInput(next)
  }
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-bold text-dim">{showing ? '👀 잘 보세요...' : '👆 똑같이 눌러요!'}</span>
        <span className="font-display text-2xl">{seq.length - 1}점</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {pads.map((c, k) => (
          <button key={c.name} onPointerDown={() => press(k)} className={cx('h-36 rounded-3xl border-4 border-[#12131c] transition', lit === k ? 'scale-95 brightness-150' : 'brightness-75')} style={{ background: c.hex, boxShadow: lit === k ? `0 0 40px ${c.hex}` : undefined }} aria-label={c.name} />
        ))}
      </div>
      <p className="mt-3 text-center text-xs text-dim">한 번 맞힐 때마다 🪙{minigameCoins('memory', 1)} (최대 100)</p>
    </div>
  )
}
