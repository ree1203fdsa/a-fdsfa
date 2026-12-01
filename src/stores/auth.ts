import { create } from 'zustand'
import { api, ApiError } from '@/lib/api'
import type { Me } from '@/lib/types'

interface AuthState {
  user: Me | null
  loaded: boolean
  offline: boolean
  blocked: string | null
  setUser: (u: Me | null) => void
  patch: (p: Partial<Me>) => void
  refresh: () => Promise<Me | null>
  check: () => Promise<Me | null>
  logout: () => Promise<void>
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

// The last signed-in player is remembered on this device, so a short server or network hiccup
// doesn't block the whole app with an error screen: the app opens as usual and reconnects quietly.
const CACHE_KEY = 'cw:me'
function readCache(): Me | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? (JSON.parse(raw) as Me) : null
  } catch {
    return null
  }
}
function writeCache(u: Me | null) {
  try {
    if (u) localStorage.setItem(CACHE_KEY, JSON.stringify(u))
    else localStorage.removeItem(CACHE_KEY)
  } catch {
    /* storage unavailable: nothing to remember */
  }
}

let retryTimer: ReturnType<typeof setTimeout> | null = null
let inflight: Promise<Me | null> | null = null

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  loaded: false,
  offline: false,
  blocked: null,
  setUser: (user) => set({ user, loaded: true, offline: false }),
  patch: (p) => {
    const u = get().user
    if (u) set({ user: { ...u, ...p } })
  },
  refresh: () => {
    // one check at a time: repeated taps or timers share the same attempt
    inflight ??= get().check().finally(() => { inflight = null })
    return inflight
  },
  check: async () => {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
    // A failed request means "server unreachable", not "logged out" — retry before giving up,
    // so a server restart doesn't bounce players to the login screen.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await api.get<{ user: Me | null; blocked?: string }>('/auth/me')
        set({ user: r.user, loaded: true, offline: false, blocked: r.blocked ?? null })
        return r.user
      } catch (e) {
        // the server answered (e.g. maintenance): not a connection problem
        if (e instanceof ApiError && e.status > 0 && e.status < 500) break
        await wait(700 * (attempt + 1))
      }
    }
    const known = get().user ?? readCache()
    if (known) {
      // keep playing with the remembered player and try again in the background
      set({ user: known, loaded: true, offline: false })
      retryTimer = setTimeout(() => void get().refresh(), 5000)
    } else {
      set({ loaded: true, offline: true })
    }
    return known
  },
  logout: async () => {
    try {
      await api.post('/auth/logout')
    } finally {
      set({ user: null })
    }
  },
}))

useAuth.subscribe((s, prev) => {
  if (s.user !== prev.user) writeCache(s.user)
})
