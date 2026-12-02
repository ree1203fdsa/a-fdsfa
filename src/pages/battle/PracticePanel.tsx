import { useEffect, useRef, useState } from 'react'
import type { BattleEvent } from '@shared/battle'
import { battleEvents } from '@/stores/battle'

/** 연습장: how hard your weapon hits — last hit, best hit and damage over the last 5 seconds. */
export function PracticePanel({ me }: { me: string }) {
  const hits = useRef<{ t: number; dmg: number }[]>([])
  const [last, setLast] = useState(0)
  const [best, setBest] = useState(0)
  const [total, setTotal] = useState(0)
  const [, tick] = useState(0)

  useEffect(() => {
    const off = battleEvents.on((list: BattleEvent[]) => {
      for (const e of list) {
        if (e.e !== 'hit' || e.from !== me || !e.dmg) continue
        hits.current.push({ t: performance.now(), dmg: e.dmg })
        setLast(e.dmg)
        setBest((b) => Math.max(b, e.dmg))
        setTotal((v) => v + e.dmg)
      }
    })
    const t = setInterval(() => tick((n) => n + 1), 250)
    return () => { off(); clearInterval(t) }
  }, [me])

  const now = performance.now()
  hits.current = hits.current.filter((h) => now - h.t < 5000)
  const recent = hits.current.reduce((s, h) => s + h.dmg, 0)

  return (
    <div className="pointer-events-none absolute right-2 top-[6.2rem] w-36 rounded-2xl text-xs sm:top-14 sm:w-44 sm:text-sm border-2 border-[#12131c] bg-[#141a3a]/85 p-2.5 shadow-[0_3px_0_#12131c]">
      <p className="mb-1 font-display text-base text-[#ffd23f]">🎯 연습장</p>
      <p className="flex justify-between"><span className="text-dim">방금 피해</span><b className="font-num">{last}</b></p>
      <p className="flex justify-between"><span className="text-dim">최고 피해</span><b className="font-num">{best}</b></p>
      <p className="flex justify-between"><span className="text-dim">5초 피해</span><b className="font-num">{recent}</b></p>
      <p className="flex justify-between"><span className="text-dim">전체 피해</span><b className="font-num">{total}</b></p>
      <p className="mt-1 text-[11px] text-white/60">허수아비는 쓰러지지 않아요. 보상과 기록은 없어요.</p>
    </div>
  )
}
