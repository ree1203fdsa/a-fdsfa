// Vercel relay: forwards /api/* to the game server on the home PC (Tailscale Funnel).
// Vercel's own DNS sometimes fails to resolve the ts.net name (DNS_HOSTNAME_NOT_FOUND),
// so this function resolves it through Cloudflare DNS-over-HTTPS and retries on network errors.
import https from 'node:https'
import dns from 'node:dns'

const HOST = 'win-ad7e7nom10o.tail54ba5a.ts.net'
const PORT = 8443
let cached = { ips: [], at: 0 }

async function resolve() {
  if (cached.ips.length && Date.now() - cached.at < 60_000) return cached.ips
  for (const url of [`https://cloudflare-dns.com/dns-query?name=${HOST}&type=A`, `https://dns.google/resolve?name=${HOST}&type=A`]) {
    try {
      const r = await fetch(url, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(3000) })
      const j = await r.json()
      const ips = (j.Answer ?? []).filter((a) => a.type === 1).map((a) => a.data)
      if (ips.length) {
        cached = { ips, at: Date.now() }
        return ips
      }
    } catch { /* try the next resolver */ }
  }
  const sys = await dns.promises.lookup(HOST, { all: true, family: 4 }).catch(() => [])
  return sys.map((a) => a.address)
}

function readBody(req) {
  return new Promise((ok, fail) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => ok(Buffer.concat(chunks)))
    req.on('error', fail)
  })
}

const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'content-length', 'proxy-connection'])

function forward(ip, req, body) {
  return new Promise((ok, fail) => {
    const headers = {}
    for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k.toLowerCase())) headers[k] = v
    headers.host = `${HOST}:${PORT}`
    // Funnel overwrites X-Forwarded-For with this relay's address, so pass the player's own.
    const client = String(req.headers['x-real-ip'] ?? req.headers['x-vercel-forwarded-for'] ?? req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()
    if (client) headers['x-cw-client-ip'] = client
    if (body.length) headers['content-length'] = String(body.length)
    const r = https.request({
      host: HOST, servername: HOST, port: PORT, method: req.method, path: req.url, headers,
      lookup: (_h, opts, cb) => (opts && opts.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)),
      timeout: 25_000,
    }, ok)
    r.on('timeout', () => r.destroy(new Error('timeout')))
    r.on('error', fail)
    r.end(body)
  })
}

/** Original /api/... path: Vercel rewrites /api/* to this function with the path in ?__path=. */
function upstreamPath(req) {
  const u = new URL(req.url, 'http://x')
  const p = u.searchParams.get('__path')
  if (p === null) return req.url
  u.searchParams.delete('__path')
  const qs = u.searchParams.toString()
  return '/api/' + p + (qs ? '?' + qs : '')
}

export default async function handler(req, res) {
  req.url = upstreamPath(req)
  const body = ['GET', 'HEAD'].includes(req.method) ? Buffer.alloc(0) : await readBody(req)
  let lastErr = null
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const ips = await resolve()
      if (!ips.length) throw new Error('dns')
      const up = await forward(ips[attempt % ips.length], req, body)
      res.statusCode = up.statusCode ?? 502
      for (let i = 0; i < up.rawHeaders.length; i += 2) {
        const k = up.rawHeaders[i]
        if (HOP.has(k.toLowerCase())) continue
        const prev = res.getHeader(k)
        res.setHeader(k, prev === undefined ? up.rawHeaders[i + 1] : [].concat(prev, up.rawHeaders[i + 1]))
      }
      up.pipe(res)
      return
    } catch (e) {
      lastErr = e
      cached = { ips: [], at: 0 }
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)))
    }
  }
  res.statusCode = 502
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify({ error: '게임 서버에 연결하지 못했어요. 컴퓨터의 서버가 켜져 있는지 확인해 주세요.', code: 'SERVER_DOWN', detail: String(lastErr?.message ?? lastErr) }))
}
