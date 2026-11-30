import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Field, PasswordField } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { finishEmailLink, linkError, rememberedEmail } from '@/lib/firebaseLink'
import type { Me } from '@/lib/types'
import { useAuth } from '@/stores/auth'
import { AuthLayout } from './AuthLayout'

/** Page the Firebase email link opens: finishes 이메일 인증 or 이메일로 비밀번호 찾기. */
export default function EmailLinkPage() {
  const [params] = useSearchParams()
  const mode = params.get('mode') === 'reset' ? 'reset' : 'verify'
  const nav = useNavigate()
  const user = useAuth((s) => s.user)
  const [email, setEmail] = useState(rememberedEmail() ?? '')
  const [needEmail, setNeedEmail] = useState(!rememberedEmail())
  const [token, setToken] = useState<string | null>(null)
  const [state, setState] = useState<'working' | 'ask' | 'reset' | 'done' | 'error'>(rememberedEmail() ? 'working' : 'ask')
  const [msg, setMsg] = useState<string | null>(null)
  const [username, setUsername] = useState<string | null>(null)
  const [pw, setPw] = useState({ password: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const started = useRef(false)

  async function prove(addr: string) {
    setState('working')
    setMsg(null)
    try {
      const t = await finishEmailLink(addr.trim())
      if (!t) {
        setState('error')
        setMsg('이 주소는 이메일 링크가 아니에요. 메일에 온 링크를 눌러 주세요.')
        return
      }
      setToken(t)
      if (mode === 'verify') {
        if (!useAuth.getState().user) {
          setState('error')
          setMsg('로그인되어 있지 않아요. 게임에 로그인한 같은 브라우저에서 링크를 열거나, 로그인 후 설정에서 다시 인증해 주세요.')
          return
        }
        const r = await api.post<{ user: Me }>('/me/email/firebase', { idToken: t })
        useAuth.getState().setUser(r.user)
        setState('done')
        setMsg(`${addr.trim()} 이메일을 인증했어요! 이제 비밀번호를 잊어도 이 이메일로 찾을 수 있어요.`)
      } else {
        const r = await api.post<{ found: boolean; username: string | null }>('/auth/email-reset/firebase/check', { idToken: t })
        if (!r.found) {
          setState('error')
          setMsg('이 이메일로 인증된 계정이 없어요. 설정에서 이메일을 인증한 계정만 이 방법을 쓸 수 있어요.')
          return
        }
        setUsername(r.username)
        setState('reset')
      }
    } catch (e) {
      setState('error')
      setMsg((e as { code?: string })?.code ? linkError(e) : errorMessage(e))
    }
  }

  useEffect(() => {
    if (started.current || needEmail) return
    started.current = true
    void prove(email)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needEmail])

  async function reset(e: FormEvent) {
    e.preventDefault()
    if (!token) return
    setBusy(true)
    try {
      await api.post('/auth/email-reset/firebase', { idToken: token, ...pw })
      useAuth.getState().setUser(null)
      setState('done')
      setMsg('비밀번호를 다시 정했어요! 안전을 위해 모든 기기에서 로그아웃됐어요. 새 비밀번호로 로그인해 주세요.')
    } catch (err) {
      setMsg(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout subtitle={mode === 'reset' ? '비밀번호 다시 정하기' : '이메일 인증'} welcome={false}>
      {state === 'ask' && (
        <form onSubmit={(e) => { e.preventDefault(); setNeedEmail(false); started.current = true; void prove(email) }} className="flex flex-col gap-4">
          <p className="text-sm text-white/80">다른 기기나 브라우저에서 링크를 열었네요. 확인을 위해 링크를 받은 이메일 주소를 한 번 더 입력해 주세요.</p>
          <Field label="이메일 주소" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          <Button type="submit" size="lg" disabled={!email.trim()}>확인하기</Button>
        </form>
      )}
      {state === 'working' && <p className="py-8 text-center font-display text-xl">이메일을 확인하는 중...</p>}
      {state === 'reset' && (
        <form onSubmit={reset} className="flex flex-col gap-4">
          <p className="text-sm text-white/80">이메일 확인이 끝났어요. <b className="text-[#ffd23f]">{username}</b> 계정의 새 비밀번호를 정해 주세요.</p>
          <PasswordField label="새 비밀번호" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} autoComplete="new-password" placeholder="영문+숫자 8자 이상" />
          <PasswordField label="새 비밀번호 확인" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" />
          {msg && <p className="rounded-xl border border-bad/60 bg-bad/15 px-4 py-2.5 text-sm text-[#ffb3bb]">{msg}</p>}
          <Button type="submit" size="lg" loading={busy} disabled={!pw.password || !pw.confirm}>비밀번호 바꾸기</Button>
        </form>
      )}
      {(state === 'done' || state === 'error') && (
        <div className="flex flex-col gap-4 text-center">
          <p className="text-5xl">{state === 'done' ? '✅' : '⚠️'}</p>
          <p className="text-sm text-white/90">{msg}</p>
          {state === 'done' && mode === 'verify' && <Button onClick={() => nav('/settings?tab=account')}>설정으로 가기</Button>}
          {(state === 'error' || mode === 'reset') && <Link to={user ? '/' : '/login'}><Button className="w-full">{user ? '로비로' : '로그인하러 가기'}</Button></Link>}
        </div>
      )}
    </AuthLayout>
  )
}
