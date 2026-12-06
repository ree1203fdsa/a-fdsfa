import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { RANK_TIERS, tierOfRp, tierProgress } from '@shared/rank'
import { Button, cx, Loading } from '@/components/ui'
import { api } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import { sfx } from '@/lib/sound'
import { toast } from '@/stores/toast'

export function TierBadge({ rp, size = 'md' }: { rp: number; size?: 'sm' | 'md' | 'lg' }) {
  const t = tierOfRp(rp)
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full border-2 font-display', size === 'lg' ? 'px-4 py-1.5 text-2xl' : size === 'sm' ? 'px-1.5 text-xs' : 'px-2.5 py-0.5 text-sm')} style={{ borderColor: t.color, color: t.color, background: t.color + '22' }}>
      {t.emoji} {t.name}
    </span>
  )
}

interface RankData { me: { rankPoints: number; rankGames: number; place: number | null }; top: { id: number; nickname: string; level: number; rankPoints: number; rankGames: number }[]; waiting: number }

/** 랭크전: my tier, matchmaking and the rank leaderboard. */
export function RankPanel() {
  const q = useQuery({ queryKey: ['rank'], queryFn: () => api.get<RankData>('/rank'), refetchInterval: 20_000 })
  const [searching, setSearching] = useState(false)
  const [secs, setSecs] = useState(0)
  const [watch, setWatch] = useState(() => localStorage.getItem('cw:rankWatch') === '1')
  function toggleWatch() {
    const on = !watch
    setWatch(on)
    localStorage.setItem('cw:rankWatch', on ? '1' : '0')
    getSocket().emit('rank:watch', { on })
    toast.info(on ? '랭크전 상대를 찾는 사람이 생기면 알려 드릴게요.' : '알림을 껐어요.')
  }
  function botNow() {
    getSocket().emit('rank:bot-now', {}, (r: { ok: boolean }) => { if (!r.ok) toast.error('조금만 더 기다려 주세요.') })
  }

  useEffect(() => {
    const s = getSocket()
    const onWait = (d: { seconds: number }) => setSecs(d.seconds)
    const onBot = (d: { tier: string }) => toast.info(`상대가 없어서 ${d.tier} 실력의 AI와 붙어요 (점수 절반)`)
    s.on('rank:waiting', onWait)
    s.on('rank:bot', onBot)
    return () => { s.off('rank:waiting', onWait); s.off('rank:bot', onBot); s.emit('rank:leave') }
  }, [])

  function search() {
    sfx.click()
    getSocket().emit('rank:join', {}, (r: { ok: boolean; error?: string }) => {
      if (!r.ok) return toast.error(r.error ?? '매칭을 시작하지 못했어요.')
      setSecs(0)
      setSearching(true)
    })
  }
  function cancel() {
    getSocket().emit('rank:leave')
    setSearching(false)
  }

  if (!q.data) return <Loading />
  const { me, top } = q.data
  const p = tierProgress(me.rankPoints)
  return (
    <div className="space-y-4">
      <section className="panel cut-lg space-y-3 p-5 text-center">
        <TierBadge rp={me.rankPoints} size="lg" />
        <p className="font-num text-3xl font-bold">{me.rankPoints} RP</p>
        <div className="mx-auto max-w-sm">
          <div className="h-3 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: `${p.pct * 100}%`, background: p.tier.color }} /></div>
          <p className="mt-1 text-xs text-dim">{p.next ? `${p.next.emoji} ${p.next.name}까지 ${p.next.min - me.rankPoints} RP` : '최고 티어예요!'} · 랭크 {me.rankGames}판{me.place ? ` · 전체 ${me.place}위` : ''}</p>
        </div>
        {searching ? (
          <div className="space-y-2">
            <p className="animate-pulse font-display text-xl">🔍 비슷한 실력의 상대를 찾는 중... {secs}초</p>
            <p className="text-xs text-dim">30초 안에 상대가 없으면 같은 티어의 AI와 붙어요 (점수 절반).</p>
            <div className="flex flex-wrap justify-center gap-2">
              {secs >= 10 && <Button onClick={botNow}>🤖 지금 바로 AI와 하기</Button>}
              <Button variant="secondary" onClick={cancel}>그만 찾기</Button>
            </div>
          </div>
        ) : <Button size="xl" className="w-full" onClick={search}>🏆 빠른 대전 시작</Button>}
        <label className="flex cursor-pointer items-center justify-center gap-2 text-sm">
          <input type="checkbox" checked={watch} onChange={toggleWatch} />
          다른 사람이 랭크전 상대를 찾으면 알려 주기
        </label>
        <p className="text-xs text-dim">1대1 · 이기면 +30, 지면 -18 (브론즈는 더 많이 오르고 덜 내려가요) · <b className="text-bad">중간에 나가면 진 것으로 처리돼요</b></p>
      </section>
      <section className="panel cut-lg p-4">
        <h3 className="mb-2 font-display text-lg">티어</h3>
        <div className="flex flex-wrap gap-2">{RANK_TIERS.map((t) => <span key={t.id} className="rounded-xl px-2 py-1 text-sm" style={{ background: t.color + '22', color: t.color }}>{t.emoji} {t.name} {t.min}+</span>)}</div>
      </section>
      <section className="panel cut-lg p-4">
        <h3 className="mb-2 font-display text-lg">🏆 랭크 순위</h3>
        {top.map((u, i) => (
          <div key={u.id} className={cx('flex items-center gap-2 border-b border-white/5 py-1.5 text-sm', i < 3 && 'font-bold')}>
            <span className="w-8 text-center">{i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span>
            <span className="flex-1 truncate">{u.nickname} <span className="text-xs text-dim">Lv.{u.level}</span></span>
            <TierBadge rp={u.rankPoints} size="sm" />
            <span className="w-16 text-right font-num">{u.rankPoints}</span>
          </div>
        ))}
        {!top.length && <p className="text-sm text-dim">아직 랭크전을 한 사람이 없어요. 첫 번째가 되어 보세요!</p>}
      </section>
    </div>
  )
}
