import { savedInvite } from '@/lib/invite'
import { useEffect, useState, type FormEvent } from 'react'
import { googleError, googleIdToken, googleRedirectToken } from '@/lib/firebaseLink'
import { Modal } from '@/components/ui'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, errorMessage } from '@/lib/api'
import { sfx } from '@/lib/sound'
import type { Me } from '@/lib/types'
import { useAuth } from '@/stores/auth'
import { AuthButton, AuthInput, AuthLayout, LockIcon, UserIcon } from './AuthLayout'

const REMEMBER_KEY = 'cw_remember_id'

function readRemembered() {
  try {
    return localStorage.getItem(REMEMBER_KEY) ?? ''
  } catch {
    return ''
  }
}

export default function LoginPage() {
  const nav = useNavigate()
  const loc = useLocation()
  const setUser = useAuth((s) => s.setUser)
  const blocked = useAuth((s) => s.blocked)
  const [username, setUsername] = useState(readRemembered)
  const [password, setPassword] = useState('')
  const rememberId = true
  const stayLoggedIn = true
  const [error, setError] = useState<string | null>(blocked)
  const [loading, setLoading] = useState(false)

  // 구글 로그인
  const [gToken, setGToken] = useState<string | null>(null)
  const [gName, setGName] = useState('')
  const [agree, setAgree] = useState(false)
  const [recovery, setRecovery] = useState<{ code: string; username: string } | null>(null)
  function done(user: Me) {
    sfx.success()
    setUser(user)
    const from = (loc.state as { from?: string } | null)?.from
    nav(from && from !== '/login' ? from : '/', { replace: true })
  }
  async function withGoogleToken(token: string) {
    const r = await api.post<{ user?: Me; needSignup?: boolean; name?: string }>('/auth/google', { idToken: token })
    if (r.user) return done(r.user)
    setGToken(token)
    setGName(r.name ?? '')
  }
  async function googleLogin() {
    setError(null)
    setLoading(true)
    try {
      const t = await googleIdToken()
      if (t) await withGoogleToken(t)
    } catch (err) {
      const m = googleError(err) || errorMessage(err)
      if (m) setError(m)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    googleRedirectToken().then((t) => { if (t) void withGoogleToken(t).catch((err) => setError(errorMessage(err))) }).catch((err) => { const m = googleError(err); if (m) setError(m) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  async function googleSignup() {
    if (!gToken) return
    setLoading(true)
    try {
      const r = await api.post<{ user: Me; recoveryCode: string; username: string }>('/auth/google/register', { idToken: gToken, nickname: gName.trim(), agreeTerms: agree, agreePrivacy: agree, invite: savedInvite() })
      setGToken(null)
      setRecovery({ code: r.recoveryCode, username: r.username })
      setUser(r.user)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!username.trim() || !password) return setError('아이디와 비밀번호를 입력해 주세요.')
    setLoading(true)
    setError(null)
    try {
      const r = await api.post<{ user: Me }>('/auth/login', { username: username.trim(), password, remember: stayLoggedIn })
      try {
        if (rememberId) localStorage.setItem(REMEMBER_KEY, username.trim())
        else localStorage.removeItem(REMEMBER_KEY)
      } catch { /* storage unavailable */ }
      sfx.success()
      setUser(r.user)
      const from = (loc.state as { from?: string } | null)?.from
      nav(from && from !== '/login' ? from : '/', { replace: true })
    } catch (err) {
      sfx.error()
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout subtitle="로그인">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <AuthInput label="아이디" icon={<UserIcon />} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="아이디를 입력하세요" autoFocus={!username} />
        <AuthInput label="비밀번호" icon={<LockIcon />} password autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="비밀번호를 입력하세요" autoFocus={!!username} />
        {error && <p className="animate-shake rounded-xl border border-bad/60 bg-bad/15 px-4 py-2.5 text-sm text-[#ffb3bb]">{error}</p>}
        <AuthButton type="submit" disabled={loading} className="mt-1">
          {loading ? <span className="size-6 animate-spin rounded-full border-[3px] border-white border-t-transparent" /> : (
            <svg viewBox="0 0 24 24" className="size-8" fill="currentColor" aria-hidden><path d="M10 3h9a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-9v-2h9V5h-9z" /><path d="M3 11h9.2l-3.1-3.1 1.4-1.4L16 12l-5.5 5.5-1.4-1.4 3.1-3.1H3z" /></svg>
          )}
          로그인
        </AuthButton>
        <div className="my-1 flex items-center gap-3 font-display text-sm text-white/85">
          <span className="h-px flex-1 bg-white/40" />또는<span className="h-px flex-1 bg-white/40" />
        </div>
        <button type="button" disabled={loading} onClick={() => { sfx.click(); void googleLogin() }} className="mx-auto flex h-12 w-[min(100%,20rem)] items-center justify-center gap-3 rounded-2xl bg-white font-bold text-[#1f1f1f] shadow-lg transition hover:brightness-95 disabled:opacity-60">
          <svg viewBox="0 0 48 48" className="size-6" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          Google로 로그인
        </button>
        <AuthButton type="button" tone="purple" className="mx-auto w-[min(100%,20rem)]" onClick={() => { sfx.click(); nav('/register') }}>
          <svg viewBox="0 0 24 24" className="size-8" fill="currentColor" aria-hidden><circle cx="10" cy="7.5" r="4.5" /><path d="M1 21c0-5 4-8 9-8 1.6 0 3 .3 4.3.9A6 6 0 0 0 13 21z" /><path d="M18 13h2v3h3v2h-3v3h-2v-3h-3v-2h3z" /></svg>
          회원가입
        </AuthButton>
      </form>
      <Modal open={gToken !== null} onClose={() => setGToken(null)} title="구글 계정으로 시작하기">
        <p className="mb-3 text-sm text-dim">이 구글 계정으로 만든 아이디가 없어요. 게임에서 쓸 닉네임만 정하면 바로 시작해요.</p>
        <input value={gName} onChange={(e) => setGName(e.target.value)} maxLength={12} placeholder="닉네임" className="h-12 w-full rounded-xl border-2 border-white/15 bg-black/30 px-3 outline-none focus:border-accent" />
        <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 size-4" /><span>이용약관과 개인정보 처리 안내에 동의해요. (회원가입 화면에서 볼 수 있는 약관과 같아요)</span></label>
        {error && <p className="mt-2 text-sm text-bad">{error}</p>}
        <button disabled={loading || !agree || !gName.trim()} onClick={() => void googleSignup()} className="mt-4 h-12 w-full rounded-2xl bg-gradient-to-b from-[#ffe25a] to-[#f0a400] font-display text-lg text-ink disabled:opacity-50">시작하기</button>
      </Modal>
      <Modal open={recovery !== null} onClose={() => {}} title="🔑 복구 코드를 적어 두세요">
        <p className="text-sm text-dim">구글 계정을 못 쓰게 됐을 때 이 코드로 비밀번호를 새로 만들 수 있어요. 한 번만 보여 줘요.</p>
        <p className="my-3 rounded-xl bg-black/40 p-3 text-center font-mono text-2xl tracking-widest">{recovery?.code}</p>
        <p className="text-xs text-dim">아이디: <b className="font-mono">{recovery?.username}</b></p>
        <button onClick={() => nav('/', { replace: true })} className="mt-4 h-12 w-full rounded-2xl bg-gradient-to-b from-[#ffe25a] to-[#f0a400] font-display text-lg text-ink">적어 뒀어요, 시작!</button>
      </Modal>
    </AuthLayout>
  )
}
