import { weeklyMutator } from '@shared/mutators'
import { RankPanel } from './RankPanel'
import { featureOff, useFeatures } from '@/components/PlayerExtras'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AI_DIFFICULTIES, AI_DIFFICULTY_NAMES, WEAPON_INFO, type AiDifficulty } from '@shared/constants'
import { MAPS, MAP_IDS } from '@shared/maps'
import { Button, cx, Pill, ScreenHeader } from '@/components/ui'
import { api } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import type { WeaponList } from '@/lib/weapons'
import { toast } from '@/stores/toast'

const DIFF_DESC: Record<AiDifficulty, string> = {
  easy: '느리게 반응하고 단순하게 공격해요.', normal: '기본 공격과 방어를 해요.', hard: '피하고 거리를 조절해요.',
  expert: '공격을 읽고 반격해요.', legend: '팀으로 움직이고 약한 적을 노려요.',
}

export default function PlayPage() {
  const nav = useNavigate()
  const [mode, setMode] = useState<'pick' | 'ai' | 'rank'>('pick')
  const [difficulty, setDifficulty] = useState<AiDifficulty>('normal')
  const [mapId, setMapId] = useState('random')
  const myMaps = useQuery({ queryKey: ['maps'], queryFn: () => api.get<{ mine: { id: number; name: string; owner?: string }[]; public: { id: number; name: string; owner?: string }[] }>('/maps') })
  const [teamSize, setTeamSize] = useState<1 | 2>(2)
  const [rule, setRule] = useState<'team' | 'paint' | 'raid'>('team')
  const [queue, setQueue] = useState<number | null>(null)
  const features = useFeatures()
  const [mutator, setMutator] = useState(false)
  const weekly = weeklyMutator()
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(retry.current), [])
  const [starting, setStarting] = useState(false)
  const weapons = useQuery({ queryKey: ['weapons', 'play'], queryFn: () => api.get<WeaponList>('/weapons') })
  const equipped = weapons.data?.weapons.find((w) => w.id === weapons.data?.equippedWeaponId)

  const [qs, setQs] = useSearchParams()
  useEffect(() => {
    const go = qs.get('go')
    if (!go) return
    setQs({}, { replace: true })
    if (go === 'practice') practice()
    if (go === 'easy') { setDifficulty('easy'); setMode('ai') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function practice() {
    setStarting(true)
    getSocket().emit('battle:start-practice', {}, (r: { ok: boolean; error?: string }) => {
      if (!r.ok) {
        setStarting(false)
        toast.error(r.error ?? '연습장을 열지 못했어요.')
      }
    })
  }

  function start() {
    setStarting(true)
    const s = getSocket()
    const timeout = setTimeout(() => {
      setStarting(false)
      toast.error('서버 응답이 없어요. 잠시 후 다시 시도해 주세요.')
    }, 10_000)
    s.emit('battle:start-ai', { difficulty, mapId, teamSize, rule, mutator }, (r: { ok: boolean; error?: string; queue?: number }) => {
      clearTimeout(timeout)
      if (!r.ok && r.queue) {
        // 서버 부하 보호: wait in line and try again by itself
        setQueue(r.queue)
        retry.current = setTimeout(start, 5000)
        return
      }
      setQueue(null)
      if (!r.ok) {
        setStarting(false)
        toast.error(r.error ?? '전투를 시작하지 못했어요.')
      }
      // On success the server sends battle:init and the battle screen opens by itself.
    })
  }

  if (queue) {
    return (
      <div className="bg-arena grid min-h-[100dvh] place-items-center p-6 text-center">
        <div className="panel cut-lg max-w-sm space-y-3 p-6">
          <p className="animate-pulse text-6xl">⏳</p>
          <p className="font-display text-2xl">지금 사람이 많아요</p>
          <p className="text-dim">대기 <b className="text-white">{queue}번째</b>예요. 자리가 나면 저절로 시작돼요.</p>
          <Button variant="secondary" onClick={() => { clearTimeout(retry.current); setQueue(null); setStarting(false) }}>그만 기다리기</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-arena min-h-[100dvh]">
      <ScreenHeader title="플레이" sub="SELECT MODE" onBack={mode !== 'pick' ? () => setMode('pick') : undefined} />
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        {mode === 'rank' ? <RankPanel /> : mode === 'pick' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <button onClick={() => nav('/play/friends')} className="gloss relative flex flex-col items-start gap-2 overflow-hidden rounded-3xl bg-gradient-to-br from-[#ff6b7c] to-[#c81e3a] p-6 text-left">
              <span className="text-6xl">👫</span>
              <span className="text-outline font-display text-3xl">친구와 플레이</span>
              <span className="text-sm font-bold">방을 만들고 6자리 코드로 친구를 불러요. 최대 4명, 2대2 팀전!</span>
              <Pill className="bg-white/25 text-white">최대 4명</Pill>
            </button>
            <button onClick={() => nav('/story')} className="gloss relative flex flex-col items-start gap-2 overflow-hidden rounded-3xl bg-gradient-to-br from-[#3ddc84] to-[#1a7f4b] p-6 text-left sm:col-span-2">
              <span className="text-6xl">📖</span>
              <span className="text-outline font-display text-3xl">스토리 모드</span>
              <span className="text-sm font-bold">물감이 사라진 세상을 구하는 모험! 3장 12스테이지, 보스도 나와요.</span>
            </button>
            {!featureOff(features, 'ranked') && <button onClick={() => setMode('rank')} className="gloss relative flex flex-col items-start gap-2 overflow-hidden rounded-3xl bg-gradient-to-br from-[#c77dff] to-[#5b1fd6] p-6 text-left sm:col-span-2">
              <span className="text-6xl">🏆</span>
              <span className="text-outline font-display text-3xl">랭크전</span>
              <span className="text-sm font-bold">비슷한 실력의 사람과 자동으로 1대1! 이기면 티어가 올라가요. 브론즈 → 실버 → 골드 → 다이아 → 마스터</span>
            </button>}
            <button onClick={() => setMode('ai')} className="gloss relative flex flex-col items-start gap-2 overflow-hidden rounded-3xl bg-gradient-to-br from-[#5cb6ff] to-[#1a5fd6] p-6 text-left">
              <span className="text-6xl">🤖</span>
              <span className="text-outline font-display text-3xl">AI와 플레이</span>
              <span className="text-sm font-bold">혼자서 AI와 대결해요. 쉬움부터 전설까지 5단계!</span>
              <Pill className="bg-white/25 text-white">1명 + AI</Pill>
            </button>
            {!featureOff(features, 'practice') && <button onClick={practice} disabled={starting} className="gloss relative flex flex-col items-start gap-2 overflow-hidden rounded-3xl bg-gradient-to-br from-[#ffd23f] to-[#f08a00] p-6 text-left text-[#2a1a00] sm:col-span-2">
              <span className="text-6xl">🎯</span>
              <span className="font-display text-3xl">연습장</span>
              <span className="text-sm font-bold">움직이지 않는 허수아비로 내 무기의 피해량을 시험해요. 기록과 보상은 없어요.</span>
            </button>}
          </div>
        ) : (
          <>
            <section className="panel cut-lg p-4">
              <h3 className="mb-2 font-display text-lg">⚔️ 내 무기</h3>
              {equipped ? (
                <div className="flex items-center gap-3">
                  <img src={equipped.previewPng} alt="" className="size-14 rounded-lg bg-white object-contain" />
                  <div className="flex-1">
                    <p className="font-display text-lg">{equipped.name}</p>
                    <p className="text-xs text-dim">{WEAPON_INFO[equipped.type].emoji} {WEAPON_INFO[equipped.type].name} · 특수: {WEAPON_INFO[equipped.type].specialName}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => nav('/inventory')}>바꾸기</Button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 text-sm text-dim">
                  장착한 무기가 없어서 연습용 검으로 싸워요.
                  <Button size="sm" variant="secondary" onClick={() => nav('/workshop')}>무기 만들기</Button>
                </div>
              )}
            </section>
            <section className="panel cut-lg space-y-2 p-4">
              <h3 className="font-display text-lg">🎚️ AI 난이도</h3>
              <div className="grid grid-cols-5 gap-1.5">
                {AI_DIFFICULTIES.map((d, i) => (
                  <button key={d} onClick={() => setDifficulty(d)} className={cx('rounded-xl border-2 py-2 text-sm font-bold', difficulty === d ? 'border-accent bg-accent/20' : 'border-white/10 bg-white/5')}>
                    <span className="text-[10px] tracking-tighter">{'⭐'.repeat(i + 1)}</span><br />{AI_DIFFICULTY_NAMES[d]}
                  </button>
                ))}
              </div>
              <p className="text-xs text-dim">{DIFF_DESC[difficulty]} 어려울수록 보상이 많아요.</p>
            </section>
            <section className="panel cut-lg space-y-2 p-4">
              <h3 className="font-display text-lg">🗺️ 맵</h3>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {['random', ...MAP_IDS].map((m) => (
                  <button key={m} onClick={() => setMapId(m)} className={cx('rounded-xl border-2 py-2 text-sm font-bold', mapId === m ? 'border-accent bg-accent/20' : 'border-white/10 bg-white/5')}>
                    <span className="text-2xl">{m === 'random' ? '🎲' : MAPS[m].emoji}</span><br />{m === 'random' ? '무작위' : MAPS[m].name}
                  </button>
                ))}
              </div>
              {(myMaps.data?.mine.length || myMaps.data?.public.length) ? (
                <>
                  <p className="pt-1 text-xs font-bold text-dim">🎨 직접 그린 맵</p>
                  <div className="flex flex-wrap gap-1.5">
                    {[...(myMaps.data?.mine ?? []), ...(myMaps.data?.public ?? [])].map((m) => (
                      <button key={m.id} onClick={() => setMapId(`custom:${m.id}`)} className={cx('rounded-xl border-2 px-2.5 py-1.5 text-sm font-bold', mapId === `custom:${m.id}` ? 'border-accent bg-accent/20' : 'border-white/10 bg-white/5')}>
                        🎨 {m.name}{m.owner && <span className="ml-1 text-xs text-dim">by {m.owner}</span>}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
              <button onClick={() => nav('/maps')} className="text-sm font-bold text-accent underline">🗺️ 맵 제작소에서 나만의 맵 그리기</button>
            </section>
            <section className="panel cut-lg space-y-2 p-4">
              <h3 className="font-display text-lg">🎮 게임 방식</h3>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {([['team', '⚔️ 팀 대전', '상대 팀을 모두 쓰러뜨리면 승리'], ['paint', '🖌️ 색칠 땅따먹기', '바닥을 더 넓게 칠한 팀이 승리'], ['raid', '👹 보스 레이드', '거대한 물감 괴물을 쓰러뜨리면 승리 (보상 많음)']] as const).filter(([v]) => !featureOff(features, v)).map(([v, l, d]) => (
                  <button key={v} onClick={() => setRule(v)} className={cx('rounded-xl border-2 px-2 py-2 text-left', rule === v ? 'border-accent bg-accent/20' : 'border-white/10 bg-white/5')}>
                    <span className="block text-sm font-bold">{l}</span>
                    <span className="block text-xs text-dim">{d}</span>
                  </button>
                ))}
              </div>
            </section>
            <button onClick={() => setMutator(!mutator)} className={cx('panel cut-lg flex w-full items-center gap-3 p-4 text-left', mutator && '!border-[#ffd23f]')}>
              <span className="text-3xl">🎲</span>
              <span className="min-w-0 flex-1"><b className="block">이번 주 이벤트 규칙: {weekly.name}</b><span className="text-xs text-dim">{weekly.desc} · 코인 20% 더</span></span>
              <span className={cx('rounded-lg px-2 py-1 text-sm font-bold', mutator ? 'bg-[#ffd23f] text-[#2a1a00]' : 'bg-white/10')}>{mutator ? 'ON' : 'OFF'}</span>
            </button>
            <section className="panel cut-lg space-y-2 p-4">
              <h3 className="font-display text-lg">👥 팀 구성</h3>
              <div className="grid grid-cols-2 gap-1.5">
                {([[2, '2대2 (나 + AI 팀원 vs AI 2명)'], [1, '1대1 (나 vs AI 1명)']] as const).map(([n, l]) => (
                  <button key={n} onClick={() => setTeamSize(n)} className={cx('rounded-xl border-2 py-2.5 text-sm font-bold', teamSize === n ? 'border-accent bg-accent/20' : 'border-white/10 bg-white/5')}>{l}</button>
                ))}
              </div>
            </section>
            <Button size="xl" className="w-full" loading={starting} onClick={start}>⚔️ 전투 시작!</Button>
          </>
        )}
      </div>
    </div>
  )
}
