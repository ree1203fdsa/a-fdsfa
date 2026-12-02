import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Button, ScreenHeader } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { sfx } from '@/lib/sound'
import { useAuth } from '@/stores/auth'
import { toast } from '@/stores/toast'

/** 오늘의 그림 주제 (the admin may have picked it, so it comes from the server). */
export function useTodayTheme() {
  return useQuery({ queryKey: ['theme-today'], queryFn: () => api.get<{ date: string; word: string; emoji: string; hint: string }>('/theme/today'), staleTime: 10 * 60_000 }).data
}

const QUIET = ['/battle', '/workshop', '/admin', '/replay', '/login', '/register', '/forgot']

/** 설문 조사 and 업데이트 소식 popups (once each, never during battles or drawing). */
export function PlayerPopups() {
  const user = useAuth((s) => s.user)
  const { pathname } = useLocation()
  const quiet = !user || QUIET.some((p) => pathname.startsWith(p))
  const survey = useQuery({ queryKey: ['survey-active'], queryFn: () => api.get<{ survey: { id: number; question: string; options: string[] } | null }>('/surveys/active'), enabled: !quiet, staleTime: 5 * 60_000 })
  const note = useQuery({ queryKey: ['patch-latest'], queryFn: () => api.get<{ note: { id: number; title: string; body: string } | null }>('/patch-notes/latest'), enabled: !quiet, staleTime: 10 * 60_000 })
  const [seenNote, setSeenNote] = useState(() => { try { return Number(localStorage.getItem('cw:patch-seen') ?? 0) } catch { return 0 } })
  const [skipSurvey, setSkipSurvey] = useState<number | null>(null)
  const qc = useQueryClient()
  if (quiet) return null
  const n = note.data?.note
  if (n && n.id > seenNote) {
    const close = () => { try { localStorage.setItem('cw:patch-seen', String(n.id)) } catch { /* ignore */ } setSeenNote(n.id) }
    return (
      <div className="fixed inset-0 z-[85] grid place-items-center bg-black/60 p-5" onClick={close}>
        <div onClick={(e) => e.stopPropagation()} className="panel cut-lg w-full max-w-md animate-pop-in space-y-3 p-6">
          <p className="text-center text-5xl">✨</p>
          <h2 className="text-center font-display text-2xl">새로운 기능! {n.title}</h2>
          <p className="max-h-[50vh] overflow-y-auto whitespace-pre-line text-sm text-white/90">{n.body}</p>
          <Button className="w-full" onClick={close}>확인했어요</Button>
        </div>
      </div>
    )
  }
  const s = survey.data?.survey
  if (s && skipSurvey !== s.id) {
    const answer = async (choice: number) => {
      try {
        await api.post(`/surveys/${s.id}/answer`, { choice })
        sfx.success()
        toast.success('답해 줘서 고마워요!')
      } catch (e) { toast.error(errorMessage(e)) }
      setSkipSurvey(s.id)
      void qc.invalidateQueries({ queryKey: ['survey-active'] })
    }
    return (
      <div className="fixed bottom-4 left-1/2 z-[85] w-[min(26rem,92vw)] -translate-x-1/2 animate-pop-in">
        <div className="panel cut-lg space-y-2 p-4">
          <p className="text-xs font-bold text-accent">📮 운영팀 설문</p>
          <p className="font-display text-lg">{s.question}</p>
          <div className="grid grid-cols-2 gap-1.5">{s.options.map((o, i) => <Button key={i} size="sm" variant="secondary" onClick={() => void answer(i)}>{o}</Button>)}</div>
          <button className="w-full text-center text-xs text-dim" onClick={() => setSkipSurvey(s.id)}>나중에 할게요</button>
        </div>
      </div>
    )
  }
  return null
}

/** 쿠폰 입력 */
export default function CouponPage() {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const refresh = useAuth((s) => s.refresh)
  useEffect(() => { const c = new URLSearchParams(location.search).get('code'); if (c) setCode(c.toUpperCase()) }, [])
  async function redeem() {
    setBusy(true)
    try {
      const r = await api.post<{ coins: number; xp: number; gems: number; item: string | null }>('/coupons/redeem', { code })
      sfx.coin()
      toast.coin(['🎁 쿠폰 사용 완료!', r.coins && `🪙 +${r.coins}`, r.gems && `💎 +${r.gems}`, r.xp && `✨ +${r.xp}`, r.item && '꾸미기 아이템'].filter(Boolean).join(' '))
      setCode('')
      void refresh()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="pb-10">
      <ScreenHeader title="쿠폰 입력" sub="COUPON" />
      <div className="mx-auto max-w-md space-y-3 px-3">
        <div className="panel cut-lg space-y-3 p-5 text-center">
          <p className="text-5xl">🎁</p>
          <p className="text-sm text-dim">운영팀이 알려 준 쿠폰 코드를 입력하면 선물을 받아요.</p>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={20} placeholder="쿠폰 코드" className="h-12 w-full rounded-xl border-2 border-white/15 bg-black/30 px-3 text-center font-mono text-xl tracking-widest outline-none focus:border-accent" />
          <Button size="lg" className="w-full" loading={busy} disabled={code.trim().length < 4} onClick={redeem}>받기</Button>
        </div>
      </div>
    </div>
  )
}

/** 기능 스위치: which features the admins have turned off (from the home data). */
export function useFeatures(): Record<string, boolean> {
  const q = useQuery({ queryKey: ['features'], queryFn: () => api.get<{ features?: Record<string, boolean> }>('/home').then((h) => h.features ?? {}), staleTime: 60_000 })
  return q.data ?? {}
}
export const featureOff = (f: Record<string, boolean>, key: string) => f[key] === false
