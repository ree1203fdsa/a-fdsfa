import { sfx } from '@/lib/sound'
import { battleMode } from '@/lib/native'
import { Canvas } from '@react-three/fiber'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EMOTES, FEVER_DAMAGE, ITEM_KINDS, type BattleEvent, type BattleInit, type BattlePlayerInfo } from '@shared/battle'
import { WEAPON_INFO } from '@shared/constants'
import { mapForInit } from '@shared/maps'
import { BattleIntro, GoSplash } from './BattleIntro'
import { PracticePanel } from './PracticePanel'
import { Button, Confirm, cx, Loading } from '@/components/ui'
import { getSocket } from '@/lib/socket'
import { useAuth } from '@/stores/auth'
import { battleEvents, useBattle } from '@/stores/battle'
import { BattleScene } from './BattleScene'
import { useBattleInput, type ControlState } from './useBattleInput'

const isTouch = () => window.matchMedia('(pointer: coarse)').matches

export default function BattlePage() {
  const nav = useNavigate()
  const init = useBattle((s) => s.init)
  const result = useBattle((s) => s.result)
  const [syncing, setSyncing] = useState(!init)

  // In the Android app the battle is played in landscape, full screen.
  useEffect(() => {
    void battleMode(true)
    return () => void battleMode(false)
  }, [])

  // Recover the battle after a page refresh.
  useEffect(() => {
    if (init) return
    getSocket().emit('battle:sync', (i: BattleInit | null) => {
      if (i) useBattle.getState().setInit(i)
      setSyncing(false)
    })
  }, [init])

  useEffect(() => {
    if (result) nav('/battle/result', { replace: true })
  }, [result, nav])

  if (!init) {
    return syncing ? <div className="bg-arena h-[100dvh]"><Loading text="전투에 연결하는 중..." /></div> : (
      <div className="bg-arena flex h-[100dvh] flex-col items-center justify-center gap-4">
        <p className="font-display text-2xl">진행 중인 전투가 없어요</p>
        <Button onClick={() => nav('/play')}>플레이 화면으로</Button>
      </div>
    )
  }
  return <BattleView init={init} />
}

function BattleView({ init }: { init: BattleInit }) {
  const quality = useAuth((s) => s.user?.settings.quality ?? 'medium')
  const me = init.players.find((p) => p.id === init.you)!
  const wrap = useRef<HTMLDivElement>(null)
  const getCanvas = useCallback(() => wrap.current?.querySelector('canvas') ?? null, [])
  const spectator = Boolean(init.spectator)
  const { cam, ctl } = useBattleInput(!spectator, me.team === 'RED' ? 0 : Math.PI, getCanvas)
  const touch = isTouch()
  const drag = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (!spectator) getSocket().emit('battle:ready')
  }, [spectator])

  return (
    <div ref={wrap} className="fixed inset-0 select-none overflow-hidden bg-black" style={{ touchAction: 'none' }}>
      <Canvas shadows={quality !== 'low'} dpr={quality === 'low' ? [0.6, 1] : quality === 'high' ? [1, 2] : [1, 1.4]} camera={{ fov: 62, position: [0, 4, 8] }}>
        <BattleScene init={init} cam={cam} quality={quality} />
      </Canvas>
      {spectator && (
        <div
          className="absolute inset-0"
          onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY } }}
          onPointerMove={(e) => {
            if (!drag.current) return
            cam.current!.yaw -= (e.clientX - drag.current.x) * 0.006
            cam.current!.pitch = Math.max(-0.35, Math.min(0.9, cam.current!.pitch + (e.clientY - drag.current.y) * 0.006))
            drag.current = { x: e.clientX, y: e.clientY }
          }}
          onPointerUp={() => { drag.current = null }}
        />
      )}
      <Hud init={init} />
      {spectator ? null : touch ? <TouchControls ctl={ctl} cam={cam} /> : <PcHint />}
      <PortraitWarning />
    </div>
  )
}

function Hud({ init }: { init: BattleInit }) {
  const cb = Boolean(useAuth((s) => s.user?.settings.colorblind))
  const mark = (t: string) => (cb ? (t === 'RED' ? '▲ ' : '● ') : '')
  const touchUi = isTouch()
  // narrow (portrait phone): the top row is only as wide as the scoreboard, so cards and buttons move below it
  const narrow = window.innerWidth < 640
  const snap = useBattle((s) => s.latest)
  const countdown = useBattle((s) => s.countdown)
  const [feed, setFeed] = useState<{ id: number; from: BattlePlayerInfo | undefined; to: BattlePlayerInfo | undefined }[]>([])
  const [hurt, setHurt] = useState(0)
  const [hitMark, setHitMark] = useState(0)
  const [banner, setBanner] = useState<{ id: number; text: string; tone: 'good' | 'bad' } | null>(null)
  const [leave, setLeave] = useState(false)
  const [emotes, setEmotes] = useState(false)
  const seq = useRef(0)
  const streak = useRef({ n: 0, at: 0 })
  const nav = useNavigate()
  const spectator = Boolean(init.spectator)
  const meId = spectator ? '' : init.you
  const player = (id: string) => init.players.find((p) => p.id === id)
  const label = (p: BattlePlayerInfo | undefined) => (!p ? '?' : p.id === meId ? '나' : p.name)
  function stopWatching() {
    getSocket().emit('battle:unwatch', init.matchId)
    useBattle.getState().reset()
    nav('/friends')
  }
  function follow(step: number) {
    const alive = init.players
    const i = alive.findIndex((p) => p.id === init.you)
    const next = alive[(i + step + alive.length) % alive.length]
    useBattle.getState().setInit({ ...init, you: next.id })
  }

  useEffect(() => battleEvents.on((events: BattleEvent[]) => {
    for (const e of events) {
      if (e.e === 'kill') {
        const id = ++seq.current
        setFeed((f) => [...f.slice(-3), { id, from: player(e.from), to: player(e.to) }])
        setTimeout(() => setFeed((f) => f.filter((x) => x.id !== id)), 4500)
        if (meId && e.from === meId) {
          const now = Date.now()
          streak.current = now - streak.current.at < 6000 ? { n: streak.current.n + 1, at: now } : { n: 1, at: now }
          const n = streak.current.n
          setBanner({ id, text: n >= 3 ? '🔥 트리플 처치!' : n === 2 ? '⚡ 더블 처치!' : '⚔️ 처치!', tone: 'good' })
          setTimeout(() => setBanner((b) => (b?.id === id ? null : b)), 1600)
        } else if (meId && e.to === meId) {
          setBanner({ id, text: '💥 쓰러졌어요!', tone: 'bad' })
          setTimeout(() => setBanner((b) => (b?.id === id ? null : b)), 1600)
        }
      }
      if (e.e === 'hit' && meId && e.to === meId) setHurt(Date.now())
      if (e.e === 'hit' && meId && e.from === meId) setHitMark(Date.now())
      // 아이템 상자: my pick-ups get a short banner
      if (e.e === 'pickup' && meId && e.who === meId) {
        const id = ++seq.current
        const k = ITEM_KINDS[e.kind]
        sfx.coin()
        setBanner({ id, text: `${k.emoji} ${k.name}!`, tone: 'good' })
        setTimeout(() => setBanner((b) => (b?.id === id ? null : b)), 1100)
      }
      if (e.e === 'fever') {
        const id = ++seq.current
        sfx.go()
        setBanner({ id, text: '🔥 피버 타임!', tone: 'good' })
        setTimeout(() => setBanner((b) => (b?.id === id ? null : b)), 2000)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [init])

  // T opens the emote bar on PC; number keys 1..0 send while it is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (spectator) return
      if (e.code === 'KeyT') setEmotes((v) => !v)
      else if (emotes && /^Digit\d$/.test(e.code)) {
        const n = Number(e.code.slice(5))
        sendEmote(n === 0 ? 9 : n - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function sendEmote(i: number) {
    getSocket().emit('battle:emote', i)
    setEmotes(false)
  }

  const meSnap = snap?.players.find((p) => p.id === init.you)
  const myInfo = init.players.find((p) => p.id === init.you)!
  const left = snap?.remaining ?? init.durationSec
  const mm = Math.floor(left / 60)
  const ss = String(left % 60).padStart(2, '0')
  const info = WEAPON_INFO[myInfo.weapon.type]
  const ranged = info.style !== 'melee'
  const hp = Math.max(0, Math.round(meSnap?.hp ?? 100))
  const sp = Math.round(meSnap?.sp ?? 0)
  const outline = { WebkitTextStroke: '4px #12131c', paintOrder: 'stroke fill', textShadow: '0 4px 0 #12131c' } as const

  return (
    <div className="pointer-events-none absolute inset-x-0 text-white" style={{ top: 'var(--sat)', bottom: 'var(--sab)' }}>
      {Date.now() - hurt < 260 && <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(255,0,40,0.5))]" />}
      {hp <= 25 && meSnap?.alive && <div className="absolute inset-0 animate-pulse bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(255,0,40,0.35))]" />}

      {/* ── top scoreboard ── */}
      <div className="absolute inset-x-0 top-2 flex justify-center">
        <div className="flex items-stretch overflow-hidden rounded-2xl border-2 border-[#12131c] shadow-[0_4px_0_#12131c]">
          <div className="flex min-w-16 items-center justify-center bg-gradient-to-b from-[#ff6b7c] to-[#e0203a] px-3 font-display text-3xl" style={{ ...outline, ...(cb ? { background: '#e69f00' } : {}) }}>{cb && '▲'}{snap?.score.RED ?? 0}{init.rule === 'paint' && <span className="text-lg">%</span>}</div>
          <div className={cx('flex flex-col items-center justify-center bg-[#141a3a] px-4 py-0.5', left <= 30 && 'animate-pulse')}>
            <span className={cx('font-num text-2xl font-bold leading-none', left <= 30 && 'text-[#ffd23f]')}>{mm}:{ss}</span>
            <span className="text-[10px] font-bold text-white/70">{mapForInit(init).emoji} {mapForInit(init).name}</span>
          </div>
          <div className="flex min-w-16 items-center justify-center bg-gradient-to-b from-[#5cb6ff] to-[#1565e0] px-3 font-display text-3xl" style={{ ...outline, ...(cb ? { background: '#0072b2' } : {}) }}>{cb && '●'}{snap?.score.BLUE ?? 0}{init.rule === 'paint' && <span className="text-lg">%</span>}</div>
        </div>
      </div>

      {/* ── 피버 타임 · my power-ups ── */}
      {(snap?.fever || meSnap?.buff) && (
        <div className="absolute inset-x-0 top-[4.4rem] flex justify-center gap-1.5">
          {snap?.fever && <span className="animate-pulse rounded-full border-2 border-[#12131c] bg-gradient-to-r from-[#ff6b3d] to-[#ffd23f] px-3 py-0.5 text-sm font-bold text-[#12131c]">🔥 피버 타임 · 공격력 {FEVER_DAMAGE}배</span>}
          {meSnap?.buff?.includes('p') && <span className="rounded-full bg-[#ff6b3d]/90 px-2.5 py-0.5 text-sm font-bold">💪 힘 UP</span>}
          {meSnap?.buff?.includes('s') && <span className="rounded-full bg-[#ffd23f]/90 px-2.5 py-0.5 text-sm font-bold text-[#12131c]">⚡ 속도 UP</span>}
        </div>
      )}

      {/* ── team cards ── */}
      <div className={cx('absolute left-2', narrow ? 'top-[6.2rem]' : 'top-2', touchUi ? 'space-y-1' : 'space-y-1.5')}>
        {init.players.map((p) => {
          const s = snap?.players.find((x) => x.id === p.id)
          const dead = s && !s.alive
          return (
            <div key={p.id} className={cx('flex items-center gap-2 rounded-xl border-2 bg-[#141a3a]/85 shadow-md', touchUi ? 'w-[7.5rem] px-1.5 py-0.5' : 'w-44 px-2 py-1', p.team === 'RED' ? 'border-[#ff3b4e]/70' : 'border-[#4fb8ff]/70', dead && 'opacity-45 grayscale')}>
              <span className={cx('grid shrink-0 place-items-center rounded-lg', touchUi ? 'size-5 text-[11px]' : 'size-7 text-sm', p.team === 'RED' ? 'bg-[#ff3b4e]' : 'bg-[#2e86ff]')}>
                {dead ? '💀' : WEAPON_INFO[p.weapon.type].emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cx('truncate font-bold', touchUi ? 'text-[10px]' : 'text-xs')}>{mark(p.team)}{p.staff && '🛡️'}{p.id === meId ? '나' : p.name}{spectator && p.id === init.you && ' 👀'}{p.bot && <span className="ml-1 text-[10px] text-white/60">AI</span>}</p>
                <div className="mt-0.5 h-2 overflow-hidden rounded-full bg-black/60">
                  <div className={cx('h-full rounded-full transition-[width]', p.team === 'RED' ? 'bg-gradient-to-r from-[#ff3b4e] to-[#ff8a96]' : 'bg-gradient-to-r from-[#2e86ff] to-[#8fd3ff]')} style={{ width: `${s?.hp ?? 100}%` }} />
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* ── kill feed ── */}
      <div className="absolute right-2 top-14 space-y-1">
        {feed.map((f) => (
          <p key={f.id} className="flex animate-pop-in items-center justify-end gap-1.5 rounded-xl border border-white/10 bg-[#141a3a]/85 px-2.5 py-1 text-sm font-bold shadow">
            <span className={f.from?.team === 'RED' ? 'text-[#ff8a96]' : 'text-[#8fd3ff]'}>{label(f.from)}</span>
            <span>{f.from ? WEAPON_INFO[f.from.weapon.type].emoji : '⚔️'}</span>
            <span className={f.to?.team === 'RED' ? 'text-[#ff8a96]' : 'text-[#8fd3ff]'}>{label(f.to)}</span>
          </p>
        ))}
      </div>

      {/* ── crosshair (turns red on a hit) ── */}
      <div className="absolute left-1/2 top-[45%] -translate-x-1/2 -translate-y-1/2">
        <div className={cx('relative size-7 transition-transform', Date.now() - hitMark < 180 && 'scale-125')}>
          {[0, 90, 180, 270].map((r) => (
            <span key={r} className={cx('absolute left-1/2 top-0 h-2.5 w-[3px] -translate-x-1/2 rounded-full shadow-[0_0_2px_#000]', Date.now() - hitMark < 180 ? 'bg-[#ff3b4e]' : 'bg-white')} style={{ transform: `rotate(${r}deg)`, transformOrigin: '50% 14px' }} />
          ))}
        </div>
      </div>

      {/* ── big banner (kills / knocked out) ── */}
      {banner && (
        <div key={banner.id} className="absolute inset-x-0 top-[22%] flex animate-pop-in justify-center">
          <p className={cx('font-display text-5xl sm:text-6xl', banner.tone === 'good' ? 'text-[#ffd23f]' : 'text-[#ff6b7c]')} style={outline}>{banner.text}</p>
        </div>
      )}

      {/* ── spectator bar ── */}
      {spectator && (
        <div className="pointer-events-auto absolute inset-x-0 bottom-4 flex justify-center">
          <div className="flex items-center gap-2 rounded-2xl border-2 border-[#4fb8ff]/70 bg-[#141a3a]/90 p-1.5 shadow-lg">
            <button onClick={() => follow(-1)} className="grid size-10 place-items-center rounded-xl bg-white/10 text-xl hover:bg-white/20">‹</button>
            <p className="min-w-40 text-center font-display">👀 {myInfo.name} 관전 중</p>
            <button onClick={() => follow(1)} className="grid size-10 place-items-center rounded-xl bg-white/10 text-xl hover:bg-white/20">›</button>
            <button onClick={stopWatching} className="rounded-xl bg-gradient-to-b from-[#ff6b7c] to-[#e0203a] px-3 py-2 font-display">그만 보기</button>
          </div>
        </div>
      )}

      {/* ── bottom: my status ── */}
      {!spectator && touchUi && (
        <div className="absolute left-1/2 top-[3.6rem] w-[min(15rem,34vw)] -translate-x-1/2 space-y-1">
          <div className="relative h-4 overflow-hidden rounded-lg border-2 border-[#12131c] bg-[#2a1a22]">
            <div className={cx('h-full transition-[width]', hp > 50 ? 'bg-gradient-to-b from-[#7dff9a] to-[#2fbf55]' : hp > 25 ? 'bg-gradient-to-b from-[#ffe27a] to-[#f5a400]' : 'bg-gradient-to-b from-[#ff8a96] to-[#e0203a]')} style={{ width: `${hp}%` }} />
            <span className="absolute inset-0 grid place-items-center font-num text-[11px] font-bold leading-none" style={{ textShadow: '0 1px 2px #000' }}>{info.emoji} {hp}{ranged && meSnap && meSnap.mag > 0 ? ` · ${meSnap.reload > 0 ? '재장전' : `🔹${meSnap.ammo}`}` : ''}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full border border-[#12131c] bg-[#1a1440]">
            <div className={cx('h-full', sp >= 100 ? 'animate-pulse bg-[#ffd23f]' : 'bg-gradient-to-r from-[#7b5cff] to-[#c9a6ff]')} style={{ width: `${sp}%` }} />
          </div>
        </div>
      )}
      {!spectator && !touchUi && <div className="absolute bottom-3 left-1/2 w-[min(30rem,64vw)] -translate-x-1/2">
        <div className="flex items-end gap-2">
          <div className="grid size-16 shrink-0 place-items-center rounded-2xl border-2 border-[#12131c] bg-gradient-to-b from-[#ffd23f] to-[#f5a400] text-3xl shadow-[0_4px_0_#12131c]">{info.emoji}</div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between text-xs font-bold" style={{ textShadow: '0 1px 2px #000' }}>
              <span className="truncate">{myInfo.weapon.name}</span>
              {ranged && meSnap && meSnap.mag > 0 && (
                <span className={cx('font-num text-sm', meSnap.reload > 0 && 'text-[#ffd23f]')}>{meSnap.reload > 0 ? `재장전 ${meSnap.reload.toFixed(1)}s` : `🔹 ${meSnap.ammo}/${meSnap.mag}`}</span>
              )}
            </div>
            <div className="relative h-6 overflow-hidden rounded-xl border-2 border-[#12131c] bg-[#2a1a22]">
              <div className={cx('h-full transition-[width]', hp > 50 ? 'bg-gradient-to-b from-[#7dff9a] to-[#2fbf55]' : hp > 25 ? 'bg-gradient-to-b from-[#ffe27a] to-[#f5a400]' : 'bg-gradient-to-b from-[#ff8a96] to-[#e0203a]')} style={{ width: `${hp}%` }} />
              <span className="absolute inset-0 grid place-items-center font-num text-sm font-bold" style={{ textShadow: '0 1px 2px #000' }}>{hp} / 100</span>
            </div>
            <div className="relative h-3 overflow-hidden rounded-full border-2 border-[#12131c] bg-[#1a1440]">
              <div className={cx('h-full transition-[width]', sp >= 100 ? 'animate-pulse bg-gradient-to-r from-[#ffd23f] via-[#fff6c8] to-[#ffd23f]' : 'bg-gradient-to-r from-[#7b5cff] to-[#c9a6ff]')} style={{ width: `${sp}%` }} />
            </div>
          </div>
          <div className={cx('grid size-16 shrink-0 place-items-center rounded-2xl border-2 border-[#12131c] text-center shadow-[0_4px_0_#12131c]', sp >= 100 ? 'animate-pulse bg-gradient-to-b from-[#c9a6ff] to-[#6a2ee0]' : 'bg-[#141a3a]/90')}>
            <span className="text-lg leading-none">✨</span>
            <span className="text-[9px] font-bold leading-tight">{sp >= 100 ? 'Q 준비!' : `${sp}%`}</span>
          </div>
        </div>
        <p className="mt-1 text-center text-[11px] font-bold text-white/85" style={{ textShadow: '0 1px 2px #000' }}>
          {sp >= 100 ? `✨ ${info.specialName} 준비 완료!` : `특수 기술: ${info.specialName}`}
        </p>
      </div>}

      {/* ── emotes ── */}
      {!spectator && <div className={cx('pointer-events-auto absolute flex items-end gap-2', touchUi ? (narrow ? 'right-2 top-12 flex-col-reverse' : 'right-[5.5rem] top-2 flex-col-reverse') : 'bottom-28 right-3 flex-col sm:bottom-6')}>
        {emotes && (
          <div className="grid animate-pop-in grid-cols-5 gap-1.5 rounded-2xl border-2 border-[#4fb8ff]/60 bg-[#141a3a]/90 p-2 shadow-lg">
            {EMOTES.map((em, i) => (
              <button key={em} onClick={() => sendEmote(i)} className="grid size-11 place-items-center rounded-xl bg-white/10 font-display text-xl hover:bg-white/25 active:scale-90" title={`${(i + 1) % 10}`}>{em}</button>
            ))}
          </div>
        )}
        <button onClick={() => setEmotes((v) => !v)} className={cx('grid place-items-center rounded-2xl border-2 border-[#12131c] bg-gradient-to-b from-[#ffd23f] to-[#f5a400] shadow-[0_3px_0_#12131c] active:translate-y-0.5', touchUi ? 'size-9 text-lg' : 'size-12 text-2xl')} aria-label="감정 표현 (T)">😊</button>
      </div>}

      {myInfo.staff && <div className="absolute left-1/2 top-16 -translate-x-1/2 rounded-lg bg-red/80 px-3 py-1 text-xs font-bold">🛡️ 관리자 시험 모드 · 무적 · 특수 기술 무한 · 보상·기록 없음</div>}
      {!spectator && meSnap && !meSnap.alive && !banner && (
        <div className="absolute inset-x-0 top-1/3 text-center">
          <p className="font-display text-4xl" style={outline}>쓰러졌어요!</p>
          <p className="text-sm" style={{ textShadow: '0 1px 2px #000' }}>{init.rule === 'paint' ? '3초 뒤에 다시 나와요!' : '팀원을 관전하는 중이에요'}</p>
        </div>
      )}
      {!snap && <BattleIntro init={init} countdown={countdown} />}
      <GoSplash started={Boolean(snap)} />
      {init.practice && snap && <PracticePanel me={init.you} />}
      <button className="pointer-events-auto absolute right-2 top-2 rounded-xl border border-white/15 bg-[#141a3a]/85 px-3 py-1.5 text-sm font-bold shadow" onClick={() => (spectator ? stopWatching() : setLeave(true))}>나가기</button>
      <Confirm
        open={leave} danger title="전투에서 나갈까요?" confirmText="나가기"
        message={init.practice ? '연습장에서 나가요. 기록은 남지 않아요.' : '지금 나가면 패배로 처리되고 보상을 받을 수 없어요.'}
        onCancel={() => setLeave(false)}
        onConfirm={() => {
          getSocket().emit('battle:leave')
          setLeave(false)
        }}
      />
    </div>
  )
}

function PcHint() {
  const [show, setShow] = useState(true)
  useEffect(() => {
    const t = setTimeout(() => setShow(false), 9000)
    return () => clearTimeout(t)
  }, [])
  if (!show) return null
  return (
    <div className="pointer-events-none absolute bottom-24 left-1/2 w-max max-w-[92vw] -translate-x-1/2 rounded-xl bg-black/55 px-4 py-2 text-center text-xs text-white">
      화면을 클릭하면 마우스로 시점 조작 · WASD 이동 · 클릭 공격(꾹 누르면 강공격) · 우클릭 방어/조준 · Space 점프 · Shift 달리기 · Q 특수 · E 회피 · C 미끄러지기 · T 감정 표현 · Esc 마우스 풀기 · 🎁 빛나는 상자를 밟으면 힘이 생겨요
    </div>
  )
}

function TouchControls({ ctl, cam }: { ctl: React.RefObject<ControlState>; cam: React.RefObject<{ yaw: number; pitch: number }> }) {
  const settings = useAuth((s) => s.user?.settings)
  const scale = settings?.mobileButtonScale ?? 1
  const left = settings?.mobileLayout === 'left'
  const stickBase = useRef<{ id: number; x: number; y: number } | null>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const look = useRef<{ id: number; x: number; y: number } | null>(null)
  const sens = (settings?.sensitivity ?? 1) * 0.006

  const TONES: Record<string, string> = {
    attack: 'from-[#ff6b7c] to-[#e0203a]', special: 'from-[#c9a6ff] to-[#6a2ee0]', jump: 'from-[#5cb6ff] to-[#1565e0]',
    dodge: 'from-[#7dff9a] to-[#2fbf55]', slide: 'from-[#7df3ff] to-[#1fa6c9]', block: 'from-[#ffe27a] to-[#f5a400]',
  }
  const hold = (key: keyof ControlState['touch'], label: string, size = 56) => (
    <button
      className={cx('pointer-events-auto grid place-items-center rounded-full border-[3px] border-[#12131c] bg-gradient-to-b font-display text-sm text-white shadow-[0_4px_0_#12131c] active:translate-y-0.5 active:brightness-110', TONES[key] ?? 'from-white/40 to-white/20')}
      style={{ width: size * scale, height: size * scale, textShadow: '0 2px 0 #12131c' }}
      onPointerDown={(e) => { e.stopPropagation(); ctl.current!.touch[key] = true }}
      onPointerUp={() => { ctl.current!.touch[key] = false }}
      onPointerCancel={() => { ctl.current!.touch[key] = false }}
      onPointerLeave={() => { ctl.current!.touch[key] = false }}
    >
      {label}
    </button>
  )

  return (
    <div className="absolute inset-0">
      {/* camera drag area */}
      <div
        className="absolute inset-0"
        onPointerDown={(e) => { look.current = { id: e.pointerId, x: e.clientX, y: e.clientY } }}
        onPointerMove={(e) => {
          const l = look.current
          if (!l || l.id !== e.pointerId) return
          cam.current!.yaw -= (e.clientX - l.x) * sens
          cam.current!.pitch = Math.max(-0.35, Math.min(0.9, cam.current!.pitch + (e.clientY - l.y) * sens))
          look.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
        }}
        onPointerUp={() => { look.current = null }}
      />
      {/* joystick */}
      <div
        className={cx('absolute bottom-6 grid place-items-center rounded-full border-2 border-white/30 bg-white/10', left ? 'right-6' : 'left-6')}
        style={{ width: 130 * scale, height: 130 * scale }}
        onPointerDown={(e) => {
          e.stopPropagation()
          ;(e.target as Element).setPointerCapture(e.pointerId)
          const r = e.currentTarget.getBoundingClientRect()
          stickBase.current = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2 }
        }}
        onPointerMove={(e) => {
          const b = stickBase.current
          if (!b || b.id !== e.pointerId) return
          const max = 50 * scale
          let dx = e.clientX - b.x, dy = e.clientY - b.y
          const d = Math.hypot(dx, dy)
          if (d > max) { dx = (dx / d) * max; dy = (dy / d) * max }
          setKnob({ x: dx, y: dy })
          ctl.current!.stick = { x: dx / max, y: dy / max }
          ctl.current!.touch.run = d > max * 0.95
        }}
        onPointerUp={() => {
          stickBase.current = null
          setKnob({ x: 0, y: 0 })
          ctl.current!.stick = { x: 0, y: 0 }
          ctl.current!.touch.run = false
        }}
      >
        <span className="rounded-full bg-white/60" style={{ width: 50 * scale, height: 50 * scale, transform: `translate(${knob.x}px, ${knob.y}px)` }} />
      </div>
      {/* buttons */}
      <div className={cx('absolute bottom-6 grid grid-cols-3 items-end gap-2', left ? 'left-6' : 'right-6')}>
        {hold('special', '✨특수')}{hold('jump', '점프')}{hold('dodge', '회피')}{hold('slide', '미끄럼')}
        {hold('block', '방어')}{hold('attack', '⚔️공격', 84)}<span />
      </div>
    </div>
  )
}

function PortraitWarning() {
  const [portrait, setPortrait] = useState(false)
  useEffect(() => {
    let hide: ReturnType<typeof setTimeout> | undefined
    const check = () => {
      const p = isTouch() && window.innerHeight > window.innerWidth
      setPortrait(p)
      clearTimeout(hide)
      if (p) hide = setTimeout(() => setPortrait(false), 3500)
    }
    check()
    window.addEventListener('resize', check)
    return () => { window.removeEventListener('resize', check); clearTimeout(hide) }
  }, [])
  if (!portrait) return null
  return (
    <div className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 rounded-2xl bg-black/70 p-4 text-center text-white">
      <p className="text-4xl">📱↻</p>
      <p className="font-display text-xl">휴대폰을 가로로 돌려 주세요</p>
      <p className="text-sm text-white/80">전투는 가로 화면에서 더 편해요</p>
    </div>
  )
}
