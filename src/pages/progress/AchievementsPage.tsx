import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, cx, Loading, Progress, ScreenHeader } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { sfx } from '@/lib/sound'
import { useAuth } from '@/stores/auth'
import { toast } from '@/stores/toast'

interface Ach { id: string; emoji: string; name: string; desc: string; goal: number; value: number; title: string; coins: number; unlockedAt: string | null }

/** 업적·칭호 */
export default function AchievementsPage() {
  const qc = useQueryClient()
  const refresh = useAuth((s) => s.refresh)
  const q = useQuery({ queryKey: ['achievements'], queryFn: () => api.get<{ title: string | null; list: Ach[] }>('/achievements') })
  async function wear(id: string | null) {
    try {
      await api.post('/achievements/title', { id })
      sfx.click()
      toast.success(id ? '칭호를 바꿨어요!' : '칭호를 뗐어요')
      await Promise.all([qc.invalidateQueries({ queryKey: ['achievements'] }), refresh()])
    } catch (e) { toast.error(errorMessage(e)) }
  }
  if (!q.data) return <div><ScreenHeader title="업적·칭호" sub="ACHIEVEMENTS" /><Loading /></div>
  const done = q.data.list.filter((a) => a.unlockedAt).length
  return (
    <div className="pb-10">
      <ScreenHeader title="업적·칭호" sub="ACHIEVEMENTS" />
      <div className="mx-auto max-w-3xl space-y-3 px-3">
        <section className="panel cut-lg flex flex-wrap items-center gap-3 p-4">
          <span className="text-4xl">🏅</span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl">{done} / {q.data.list.length} 달성</p>
            <p className="text-sm text-dim">지금 칭호: {q.data.title ? <b className="text-[#ffd23f]">「{q.data.title}」</b> : '없음'}</p>
          </div>
          {q.data.title && <Button size="sm" variant="secondary" onClick={() => wear(null)}>칭호 떼기</Button>}
        </section>
        <div className="grid gap-2 sm:grid-cols-2">
          {q.data.list.sort((a, b) => Number(Boolean(b.unlockedAt)) - Number(Boolean(a.unlockedAt))).map((a) => (
            <div key={a.id} className={cx('panel cut-lg flex items-center gap-3 p-3', !a.unlockedAt && 'opacity-75')}>
              <span className={cx('text-4xl', !a.unlockedAt && 'grayscale')}>{a.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{a.name} <span className="text-xs text-dim">🪙{a.coins}</span></p>
                <p className="text-xs text-dim">{a.desc} · 칭호 「{a.title}」</p>
                {!a.unlockedAt && <><Progress value={a.value} max={a.goal} className="mt-1 h-1.5 rounded-full" /><p className="text-right font-num text-[11px] text-dim">{a.value} / {a.goal}</p></>}
              </div>
              {a.unlockedAt && (q.data!.title === a.title ? <span className="text-xs font-bold text-ok">사용 중</span> : <Button size="sm" onClick={() => wear(a.id)}>칭호 쓰기</Button>)}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
