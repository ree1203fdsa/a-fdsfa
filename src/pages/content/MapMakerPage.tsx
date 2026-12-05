import { OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GRID, LIMITS, MAP_THEMES, TILE_KINDS, countTiles, emptyGrid, gridToMap, isSpawnCell, sanitizeGrid, starterGrid, type MapTheme, type TileId } from '@shared/customMap'
import { MAPS } from '@shared/maps'
import { Button, Confirm, cx, Loading, ScreenHeader, Tabs } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import { sfx } from '@/lib/sound'
import { toast } from '@/stores/toast'
import { MapView } from '@/three/battle/MapView'
import { FrameLimiter } from '@/three/FrameLimiter'

interface SavedMap { id: number; name: string; theme: MapTheme; grid: string; isPublic: boolean; plays: number; userId: number; owner?: string; likes?: number; liked?: boolean }
type Tool = TileId | 'erase'

export default function MapMakerPage() {
  const qc = useQueryClient()
  const nav = useNavigate()
  const q = useQuery({ queryKey: ['maps'], queryFn: () => api.get<{ mine: SavedMap[]; public: SavedMap[]; max: number }>('/maps') })
  const [tab, setTab] = useState<'mine' | 'public'>('mine')
  const [editId, setEditId] = useState<number | null>(null)
  const [name, setName] = useState('나의 첫 맵')
  const [theme, setTheme] = useState<MapTheme>('arena')
  const [grid, setGrid] = useState(starterGrid())
  const [isPublic, setIsPublic] = useState(false)
  const [tool, setTool] = useState<Tool>('W')
  const [brush, setBrush] = useState(1)
  const [view3d, setView3d] = useState(false)
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState<SavedMap | null>(null)
  const painting = useRef(false)
  const last = useRef<[number, number] | null>(null)
  const counts = countTiles(grid)
  const preview = useMemo(() => (view3d ? gridToMap('preview', name, grid, theme) : null), [view3d, name, grid, theme])

  /** Paints from the previous cell to this one, so a fast swipe still draws a continuous line. */
  function paint(col: number, row: number) {
    const from = last.current ?? [col, row]
    last.current = [col, row]
    const steps = Math.max(Math.abs(col - from[0]), Math.abs(row - from[1]), 1)
    setGrid((g) => {
      const a = g.split('')
      const off = Math.floor((brush - 1) / 2)
      for (let i = 0; i <= steps; i++) {
        const pc = Math.round(from[0] + ((col - from[0]) * i) / steps), pr = Math.round(from[1] + ((row - from[1]) * i) / steps)
        for (let dr = 0; dr < brush; dr++) for (let dc = 0; dc < brush; dc++) {
          const c = pc - off + dc, r = pr - off + dr
          if (c < 0 || r < 0 || c >= GRID || r >= GRID || isSpawnCell(c, r)) continue
          a[r * GRID + c] = tool === 'erase' ? '.' : tool
        }
      }
      return sanitizeGrid(a.join(''))
    })
  }
  function cellFromEvent(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const col = Math.floor(((e.clientX - r.left) / r.width) * GRID)
    const row = Math.floor(((e.clientY - r.top) / r.height) * GRID)
    return col >= 0 && row >= 0 && col < GRID && row < GRID ? [col, row] as const : null
  }

  function load(m: SavedMap | null) {
    setEditId(m && !m.owner ? m.id : null)
    setName(m ? (m.owner ? `${m.name} 따라하기` : m.name) : '새 맵')
    setTheme(m?.theme ?? 'arena')
    setGrid(m ? sanitizeGrid(m.grid) : emptyGrid())
    setIsPublic(m && !m.owner ? m.isPublic : false)
    setView3d(false)
  }

  async function save() {
    setBusy(true)
    try {
      const payload = { name: name.trim(), theme, grid, isPublic }
      const r = editId ? await api.put<{ map: SavedMap }>(`/maps/${editId}`, payload) : await api.post<{ map: SavedMap }>('/maps', payload)
      setEditId(r.map.id)
      sfx.success()
      toast.success('맵을 저장했어요!')
      await qc.invalidateQueries({ queryKey: ['maps'] })
      return r.map.id
    } catch (e) {
      sfx.error()
      toast.error(errorMessage(e))
      return null
    } finally {
      setBusy(false)
    }
  }

  async function play(mapId: number) {
    getSocket().emit('battle:start-ai', { difficulty: 'normal', mapId: `custom:${mapId}`, teamSize: 2 }, (r: { ok: boolean; error?: string }) => {
      if (!r.ok) toast.error(r.error ?? '전투를 시작하지 못했어요.')
    })
  }

  const toolBtn = (id: Tool, label: string, color: string) => (
    <button key={id} onClick={() => { sfx.click(); setTool(id) }} className={cx('flex flex-col items-center rounded-xl border-2 px-1 py-1.5 text-xs font-bold', tool === id ? 'border-[#ffd23f] bg-[#ffd23f]/20' : 'border-white/10 bg-white/5')}>
      <span className="mb-0.5 size-5 rounded-md border border-black/40" style={{ background: color }} />{label}
    </button>
  )

  return (
    <div className="bg-arena min-h-[100dvh]">
      <ScreenHeader title="맵 제작소" sub="MAP MAKER" />
      <div className="mx-auto flex max-w-6xl flex-col gap-3 p-3 lg:flex-row">
        {/* ── editor ── */}
        <div className="flex flex-1 flex-col gap-3">
          <div className="panel cut-lg flex flex-wrap items-center gap-2 p-3">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} placeholder="맵 이름" className="h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-black/30 px-3 font-display text-lg outline-none focus:border-[#4fb8ff]" />
            <Button variant={view3d ? 'primary' : 'secondary'} onClick={() => setView3d(!view3d)}>{view3d ? '✏️ 그리기' : '🧊 3D 보기'}</Button>
          </div>

          <div className="panel cut-lg relative mx-auto aspect-square w-full max-w-[min(100%,36rem)] overflow-hidden p-0">
            {view3d && preview ? (
              <Canvas frameloop="demand" camera={{ position: [0, 26, 26], fov: 50 }}>
                <FrameLimiter fps={30} />
                <MapView map={preview} quality="medium" />
                <OrbitControls target={[0, 0, 0]} maxPolarAngle={1.35} minDistance={10} maxDistance={60} />
              </Canvas>
            ) : (
              <div
                className="grid h-full w-full touch-none select-none"
                style={{ gridTemplateColumns: `repeat(${GRID}, 1fr)`, background: MAPS[theme].theme.ground }}
                onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); painting.current = true; last.current = null; const c = cellFromEvent(e); if (c) paint(...c) }}
                onPointerMove={(e) => { if (!painting.current) return; const c = cellFromEvent(e); if (c) paint(...c) }}
                onPointerUp={() => { painting.current = false; last.current = null }}
                onPointerCancel={() => { painting.current = false; last.current = null }}
              >
                {grid.split('').map((c, i) => {
                  const col = i % GRID, row = Math.floor(i / GRID)
                  const kind = TILE_KINDS.find((k) => k.id === c)
                  const spawn = isSpawnCell(col, row)
                  return (
                    <div
                      key={i}
                      className="pointer-events-none border-[0.5px] border-black/10 text-center text-[9px] leading-none sm:text-[11px]"
                      style={{ background: kind ? kind.color : spawn ? (row < 4 ? '#1e90ff55' : '#ff304855') : (col + row) % 2 ? 'transparent' : 'rgba(0,0,0,.06)' }}
                    >
                      {kind && (kind.id === 'T' || kind.id === 'R' || kind.id === 'P') ? <span className="relative top-[20%]">{kind.emoji}</span> : null}
                    </div>
                  )
                })}
                <span className="pointer-events-none absolute left-1/2 top-[6%] -translate-x-1/2 rounded bg-[#1e90ff] px-1.5 text-[10px] font-bold">블루 시작</span>
                <span className="pointer-events-none absolute bottom-[6%] left-1/2 -translate-x-1/2 rounded bg-[#ff3048] px-1.5 text-[10px] font-bold">레드 시작</span>
              </div>
            )}
          </div>

          {!view3d && (
            <div className="panel cut-lg space-y-3 p-3">
              <div className="grid grid-cols-7 gap-1.5">
                {TILE_KINDS.map((k) => toolBtn(k.id, `${k.emoji} ${k.name}`, k.color))}
                {toolBtn('erase', '🧽 지우개', 'transparent')}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-bold text-dim">붓 크기</span>
                {[1, 2, 3].map((b) => <button key={b} onClick={() => setBrush(b)} className={cx('rounded-lg border-2 px-3 py-1 font-bold', brush === b ? 'border-accent bg-accent/20' : 'border-white/10')}>{b}칸</button>)}
                <span className="flex-1" />
                <Button size="sm" variant="ghost" onClick={() => setGrid(emptyGrid())}>🗑️ 모두 지우기</Button>
              </div>
              <p className="text-xs text-dim">
                벽·나무·바위 {counts.solid}/{LIMITS.solid} · 용암 {counts.lava}/{LIMITS.lava} · 얼음 {counts.ice}/{LIMITS.ice} · 점프대 {counts.pad}/{LIMITS.pad} · 색칠된 시작 자리에는 그릴 수 없어요.
              </p>
            </div>
          )}

          <div className="panel cut-lg space-y-2 p-3">
            <p className="font-display">🎨 테마 (바닥과 하늘 색)</p>
            <div className="flex flex-wrap gap-1.5">
              {MAP_THEMES.map((t) => (
                <button key={t} onClick={() => setTheme(t)} className={cx('rounded-lg border-2 px-2 py-1 text-sm font-bold', theme === t ? 'border-accent bg-accent/20' : 'border-white/10 bg-white/5')}>{MAPS[t].emoji} {MAPS[t].name}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-5" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
              🌐 공개하기 (다른 플레이어도 이 맵으로 플레이할 수 있어요)
            </label>
            <div className="flex gap-2">
              <Button className="flex-1" size="lg" loading={busy} disabled={!name.trim()} onClick={() => void save()}>💾 저장</Button>
              <Button className="flex-1" size="lg" variant="blue" disabled={busy} onClick={() => void save().then((id) => { if (id) void play(id) })}>⚔️ 저장하고 AI 대전</Button>
            </div>
          </div>
        </div>

        {/* ── map list ── */}
        <aside className="panel cut-lg w-full space-y-2 p-3 lg:w-80">
          <Button className="w-full" variant="violet" onClick={() => load(null)}>➕ 새 맵 만들기</Button>
          <Tabs value={tab} onChange={setTab} items={[{ value: 'mine', label: `내 맵 ${q.data?.mine.length ?? 0}/${q.data?.max ?? 10}` }, { value: 'public', label: '🌐 공개 맵' }]} />
          {q.isLoading ? <Loading /> : (
            <div className="space-y-1.5">
              {(tab === 'mine' ? q.data?.mine : q.data?.public)?.map((m) => (
                <div key={m.id} className={cx('rounded-xl border border-white/10 bg-white/5 p-2', editId === m.id && 'border-[#ffd23f]')}>
                  <p className="truncate font-bold">{MAPS[m.theme]?.emoji} {m.name}</p>
                  <p className="text-xs text-dim">{m.owner ? `만든 사람: ${m.owner} · ` : m.isPublic ? '🌐 공개 · ' : '🔒 나만 · '}{m.plays}번 플레이{m.owner ? ` · 👍 ${m.likes ?? 0}` : ''}</p>
                  <div className="mt-1.5 flex gap-1">
                    <Button size="sm" variant="secondary" className="flex-1" onClick={() => load(m)}>{m.owner ? '따라 그리기' : '고치기'}</Button>
                    <Button size="sm" className="flex-1" onClick={() => play(m.id)}>⚔️ 플레이</Button>
                    {!m.owner && <Button size="sm" variant="ghost" onClick={() => setDel(m)}>🗑️</Button>}
                    {m.owner && <Button size="sm" variant={m.liked ? 'primary' : 'ghost'} title="이 맵 추천하기" onClick={async () => { try { await api.post(`/maps/${m.id}/like`); void qc.invalidateQueries({ queryKey: ['maps'] }) } catch (e) { toast.error(errorMessage(e)) } }}>👍</Button>}
                  </div>
                </div>
              ))}
              {!(tab === 'mine' ? q.data?.mine : q.data?.public)?.length && <p className="py-4 text-center text-sm text-dim">{tab === 'mine' ? '아직 만든 맵이 없어요.' : '아직 공개된 맵이 없어요.'}</p>}
            </div>
          )}
          <Button className="w-full" variant="ghost" onClick={() => nav('/play')}>AI 대전 화면으로</Button>
        </aside>
      </div>
      <Confirm
        open={!!del} danger title="맵을 지울까요?" confirmText="지우기" message={`'${del?.name}' 맵을 지워요. 되돌릴 수 없어요.`}
        onCancel={() => setDel(null)}
        onConfirm={() => {
          const m = del!
          setDel(null)
          void api.del(`/maps/${m.id}`).then(() => { toast.success('맵을 지웠어요.'); if (editId === m.id) load(null); return qc.invalidateQueries({ queryKey: ['maps'] }) }).catch((e) => toast.error(errorMessage(e)))
        }}
      />
    </div>
  )
}
