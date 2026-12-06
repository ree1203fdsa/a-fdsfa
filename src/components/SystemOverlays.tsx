import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { getSocket } from '@/lib/socket'
import { sfx } from '@/lib/sound'
import { useAuth } from '@/stores/auth'
import { toast } from '@/stores/toast'

interface Alert { title: string; message: string; level: 'info' | 'warning' | 'danger'; at: string }

/** 점검 모드 screen and 긴급 알림 popups pushed by the admin center. */
export function SystemOverlays() {
  const user = useAuth((s) => s.user)
  const { pathname } = useLocation()
  const [maint, setMaint] = useState<{ message: string } | null>(null)
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [replaced, setReplaced] = useState(false)

  useEffect(() => {
    const check = () => fetch('/api/status').then((r) => r.json()).then((j: { maintenance: { message: string } | null }) => setMaint(j.maintenance)).catch(() => {})
    void check()
    const t = setInterval(check, 60_000)
    const onApi = (e: Event) => setMaint({ message: (e as CustomEvent<string>).detail })
    window.addEventListener('cw:maintenance', onApi)
    return () => {
      clearInterval(t)
      window.removeEventListener('cw:maintenance', onApi)
    }
  }, [])

  useEffect(() => {
    if (!user) return
    const s = getSocket()
    const onMaint = (m: { message: string } | null) => setMaint(m)
    const onAlert = (a: Alert) => {
      sfx.error()
      setAlerts((x) => [...x.slice(-2), a])
    }
    const onReplaced = () => setReplaced(true)
    // 랭크전 상대 알림 (turned on in the 랭크전 panel)
    const onSomeone = () => {
      sfx.click()
      toast.info('🏆 지금 랭크전 상대를 찾는 사람이 있어요! 플레이 → 랭크전에서 바로 붙을 수 있어요.')
    }
    const sendWatch = () => { if (localStorage.getItem('cw:rankWatch') === '1') s.emit('rank:watch', { on: true }) }
    sendWatch()
    s.on('connect', sendWatch)
    s.on('rank:someone', onSomeone)
    s.on('maintenance', onMaint)
    s.on('admin:alert', onAlert)
    s.on('session:replaced', onReplaced)
    return () => {
      s.off('maintenance', onMaint)
      s.off('admin:alert', onAlert)
      s.off('session:replaced', onReplaced)
      s.off('connect', sendWatch)
      s.off('rank:someone', onSomeone)
    }
  }, [user])

  const staff = Boolean(user?.isStaff)
  const showMaint = maint && !staff && !pathname.startsWith('/admin')
  const top = alerts.at(-1)

  return (
    <>
      {showMaint && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-[linear-gradient(#2f63f0,#5470e0)] p-6 text-center text-white">
          <div className="max-w-md rounded-[1.75rem] border-2 border-[#ffd23f]/70 bg-[#121a3d]/90 p-8 shadow-2xl">
            <p className="text-6xl">🛠️</p>
            <h1 className="mt-3 font-display text-3xl">점검 중이에요</h1>
            <p className="mt-3 whitespace-pre-line text-white/90">{maint.message}</p>
            <button onClick={() => location.reload()} className="mt-6 rounded-2xl border-2 border-[#8fd3ff] bg-gradient-to-b from-[#4fb8ff] to-[#1565e0] px-6 py-3 font-display text-lg">다시 확인하기</button>
          </div>
        </div>
      )}
      {maint && staff && !pathname.startsWith('/admin') && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[80] bg-[#ff9f1c] py-1 text-center text-xs font-bold text-[#2a1a00]">🛠️ 점검 모드 중 · 운영진이라 들어와 있어요</div>
      )}
      {replaced && (
        <div className="fixed inset-0 z-[96] grid place-items-center bg-[linear-gradient(#2f63f0,#5470e0)] p-6 text-center text-white">
          <div className="max-w-md rounded-[1.75rem] border-2 border-[#ffd23f]/70 bg-[#121a3d]/90 p-8 shadow-2xl">
            <p className="text-6xl">📱</p>
            <h1 className="mt-3 font-display text-3xl">다른 기기에서 접속했어요</h1>
            <p className="mt-3 text-white/90">같은 아이디로 다른 기기에서 게임을 열어서, 여기는 잠시 멈췄어요. 한 아이디는 한 기기에서만 플레이할 수 있어요.</p>
            <button onClick={() => { setReplaced(false); getSocket().connect() }} className="mt-6 rounded-2xl border-2 border-[#8fd3ff] bg-gradient-to-b from-[#4fb8ff] to-[#1565e0] px-6 py-3 font-display text-lg">여기서 계속하기</button>
            <p className="mt-2 text-xs text-white/60">누르면 다른 기기 쪽이 멈춰요.</p>
          </div>
        </div>
      )}
      {top && (
        <div className="fixed inset-0 z-[95] grid place-items-center bg-black/60 p-6" onClick={() => setAlerts((x) => x.slice(0, -1))}>
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md animate-pop-in rounded-[1.75rem] border-[3px] p-6 text-center text-white shadow-2xl ${top.level === 'danger' ? 'border-[#ff3b4e] bg-[#3a0d16]' : top.level === 'warning' ? 'border-[#ffd23f] bg-[#2a2208]' : 'border-[#4fb8ff] bg-[#121a3d]'}`}
          >
            <p className="text-5xl">{top.level === 'danger' ? '🚨' : top.level === 'warning' ? '⚠️' : '💬'}</p>
            <h2 className="mt-2 font-display text-2xl">{top.title}</h2>
            <p className="mt-2 whitespace-pre-line text-white/90">{top.message}</p>
            <p className="mt-2 text-xs text-white/50">운영진 알림 · {new Date(top.at).toLocaleTimeString('ko-KR')}</p>
            <button onClick={() => setAlerts((x) => x.slice(0, -1))} className="mt-4 rounded-2xl bg-white/15 px-6 py-2.5 font-display hover:bg-white/25">확인</button>
          </div>
        </div>
      )}
    </>
  )
}
