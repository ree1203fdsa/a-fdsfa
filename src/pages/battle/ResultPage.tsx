import { TierBadge } from '@/pages/play/RankPanel'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, cx } from '@/components/ui'
import { VictoryEffect } from '@/components/VictoryEffect'
import { CountUp, PaintConfetti } from '@/components/Polish'
import { api } from '@/lib/api'
import { sfx } from '@/lib/sound'
import { useBattle } from '@/stores/battle'

export default function ResultPage() {
  const nav = useNavigate()
  const result = useBattle((s) => s.result)
  const init = useBattle((s) => s.init)
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<{ items: { slot: string | null; equipped: boolean; effect: Record<string, unknown> }[] }>('/shop') })
  const victory = shop.data?.items.find((i) => i.slot === 'victory' && i.equipped)?.effect.effect

  useEffect(() => {
    if (!result) return
    const me = useBattle.getState().init?.you
    const won = result.reward?.result ? result.reward.result === 'WIN' : result.winner === result.players.find((p) => p.id === me)?.team
    if (won) sfx.victory()
    else if (result.winner !== 'DRAW') sfx.defeat()
    if (result.reward?.levelUps.length) setTimeout(() => sfx.levelUp(), 600)
  }, [result])

  if (!result || !init) {
    return (
      <div className="bg-arena flex h-[100dvh] flex-col items-center justify-center gap-4">
        <p className="font-display text-2xl">결과가 없어요</p>
        <Button onClick={() => nav('/')}>로비로</Button>
      </div>
    )
  }
  const me = result.players.find((p) => p.id === init.you)
  const outcome = result.reward?.result ?? (result.winner === 'DRAW' ? 'DRAW' : result.winner === me?.team ? 'WIN' : 'LOSS')
  const watched = Boolean(init.spectator)
  if (init.practice) {
    return (
      <div className="bg-arena flex min-h-[100dvh] flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-7xl">🎯</p>
        <h1 className="text-outline font-display text-5xl">연습 끝!</h1>
        <p className="text-dim">전체 피해 {me?.damage ?? 0} · 연습장 기록은 남지 않아요</p>
        <div className="flex w-full max-w-sm gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => { useBattle.getState().reset(); nav('/') }}>로비로</Button>
          <Button className="flex-1" onClick={() => { useBattle.getState().reset(); nav('/play') }}>플레이로</Button>
        </div>
      </div>
    )
  }
  const title = watched ? (result.winner === 'DRAW' ? '무승부' : `${result.winner === 'RED' ? '레드' : '블루'} 팀 승리!`) : outcome === 'WIN' ? '승리!' : outcome === 'LOSS' ? '패배' : '무승부'
  const sorted = [...result.players].sort((a, b) => b.score - a.score)

  return (
    <div className={cx('flex min-h-[100dvh] flex-col items-center gap-5 p-4 pt-10', outcome === 'WIN' ? 'bg-[radial-gradient(ellipse_at_top,#ffd23f55,transparent_60%),linear-gradient(#2a2f8f,#111540)]' : 'bg-arena')}>
      {outcome === 'WIN' && typeof victory === 'string' && <VictoryEffect effect={victory} />}
      {outcome === 'WIN' && !watched && <PaintConfetti />}
      <div className="animate-pop-in text-center">
        <p className="text-7xl">{outcome === 'WIN' ? '🏆' : outcome === 'LOSS' ? '💧' : '🤝'}</p>
        <h1 className={cx('text-outline font-display text-6xl', outcome === 'WIN' ? 'text-accent-2' : outcome === 'LOSS' ? 'text-[#9fb6ff]' : 'text-white')}>{title}</h1>
        <p className="mt-1 text-dim">
          {result.reason === 'elimination' ? (outcome === 'LOSS' ? '우리 팀이 모두 쓰러졌어요' : outcome === 'WIN' ? '상대 팀을 모두 쓰러뜨렸어요' : '양 팀 모두 쓰러졌어요') : result.reason === 'time' ? (init.rule === 'paint' ? '시간 종료 · 칠한 넓이 비교' : '시간 종료 · 점수 비교') : '전투가 중단됐어요'} · {result.durationSec}초
        </p>
      </div>
      <div className="flex items-center gap-4 font-num text-4xl font-bold">
        <span className="animate-slide-l text-red" style={{ animationDelay: '0.15s' }}><CountUp to={result.score.RED} ms={700} delay={150} /></span><span className="text-xl text-dim">vs</span><span className="animate-slide-r text-blue" style={{ animationDelay: '0.15s' }}><CountUp to={result.score.BLUE} ms={700} delay={150} /></span>
      </div>

      {result.reward && (
        <div className="animate-fade-up panel cut-lg w-full max-w-md p-4 text-center" style={{ animationDelay: '0.35s' }}>
          {result.reward.valid ? (
            <>
              <p className="mb-2 font-display text-lg">획득한 보상</p>
              <div className="flex justify-center gap-6 font-num text-2xl font-bold">
                <span>🪙 +<CountUp to={result.reward.coins} delay={500} /></span>
                <span>✨ +<CountUp to={result.reward.xp} delay={650} /> XP</span>
                {Boolean(result.reward.stars) && <span>⭐ +<CountUp to={result.reward.stars ?? 0} delay={800} ms={500} /></span>}
              </div>
              {result.reward.rank && <p className="mt-2 font-display text-lg"><TierBadge rp={result.reward.rank.after} /> <span className={result.reward.rank.delta >= 0 ? 'text-ok' : 'text-[#ff9aa6]'}>{result.reward.rank.delta >= 0 ? '+' : ''}{result.reward.rank.delta} RP</span> <span className="text-sm text-dim">({result.reward.rank.after} RP)</span></p>}
              {result.reward.themed && <p className="mt-2 text-sm font-bold text-[#ffd23f]">🎨 오늘의 주제 무기 보너스! 코인 1.5배 + ⭐1</p>}
              {result.reward.levelUps.length > 0 && <p className="animate-count mt-3 rounded-xl bg-gradient-to-r from-[#ff5fa2] via-[#ffd23f] to-[#3ddc84] px-3 py-2 font-display text-2xl text-[#141a3a]" style={{ animationDelay: '1.1s' }}>🎉 레벨 업! Lv. {result.reward.levelUps.at(-1)}</p>}
            </>
          ) : (
            <p className="text-sm text-dim">{init.players.find((x) => x.id === init.you)?.staff ? '🛡️ 관리자로 플레이한 판이라 보상과 기록이 남지 않아요.' : '전투에 충분히 참여하지 않았거나 중간에 나가서 보상이 없어요.'}</p>
          )}
        </div>
      )}

      <div className="panel cut-lg w-full max-w-md overflow-hidden">
        <div className="grid grid-cols-[1fr_3rem_3rem_4rem] gap-1 bg-white/5 px-3 py-2 text-xs font-bold text-dim">
          <span>플레이어</span><span className="text-center">처치</span><span className="text-center">피해</span><span className="text-right">점수</span>
        </div>
        {sorted.map((p, i) => (
          <div key={p.id} className={cx('animate-fade-up grid grid-cols-[1fr_3rem_3rem_4rem] items-center gap-1 px-3 py-2 text-sm', p.id === init.you && 'bg-accent/15')} style={{ animationDelay: `${0.55 + i * 0.08}s` }}>
            <span className="flex items-center gap-1.5 truncate font-bold">
              <span className={cx('size-2.5 rounded-full', p.team === 'RED' ? 'bg-red' : 'bg-blue')} />{p.id === init.you ? '나' : p.name}
              {p.id === sorted[0]?.id && p.score > 0 && <span className="rounded-md bg-[#ffd23f] px-1.5 text-[10px] font-bold text-[#2a1a00]">👑 MVP</span>}
            </span>
            <span className="text-center font-num">{p.kills}</span>
            <span className="text-center font-num">{p.damage}</span>
            <span className="text-right font-num font-bold">{p.score}</span>
          </div>
        ))}
      </div>

      <div className="flex w-full max-w-md gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => { useBattle.getState().reset(); nav('/') }}>로비로</Button>
        {!watched && <Button variant="secondary" className="flex-1" onClick={() => { const id = result.matchId; useBattle.getState().reset(); nav(`/replay/${id}`) }}>📺 리플레이</Button>}
        <Button className="flex-1" onClick={() => { useBattle.getState().reset(); nav(init.mode === 'AI' ? '/play' : '/play/friends') }}>다시 하기</Button>
      </div>
    </div>
  )
}
