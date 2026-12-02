import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { AI_DIFFICULTIES } from '@shared/constants'
import { Button, cx, Loading, Tabs } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { toast } from '@/stores/toast'
import { useAdmin } from './AdminLayout'

/* ───────────── 공통 ───────────── */
const useIsSuper = () => useAdmin().data?.admin?.role === 'SUPER_ADMIN'
const TIER = { super: ['👑 ree1203 전용', 'bg-[#ffd23f] text-[#2a1a00]'], approval: ['✋ 승인 필요', 'bg-[#ff8a3d] text-white'], free: ['✅ 바로 가능', 'bg-[#2fbf55] text-white'] } as const
export function TierBadge({ tier }: { tier: keyof typeof TIER }) {
  return <span className={cx('rounded-md px-1.5 py-0.5 text-[11px] font-bold', TIER[tier][1])}>{TIER[tier][0]}</span>
}
function Box({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="panel cut-lg space-y-3 p-4">
      <div className="flex items-center gap-2"><h3 className="flex-1 font-display text-lg">{title}</h3>{right}</div>
      {children}
    </section>
  )
}
const input = 'h-9 rounded-lg border border-white/15 bg-black/30 px-2 text-sm outline-none focus:border-accent'
const when = (d: string | null | undefined) => (d ? new Date(d).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-')
/** Runs an admin action and shows the right message (a "waiting for approval" answer is not an error). */
async function act(fn: () => Promise<unknown>, ok: string, after?: () => void) {
  try {
    const r = (await fn()) as { pending?: boolean } | undefined
    if (!r?.pending) toast.success(ok)
    after?.()
  } catch (e) {
    const m = errorMessage(e)
    if (m) toast.error(m)
  }
}
function useAdminQuery<T>(key: string, path: string, refetchInterval?: number) {
  return useQuery({ queryKey: ['admin', key], queryFn: () => api.get<T>(path), refetchInterval })
}

/** A tiny line chart (SVG). */
function Line({ data, keys, height = 120 }: { data: Record<string, number | string>[]; keys: { key: string; color: string; label: string }[]; height?: number }) {
  const w = 600
  const max = Math.max(1, ...data.flatMap((d) => keys.map((k) => Number(d[k.key]) || 0)))
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${height}`} className="h-32 w-full">
        {keys.map((k) => (
          <polyline key={k.key} fill="none" stroke={k.color} strokeWidth={2.5} strokeLinejoin="round"
            points={data.map((d, i) => `${(i / Math.max(1, data.length - 1)) * w},${height - 4 - ((Number(d[k.key]) || 0) / max) * (height - 10)}`).join(' ')} />
        ))}
      </svg>
      <div className="flex flex-wrap gap-3 text-xs">{keys.map((k) => <span key={k.key}><span className="mr-1 inline-block size-2.5 rounded-full" style={{ background: k.color }} />{k.label}</span>)} <span className="text-dim">최고 {max.toLocaleString()}</span></div>
    </div>
  )
}
function Bars({ rows }: { rows: { label: string; value: number; sub?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 text-sm">
          <span className="w-28 shrink-0 truncate">{r.label}</span>
          <div className="h-4 flex-1 overflow-hidden rounded bg-white/10"><div className="h-full rounded bg-accent" style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <span className="w-24 shrink-0 text-right font-num text-xs">{r.value.toLocaleString()}{r.sub ? ` · ${r.sub}` : ''}</span>
        </div>
      ))}
    </div>
  )
}

/* ───────────── ✋ 승인함 · 등급표 ───────────── */
interface Approval { id: number; actionName: string; requester: string; decider: string; summary: string; status: string; createdAt: string; decidedAt: string | null; result: string }
interface TierRow { key: string; name: string; group: string; tier: 'super' | 'approval' | 'free'; defaultTier: string; locked: boolean }
export function AdminApprovals() {
  const isSuper = useIsSuper()
  const qc = useQueryClient()
  const [status, setStatus] = useState<'PENDING' | 'ALL'>('PENDING')
  const list = useQuery({ queryKey: ['admin', 'approvals', status], queryFn: () => api.get<{ pending: number; rows: Approval[] }>(`/admin/approvals?status=${status}`), refetchInterval: 15_000 })
  const tiers = useAdminQuery<{ actions: TierRow[] }>('tiers', '/admin/tiers')
  const [edit, setEdit] = useState<Record<string, string>>({})
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['admin', 'approvals'] }); void qc.invalidateQueries({ queryKey: ['admin', 'tiers'] }) }
  const groups = [...new Set(tiers.data?.actions.map((a) => a.group) ?? [])]
  return (
    <div className="space-y-4">
      <Box title={`✋ 승인 요청함 (${list.data?.pending ?? 0}건 대기)`} right={<Tabs value={status} onChange={setStatus} items={[{ value: 'PENDING', label: '대기 중' }, { value: 'ALL', label: '전체' }]} />}>
        {!isSuper && <p className="text-sm text-dim">승인은 최고 관리자(ree1203)만 할 수 있어요. 내가 보낸 요청의 결과는 알림으로 와요.</p>}
        {list.isLoading ? <Loading /> : !list.data?.rows.length ? <p className="text-sm text-dim">요청이 없어요.</p> : list.data.rows.map((r) => (
          <div key={r.id} className="rounded-xl border border-white/10 bg-white/5 p-3 text-sm">
            <p className="font-bold">#{r.id} {r.actionName} <span className="font-normal text-dim">· {r.requester} · {when(r.createdAt)}</span></p>
            <p className="break-all text-xs text-dim">{r.summary}</p>
            {r.status === 'PENDING' ? isSuper && (
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => act(() => api.post(`/admin/approvals/${r.id}/approve`), '승인해서 실행했어요', refresh)}>✅ 승인</Button>
                <Button size="sm" variant="secondary" onClick={() => { const reason = prompt('거절 사유 (선택)') ?? ''; void act(() => api.post(`/admin/approvals/${r.id}/reject`, { reason }), '거절했어요', refresh) }}>❌ 거절</Button>
              </div>
            ) : <p className="mt-1 text-xs"><b>{({ APPROVED: '✅ 승인·실행됨', REJECTED: '❌ 거절됨', FAILED: '⚠️ 실행 실패', APPROVING: '처리 중' } as Record<string, string>)[r.status] ?? r.status}</b> · {r.decider} · {when(r.decidedAt)} {r.status !== 'APPROVED' && r.result && <span className="text-dim">({r.result.slice(0, 80)})</span>}</p>}
          </div>
        ))}
      </Box>
      <Box title="📋 관리자 일 등급표" right={isSuper && Object.keys(edit).length > 0 && <Button size="sm" onClick={() => act(() => api.put('/admin/tiers', { tiers: { ...Object.fromEntries((tiers.data?.actions ?? []).map((a) => [a.key, a.tier])), ...edit } }), '등급표를 저장했어요', () => { setEdit({}); refresh() })}>💾 저장</Button>}>
        <p className="text-sm text-dim">👑 ree1203 전용: 최고 관리자만 · ✋ 승인 필요: 운영자가 하면 승인 요청이 되고 ree1203이 승인해야 실행 · ✅ 바로 가능: 권한 있는 운영자가 바로 실행{isSuper ? ' — 등급을 바꾸고 저장할 수 있어요.' : ''}</p>
        {groups.map((g) => (
          <div key={g}>
            <p className="mb-1 text-xs font-bold text-dim">{g}</p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {tiers.data!.actions.filter((a) => a.group === g).map((a) => {
                const t = (edit[a.key] ?? a.tier) as TierRow['tier']
                return (
                  <div key={a.key} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1.5 text-sm">
                    <span className="flex-1">{a.name}</span>
                    {isSuper && !a.locked ? (
                      <select value={t} onChange={(e) => setEdit({ ...edit, [a.key]: e.target.value })} className="rounded bg-black/40 px-1 py-0.5 text-xs">
                        <option value="super">👑 ree1203 전용</option><option value="approval">✋ 승인 필요</option><option value="free">✅ 바로 가능</option>
                      </select>
                    ) : <TierBadge tier={t} />}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </Box>
    </div>
  )
}

/* ───────────── 📈 통계 ───────────── */
interface Stats { days: number; totals: { users: number; weapons: number; matches: number }; series: { date: string; signups: number; active: number; matches: number; coinsIn: number; coinsOut: number }[]; weapons: { type: string; name: string; emoji: string; uses: number; wins: number }[]; maps: { mapId: string; plays: number }[]; sources: { group: string; in: number; out: number }[] }
export function AdminStats() {
  const [days, setDays] = useState(30)
  const q = useQuery({ queryKey: ['admin', 'stats', days], queryFn: () => api.get<Stats>(`/admin/stats?days=${days}`) })
  if (!q.data) return <Loading />
  const d = q.data
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={String(days)} onChange={(v) => setDays(Number(v))} items={[{ value: '7', label: '7일' }, { value: '30', label: '30일' }, { value: '90', label: '90일' }]} />
        <span className="text-sm text-dim">전체 회원 {d.totals.users} · 무기 {d.totals.weapons} · 전투 {d.totals.matches}</span>
      </div>
      <Box title="👥 접속자 · 신규 가입 · 전투 수"><Line data={d.series} keys={[{ key: 'active', color: '#4da3ff', label: '접속(활동)한 사람' }, { key: 'signups', color: '#3ddc84', label: '신규 가입' }, { key: 'matches', color: '#ffd23f', label: '전투 수' }]} /></Box>
      <Box title="🪙 코인 흐름"><Line data={d.series} keys={[{ key: 'coinsIn', color: '#3ddc84', label: '생긴 코인' }, { key: 'coinsOut', color: '#ff6b7c', label: '쓴 코인' }]} />
        <Bars rows={d.sources.map((s) => ({ label: s.group, value: s.in + s.out, sub: `+${s.in.toLocaleString()} / -${s.out.toLocaleString()}` }))} />
      </Box>
      <div className="grid gap-4 lg:grid-cols-2">
        <Box title="⚔️ 인기 무기"><Bars rows={d.weapons.map((w) => ({ label: `${w.emoji} ${w.name}`, value: w.uses, sub: `승률 ${w.uses ? Math.round((w.wins / w.uses) * 100) : 0}%` }))} /></Box>
        <Box title="🗺️ 인기 맵"><Bars rows={d.maps.slice(0, 12).map((m) => ({ label: m.mapId, value: m.plays }))} /></Box>
      </div>
    </div>
  )
}

/* ───────────── 🔴 실시간 운영실 ───────────── */
interface LiveData { online: { id: number; nickname?: string; level?: number; role?: string; status: string; muted: string | null }[]; rooms: { code: string; status: string; mapId: string; members: string[]; isPublic: boolean; party: boolean }[]; battles: { matchId: number; mode: string; rule: string; mapName: string; remaining: number; score: { RED: number; BLUE: number }; practice: boolean; players: { id: string; name: string; team: string; bot: boolean; hp: number; alive: boolean; kills: number }[] }[] }
function MiniMap({ id }: { id: number }) {
  const q = useQuery({ queryKey: ['admin', 'battle', id], queryFn: () => api.get<{ half: number; obstacles: { kind: string; x: number; z: number; w?: number; d?: number; r?: number }[]; players: { id: string; name: string; team: string; boss: boolean }[]; snap: { players: { id: string; x: number; z: number; alive: boolean }[] } }>(`/admin/live/battles/${id}`), refetchInterval: 700 })
  if (!q.data) return <p className="text-xs text-dim">불러오는 중...</p>
  const { half, obstacles, players, snap } = q.data
  const s = 200 / (half * 2)
  const P = (v: number) => (v + half) * s
  return (
    <svg viewBox="0 0 200 200" className="h-48 w-48 rounded-lg bg-[#1d2a4a]">
      {obstacles.map((o, i) => o.kind === 'box' ? <rect key={i} x={P(o.x - (o.w ?? 1) / 2)} y={P(o.z - (o.d ?? 1) / 2)} width={(o.w ?? 1) * s} height={(o.d ?? 1) * s} fill="#55607f" /> : <circle key={i} cx={P(o.x)} cy={P(o.z)} r={(o.r ?? 0.5) * s} fill="#55607f" />)}
      {snap.players.map((p) => { const info = players.find((x) => x.id === p.id); return <g key={p.id} opacity={p.alive ? 1 : 0.3}><circle cx={P(p.x)} cy={P(p.z)} r={info?.boss ? 7 : 4} fill={info?.team === 'RED' ? '#ff4d6d' : '#4da3ff'} stroke="#fff" strokeWidth={1} /><text x={P(p.x) + 6} y={P(p.z) + 3} fontSize={8} fill="#fff">{info?.name}</text></g> })}
    </svg>
  )
}
export function AdminLive() {
  const qc = useQueryClient()
  const q = useAdminQuery<LiveData>('live', '/admin/live', 3000)
  const [watch, setWatch] = useState<number | null>(null)
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin', 'live'] })
  if (!q.data) return <Loading />
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Box title={`🟢 지금 접속한 사람 (${q.data.online.length})`}>
        <div className="max-h-96 space-y-1 overflow-y-auto">
          {q.data.online.map((u) => (
            <div key={u.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1 text-sm">
              <span className="flex-1 truncate">{u.nickname} <span className="text-xs text-dim">Lv.{u.level} · {({ online: '접속', playing: '전투 중', lobby: '대기실', away: '자리 비움' } as Record<string, string>)[u.status] ?? u.status}{u.muted ? ' · 🔇' : ''}</span></span>
              <Button size="sm" variant="secondary" onClick={() => { const m = Number(prompt('채팅 금지 몇 분? (0 = 풀기)', '30')); if (!Number.isNaN(m)) void act(() => api.post(`/admin/live/mute/${u.id}`, { minutes: m }), '처리했어요', refresh) }}>🔇</Button>
              <Button size="sm" variant="secondary" onClick={() => confirm(`${u.nickname}님을 내보낼까요?`) && act(() => api.post(`/admin/live/kick/${u.id}`), '내보냈어요', refresh)}>🚪</Button>
            </div>
          ))}
        </div>
      </Box>
      <Box title={`🏠 열린 방 (${q.data.rooms.length})`}>
        {q.data.rooms.map((r) => (
          <div key={r.code} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1 text-sm">
            <span className="flex-1">{r.code} · {r.status === 'PLAYING' ? '전투 중' : '대기'} · {r.members.join(', ')}</span>
            <Button size="sm" variant="secondary" onClick={() => confirm(`방 ${r.code}을 해산할까요?`) && act(() => api.post(`/admin/live/rooms/${r.code}/close`), '방을 닫았어요', refresh)}>해산</Button>
          </div>
        ))}
        {!q.data.rooms.length && <p className="text-sm text-dim">열린 방이 없어요.</p>}
      </Box>
      <Box title={`⚔️ 진행 중인 전투 (${q.data.battles.length})`}>
        {q.data.battles.map((b) => (
          <div key={b.matchId} className="rounded-xl bg-white/5 p-2 text-sm">
            <div className="flex items-center gap-2">
              <span className="flex-1 font-bold">#{b.matchId} {b.mapName} · {b.mode === 'AI' ? 'AI' : '친구'}{b.rule !== 'team' ? ` · ${b.rule}` : ''}{b.practice ? ' · 연습' : ''} · 🔴{b.score.RED} : 🔵{b.score.BLUE} · {Math.floor(b.remaining / 60)}:{String(b.remaining % 60).padStart(2, '0')}</span>
              <Button size="sm" variant="secondary" onClick={() => setWatch(watch === b.matchId ? null : b.matchId)}>👀 관전</Button>
              <Button size="sm" variant="secondary" onClick={() => confirm('이 전투를 강제로 끝낼까요?') && act(() => api.post(`/admin/battles/${b.matchId}/end`), '전투를 끝냈어요', refresh)}>⏹</Button>
            </div>
            <p className="text-xs text-dim">{b.players.map((p) => `${p.team === 'RED' ? '🔴' : '🔵'}${p.name}${p.bot ? '(AI)' : ''} ${p.alive ? `${p.hp}%` : '💀'}`).join(' · ')}</p>
            {watch === b.matchId && <div className="mt-2"><MiniMap id={b.matchId} /></div>}
          </div>
        ))}
        {!q.data.battles.length && <p className="text-sm text-dim">진행 중인 전투가 없어요.</p>}
      </Box>
    </div>
  )
}

/* ───────────── ⚖️ 밸런스 · AI · 시즌 · 오늘의 주제 ───────────── */
interface BalanceData { weapons: { type: string; name: string; emoji: string; uses: number; useRate: number; winRate: number | null; avgDamage: number | null; mult: { damage: number; speed: number; defense: number } }[]; ai: ({ difficulty: string } & Record<string, number | string>)[] }
export function AdminBalance() {
  const qc = useQueryClient()
  const q = useAdminQuery<BalanceData>('balance', '/admin/balance')
  const season = useAdminQuery<{ season: { name: string }; rewards: { tier: number; label: string; coins: number; xp: number; gems: number }[]; top: { userId: number; nickname: string; stars: number }[] }>('season-admin', '/admin/season-admin')
  const themes = useAdminQuery<{ days: { date: string; auto: { word: string; emoji: string }; override: { word: string; emoji: string; hint: string } | null }[] }>('themes', '/admin/themes')
  const [bal, setBal] = useState<Record<string, { damage: number; speed: number; defense: number }>>({})
  const [ai, setAi] = useState<Record<string, Record<string, number>>>({})
  const [rw, setRw] = useState<Record<string, { coins?: number; xp?: number; gems?: number }>>({})
  useEffect(() => { if (q.data) { setBal(Object.fromEntries(q.data.weapons.map((w) => [w.type, w.mult]))); setAi(Object.fromEntries(q.data.ai.map(({ difficulty, ...rest }) => [difficulty, rest as Record<string, number>]))) } }, [q.data])
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['admin'] }) }
  if (!q.data) return <Loading />
  const num = (v: number, set: (n: number) => void, step = 0.05, min = 0.5, max = 1.5) => <input type="number" step={step} min={min} max={max} value={v} onChange={(e) => set(Number(e.target.value))} className={cx(input, 'w-16')} />
  return (
    <div className="space-y-4">
      <Box title="⚖️ 무기 밸런스 (최근 30일)" right={<Button size="sm" onClick={() => act(() => api.put('/admin/balance', { balance: bal }), '저장했어요', refresh)}>💾 저장</Button>}>
        <p className="text-xs text-dim">배율 1 = 기본. 0.5~1.5 사이로 조절해요. 저장하면 다음 전투부터 반영돼요.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-dim"><th>무기</th><th>사용률</th><th>승률</th><th>평균 피해</th><th>공격</th><th>속도</th><th>방어</th></tr></thead>
            <tbody>{q.data.weapons.map((w) => {
              const m = bal[w.type] ?? w.mult
              const set = (k: 'damage' | 'speed' | 'defense') => (n: number) => setBal({ ...bal, [w.type]: { ...m, [k]: n } })
              return <tr key={w.type} className={cx(w.winRate !== null && w.winRate >= 65 && 'text-[#ff9aa6]', w.winRate !== null && w.winRate <= 35 && 'text-[#9fd0ff]')}><td>{w.emoji} {w.name}</td><td>{w.useRate}%</td><td>{w.winRate ?? '-'}%</td><td>{w.avgDamage ?? '-'}</td><td>{num(m.damage, set('damage'))}</td><td>{num(m.speed, set('speed'))}</td><td>{num(m.defense, set('defense'))}</td></tr>
            })}</tbody>
          </table>
        </div>
      </Box>
      <Box title="🤖 AI 난이도 조절" right={<Button size="sm" onClick={() => act(() => api.put('/admin/ai', { ai }), '저장했어요', refresh)}>💾 저장</Button>}>
        <p className="text-xs text-dim">비워 두면 기본값. 반응 시간(초, 작을수록 빠름) · 조준 오차 · 공격 빈도 · 막기 · 회피 (0~1)</p>
        {AI_DIFFICULTIES.map((d) => (
          <div key={d} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-14 font-bold">{d}</span>
            {(['reaction', 'aimError', 'attackRate', 'block', 'dodge'] as const).map((k) => (
              <label key={k} className="flex items-center gap-1 text-xs">{({ reaction: '반응', aimError: '조준오차', attackRate: '공격', block: '막기', dodge: '회피' })[k]}
                <input type="number" step={0.05} min={0} max={2} value={ai[d]?.[k] ?? ''} placeholder="기본" onChange={(e) => setAi({ ...ai, [d]: { ...ai[d], ...(e.target.value === '' ? {} : { [k]: Number(e.target.value) }) } })} className={cx(input, 'w-16')} />
              </label>
            ))}
          </div>
        ))}
      </Box>
      <Box title={`🌈 시즌 패스 관리 (${season.data?.season.name ?? ''})`} right={<Button size="sm" onClick={() => act(() => api.put('/admin/season-admin/rewards', { rewards: rw }), '저장했어요', refresh)}>💾 보상 저장</Button>}>
        <div className="grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2">
          {season.data?.rewards.map((r) => (
            <div key={r.tier} className="flex items-center gap-1.5 text-xs">
              <span className="w-24 truncate">{r.tier}단계 {r.label}</span>
              {(['coins', 'xp', 'gems'] as const).map((k) => <input key={k} type="number" min={0} value={rw[r.tier]?.[k] ?? r[k]} onChange={(e) => setRw({ ...rw, [r.tier]: { ...rw[r.tier], [k]: Number(e.target.value) } })} className={cx(input, 'h-7 w-16')} title={k} />)}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>⭐ 별 주기/빼기:</span>
          <Button size="sm" variant="secondary" onClick={() => { const userId = Number(prompt('회원 번호')); const stars = Number(prompt('별 개수 (빼려면 -5 처럼)')); const reason = prompt('사유') ?? ''; if (userId && stars) void act(() => api.post('/admin/season-admin/stars', { userId, stars, reason }), '처리했어요', refresh) }}>회원 번호로 하기</Button>
          <span className="text-xs text-dim">상위: {season.data?.top.slice(0, 5).map((t) => `${t.nickname} ⭐${t.stars}`).join(' · ')}</span>
        </div>
      </Box>
      <Box title="🎨 오늘의 주제 직접 정하기">
        <div className="grid gap-1.5 sm:grid-cols-2">
          {themes.data?.days.map((d) => (
            <div key={d.date} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1 text-sm">
              <span className="w-20 text-xs text-dim">{d.date.slice(5)}</span>
              <span className="flex-1 truncate">{d.override ? <b>{d.override.emoji} {d.override.word}</b> : <span className="text-dim">{d.auto.emoji} {d.auto.word} (자동)</span>}</span>
              <Button size="sm" variant="secondary" onClick={() => { const word = prompt('주제 (비우면 자동으로)', d.override?.word ?? '') ?? null; if (word === null) return; const emoji = word ? prompt('그림 글자', d.override?.emoji ?? '🎨') ?? '🎨' : '🎨'; const hint = word ? prompt('힌트', d.override?.hint ?? '') ?? '' : ''; void act(() => api.put(`/admin/themes/${d.date}`, { word, emoji, hint }), '저장했어요', refresh) }}>바꾸기</Button>
            </div>
          ))}
        </div>
      </Box>
    </div>
  )
}

/* ───────────── 👤 회원 카드 · 🔍 의심 계정 ───────────── */
export function AdminMembers() {
  const qc = useQueryClient()
  const [id, setId] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const search = useQuery({ queryKey: ['admin', 'm-search', q], queryFn: () => api.get<{ users?: { id: number; nickname: string; username: string; level: number }[] } | { id: number; nickname: string; username: string; level: number }[]>(`/admin/users?q=${encodeURIComponent(q)}`), enabled: q.length >= 1 })
  const sus = useAdminQuery<{ users: { id: number; nickname: string; level: number; status: string }[]; sameIp: { ip: string; userIds: number[] }[]; coinSpike: { userId: number; coins24h: number }[]; highWin: { userId: number; winRate: number; games: number }[]; locked: { userId: number; failedLogins: number }[]; manyReports: { userId: number; reports: number }[] }>('suspicious', '/admin/suspicious')
  const card = useQuery({ queryKey: ['admin', 'member', id], queryFn: () => api.get<MemberCard>(`/admin/member/${id}`), enabled: id !== null })
  const name = (uid: number) => sus.data?.users.find((u) => u.id === uid)?.nickname ?? `#${uid}`
  const found = Array.isArray(search.data) ? search.data : search.data?.users ?? []
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin', 'member', id] })
  const U = ({ uid, sub }: { uid: number; sub: string }) => <button onClick={() => setId(uid)} className="mr-1.5 mt-1 rounded-lg bg-white/10 px-2 py-1 text-xs hover:bg-white/20">{name(uid)} <span className="text-dim">{sub}</span></button>
  return (
    <div className="grid gap-4 xl:grid-cols-[22rem_1fr]">
      <div className="space-y-4">
        <Box title="👤 회원 찾기">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="닉네임이나 아이디" className={cx(input, 'w-full')} />
          {found.slice(0, 10).map((u) => <button key={u.id} onClick={() => setId(u.id)} className="block w-full rounded-lg px-2 py-1 text-left text-sm hover:bg-white/10">{u.nickname} <span className="text-xs text-dim">@{u.username} Lv.{u.level}</span></button>)}
        </Box>
        <Box title="🔍 의심 계정">
          {!sus.data ? <Loading /> : <div className="space-y-2 text-sm">
            <div><b>한 곳(IP)에서 여러 계정</b>{sus.data.sameIp.map((s) => <div key={s.ip}><span className="text-xs text-dim">{s.ip}</span>{s.userIds.map((u) => <U key={u} uid={u} sub="" />)}</div>)}{!sus.data.sameIp.length && <p className="text-xs text-dim">없음</p>}</div>
            <div><b>하루에 코인 5,000 이상</b><div>{sus.data.coinSpike.map((c) => <U key={c.userId} uid={c.userId} sub={`+${c.coins24h}`} />)}</div>{!sus.data.coinSpike.length && <p className="text-xs text-dim">없음</p>}</div>
            <div><b>승률 90% 이상 (10판+)</b><div>{sus.data.highWin.map((c) => <U key={c.userId} uid={c.userId} sub={`${c.winRate}%`} />)}</div>{!sus.data.highWin.length && <p className="text-xs text-dim">없음</p>}</div>
            <div><b>로그인 실패 많음</b><div>{sus.data.locked.map((c) => <U key={c.userId} uid={c.userId} sub={`${c.failedLogins}회`} />)}</div>{!sus.data.locked.length && <p className="text-xs text-dim">없음</p>}</div>
            <div><b>신고 3건 이상</b><div>{sus.data.manyReports.map((c) => <U key={c.userId} uid={c.userId} sub={`${c.reports}건`} />)}</div>{!sus.data.manyReports.length && <p className="text-xs text-dim">없음</p>}</div>
          </div>}
        </Box>
      </div>
      {id === null ? <p className="text-dim">왼쪽에서 회원을 고르면 상세 카드가 나와요.</p> : !card.data ? <Loading /> : <MemberView c={card.data} refresh={refresh} />}
    </div>
  )
}
interface MemberCard {
  user: { id: number; username: string; nickname: string; email: string | null; emailVerified: boolean; level: number; coins: number; gems: number; role: string; status: string; suspendedUntil: string | null; statusReason: string | null; totalGames: number; wins: number; losses: number; failedLogins: number; createdAt: string; lastLoginAt: string | null; hasRecovery: boolean }
  tags: string[]; notes: { id: number; text: string; admin: string; createdAt: string }[]; logins: { at: string; ip: string | null; success: boolean; reason: string | null }[]
  coins: { id: number; amount: number; balanceAfter: number; reason: string; createdAt: string }[]; weapons: { id: number; name: string; type: string; level: number; hidden: boolean }[]
  matches: { matchId: number; result: string | null; kills: number; damage: number; at: string }[]; reportsOn: { id: number; reason: string; status: string; createdAt: string }[]; reportsBy: number; stars: number
  resets: { id: number; status: string; createdAt: string }[]; muted: string | null
}
function MemberView({ c, refresh }: { c: MemberCard; refresh: () => void }) {
  const u = c.user
  const [note, setNote] = useState('')
  return (
    <div className="space-y-4">
      <Box title={`${u.nickname} (#${u.id})`} right={<span className="text-xs text-dim">@{u.username} · {u.role} · {u.status}</span>}>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <span>Lv.{u.level}</span><span>🪙 {u.coins.toLocaleString()}</span><span>💎 {u.gems}</span><span>⭐ {c.stars}</span>
          <span>전투 {u.totalGames} (승 {u.wins})</span><span>가입 {when(u.createdAt)}</span><span>최근 {when(u.lastLoginAt)}</span><span>신고한 수 {c.reportsBy}</span>
          <span className="col-span-2">이메일 {u.email ?? '없음'} {u.emailVerified ? '✅' : ''}</span><span>복구 코드 {u.hasRecovery ? '있음' : '없음'}</span><span>로그인 실패 {u.failedLogins}</span>
        </div>
        {u.statusReason && <p className="text-xs text-[#ff9aa6]">정지 사유: {u.statusReason} {u.suspendedUntil && `(~${when(u.suspendedUntil)})`}</p>}
        <div className="flex flex-wrap items-center gap-1.5">
          {c.tags.map((t) => <button key={t} onClick={() => act(() => api.post(`/admin/member/${u.id}/tags`, { tag: t, on: false }), '태그를 뗐어요', refresh)} className="rounded-full bg-accent/25 px-2 py-0.5 text-xs">🏷️ {t} ✕</button>)}
          <Button size="sm" variant="secondary" onClick={() => { const tag = prompt('태그 (예: VIP, 테스터, 주의)'); if (tag) void act(() => api.post(`/admin/member/${u.id}/tags`, { tag, on: true }), '태그를 붙였어요', refresh) }}>+ 태그</Button>
          <Button size="sm" variant="secondary" onClick={() => confirm('새 복구 코드를 만들까요? 예전 코드는 못 쓰게 돼요.') && act(async () => { const r = await api.post<{ code: string }>(`/admin/member/${u.id}/recovery-code`); if ((r as { code?: string }).code) prompt('새 복구 코드 (회원에게 전달하세요)', r.code); return r }, '복구 코드를 만들었어요', refresh)}>🔄 복구 코드</Button>
        </div>
      </Box>
      <Box title="📝 관리자 메모">
        <div className="flex gap-2"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="이 회원에 대한 메모" className={cx(input, 'flex-1')} /><Button size="sm" onClick={() => act(() => api.post(`/admin/member/${u.id}/notes`, { text: note }), '메모를 남겼어요', () => { setNote(''); refresh() })}>남기기</Button></div>
        {c.notes.map((n) => <p key={n.id} className="text-sm">{n.text} <span className="text-xs text-dim">— {n.admin} {when(n.createdAt)}</span></p>)}
      </Box>
      <div className="grid gap-4 lg:grid-cols-2">
        <Box title="🪙 코인 흐름"><div className="max-h-64 space-y-0.5 overflow-y-auto text-xs">{c.coins.map((t) => <p key={t.id} className="flex gap-2"><span className={cx('w-14 text-right font-num', t.amount > 0 ? 'text-ok' : 'text-[#ff9aa6]')}>{t.amount > 0 ? '+' : ''}{t.amount}</span><span className="flex-1 truncate">{t.reason}</span><span className="text-dim">{when(t.createdAt)}</span></p>)}</div></Box>
        <Box title="🔑 로그인 기록"><div className="max-h-64 space-y-0.5 overflow-y-auto text-xs">{c.logins.map((l, i) => <p key={i}>{l.success ? '✅' : '❌'} {when(l.at)} <span className="text-dim">{l.ip} {l.reason}</span></p>)}</div></Box>
        <Box title={`⚔️ 무기 (${c.weapons.length})`}><div className="max-h-52 overflow-y-auto text-xs">{c.weapons.map((w) => <p key={w.id}>{w.name} · {w.type} · Lv.{w.level}{w.hidden ? ' · 숨김' : ''}</p>)}</div></Box>
        <Box title="🏁 최근 전투"><div className="max-h-52 overflow-y-auto text-xs">{c.matches.map((m) => <p key={m.matchId}>#{m.matchId} {m.result ?? '-'} · 처치 {m.kills} · 피해 {m.damage} <span className="text-dim">{when(m.at)}</span></p>)}</div></Box>
        <Box title={`🚨 받은 신고 (${c.reportsOn.length})`}><div className="max-h-52 overflow-y-auto text-xs">{c.reportsOn.map((r) => <p key={r.id}>{r.reason} · {r.status} <span className="text-dim">{when(r.createdAt)}</span></p>)}</div></Box>
        <Box title="🔄 비밀번호 요청"><div className="text-xs">{c.resets.map((r) => <p key={r.id}>{r.status} · {when(r.createdAt)}</p>)}{!c.resets.length && <p className="text-dim">없음</p>}</div></Box>
      </div>
    </div>
  )
}

/* ───────────── 🛠️ 운영 도구 ───────────── */
export function AdminOps() {
  const [tab, setTab] = useState<'reward' | 'coupon' | 'banner' | 'words' | 'maps' | 'chat' | 'survey' | 'patch' | 'tour'>('reward')
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} items={[{ value: 'reward', label: '📤 단체 보상' }, { value: 'coupon', label: '🎁 쿠폰' }, { value: 'banner', label: '🖼️ 배너' }, { value: 'words', label: '🚫 금지어' }, { value: 'maps', label: '🗺️ 유저 맵' }, { value: 'chat', label: '💬 채팅' }, { value: 'survey', label: '📮 설문' }, { value: 'patch', label: '📝 소식' }, { value: 'tour', label: '🏟️ 토너먼트' }]} />
      {tab === 'reward' && <BulkReward />}{tab === 'coupon' && <Coupons />}{tab === 'banner' && <Banners />}{tab === 'words' && <Words />}
      {tab === 'maps' && <MapsAdmin />}{tab === 'chat' && <ChatAdmin />}{tab === 'survey' && <Surveys />}{tab === 'patch' && <PatchNotes />}{tab === 'tour' && <Tournaments />}
    </div>
  )
}
function BulkReward() {
  const [f, setF] = useState({ all: false, minLevel: '', maxLevel: '', tag: '', activeDays: '', coins: 0, gems: 0, xp: 0, title: '', message: '' })
  const qs = new URLSearchParams(Object.entries({ all: String(f.all), minLevel: f.minLevel, maxLevel: f.maxLevel, tag: f.tag, activeDays: f.activeDays }).filter(([, v]) => v !== '' && v !== 'false')).toString()
  const preview = useQuery({ queryKey: ['admin', 'preview', qs], queryFn: () => api.get<{ count: number }>(`/admin/rewards/preview?${qs}`), enabled: qs.length > 0, retry: false })
  const n = (v: string) => (v === '' ? undefined : Number(v))
  return (
    <Box title="📤 단체 보상 (우편으로 보내요, 보석은 바로 지급)">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label><input type="checkbox" checked={f.all} onChange={(e) => setF({ ...f, all: e.target.checked })} /> 모두에게</label>
        레벨 <input className={cx(input, 'w-16')} value={f.minLevel} onChange={(e) => setF({ ...f, minLevel: e.target.value })} placeholder="최소" /> ~ <input className={cx(input, 'w-16')} value={f.maxLevel} onChange={(e) => setF({ ...f, maxLevel: e.target.value })} placeholder="최대" />
        태그 <input className={cx(input, 'w-24')} value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })} placeholder="VIP" />
        최근 <input className={cx(input, 'w-14')} value={f.activeDays} onChange={(e) => setF({ ...f, activeDays: e.target.value })} />일 안에 접속
        <b className="text-accent">→ {preview.data?.count ?? 0}명</b>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        🪙<input type="number" className={cx(input, 'w-24')} value={f.coins} onChange={(e) => setF({ ...f, coins: Number(e.target.value) })} />
        💎<input type="number" className={cx(input, 'w-20')} value={f.gems} onChange={(e) => setF({ ...f, gems: Number(e.target.value) })} />
        ✨<input type="number" className={cx(input, 'w-24')} value={f.xp} onChange={(e) => setF({ ...f, xp: Number(e.target.value) })} />
      </div>
      <input className={cx(input, 'w-full')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="제목 (예: 업데이트 기념 선물)" />
      <input className={cx(input, 'w-full')} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} placeholder="내용" />
      <Button onClick={() => confirm(`${preview.data?.count ?? 0}명에게 보낼까요?`) && act(() => api.post('/admin/rewards/bulk', { all: f.all, minLevel: n(f.minLevel), maxLevel: n(f.maxLevel), tag: f.tag || undefined, activeDays: n(f.activeDays), coins: f.coins, gems: f.gems, xp: f.xp, title: f.title, message: f.message }), '보냈어요')}>📤 보내기</Button>
    </Box>
  )
}
function Coupons() {
  const qc = useQueryClient()
  const q = useAdminQuery<{ coupons: { code: string; title: string; coins: number; gems: number; xp: number; uses: number; maxUses: number | null; endsAt: string | null; active: boolean }[] }>('coupons', '/admin/coupons')
  const [f, setF] = useState({ code: '', title: '', coins: 500, gems: 0, xp: 0, maxUses: '', endsAt: '' })
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin', 'coupons'] })
  return (
    <Box title="🎁 쿠폰 코드">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input className={cx(input, 'w-36 uppercase')} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="COLORWARS2026" />
        <input className={cx(input, 'w-40')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="설명" />
        🪙<input type="number" className={cx(input, 'w-20')} value={f.coins} onChange={(e) => setF({ ...f, coins: Number(e.target.value) })} />
        💎<input type="number" className={cx(input, 'w-16')} value={f.gems} onChange={(e) => setF({ ...f, gems: Number(e.target.value) })} />
        ✨<input type="number" className={cx(input, 'w-20')} value={f.xp} onChange={(e) => setF({ ...f, xp: Number(e.target.value) })} />
        선착순<input className={cx(input, 'w-16')} value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value })} placeholder="무제한" />
        끝<input type="date" className={input} value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} />
        <Button size="sm" onClick={() => act(() => api.post('/admin/coupons', { ...f, maxUses: f.maxUses ? Number(f.maxUses) : null, endsAt: f.endsAt ? new Date(f.endsAt + 'T23:59:59').toISOString() : null }), '쿠폰을 만들었어요', refresh)}>만들기</Button>
      </div>
      {q.data?.coupons.map((c) => (
        <div key={c.code} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1 text-sm">
          <b className="font-mono">{c.code}</b><span className="flex-1 text-xs text-dim">{c.title} · 🪙{c.coins} 💎{c.gems} ✨{c.xp} · {c.uses}{c.maxUses ? `/${c.maxUses}` : ''}회 사용 · ~{c.endsAt ? when(c.endsAt) : '계속'}</span>
          <Button size="sm" variant="secondary" onClick={() => act(() => api.patch(`/admin/coupons/${c.code}`, { active: !c.active }), c.active ? '껐어요' : '켰어요', refresh)}>{c.active ? '끄기' : '켜기'}</Button>
        </div>
      ))}
    </Box>
  )
}
type Banner = { id: string; emoji: string; title: string; text: string; link: string; color: string; active: boolean }
function Banners() {
  const q = useAdminQuery<{ banners: Banner[] }>('banners', '/admin/banners')
  const [list, setList] = useState<Banner[]>([])
  useEffect(() => { if (q.data) setList(q.data.banners) }, [q.data])
  const up = (i: number, p: Partial<Banner>) => setList(list.map((b, j) => (j === i ? { ...b, ...p } : b)))
  return (
    <Box title="🖼️ 메인 화면 배너" right={<Button size="sm" onClick={() => act(() => api.put('/admin/banners', { banners: list }), '저장했어요')}>💾 저장</Button>}>
      <p className="text-xs text-dim">켜 둔 배너가 메인 화면에 돌아가며 나와요. 링크는 /shop, /season 처럼 게임 안 주소예요.</p>
      {list.map((b, i) => (
        <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-lg p-2" style={{ background: b.color + '33' }}>
          <input className={cx(input, 'w-12')} value={b.emoji} onChange={(e) => up(i, { emoji: e.target.value })} />
          <input className={cx(input, 'w-44')} value={b.title} onChange={(e) => up(i, { title: e.target.value })} placeholder="제목" />
          <input className={cx(input, 'w-56')} value={b.text} onChange={(e) => up(i, { text: e.target.value })} placeholder="설명" />
          <input className={cx(input, 'w-28')} value={b.link} onChange={(e) => up(i, { link: e.target.value })} placeholder="/season" />
          <input type="color" value={b.color} onChange={(e) => up(i, { color: e.target.value })} />
          <label className="text-sm"><input type="checkbox" checked={b.active} onChange={(e) => up(i, { active: e.target.checked })} /> 켜기</label>
          <Button size="sm" variant="secondary" onClick={() => setList(list.filter((_, j) => j !== i))}>삭제</Button>
        </div>
      ))}
      <Button size="sm" variant="secondary" onClick={() => setList([...list, { id: Date.now().toString(36), emoji: '🎉', title: '', text: '', link: '', color: '#7b5cff', active: true }])}>+ 배너 추가</Button>
    </Box>
  )
}
function Words() {
  const q = useAdminQuery<{ words: string[]; autoSanction: { reports: number; minutes: number } }>('words', '/admin/words')
  const [text, setText] = useState('')
  const [auto, setAuto] = useState({ reports: 3, minutes: 60 })
  useEffect(() => { if (q.data) { setText(q.data.words.join('\n')); setAuto(q.data.autoSanction) } }, [q.data])
  return (
    <Box title="🚫 금지어 · 자동 제재" right={<Button size="sm" onClick={() => act(() => api.put('/admin/words', { words: text.split(/[\n,]/).map((w) => w.trim()).filter(Boolean), autoSanction: auto }), '저장했어요')}>💾 저장</Button>}>
      <p className="text-xs text-dim">기본 금지어에 더해 막을 말을 한 줄에 하나씩 적어요. 닉네임·무기 이름·채팅에 모두 적용돼요.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className="w-full rounded-lg border border-white/15 bg-black/30 p-2 text-sm" />
      <p className="text-sm">하루에 신고 <input type="number" className={cx(input, 'w-14')} value={auto.reports} onChange={(e) => setAuto({ ...auto, reports: Number(e.target.value) })} />건 이상 쌓이면 <input type="number" className={cx(input, 'w-20')} value={auto.minutes} onChange={(e) => setAuto({ ...auto, minutes: Number(e.target.value) })} />분 자동 정지 (0 = 끄기)</p>
    </Box>
  )
}
function MapsAdmin() {
  const qc = useQueryClient()
  const q = useAdminQuery<{ maps: { id: number; name: string; plays: number; hidden: boolean; featured: boolean; owner: string }[] }>('maps-admin', '/admin/maps-admin')
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin', 'maps-admin'] })
  return (
    <Box title="🗺️ 공개된 유저 맵">
      {q.data?.maps.map((m) => (
        <div key={m.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1 text-sm">
          <span className="flex-1">{m.featured && '⭐ '}{m.name} <span className="text-xs text-dim">by {m.owner} · {m.plays}판{m.hidden ? ' · 숨김' : ''}</span></span>
          <Button size="sm" variant="secondary" onClick={() => act(() => api.patch(`/admin/maps-admin/${m.id}`, { featured: !m.featured }), '바꿨어요', refresh)}>{m.featured ? '추천 해제' : '⭐ 추천'}</Button>
          <Button size="sm" variant="secondary" onClick={() => act(() => api.patch(`/admin/maps-admin/${m.id}`, { hidden: !m.hidden }), '바꿨어요', refresh)}>{m.hidden ? '보이기' : '숨기기'}</Button>
        </div>
      ))}
      {!q.data?.maps.length && <p className="text-sm text-dim">공개된 맵이 없어요.</p>}
    </Box>
  )
}
function ChatAdmin() {
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const r = useQuery({ queryKey: ['admin', 'chat', q], queryFn: () => api.get<{ lobby: { id: number; userId: number; nickname: string; text: string; at: number }[]; guild: { id: number; userId: number; nickname: string; guild: string; text: string; at: string }[] }>(`/admin/chat?q=${encodeURIComponent(q)}`), refetchInterval: 10_000 })
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin', 'chat'] })
  const Row = ({ kind, id, who, uid, text, at, where }: { kind: string; id: number; who: string; uid: number; text: string; at: string | number; where: string }) => (
    <div className="flex items-center gap-2 text-sm"><span className="w-20 shrink-0 truncate text-xs text-dim">{where}</span><b className="shrink-0">{who}</b><span className="flex-1 break-all">{text}</span><span className="text-xs text-dim">{when(new Date(at).toISOString())}</span>
      <button className="text-xs" title="지우기" onClick={() => act(() => api.del(`/admin/chat/${kind}/${id}`), '지웠어요', refresh)}>🗑️</button>
      <button className="text-xs" title="채팅 금지" onClick={() => { const m = Number(prompt('채팅 금지 몇 분?', '30')); if (m) void act(() => api.post(`/admin/live/mute/${uid}`, { minutes: m }), '채팅을 막았어요') }}>🔇</button></div>
  )
  return (
    <Box title="💬 채팅 관리" right={<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="검색" className={input} />}>
      <div className="max-h-[32rem] space-y-1 overflow-y-auto">
        {r.data?.lobby.map((m) => <Row key={'l' + m.id} kind="lobby" id={m.id} who={m.nickname} uid={m.userId} text={m.text} at={m.at} where="로비" />)}
        {r.data?.guild.map((m) => <Row key={'g' + m.id} kind="guild" id={m.id} who={m.nickname} uid={m.userId} text={m.text} at={m.at} where={`길드 ${m.guild}`} />)}
      </div>
    </Box>
  )
}
function Surveys() {
  const qc = useQueryClient()
  const q = useAdminQuery<{ surveys: { id: number; question: string; options: string[]; results: number[]; active: boolean }[] }>('surveys', '/admin/surveys')
  const [question, setQuestion] = useState('')
  const [opts, setOpts] = useState('')
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin', 'surveys'] })
  return (
    <Box title="📮 설문 조사">
      <input className={cx(input, 'w-full')} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="질문 (예: 다음에 나올 무기는?)" />
      <input className={cx(input, 'w-full')} value={opts} onChange={(e) => setOpts(e.target.value)} placeholder="보기를 쉼표로 (예: 부메랑, 채찍, 대포)" />
      <Button size="sm" onClick={() => act(() => api.post('/admin/surveys', { question, options: opts.split(',').map((o) => o.trim()).filter(Boolean) }), '설문을 시작했어요', () => { setQuestion(''); setOpts(''); refresh() })}>시작하기</Button>
      {q.data?.surveys.map((s) => {
        const total = s.results.reduce((a, b) => a + b, 0)
        return (
          <div key={s.id} className="rounded-xl bg-white/5 p-2 text-sm">
            <div className="flex items-center"><b className="flex-1">{s.question} <span className="text-xs font-normal text-dim">({total}명)</span></b><Button size="sm" variant="secondary" onClick={() => act(() => api.patch(`/admin/surveys/${s.id}`, { active: !s.active }), s.active ? '끝냈어요' : '다시 열었어요', refresh)}>{s.active ? '끝내기' : '다시 열기'}</Button></div>
            <Bars rows={s.options.map((o, i) => ({ label: o, value: s.results[i], sub: total ? `${Math.round((s.results[i] / total) * 100)}%` : '' }))} />
          </div>
        )
      })}
    </Box>
  )
}
function PatchNotes() {
  const qc = useQueryClient()
  const q = useAdminQuery<{ notes: { id: number; title: string; body: string; published: boolean; createdAt: string }[] }>('patch-notes', '/admin/patch-notes')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin', 'patch-notes'] })
  return (
    <Box title="📝 업데이트 소식 (다음 접속 때 '새로운 기능' 창으로 보여요)">
      <input className={cx(input, 'w-full')} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="제목 (예: 12월 업데이트)" />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} placeholder="- 시즌 패스 추가&#10;- 보스 레이드 추가" className="w-full rounded-lg border border-white/15 bg-black/30 p-2 text-sm" />
      <Button size="sm" onClick={() => act(() => api.post('/admin/patch-notes', { title, body }), '올렸어요', () => { setTitle(''); setBody(''); refresh() })}>올리기</Button>
      {q.data?.notes.map((n) => (
        <div key={n.id} className="rounded-xl bg-white/5 p-2 text-sm">
          <div className="flex items-center"><b className="flex-1">{n.title} <span className="text-xs font-normal text-dim">{when(n.createdAt)}</span></b><Button size="sm" variant="secondary" onClick={() => act(() => api.patch(`/admin/patch-notes/${n.id}`, { published: !n.published }), '바꿨어요', refresh)}>{n.published ? '숨기기' : '보이기'}</Button></div>
          <p className="whitespace-pre-line text-xs text-dim">{n.body}</p>
        </div>
      ))}
    </Box>
  )
}
type TMatch = { a: string | null; b: string | null; winner: string | null }
function Tournaments() {
  const qc = useQueryClient()
  const q = useAdminQuery<{ tournaments: { id: number; title: string; status: string; winner: string | null; rewardCoins: number; rewardGems: number; bracket: TMatch[][] }[] }>('tournaments', '/admin/tournaments')
  const [title, setTitle] = useState('')
  const [players, setPlayers] = useState('')
  const [reward, setReward] = useState({ coins: 1000, gems: 10 })
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin', 'tournaments'] })
  return (
    <Box title="🏟️ 토너먼트">
      <div className="flex flex-wrap gap-2">
        <input className={cx(input, 'w-48')} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="대회 이름" />
        <input className={cx(input, 'min-w-64 flex-1')} value={players} onChange={(e) => setPlayers(e.target.value)} placeholder="참가자 닉네임을 쉼표로" />
        🪙<input type="number" className={cx(input, 'w-20')} value={reward.coins} onChange={(e) => setReward({ ...reward, coins: Number(e.target.value) })} />
        💎<input type="number" className={cx(input, 'w-16')} value={reward.gems} onChange={(e) => setReward({ ...reward, gems: Number(e.target.value) })} />
        <Button size="sm" onClick={() => act(() => api.post('/admin/tournaments', { title, players: players.split(',').map((p) => p.trim()).filter(Boolean), rewardCoins: reward.coins, rewardGems: reward.gems }), '대진표를 만들었어요', refresh)}>대진표 만들기</Button>
      </div>
      {q.data?.tournaments.map((t) => (
        <div key={t.id} className="rounded-xl bg-white/5 p-3">
          <div className="mb-2 flex items-center gap-2"><b className="flex-1">{t.title} {t.winner && `· 🏆 ${t.winner}`}</b>
            {t.status === 'DONE' && <Button size="sm" onClick={() => act(() => api.post(`/admin/tournaments/${t.id}/reward`), '우승 보상을 보냈어요', refresh)}>🏆 보상 주기</Button>}
            {t.status === 'REWARDED' && <span className="text-xs text-ok">보상 지급 완료</span>}
          </div>
          <div className="flex gap-4 overflow-x-auto">
            {t.bracket.map((round, r) => (
              <div key={r} className="flex shrink-0 flex-col justify-around gap-2">
                <p className="text-center text-xs text-dim">{r === t.bracket.length - 1 ? '결승' : `${r + 1}라운드`}</p>
                {round.map((m, i) => (
                  <div key={i} className="w-36 overflow-hidden rounded-lg border border-white/15 text-xs">
                    {[m.a, m.b].map((p, k) => (
                      <button key={k} disabled={!p || !m.a || !m.b || t.status === 'REWARDED'} onClick={() => act(() => api.post(`/admin/tournaments/${t.id}/result`, { round: r, match: i, winner: p }), `${p} 승리`, refresh)}
                        className={cx('block w-full truncate px-2 py-1 text-left', m.winner && m.winner === p ? 'bg-accent/30 font-bold' : 'bg-black/20', k === 0 && 'border-b border-white/10')}>{p ?? (r === 0 ? '부전승' : '…')}</button>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </Box>
  )
}

/* ───────────── 🖥️ 시스템 ───────────── */
export function AdminSystem() {
  const isSuper = useIsSuper()
  const qc = useQueryClient()
  const backups = useAdminQuery<{ local: { file: string; bytes: number; at: string }[]; firebase: { at: string | null; ok: boolean; message: string } }>('backups', '/admin/backups')
  const sched = useAdminQuery<{ restartHour: number | null; maintenance: { startAt: string; endAt: string; message: string } | null }>('schedule', '/admin/schedule')
  const perf = useAdminQuery<{ samples: { t: number; rssMb: number; sockets: number; online: number; dbMs: number; battles: number }[] }>('perf', '/admin/perf', 60_000)
  const twofa = useAdminQuery<{ on: boolean; myEmail: string | null; myEmailVerified: boolean }>('2fa', '/admin/2fa')
  const [logQ, setLogQ] = useState('')
  const logs = useQuery({ queryKey: ['admin', 'logsearch', logQ], queryFn: () => api.get<{ rows: { id: number; at: string; admin: string; action: string; targetType: string | null; targetId: string | null; detail: string; canUndo: boolean; undoneAt: string | null }[] }>(`/admin/logs/search?q=${encodeURIComponent(logQ)}`) })
  const [s, setS] = useState({ restartHour: '', mStart: '', mEnd: '', mMsg: '' })
  useEffect(() => { if (sched.data) setS({ restartHour: sched.data.restartHour === null ? '' : String(sched.data.restartHour), mStart: sched.data.maintenance?.startAt.slice(0, 16) ?? '', mEnd: sched.data.maintenance?.endAt.slice(0, 16) ?? '', mMsg: sched.data.maintenance?.message ?? '' }) }, [sched.data])
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin'] })
  const pts = (perf.data?.samples ?? []).filter((_, i, a) => a.length < 240 || i % Math.ceil(a.length / 240) === 0).map((p) => ({ ...p, time: new Date(p.t).toLocaleTimeString('ko-KR') }))
  return (
    <div className="space-y-4">
      <Box title="☁️ 백업 · 복원" right={<Button size="sm" onClick={() => act(() => api.post('/admin/backups/now'), '백업했어요', refresh)}>지금 백업</Button>}>
        <p className="text-sm">Firebase: {backups.data?.firebase.ok ? `✅ ${when(backups.data.firebase.at)}` : `⚠️ ${backups.data?.firebase.message ?? ''}`}</p>
        <p className="text-xs text-dim">이 컴퓨터 백업은 매일 자동으로 하나씩 만들고 14개까지 보관해요.</p>
        <div className="max-h-60 space-y-1 overflow-y-auto">
          {backups.data?.local.map((b) => (
            <div key={b.file} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1 text-xs">
              <span className="flex-1 font-mono">{b.file}</span><span>{Math.round(b.bytes / 1024)}KB</span><span className="text-dim">{when(b.at)}</span>
              {isSuper && <Button size="sm" variant="secondary" onClick={() => { if (prompt(`${b.file} 시점으로 되돌려요. 그 뒤의 데이터는 사라져요(지금 상태는 따로 보관). 계속하려면 "되돌리기"라고 적어 주세요.`) === '되돌리기') void act(() => api.post('/admin/backups/restore', { file: b.file, confirm: '되돌리기' }), '서버를 다시 시작해서 되돌려요 (1~5분)') }}>↩️ 되돌리기</Button>}
            </div>
          ))}
        </div>
      </Box>
      <Box title="⏰ 서버 일정" right={isSuper && <Button size="sm" onClick={() => act(() => api.put('/admin/schedule', { restartHour: s.restartHour === '' ? null : Number(s.restartHour), maintenance: s.mStart && s.mEnd ? { startAt: new Date(s.mStart).toISOString(), endAt: new Date(s.mEnd).toISOString(), message: s.mMsg || '점검 중이에요.' } : null }), '저장했어요', refresh)}>💾 저장</Button>}>
        {!isSuper && <p className="text-xs text-dim">서버 일정은 ree1203만 바꿀 수 있어요.</p>}
        <p className="text-sm">매일 <input disabled={!isSuper} className={cx(input, 'w-14')} value={s.restartHour} onChange={(e) => setS({ ...s, restartHour: e.target.value })} placeholder="끔" />시에 자동 재시작 (5분 전 알림, 백업 후 재시작)</p>
        <p className="flex flex-wrap items-center gap-2 text-sm">점검 예약 <input disabled={!isSuper} type="datetime-local" className={input} value={s.mStart} onChange={(e) => setS({ ...s, mStart: e.target.value })} /> ~ <input disabled={!isSuper} type="datetime-local" className={input} value={s.mEnd} onChange={(e) => setS({ ...s, mEnd: e.target.value })} />
          <input disabled={!isSuper} className={cx(input, 'min-w-48 flex-1')} value={s.mMsg} onChange={(e) => setS({ ...s, mMsg: e.target.value })} placeholder="점검 안내 문구" /></p>
        <p className="text-xs text-dim">점검 10분 전에 모두에게 알리고, 시간이 되면 저절로 점검 모드를 켜고 꺼요.</p>
      </Box>
      <Box title="📊 서버 성능 (최근 24시간, 1분마다)">
        {pts.length < 2 ? <p className="text-sm text-dim">기록을 모으는 중이에요.</p> : <>
          <Line data={pts} keys={[{ key: 'rssMb', color: '#b36bff', label: '메모리(MB)' }]} />
          <Line data={pts} keys={[{ key: 'online', color: '#3ddc84', label: '접속자' }, { key: 'battles', color: '#ffd23f', label: '전투' }, { key: 'dbMs', color: '#ff6b7c', label: 'DB 응답(ms)' }]} />
        </>}
      </Box>
      <Box title="🧾 관리자 활동 기록" right={<input value={logQ} onChange={(e) => setLogQ(e.target.value)} placeholder="검색 (행동·내용·대상)" className={input} />}>
        <div className="max-h-[28rem] space-y-1 overflow-y-auto">
          {logs.data?.rows.map((r) => (
            <div key={r.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1 text-xs">
              <span className="w-24 shrink-0 text-dim">{when(r.at)}</span><b className="w-20 shrink-0 truncate">{r.admin}</b>
              <span className="flex-1 truncate">{r.action} {r.targetType && <span className="text-dim">[{r.targetType} {r.targetId}]</span>} {r.detail && <span className="text-dim">{r.detail.slice(0, 80)}</span>}</span>
              {r.undoneAt ? <span className="text-dim">되돌림</span> : r.canUndo && isSuper && <Button size="sm" variant="secondary" onClick={() => confirm(`"${r.action}"을 되돌릴까요?`) && act(() => api.post(`/admin/logs/${r.id}/undo`), '되돌렸어요', refresh)}>↩️</Button>}
            </div>
          ))}
        </div>
      </Box>
      <Box title="🔐 관리자 2단계 로그인" right={isSuper && <Button size="sm" onClick={() => act(() => api.put('/admin/2fa', { on: !twofa.data?.on }), twofa.data?.on ? '껐어요' : '켰어요', refresh)}>{twofa.data?.on ? '끄기' : '켜기'}</Button>}>
        <p className="text-sm">지금: <b>{twofa.data?.on ? '켜짐' : '꺼짐'}</b> — 켜면 관리자 로그인 때 비밀번호 다음에, 계정에 인증된 이메일로 온 링크를 한 번 더 눌러야 들어올 수 있어요.</p>
        <p className="text-xs text-dim">내 이메일: {twofa.data?.myEmail ?? '없음'} {twofa.data?.myEmailVerified ? '✅ 인증됨' : '(게임 설정 → 계정에서 인증해 주세요)'} · 이메일을 인증하지 않은 운영자는 2단계 없이 들어와요.</p>
      </Box>
    </div>
  )
}
