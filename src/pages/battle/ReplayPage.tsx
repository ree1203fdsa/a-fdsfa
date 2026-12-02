import { toast } from '@/stores/toast'
import { Canvas } from '@react-three/fiber'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { BattleEvent, BattleInit, BattleResult, BattleSnapshot } from '@shared/battle'
import { mapForInit } from '@shared/maps'
import { Button, cx, ErrorBox, Loading } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { battleMode } from '@/lib/native'
import { useAuth } from '@/stores/auth'
import { battleEvents, useBattle } from '@/stores/battle'
import { BattleScene } from './BattleScene'
import type { CameraState } from './useBattleInput'

interface ReplayData {
  init: Omit<BattleInit, 'you' | 'spectator'>
  frames: [number, BattleSnapshot][]
  events: [number, BattleEvent[]][]
  result: BattleResult | null
}

const fmt = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** 리플레이: plays a recorded battle back through the normal battle scene. */
export default function ReplayPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const me = useAuth((s) => s.user?.id)
  const quality = useAuth((s) => s.user?.settings.quality ?? 'medium')
  const hl = new URLSearchParams(location.search).get('h')
  const q = useQuery({ queryKey: ['replay', id, hl], queryFn: () => api.get<ReplayData & { highlight?: { title: string; author: string; views: number } }>(hl ? `/highlights/${hl}` : `/replays/${id}`), staleTime: Infinity })
  const [share, setShare] = useState<{ id: number; link: string } | null>(null)
  const [follow, setFollow] = useState<string | null>(null)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [pos, setPos] = useState(0)
  const clock = useRef({ pos: 0, frame: 0, event: 0 })
  const cam = useRef<CameraState>({ yaw: 0, pitch: 0.35 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const ctl = useRef({ playing, speed })
  ctl.current = { playing, speed }

  const data = q.data
  const end = data?.frames.at(-1)?.[0] ?? 0

  // follow me (or the first player) and set up the scene
  useEffect(() => {
    if (!data) return
    const mine = data.init.players.find((p) => p.userId === me) ?? data.init.players[0]
    setFollow((f) => f ?? mine.id)
    cam.current.yaw = mine.team === 'RED' ? 0 : Math.PI
  }, [data, me])

  useEffect(() => {
    if (!data || !follow) return
    useBattle.getState().setInit({ ...data.init, you: follow, spectator: true } as BattleInit)
  }, [data, follow])

  useEffect(() => {
    void battleMode(true)
    return () => { void battleMode(false); useBattle.getState().reset() }
  }, [])

  // playback clock: pushes recorded snapshots/events as if they were arriving live
  useEffect(() => {
    if (!data) return
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = now - last
      last = now
      const c = clock.current
      if (ctl.current.playing) c.pos = Math.min(end, c.pos + dt * ctl.current.speed)
      while (c.frame < data.frames.length && data.frames[c.frame][0] <= c.pos) useBattle.getState().pushSnapshot(data.frames[c.frame++][1])
      while (c.event < data.events.length && data.events[c.event][0] <= c.pos) battleEvents.emit(data.events[c.event++][1])
      if (c.pos >= end && ctl.current.playing) setPlaying(false)
      setPos(c.pos)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [data, end])

  function seek(ms: number) {
    if (!data) return
    const c = clock.current
    c.pos = ms
    c.frame = Math.max(0, data.frames.findIndex((f) => f[0] >= ms))
    if (c.frame < 0) c.frame = data.frames.length
    c.event = Math.max(0, data.events.findIndex((e) => e[0] >= ms))
    if (data.events.findIndex((e) => e[0] >= ms) < 0) c.event = data.events.length
    useBattle.setState({ buffer: [], latest: null })
    if (c.frame > 0) useBattle.getState().pushSnapshot(data.frames[c.frame - 1][1])
  }

  const init = useBattle((s) => s.init)
  const snap = useBattle((s) => s.latest)

  if (q.isLoading) return <div className="bg-arena h-[100dvh]"><Loading text="리플레이를 불러오는 중..." /></div>
  if (q.error || !data) return <div className="bg-arena grid h-[100dvh] place-items-center p-4"><div className="w-full max-w-sm space-y-3"><ErrorBox error={q.error} /><Button className="w-full" onClick={() => nav(-1)}>돌아가기</Button></div></div>

  const map = mapForInit(data.init as BattleInit)
  return (
    <div className="fixed inset-0 bg-black">
      {init && (
        <Canvas shadows={quality !== 'low'} dpr={quality === 'low' ? [0.6, 1] : quality === 'high' ? [1, 2] : [1, 1.4]} camera={{ fov: 62, position: [0, 4, 8] }}>
          <BattleScene init={init} cam={cam} quality={quality} />
        </Canvas>
      )}
      <div
        className="absolute inset-0"
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY } }}
        onPointerMove={(e) => {
          if (!drag.current) return
          cam.current.yaw -= (e.clientX - drag.current.x) * 0.006
          cam.current.pitch = Math.max(0.05, Math.min(1.2, cam.current.pitch + (e.clientY - drag.current.y) * 0.004))
          drag.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={() => { drag.current = null }}
        onPointerLeave={() => { drag.current = null }}
      />

      <div className="safe-pt pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 px-2" style={{ ['--pt' as string]: '0.5rem' }}>
        <span className="rounded-xl bg-[#141a3a]/85 px-3 py-1.5 text-sm font-bold">{q.data?.highlight ? `✂️ ${q.data.highlight.title} · ${q.data.highlight.author} · 👀${q.data.highlight.views}` : '📺 리플레이'} · {map.emoji} {map.name}{data.init.rule === 'paint' ? ' · 🖌️ 땅따먹기' : ''}</span>
        <span className="rounded-xl bg-[#141a3a]/85 px-3 py-1.5 font-display text-xl"><span className="text-[#ff6b7c]">{snap?.score.RED ?? 0}</span> : <span className="text-[#5cb6ff]">{snap?.score.BLUE ?? 0}</span></span>
        <button className="pointer-events-auto rounded-xl border border-white/15 bg-[#141a3a]/85 px-3 py-1.5 text-sm font-bold" onClick={() => nav(-1)}>나가기</button>
      </div>

      <div className="safe-pb absolute inset-x-0 bottom-0 space-y-2 bg-gradient-to-t from-black/80 to-transparent px-3 pt-8" style={{ ['--pb' as string]: '0.75rem' }}>
        <div className="flex flex-wrap justify-center gap-1.5">
          {data.init.players.map((p) => (
            <button key={p.id} onClick={() => setFollow(p.id)} className={cx('rounded-lg border-2 px-2 py-1 text-xs font-bold', follow === p.id ? 'border-[#ffd23f] bg-[#ffd23f]/20' : 'border-white/15 bg-black/40', p.team === 'RED' ? 'text-[#ff9aa6]' : 'text-[#9fd0ff]')}>
              {p.userId === me ? '나' : p.name}
            </button>
          ))}
        </div>
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <button onClick={() => { if (pos >= end) seek(0); setPlaying((v) => !v) }} className="grid size-11 shrink-0 place-items-center rounded-full bg-[#ffd23f] text-xl text-[#141a3a]">{playing ? '⏸' : '▶'}</button>
          <input type="range" min={0} max={end} value={pos} onChange={(e) => seek(Number(e.target.value))} className="min-w-0 flex-1 accent-[#ffd23f]" />
          <span className="w-20 shrink-0 text-right font-num text-xs">{fmt(pos)} / {fmt(end)}</span>
          {!hl && <button onClick={async () => { const title = prompt('하이라이트 제목', '멋진 장면!'); if (!title) return; try { const r = await api.post<{ id: number }>('/highlights', { matchId: Number(id), startMs: Math.max(0, Math.round(pos) - 5000), seconds: 15, title }); const link = `${location.origin}/replay/${id}?h=${r.id}`; setShare({ id: r.id, link }); void navigator.clipboard?.writeText(link).catch(() => {}) } catch (e) { toast.error(errorMessage(e)) } }} className="rounded-lg bg-white/10 px-2 py-1 text-xs font-bold" title="지금 장면 앞뒤 15초">✂️ 하이라이트</button>}
          {[0.5, 1, 2].map((s) => (
            <button key={s} onClick={() => setSpeed(s)} className={cx('rounded-lg px-2 py-1 text-xs font-bold', speed === s ? 'bg-[#ffd23f] text-[#141a3a]' : 'bg-white/10')}>{s}x</button>
          ))}
        </div>
      </div>
      {share && <ShareBox link={share.link} onClose={() => setShare(null)} />}
    </div>
  )
}

/** 하이라이트 공유: copy the link or send it to a friend. */
function ShareBox({ link, onClose }: { link: string; onClose: () => void }) {
  const friends = useQuery({ queryKey: ['friends'], queryFn: () => api.get<{ friends: { id: number; nickname: string }[] }>('/friends') })
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-5" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="panel cut-lg w-full max-w-sm space-y-3 p-5">
        <p className="font-display text-xl">✂️ 하이라이트를 만들었어요!</p>
        <p className="break-all rounded-lg bg-black/30 p-2 font-mono text-xs">{link}</p>
        <Button size="sm" className="w-full" onClick={() => { void navigator.clipboard?.writeText(link); toast.success('링크를 복사했어요') }}>📋 링크 복사</Button>
        <p className="text-xs text-dim">친구에게 보내기</p>
        <div className="max-h-48 space-y-1 overflow-y-auto">{friends.data?.friends.map((f) => <button key={f.id} onClick={async () => { try { await api.post(`/dm/${f.id}`, { text: `✂️ 내 하이라이트 봐 줘! ${link}` }); toast.success(`${f.nickname}에게 보냈어요`) } catch (e) { toast.error(errorMessage(e)) } }} className="block w-full rounded-lg bg-white/5 px-3 py-1.5 text-left text-sm hover:bg-white/10">💬 {f.nickname}</button>)}{!friends.data?.friends.length && <p className="text-xs text-dim">친구가 없어요.</p>}</div>
        <Button size="sm" variant="secondary" className="w-full" onClick={onClose}>닫기</Button>
      </div>
    </div>
  )
}
