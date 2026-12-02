import { MUTATORS } from '@shared/mutators'
import { useEffect, useRef, useState } from 'react'
import { WEAPON_INFO } from '@shared/constants'
import type { BattleInit, BattlePlayerInfo } from '@shared/battle'
import { mapForInit } from '@shared/maps'
import { cx } from '@/components/ui'
import { Tip } from '@/components/Polish'
import { sfx } from '@/lib/sound'

const outline = { WebkitTextStroke: '4px #12131c', paintOrder: 'stroke fill', textShadow: '0 4px 0 #12131c' } as const

function Row({ p, me, side, i }: { p: BattlePlayerInfo; me: boolean; side: 'l' | 'r'; i: number }) {
  return (
    <div
      className={cx('flex items-center gap-2 rounded-xl border-2 border-[#12131c] px-2.5 py-1.5 shadow-[0_3px_0_#12131c]', side === 'l' ? 'animate-slide-l bg-[#e5484d]' : 'animate-slide-r flex-row-reverse bg-[#3b6cf5]')}
      style={{ animationDelay: `${0.1 + i * 0.12}s` }}
    >
      <span className="text-xl">{WEAPON_INFO[p.weapon.type]?.emoji ?? '🖌️'}</span>
      <span className={cx('min-w-0 flex-1', side === 'r' && 'text-right')}>
        <span className="block truncate text-sm font-bold">{me ? '나' : p.name}{p.bot && ' 🤖'}</span>
        <span className="block truncate text-[11px] text-white/80">Lv.{p.level} · {p.weapon.name}</span>
      </span>
    </div>
  )
}

/** Before the fight: team line-up "VS" card, then a 3·2·1 count with beeps. */
export function BattleIntro({ init, countdown }: { init: BattleInit; countdown: number | null }) {
  const red = init.players.filter((p) => p.team === 'RED')
  const blue = init.players.filter((p) => p.team === 'BLUE')
  const map = mapForInit(init)
  const [n, setN] = useState<number | null>(null)
  const startedAt = useRef(0)

  useEffect(() => {
    if (!countdown) return
    startedAt.current = performance.now()
    let last = -1
    const t = setInterval(() => {
      const left = Math.max(1, countdown - Math.floor((performance.now() - startedAt.current) / 1000))
      if (left !== last) {
        last = left
        setN(left)
        sfx.countdown()
      }
    }, 80)
    return () => clearInterval(t)
  }, [countdown])

  return (
    <div className="absolute inset-0 grid place-items-center bg-[#0b0f24]/70 p-3">
      <div className="w-full max-w-xl">
        <p className="animate-fade-up mb-3 text-center">
          <span className="inline-block rounded-xl bg-[#141a3a]/85 px-4 py-1.5 font-bold">{map.emoji} {map.name} · {init.mode === 'AI' ? 'AI 대전' : '친구 대전'}{init.rule === 'paint' ? ' · 🖌️ 색칠 땅따먹기' : ''}{init.practice ? ' · 🎯 연습장' : ''}{init.rule === 'raid' ? ' · 👹 보스 레이드' : ''}{init.story ? ` · 📖 스토리 ${init.story}단계` : ''}{init.mutator ? ` · ${MUTATORS.find((m) => m.id === init.mutator)?.name ?? ''}` : ''}</span>
        </p>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="space-y-1.5">{red.map((p, i) => <Row key={p.id} p={p} me={p.id === init.you && !init.spectator} side="l" i={i} />)}</div>
          <p className="animate-count font-display text-5xl text-[#ffd23f]" style={{ ...outline, animationDelay: '0.35s' }}>VS</p>
          <div className="space-y-1.5">{blue.map((p, i) => <Row key={p.id} p={p} me={p.id === init.you && !init.spectator} side="r" i={i} />)}</div>
        </div>
        <div className="mt-5 grid h-24 place-items-center">
          {n !== null ? (
            <p key={n} className="animate-count font-display text-8xl text-white" style={outline}>{n}</p>
          ) : (
            <p className="font-display text-3xl text-[#ffd23f]" style={outline}>{countdown ? '준비!' : '상대를 기다리는 중...'}</p>
          )}
        </div>
        {init.rule === 'paint' ? <p className="mx-auto max-w-xs text-center text-sm font-bold text-[#ffd23f]">🖌️ 걷고 때리면 바닥이 우리 팀 색으로 칠해져요. 끝날 때 더 넓게 칠한 팀이 이겨요! 쓰러져도 3초 뒤에 다시 나와요.</p> : <Tip />}
      </div>
    </div>
  )
}

/** A big "시작!" splash the moment the fight begins. */
export function GoSplash({ started }: { started: boolean }) {
  const [show, setShow] = useState(false)
  const was = useRef(started)
  useEffect(() => {
    if (started && !was.current) {
      setShow(true)
      sfx.go()
      const t = setTimeout(() => setShow(false), 900)
      was.current = started
      return () => clearTimeout(t)
    }
    was.current = started
  }, [started])
  if (!show) return null
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      <p className="animate-count font-display text-8xl text-[#ffd23f]" style={outline}>시작!</p>
    </div>
  )
}
