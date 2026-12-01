import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { MAPS } from '@shared/maps'
import { cx, Empty, ErrorBox, Loading, ScreenHeader } from '@/components/ui'
import { api } from '@/lib/api'

interface Row { matchId: number; mode: string; mapId: string; team: string; result: string | null; kills: number; score: number; redScore: number; blueScore: number; at: string }

/** My recent battles with a replay to watch. */
export default function ReplaysPage() {
  const nav = useNavigate()
  const q = useQuery({ queryKey: ['replays'], queryFn: () => api.get<{ replays: Row[] }>('/replays') })
  return (
    <div className="pb-10">
      <ScreenHeader title="리플레이" sub="REPLAYS" />
      <div className="mx-auto max-w-2xl space-y-2 px-3">
        {q.isLoading ? <Loading /> : q.error ? <ErrorBox error={q.error} onRetry={() => q.refetch()} /> : !q.data?.replays.length ? (
          <Empty icon="📺" title="아직 리플레이가 없어요">전투를 하면 여기에서 다시 볼 수 있어요.</Empty>
        ) : q.data.replays.map((r) => {
          const map = r.mapId.startsWith('custom:') ? { emoji: '🎨', name: '직접 그린 맵' } : MAPS[r.mapId] ?? { emoji: '🗺️', name: r.mapId }
          const res = r.result === 'WIN' ? ['승리', 'bg-ok/25 text-ok'] : r.result === 'LOSS' ? ['패배', 'bg-red/25 text-[#ff9aa6]'] : ['무승부', 'bg-white/10']
          return (
            <button key={r.matchId} onClick={() => nav(`/replay/${r.matchId}`)} className="panel cut-lg flex w-full items-center gap-3 p-3 text-left active:scale-[0.99]">
              <span className="text-3xl">{map.emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{map.name} · {r.mode === 'AI' ? 'AI 대전' : '친구 대전'}</span>
                <span className="block text-xs text-dim">{new Date(r.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · 처치 {r.kills} · 점수 {r.score}</span>
              </span>
              <span className={cx('rounded-lg px-2 py-1 text-xs font-bold', res[1])}>{res[0]}</span>
              <span className="text-xl">▶</span>
            </button>
          )
        })}
        <p className="px-1 pt-1 text-xs text-dim">오래된 리플레이는 자동으로 지워져요.</p>
      </div>
    </div>
  )
}
