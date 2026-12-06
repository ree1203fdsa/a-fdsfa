import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Confirm, cx, Empty, ErrorBox, Loading, ScreenHeader, Tabs } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import { useAuth } from '@/stores/auth'
import { toast } from '@/stores/toast'

interface GuildRow { id: number; name: string; emblem: string; color: string; description: string; joinOpen: boolean; score: number; members: number }
interface ListData { guilds: GuildRow[]; myGuildId: number | null; cost: number; max: number; emblems: string[]; colors: string[] }
interface Msg { id: number; userId: number; nickname: string; text: string; at: string }
interface Member { userId: number; nickname: string; level: number; battleScore: number; wins: number; role: 'LEADER' | 'OFFICER' | 'MEMBER'; joinedAt: string }
interface MyGuild {
  id: number; name: string; emblem: string; color: string; description: string; joinOpen: boolean; leaderId: number
  score: number; rank: number; max: number; myRole: Member['role']; members: Member[]; messages: Msg[]
}

const ROLE: Record<Member['role'], string> = { LEADER: '👑 길드장', OFFICER: '⭐ 부길드장', MEMBER: '길드원' }

function Emblem({ emblem, color, size = 'md' }: { emblem: string; color: string; size?: 'md' | 'lg' }) {
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-2xl border-2 border-[#12131c] shadow-[0_3px_0_#12131c]', size === 'lg' ? 'size-20 text-5xl' : 'size-12 text-2xl')} style={{ background: color }}>
      {emblem}
    </span>
  )
}

export default function GuildPage() {
  const list = useQuery({ queryKey: ['guilds'], queryFn: () => api.get<ListData>('/guilds') })
  const mine = useQuery({ queryKey: ['guild'], queryFn: () => api.get<{ guild: MyGuild | null }>('/guilds/mine') })
  const qc = useQueryClient()

  useEffect(() => {
    const s = getSocket()
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: ['guild'] })
      void qc.invalidateQueries({ queryKey: ['guilds'] })
    }
    const onChat = (m: Msg) => qc.setQueryData<{ guild: MyGuild | null }>(['guild'], (d) => (d?.guild ? { guild: { ...d.guild, messages: [...d.guild.messages.filter((x) => x.id !== m.id), m].slice(-80) } } : d))
    s.on('guild:update', refresh)
    s.on('guild:chat', onChat)
    return () => {
      s.off('guild:update', refresh)
      s.off('guild:chat', onChat)
    }
  }, [qc])

  return (
    <div className="bg-arena min-h-[100dvh]">
      <ScreenHeader title="길드" sub="GUILD" />
      <div className="mx-auto max-w-5xl p-3 sm:p-4">
        {mine.isLoading || list.isLoading ? <Loading /> : mine.isError ? <ErrorBox error={mine.error} onRetry={() => void mine.refetch()} /> : mine.data?.guild ? (
          <MyGuildView g={mine.data.guild} />
        ) : list.data ? (
          <NoGuild data={list.data} />
        ) : null}
      </div>
    </div>
  )
}

function NoGuild({ data }: { data: ListData }) {
  const qc = useQueryClient()
  const coins = useAuth((s) => s.user?.coins ?? 0)
  const [tab, setTab] = useState<'list' | 'create' | 'ranking' | 'war'>('list')
  const [q, setQ] = useState('')
  const [form, setForm] = useState({ name: '', emblem: data.emblems[0], color: data.colors[5], description: '' })
  const [busy, setBusy] = useState(false)
  const shown = data.guilds.filter((g) => !q || g.name.includes(q))

  async function join(g: GuildRow) {
    try {
      await api.post(`/guilds/${g.id}/join`)
      toast.success(`${g.name} 길드에 들어왔어요!`)
      await qc.invalidateQueries({ queryKey: ['guild'] })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  async function create(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api.post('/guilds', form)
      toast.success('길드를 만들었어요!')
      await useAuth.getState().refresh()
      await qc.invalidateQueries({ queryKey: ['guild'] })
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="panel cut-lg flex items-center gap-3 p-4">
        <span className="text-4xl">🛡️</span>
        <p className="text-sm text-dim">길드에 들어가면 길드원끼리 채팅하고, 모두의 전투 점수를 모아 길드 랭킹에 도전해요. 길드는 최대 {data.max}명이에요.</p>
      </div>
      <Tabs value={tab} onChange={setTab} items={[{ value: 'list', label: '🔍 길드 찾기' }, { value: 'create', label: '➕ 길드 만들기' }, { value: 'ranking', label: '🏆 길드 랭킹' }, { value: 'war', label: '⚔️ 길드전' }]} />
      {tab === 'war' && <GuildWar />}
      {tab === 'list' && (
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="길드 이름으로 찾기" className="h-12 w-full rounded-2xl border border-white/15 bg-[#0b0f24]/70 px-4 outline-none focus:border-[#4fb8ff]" />
          {!shown.length ? <Empty icon="🛡️" title="아직 길드가 없어요">첫 길드를 만들어 보세요!</Empty> : shown.map((g) => (
            <div key={g.id} className="panel cut-lg flex items-center gap-3 p-3">
              <Emblem emblem={g.emblem} color={g.color} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-lg">{g.name}</p>
                <p className="truncate text-xs text-dim">{g.description || '소개가 없어요'} · 👥 {g.members}/{data.max} · 🏆 {g.score.toLocaleString()}점</p>
              </div>
              <Button size="sm" disabled={!g.joinOpen || g.members >= data.max} onClick={() => void join(g)}>{!g.joinOpen ? '가입 닫힘' : g.members >= data.max ? '가득 참' : '가입'}</Button>
            </div>
          ))}
        </>
      )}
      {tab === 'create' && (
        <form onSubmit={create} className="panel cut-lg space-y-4 p-4">
          <div className="flex items-center gap-3">
            <Emblem emblem={form.emblem} color={form.color} size="lg" />
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={12} placeholder="길드 이름 (2~12자)" className="h-12 flex-1 rounded-2xl border border-white/15 bg-[#0b0f24]/70 px-4 font-display text-lg outline-none focus:border-[#4fb8ff]" />
          </div>
          <div>
            <p className="mb-1.5 text-sm font-bold text-dim">문양</p>
            <div className="flex flex-wrap gap-1.5">{data.emblems.map((em) => <button type="button" key={em} onClick={() => setForm({ ...form, emblem: em })} className={cx('grid size-10 place-items-center rounded-xl text-xl', form.emblem === em ? 'bg-accent/30 ring-2 ring-accent' : 'bg-white/5')}>{em}</button>)}</div>
          </div>
          <div>
            <p className="mb-1.5 text-sm font-bold text-dim">색</p>
            <div className="flex flex-wrap gap-1.5">{data.colors.map((c) => <button type="button" key={c} aria-label={c} onClick={() => setForm({ ...form, color: c })} className={cx('size-10 rounded-xl border-[3px]', form.color === c ? 'border-accent' : 'border-white/20')} style={{ background: c }} />)}</div>
          </div>
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={60} placeholder="길드 소개 (선택, 60자까지)" className="h-12 w-full rounded-2xl border border-white/15 bg-[#0b0f24]/70 px-4 outline-none focus:border-[#4fb8ff]" />
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={form.name.trim().length < 2 || coins < data.cost}>🪙 {data.cost.toLocaleString()}으로 길드 만들기{coins < data.cost && ' (코인 부족)'}</Button>
        </form>
      )}
      {tab === 'ranking' && <GuildRanking />}
    </div>
  )
}

function GuildRanking({ highlight }: { highlight?: number }) {
  const q = useQuery({ queryKey: ['guild-ranking'], queryFn: () => api.get<{ ranking: (GuildRow & { rank: number })[] }>('/guilds/ranking') })
  if (q.isLoading) return <Loading />
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
  if (!q.data!.ranking.length) return <Empty icon="🏆" title="아직 랭킹이 없어요">길드를 만들고 전투에서 점수를 모아 보세요.</Empty>
  return (
    <div className="space-y-1.5">
      {q.data!.ranking.map((g) => (
        <div key={g.id} className={cx('panel cut-md flex items-center gap-3 p-2.5', g.id === highlight && '!border-[#ffd23f]')}>
          <span className={cx('w-8 text-center font-display text-xl', g.rank <= 3 && 'text-[#ffd23f]')}>{g.rank <= 3 ? ['🥇', '🥈', '🥉'][g.rank - 1] : g.rank}</span>
          <Emblem emblem={g.emblem} color={g.color} />
          <p className="min-w-0 flex-1 truncate font-display">{g.name}</p>
          <span className="text-xs text-dim">👥 {g.members}</span>
          <span className="font-num font-bold">{g.score.toLocaleString()}</span>
        </div>
      ))}
    </div>
  )
}

function MyGuildView({ g }: { g: MyGuild }) {
  const qc = useQueryClient()
  const nav = useNavigate()
  const myId = useAuth((s) => s.user?.id)
  const [tab, setTab] = useState<'chat' | 'members' | 'ranking' | 'war'>('chat')
  const [text, setText] = useState('')
  const [leave, setLeave] = useState(false)
  const [desc, setDesc] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const boss = g.myRole === 'LEADER'
  const staff = g.myRole === 'LEADER' || g.myRole === 'OFFICER'

  useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [g.messages.length, tab])

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn()
      if (ok) toast.success(ok)
      await qc.invalidateQueries({ queryKey: ['guild'] })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  async function send(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    const t = text
    setText('')
    await run(() => api.post('/guilds/chat', { text: t }))
  }

  return (
    <div className="space-y-3">
      <div className="panel cut-lg flex flex-wrap items-center gap-4 p-4">
        <Emblem emblem={g.emblem} color={g.color} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-3xl">{g.name}</h2>
          <p className="text-sm text-dim">{g.description || '길드 소개가 없어요.'}</p>
          <p className="mt-1 flex flex-wrap gap-3 text-sm font-bold">
            <span>🏆 길드 랭킹 {g.rank}위</span><span>⚔️ {g.score.toLocaleString()}점</span><span>👥 {g.members.length}/{g.max}</span><span>{ROLE[g.myRole]}</span>
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          {boss && <Button size="sm" variant="secondary" onClick={() => setDesc(g.description)}>✏️ 소개 바꾸기</Button>}
          {boss && <Button size="sm" variant="secondary" onClick={() => void run(() => api.patch('/guilds/mine', { joinOpen: !g.joinOpen }), g.joinOpen ? '가입을 닫았어요.' : '가입을 열었어요.')}>{g.joinOpen ? '🔓 가입 열림' : '🔒 가입 닫힘'}</Button>}
          <Button size="sm" variant="danger" onClick={() => setLeave(true)}>길드 나가기</Button>
        </div>
      </div>

      <Tabs value={tab} onChange={setTab} items={[{ value: 'chat', label: '💬 길드 채팅' }, { value: 'members', label: `👥 길드원 ${g.members.length}` }, { value: 'ranking', label: '🏆 길드 랭킹' }, { value: 'war', label: '⚔️ 길드전' }]} />
      {tab === 'war' && <GuildWar highlight={g.id} />}

      {tab === 'chat' && (
        <div className="panel cut-lg flex h-[55vh] flex-col p-3">
          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 scrollbar-thin">
            {!g.messages.length && <p className="pt-10 text-center text-sm text-dim">첫 인사를 남겨 보세요! 👋</p>}
            {g.messages.map((m) => (
              <div key={m.id} className={cx('flex', m.userId === myId && 'justify-end')}>
                <div className={cx('max-w-[80%] rounded-2xl px-3 py-1.5', m.userId === myId ? 'bg-[#2e86ff]' : 'bg-white/10')}>
                  {m.userId !== myId && <p className="text-[11px] font-bold text-[#ffd23f]">{m.nickname}</p>}
                  <p className="break-words text-sm" translate="no">{m.text}</p>
                </div>
              </div>
            ))}
            <div ref={end} />
          </div>
          <form onSubmit={send} className="mt-2 flex gap-2">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={120} placeholder="길드원에게 메시지 보내기" className="h-11 flex-1 rounded-xl border border-white/15 bg-[#0b0f24]/70 px-3 outline-none focus:border-[#4fb8ff]" />
            <Button type="submit" disabled={!text.trim()}>보내기</Button>
          </form>
        </div>
      )}

      {tab === 'members' && (
        <div className="space-y-1.5">
          {g.members.map((m) => (
            <div key={m.userId} className="panel cut-md flex flex-wrap items-center gap-3 p-2.5">
              <button onClick={() => nav(`/players/${m.userId}`)} className="min-w-0 flex-1 text-left">
                <p className="truncate font-bold">{m.nickname}{m.userId === myId && ' (나)'} <span className="text-xs text-dim">Lv.{m.level}</span></p>
                <p className="text-xs text-dim">{ROLE[m.role]} · ⚔️ {m.battleScore.toLocaleString()}점 · 🏆 {m.wins}승</p>
              </button>
              {boss && m.userId !== myId && (
                <>
                  {m.role === 'MEMBER' && <Button size="sm" variant="secondary" onClick={() => void run(() => api.post(`/guilds/members/${m.userId}/role`, { role: 'OFFICER' }), '부길드장으로 올렸어요.')}>부길드장</Button>}
                  {m.role === 'OFFICER' && <Button size="sm" variant="secondary" onClick={() => void run(() => api.post(`/guilds/members/${m.userId}/role`, { role: 'MEMBER' }), '길드원으로 바꿨어요.')}>직책 해제</Button>}
                  <Button size="sm" variant="secondary" onClick={() => void run(() => api.post(`/guilds/members/${m.userId}/role`, { role: 'LEADER' }), '길드장을 넘겼어요.')}>길드장 넘기기</Button>
                </>
              )}
              {staff && m.userId !== myId && m.role !== 'LEADER' && !(g.myRole === 'OFFICER' && m.role === 'OFFICER') && (
                <Button size="sm" variant="ghost" onClick={() => void run(() => api.post(`/guilds/members/${m.userId}/kick`), '내보냈어요.')}>내보내기</Button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'ranking' && <GuildRanking highlight={g.id} />}

      <Confirm
        open={leave} danger title="길드를 나갈까요?" confirmText="나가기"
        message={boss && g.members.length > 1 ? '길드장이 나가면 다른 길드원에게 길드장이 넘어가요.' : g.members.length === 1 ? '혼자 남은 길드라 나가면 길드가 없어져요.' : '언제든 다시 가입할 수 있어요.'}
        onCancel={() => setLeave(false)}
        onConfirm={() => { setLeave(false); void run(() => api.post('/guilds/leave'), '길드를 나왔어요.').then(() => qc.invalidateQueries({ queryKey: ['guilds'] })) }}
      />
      <Confirm
        open={desc !== null} title="길드 소개 바꾸기" confirmText="저장"
        message={<input value={desc ?? ''} onChange={(e) => setDesc(e.target.value)} maxLength={60} className="mt-2 h-11 w-full rounded-xl border border-white/15 bg-[#0b0f24]/70 px-3 text-text outline-none" />}
        onCancel={() => setDesc(null)}
        onConfirm={() => { const d = desc ?? ''; setDesc(null); void run(() => api.patch('/guilds/mine', { description: d }), '소개를 바꿨어요.') }}
      />
    </div>
  )
}

/** 길드전: this week's standings. */
function GuildWar({ highlight }: { highlight?: number }) {
  const q = useQuery({ queryKey: ['guild-war'], queryFn: () => api.get<{ week: string; endsAt: string; standings: { rank: number; id: number; name: string; emblem: string; color: string; trophies: number; points: number; wins: number; games: number }[]; mine: { rank: number; points: number } | null; prizes: { coins: number; gems: number }[] }>('/guilds/war'), refetchInterval: 30_000 })
  if (q.isLoading) return <Loading />
  if (!q.data) return null
  const d = q.data
  const left = Math.max(0, Math.ceil((Date.parse(d.endsAt) - Date.now()) / 86_400_000))
  return (
    <div className="space-y-3">
      <div className="panel cut-md p-3 text-sm">
        <p className="font-display text-lg">⚔️ 이번 주 길드전 · {left}일 남음</p>
        <p className="text-xs text-dim">길드원이 전투에서 이기면 3점, 비기면 1점. 월요일에 1~3위 길드의 모든 길드원이 보상을 받아요: {d.prizes.map((p, i) => `${i + 1}위 🪙${p.coins} 💎${p.gems}`).join(' · ')} (1위 길드는 우승 깃발 🚩)</p>
        {d.mine && <p className="mt-1 font-bold text-[#ffd23f]">우리 길드: {d.mine.rank}위 · {d.mine.points}점</p>}
      </div>
      {!d.standings.length ? <Empty icon="⚔️" title="아직 점수를 낸 길드가 없어요">전투에서 이겨서 첫 점수를 올려 보세요!</Empty> : d.standings.map((g) => (
        <div key={g.id} className={cx('panel cut-md flex items-center gap-3 p-2.5', g.id === highlight && '!border-[#ffd23f]')}>
          <span className={cx('w-8 text-center font-display text-xl', g.rank <= 3 && 'text-[#ffd23f]')}>{g.rank <= 3 ? ['🥇', '🥈', '🥉'][g.rank - 1] : g.rank}</span>
          <Emblem emblem={g.emblem} color={g.color} />
          <p className="min-w-0 flex-1 truncate font-display">{g.name} {g.trophies > 0 && <span className="text-sm">{'🚩'.repeat(Math.min(5, g.trophies))}</span>}</p>
          <span className="text-xs text-dim">승 {g.wins}/{g.games}</span>
          <span className="font-num font-bold">{g.points}점</span>
        </div>
      ))}
    </div>
  )
}
