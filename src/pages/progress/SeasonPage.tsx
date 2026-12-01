import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, cx, ErrorBox, Loading, Progress, ScreenHeader } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { useCountdown } from '@/lib/hooks'
import { sfx } from '@/lib/sound'
import { useAuth } from '@/stores/auth'
import { toast } from '@/stores/toast'

interface Reward { tier: number; coins: number; xp: number; gems: number; itemId: string | null; label: string; emoji: string; slot: string | null }
interface SeasonData {
  season: { key: string; number: number; name: string; endsAt: string }
  stars: number; tier: number; claimed: number[]; starsPerTier: number; rewards: Reward[]
}

const SLOT_EMOJI: Record<string, string> = { hat: '🎩', glasses: '🕶️', accessory: '🏅', hair: '💇', top: '🛡️', back: '🐉' }

export default function SeasonPage() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const refresh = useAuth((s) => s.refresh)
  const q = useQuery({ queryKey: ['season'], queryFn: () => api.get<SeasonData>('/season') })
  const left = useCountdown(q.data?.season.endsAt)
  const [busy, setBusy] = useState<number | 'all' | null>(null)
  const current = useRef<HTMLLIElement>(null)

  // scroll the track to where the player is
  useEffect(() => {
    if (q.data) current.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [q.data?.season.key]) // eslint-disable-line react-hooks/exhaustive-deps

  async function claim(tier?: number) {
    setBusy(tier ?? 'all')
    try {
      const r = await api.post<{ coins: number; xp: number; gems: number; items: string[]; tiers: number[] }>('/season/claim', tier ? { tier } : {})
      sfx.coin()
      const parts = [r.coins && `🪙 +${r.coins}`, r.xp && `✨ +${r.xp} XP`, r.gems && `💎 +${r.gems}`, ...r.items.map((i) => `🎁 ${i}`)].filter(Boolean)
      toast.coin(`${r.tiers.length}단계 보상 획득! ${parts.join(' · ')}`)
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['season'] }), qc.invalidateQueries({ queryKey: ['shop'] })])
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  if (q.isLoading) return <div><ScreenHeader title="시즌 패스" sub="SEASON PASS" /><Loading /></div>
  if (q.error || !q.data) return <div><ScreenHeader title="시즌 패스" sub="SEASON PASS" /><div className="p-4"><ErrorBox error={q.error} onRetry={() => q.refetch()} /></div></div>

  const d = q.data
  const max = d.rewards.length
  const inTier = d.tier >= max ? d.starsPerTier : d.stars % d.starsPerTier
  const ready = d.rewards.filter((r) => r.tier <= d.tier && !d.claimed.includes(r.tier)).length

  return (
    <div className="pb-10">
      <ScreenHeader title="시즌 패스" sub="SEASON PASS" />
      <div className="mx-auto max-w-2xl space-y-3 px-3">
        <section className="panel cut-lg overflow-hidden">
          <div className="bg-gradient-to-r from-[#ff5fa2] via-[#ffd23f] to-[#3ddc84] p-4 text-[#141a3a]">
            <p className="text-xs font-bold">남은 기간 {left}</p>
            <p className="font-display text-3xl">🌈 {d.season.name}</p>
            <p className="text-sm font-bold">별을 모아 {max}단계 보상을 모두 받아 보세요!</p>
          </div>
          <div className="space-y-2 p-4">
            <div className="flex items-end justify-between">
              <p className="font-display text-2xl">{d.tier >= max ? '🏆 모두 달성!' : `${d.tier}단계`}</p>
              <p className="font-num text-sm text-dim">⭐ {d.stars}개 {d.tier < max && `· 다음 단계까지 ${d.starsPerTier - inTier}개`}</p>
            </div>
            <Progress value={inTier} max={d.starsPerTier} className="h-3 rounded-full" color="bg-[#ffd23f]" />
            <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
              <span className="rounded-xl bg-white/5 py-2">⚔️ 승리 <b className="text-[#ffd23f]">⭐3</b><br />무승부 ⭐2 · 패배 ⭐1</span>
              <span className="rounded-xl bg-white/5 py-2">🎯 미션 보상 받기<br /><b className="text-[#ffd23f]">⭐2</b></span>
              <span className="rounded-xl bg-white/5 py-2">📅 출석 체크<br /><b className="text-[#ffd23f]">⭐1</b></span>
            </div>
            <div className="flex gap-2 pt-1">
              <Button className="flex-1" onClick={() => nav('/play')}>⚔️ 별 모으러 가기</Button>
              {ready > 0 && <Button className="flex-1" variant="secondary" loading={busy === 'all'} onClick={() => claim()}>🎁 {ready}개 모두 받기</Button>}
            </div>
          </div>
        </section>

        <ul className="space-y-2">
          {d.rewards.map((r) => {
            const reached = r.tier <= d.tier
            const got = d.claimed.includes(r.tier)
            const big = Boolean(r.itemId)
            return (
              <li key={r.tier} ref={r.tier === Math.min(max, d.tier + 1) ? current : undefined}
                className={cx('panel cut-lg flex items-center gap-3 p-3', big && 'border-2 border-[#ffd23f]/60', !reached && 'opacity-60')}>
                <div className={cx('grid size-11 shrink-0 place-items-center rounded-xl font-display text-lg', reached ? 'bg-[#ffd23f] text-[#141a3a]' : 'bg-white/10')}>{r.tier}</div>
                <span className={cx('text-3xl', big && 'animate-float')}>{r.itemId ? SLOT_EMOJI[r.slot ?? ''] ?? '🎁' : r.emoji}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{r.label}{r.gems > 0 && <span className="ml-1 text-[#9fe9ff]">+💎{r.gems}</span>}</p>
                  <p className="text-xs text-dim">{big ? `시즌 한정 꾸미기${r.coins ? ` + ${r.coins}코인` : ''}` : `별 ${r.tier * d.starsPerTier}개 모으면`}</p>
                </div>
                {got ? (
                  <span className="text-sm font-bold text-ok">✔ 받음</span>
                ) : reached ? (
                  <Button size="sm" loading={busy === r.tier} onClick={() => claim(r.tier)}>받기</Button>
                ) : (
                  <span className="text-lg">🔒</span>
                )}
              </li>
            )
          })}
        </ul>
        <p className="px-1 text-xs text-dim">시즌은 매달 1일에 새로 시작해요. 받은 꾸미기는 계속 가질 수 있지만, 모은 별과 단계는 새 시즌에 처음부터 다시 시작해요.</p>
      </div>
    </div>
  )
}
