/** 화면 오류 보고: sends a screen error to the server's admin error list (each message once per visit). */
const sent = new Set<string>()
const NOISE = /ResizeObserver|dynamically imported module|Importing a module script failed|Failed to fetch|Load failed|NetworkError|AbortError|cancelled/i

export function reportError(err: unknown) {
  const e = err instanceof Error ? err : new Error(String(err))
  if (!e.message || NOISE.test(e.message) || sent.has(e.message) || sent.size > 20) return
  sent.add(e.message)
  void fetch('/api/client-error', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'colorwars' },
    body: JSON.stringify({ message: e.message, stack: (e.stack ?? '').split('\n').slice(0, 8).join('\n'), path: location.pathname }),
  }).catch(() => {})
}

export function watchErrors() {
  window.addEventListener('error', (ev) => reportError(ev.error ?? ev.message))
  window.addEventListener('unhandledrejection', (ev) => reportError(ev.reason))
}
