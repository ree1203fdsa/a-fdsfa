export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, message: string, code: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response | null = null
  // A momentary gateway hiccup (502/503/504 or a dropped connection) is retried a couple of times.
  const tries = 5
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      res = await fetch('/api' + path, {
        method,
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-requested-with': 'colorwars' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      if (![502, 503, 504].includes(res.status) || attempt === tries - 1) break
    } catch {
      if (attempt === tries - 1) throw new ApiError(0, '연결이 잠깐 끊겼어요. 잠시 후 다시 해 주세요.', 'NETWORK')
    }
    await wait(500 * (attempt + 1))
  }
  if (!res) throw new ApiError(0, '연결이 잠깐 끊겼어요. 잠시 후 다시 해 주세요.', 'NETWORK')
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    if (res.status >= 500 || res.status === 0) throw new ApiError(res.status, '서버가 잠시 응답하지 않아요. 잠시 후 다시 시도해 주세요.', 'SERVER_DOWN')
  }
  if (res.status === 202 && (data as { pending?: boolean } | null)?.pending) {
    const msg = (data as { message?: string }).message ?? '승인 요청을 보냈어요.'
    window.dispatchEvent(new CustomEvent('cw:pending', { detail: msg }))
    throw new ApiError(202, msg, 'PENDING_APPROVAL')
  }
  if (!res.ok) {
    const d = (data ?? {}) as { error?: string; code?: string }
    if (res.status === 401 && d.code === 'UNAUTHORIZED') window.dispatchEvent(new Event('cw:unauthorized'))
    if (d.code === 'MAINTENANCE') window.dispatchEvent(new CustomEvent('cw:maintenance', { detail: d.error ?? '점검 중이에요.' }))
    throw new ApiError(res.status, d.error ?? '알 수 없는 오류가 생겼어요.', d.code ?? 'ERROR')
  }
  return data as T
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown = {}) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown = {}) => request<T>('PATCH', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
}

export const errorMessage = (e: unknown) => (e instanceof ApiError && e.code === 'PENDING_APPROVAL' ? '' : e instanceof Error ? e.message : '알 수 없는 오류가 생겼어요.')
