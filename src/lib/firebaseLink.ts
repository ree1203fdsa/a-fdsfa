import { FIREBASE_CONFIG } from '@shared/firebase'

const STORE = 'cw_email_link'

async function auth() {
  const [{ initializeApp, getApps }, a] = await Promise.all([import('firebase/app'), import('firebase/auth')])
  const app = getApps()[0] ?? initializeApp(FIREBASE_CONFIG)
  const au = a.getAuth(app)
  au.languageCode = 'ko'
  return { au, a }
}

/** Asks Firebase (Google) to mail a one-time sign-in link to this address. */
export async function sendEmailLink(email: string, mode: 'verify' | 'reset') {
  const { au, a } = await auth()
  await a.sendSignInLinkToEmail(au, email, { url: `${location.origin}/email-link?mode=${mode}`, handleCodeInApp: true })
  try {
    localStorage.setItem(STORE, email)
  } catch { /* storage unavailable: the link page will ask for the address */ }
}

/** 관리자 2단계 로그인: the link brings the admin back to the admin login page. */
export async function sendAdminLink(email: string, pending: string) {
  const { au, a } = await auth()
  await a.sendSignInLinkToEmail(au, email, { url: `${location.origin}/admin/login?pending=${encodeURIComponent(pending)}`, handleCodeInApp: true })
  try {
    localStorage.setItem(STORE, email)
  } catch { /* the page will ask for the address */ }
}

export function rememberedEmail() {
  try {
    return localStorage.getItem(STORE)
  } catch {
    return null
  }
}

/** On the page the link opens: proves the address and returns a short-lived ID token for our server. */
export async function finishEmailLink(email: string): Promise<string | null> {
  const { au, a } = await auth()
  if (!a.isSignInWithEmailLink(au, location.href)) return null
  const cred = await a.signInWithEmailLink(au, email, location.href)
  const token = await cred.user.getIdToken()
  await a.signOut(au)
  try {
    localStorage.removeItem(STORE)
  } catch { /* ignore */ }
  return token
}

/** Friendly Korean text for Firebase errors. */
export function linkError(e: unknown) {
  const code = (e as { code?: string })?.code ?? ''
  if (code.includes('invalid-email')) return '이메일 주소 형식이 올바르지 않아요.'
  if (code.includes('invalid-action-code') || code.includes('expired')) return '링크가 이미 쓰였거나 시간이 지났어요. 메일을 다시 받아 주세요.'
  if (code.includes('too-many-requests') || code.includes('quota')) return '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.'
  if (code.includes('unauthorized-continue-uri') || code.includes('unauthorized-domain')) return '이 사이트 주소가 Firebase에 등록되지 않았어요. 운영진에게 알려 주세요.'
  if (code.includes('operation-not-allowed')) return 'Firebase에서 이메일 링크 로그인이 아직 켜지지 않았어요. 운영진에게 알려 주세요.'
  return e instanceof Error ? e.message : '알 수 없는 오류가 생겼어요.'
}

/**
 * 구글 로그인: opens Google's sign-in and returns a short-lived ID token for our server.
 * Popups don't work inside the Android app, so there (or when a popup is blocked) it uses a full-page redirect;
 * the login page then picks the result up with googleRedirectToken().
 */
export async function googleIdToken(): Promise<string | null> {
  const { au, a } = await auth()
  const provider = new a.GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  const native = Boolean((window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.())
  if (native) {
    await a.signInWithRedirect(au, provider)
    return null
  }
  try {
    const cred = await a.signInWithPopup(au, provider)
    const token = await cred.user.getIdToken()
    await a.signOut(au)
    return token
  } catch (e) {
    const code = (e as { code?: string })?.code ?? ''
    if (code.includes('popup-blocked') || code.includes('operation-not-supported')) {
      await a.signInWithRedirect(au, provider)
      return null
    }
    throw e
  }
}

/** After a redirect sign-in: the token, or null when the page wasn't opened by one. */
export async function googleRedirectToken(): Promise<string | null> {
  const { au, a } = await auth()
  const r = await a.getRedirectResult(au)
  if (!r) return null
  const token = await r.user.getIdToken()
  await a.signOut(au)
  return token
}

export function googleError(e: unknown) {
  const code = (e as { code?: string })?.code ?? ''
  if (code.includes('popup-closed') || code.includes('cancelled-popup')) return ''
  if (code.includes('operation-not-allowed')) return 'Firebase에서 구글 로그인이 아직 켜지지 않았어요. 운영진에게 알려 주세요.'
  if (code.includes('unauthorized-domain')) return '이 사이트 주소가 Firebase에 등록되지 않았어요. 운영진에게 알려 주세요.'
  return linkError(e)
}
