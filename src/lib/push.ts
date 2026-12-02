import { FIREBASE_CONFIG, FIREBASE_VAPID_KEY } from '@shared/firebase'
import { api } from '@/lib/api'
import { isApp } from '@/lib/native'

const KEY = 'cw:push-token'

/** Web push works in browsers (Chrome, Edge, Samsung Internet, Safari 16.4+ home-screen app), not inside the Android app yet. */
export const pushSupported = () => !isApp() && typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window
export const pushOn = () => { try { return Boolean(localStorage.getItem(KEY)) && Notification.permission === 'granted' } catch { return false } }

/** Asks permission, registers this browser with Firebase and tells our server. */
export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  if (!pushSupported()) return { ok: false, message: '이 브라우저에서는 알림을 받을 수 없어요. 크롬이나 엣지에서 열어 주세요.' }
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return { ok: false, message: '알림이 차단돼 있어요. 주소창 왼쪽 🔒 → 알림 → 허용으로 바꿔 주세요.' }
  const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js')
  const [{ initializeApp, getApps }, m] = await Promise.all([import('firebase/app'), import('firebase/messaging')])
  const app = getApps()[0] ?? initializeApp({ ...FIREBASE_CONFIG, messagingSenderId: FIREBASE_CONFIG.appId.split(':')[1] })
  const token = await m.getToken(m.getMessaging(app), { vapidKey: FIREBASE_VAPID_KEY, serviceWorkerRegistration: reg })
  if (!token) return { ok: false, message: '알림 등록에 실패했어요. 잠시 후 다시 해 주세요.' }
  const r = await api.post<{ serverReady: boolean }>('/push/token', { token, on: true })
  try { localStorage.setItem(KEY, token) } catch { /* ignore */ }
  return { ok: true, message: r.serverReady ? '이 기기에서 알림을 받아요!' : '이 기기를 등록했어요. 운영자가 서버 설정을 마치면 알림이 오기 시작해요.' }
}

export async function disablePush() {
  try {
    const token = localStorage.getItem(KEY)
    if (token) await api.post('/push/token', { token, on: false })
    localStorage.removeItem(KEY)
  } catch { /* ignore */ }
}
