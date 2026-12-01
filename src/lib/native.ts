import { Capacitor, SystemBars } from '@capacitor/core'
import { ScreenOrientation } from '@capacitor/screen-orientation'
import { LocalNotifications } from '@capacitor/local-notifications'

/** Things only the Android app can do (all calls are safe no-ops on the website). */
export const isApp = () => Capacitor.isNativePlatform()

/** Battle screens: landscape and full screen (status bar and buttons hidden). */
export async function battleMode(on: boolean) {
  if (!isApp()) return
  try {
    if (on) {
      await ScreenOrientation.lock({ orientation: 'landscape' })
      await SystemBars.hide()
    } else {
      await ScreenOrientation.unlock()
      await SystemBars.show()
    }
  } catch { /* older phones: keep going without it */ }
}

const DAILY_KEY = 'cw:daily-notif'
export const dailyReminderOn = () => {
  try { return localStorage.getItem(DAILY_KEY) !== '0' } catch { return true }
}

/** A daily reminder at 7 pm (attendance, missions, today's drawing theme). */
export async function setDailyReminder(on: boolean) {
  try { localStorage.setItem(DAILY_KEY, on ? '1' : '0') } catch { /* ignore */ }
  if (!isApp()) return false
  try {
    await LocalNotifications.cancel({ notifications: [{ id: 1001 }] })
    if (!on) return true
    const perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') return false
    await LocalNotifications.schedule({
      notifications: [{
        id: 1001,
        title: '🎨 컬러워즈',
        body: '출석 체크하고 오늘의 그림 주제로 무기를 그려 보세요! 미션 보상도 기다려요.',
        schedule: { on: { hour: 19, minute: 0 }, allowWhileIdle: true },
      }],
    })
    return true
  } catch {
    return false
  }
}

/** Called once when the app opens: keeps the daily reminder scheduled if it is turned on. */
export function initNative() {
  if (!isApp()) return
  if (dailyReminderOn()) void setDailyReminder(true)
}
