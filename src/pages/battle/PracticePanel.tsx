import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { toast } from '@/stores/toast'
import { useNavigate } from 'react-router-dom'
import type { BattleEvent } from '@shared/battle'
import type { WeaponType } from '@shared/constants'
import { playStyle } from '@shared/playstyle'
import { keyLabel, resolveKeys } from '@/lib/keys'
import { getSocket } from '@/lib/socket'
import { useAuth } from '@/stores/auth'
import { battleEvents, useBattle } from '@/stores/battle'

type Step = 'move' | 'run' | 'jump' | 'attack' | 'strong' | 'block' | 'dodge' | 'slide' | 'special'

/** 연습장: a risk-free place — the checklist walks through every control, and the panel shows how hard you hit. */
export function PracticePanel({ me }: { me: string }) {
  const nav = useNavigate()
  const hits = useRef<{ t: number; dmg: number }[]>([])
  const [last, setLast] = useState(0)
  const [best, setBest] = useState(0)
  const [, tick] = useState(0)
  const chRef = useRef<{ startAt: number } | null>(null)
  const [done, setDone] = useState<Set<Step>>(new Set())
  const [open, setOpen] = useState(true)
  // 10초 도전: 3-2-1, then 10 seconds of hitting; the server keeps the score
  const qc = useQueryClient()
  const board = useQuery({ queryKey: ['practice-board'], queryFn: () => api.get<{ rows: { id: number; nickname: string; best: number; me: boolean }[] }>('/achievements/practice-board') })
  const [ch, setCh] = useState<{ startAt: number } | null>(null)
  const [result, setResult] = useState<{ score: number; best: number; record: boolean } | null>(null)
  const chDmg = useRef(0)
  function startChallenge() {
    setResult(null)
    chDmg.current = 0
    setCh({ startAt: performance.now() + 3000 })
    getSocket().emit('practice:challenge', {}, (r: { ok: boolean; error?: string; score?: number; best?: number; record?: boolean }) => {
      setCh(null)
      if (!r.ok) return toast.error(r.error ?? '도전을 시작하지 못했어요.')
      setResult({ score: r.score ?? 0, best: r.best ?? 0, record: Boolean(r.record) })
      if (r.record) toast.success(`🎉 새 기록! ${r.score}점`)
      void qc.invalidateQueries({ queryKey: ['practice-board'] })
    })
  }
  const touch = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches, [])
  const keys = resolveKeys(useAuth.getState().user?.settings.keys)
  const init = useBattle((s) => s.init)
  const mine = init?.players.find((p) => p.id === me)
  const style = mine?.weapon ? playStyle(mine.weapon.type as WeaponType, mine.weapon.stats) : null

  const steps: [Step, string, string][] = [
    ['move', '이동하기', touch ? '왼쪽 조이스틱' : 'W A S D'],
    ['run', '달리기', touch ? '달리기 버튼' : keyLabel(keys.run)],
    ['jump', '점프', touch ? '점프 버튼' : keyLabel(keys.jump)],
    ['attack', '공격', touch ? '공격 버튼' : '마우스 왼쪽 클릭'],
    ['strong', '강공격', touch ? '공격 버튼 꾹 눌렀다 떼기' : '왼쪽 클릭을 꾹 눌렀다 떼기'],
    ['block', '방어', touch ? '방어 버튼' : '마우스 오른쪽 클릭'],
    ['dodge', '회피', touch ? '회피 버튼' : keyLabel(keys.dodge)],
    ['slide', '미끄러지기', touch ? '미끄럼 버튼' : keyLabel(keys.slide)],
    ['special', '특수 기술', touch ? '✨특수 버튼 (게이지가 저절로 차요)' : `${keyLabel(keys.special)} (게이지가 저절로 차요)`],
  ]

  useEffect(() => {
    const off = battleEvents.on((list: BattleEvent[]) => {
      for (const e of list) {
        if (e.e !== 'hit' || e.from !== me || !e.dmg) continue
        hits.current.push({ t: performance.now(), dmg: e.dmg })
        setLast(e.dmg)
        setBest((b) => Math.max(b, e.dmg))
        if (chRef.current && performance.now() >= chRef.current.startAt) chDmg.current += e.dmg
      }
    })
    const t = setInterval(() => tick((n) => n + 1), 250)
    return () => { off(); clearInterval(t) }
  }, [me])

  // tick off controls as the player's character actually does them
  const snap = useBattle((s) => s.latest)
  useEffect(() => {
    const p = snap?.players.find((x) => x.id === me)
    if (!p) return
    const got: Step[] = []
    if (p.act === 'move' || p.act === 'run') got.push('move')
    if (p.act === 'run') got.push('run')
    if (p.y > 0.4) got.push('jump')
    if (['attack', 'strong', 'block', 'dodge', 'slide', 'special'].includes(p.act)) got.push(p.act as Step)
    if (got.some((g) => !done.has(g))) setDone((d) => new Set([...d, ...got]))
  }, [snap, me, done])

  chRef.current = ch
  const now = performance.now()
  const chLeft = ch ? Math.ceil((ch.startAt - now) / 1000) : 0
  const chTime = ch && chLeft <= 0 ? Math.max(0, 10 - Math.floor((now - ch.startAt) / 1000)) : null
  hits.current = hits.current.filter((h) => now - h.t < 5000)
  const recent = hits.current.reduce((s, h) => s + h.dmg, 0)
  const all = done.size >= steps.length

  function goEasy() {
    getSocket().emit('battle:leave')
    nav('/play?go=easy')
  }

  return (
    <div className="pointer-events-none absolute right-2 top-[6.2rem] w-44 rounded-2xl border-2 border-[#12131c] bg-[#141a3a]/85 p-2.5 text-xs shadow-[0_3px_0_#12131c] sm:top-14 sm:w-56 sm:text-sm">
      <p className="mb-1 flex items-center font-display text-base text-[#ffd23f]">
        🎯 연습장
        <button className="pointer-events-auto ml-auto rounded bg-white/10 px-1.5 text-[11px] text-white" onClick={() => setOpen((v) => !v)}>{open ? '접기' : '펼치기'}</button>
      </p>
      <p className="mb-1 text-[11px] text-[#a8ffbd]">❤️ 체력이 저절로 차고, 쓰러지지 않아요. 허수아비는 공격하지 않아요.</p>
      {open && (
        <>
          <p className="mt-1 font-bold">조작 연습 {done.size}/{steps.length}</p>
          <ul className="mt-0.5 space-y-0.5">
            {steps.map(([k, label, how]) => (
              <li key={k} className={done.has(k) ? 'text-white/45 line-through' : ''}>
                {done.has(k) ? '✅' : '⬜'} {label} <span className="text-[10px] text-dim">· {how}</span>
              </li>
            ))}
          </ul>
          {style && (
            <p className="mt-1.5 rounded-lg bg-black/30 px-2 py-1 text-[11px]"><b className="text-[#ffd23f]">{style.emoji} {style.tag}</b> 추천 연습: {style.goal}</p>
          )}
          {all && (
            <button className="pointer-events-auto mt-1.5 w-full rounded-lg bg-gradient-to-b from-[#ffe25a] to-[#f0a400] py-1.5 font-bold text-[#141a3a]" onClick={goEasy}>
              🎉 연습 끝! 쉬운 AI 대전 하러 가기 ›
            </button>
          )}
        </>
      )}
      <div className="mt-1.5 rounded-lg bg-black/30 p-1.5">
        <p className="font-bold text-[#ffd23f]">⏱️ 10초 도전 <span className="text-[10px] font-normal text-dim">10초 동안 최대한 세게!</span></p>
        {ch ? (
          <p className="text-center font-display text-2xl">{chLeft > 0 ? `${chLeft}...` : <>{chTime}초 · <span className="text-[#ff6b7c]">{chDmg.current}</span></>}</p>
        ) : (
          <button className="pointer-events-auto mt-1 w-full rounded-md bg-[#ff6b7c] py-1 font-bold text-white" onClick={startChallenge}>{result ? '다시 도전' : '도전 시작'}</button>
        )}
        {result && !ch && <p className="mt-1 text-center">{result.record ? '🎉 새 기록 ' : ''}<b className="font-num">{result.score}</b>점 · 최고 {result.best}</p>}
        {!!board.data?.rows.length && (
          <ol className="mt-1 space-y-0.5 text-[11px]">
            {board.data.rows.slice(0, 5).map((r, i) => <li key={r.id} className={r.me ? 'font-bold text-[#ffd23f]' : ''}>{i + 1}. {r.nickname} <span className="float-right font-num">{r.best}</span></li>)}
          </ol>
        )}
      </div>
      <div className="mt-1.5 grid grid-cols-3 gap-1 text-center">
        <span><span className="block text-[10px] text-dim">방금</span><b className="font-num">{last}</b></span>
        <span><span className="block text-[10px] text-dim">최고</span><b className="font-num">{best}</b></span>
        <span><span className="block text-[10px] text-dim">5초</span><b className="font-num">{recent}</b></span>
      </div>
      <p className="mt-1 text-[10px] text-white/60">연습장은 보상과 기록이 없어요.</p>
    </div>
  )
}
