import { promises as fs } from 'node:fs'
import path from 'node:path'
import { SignJWT, importPKCS8 } from 'jose'
import { prisma } from '../db.ts'

/**
 * 휴대폰·PC 알림 (Firebase Cloud Messaging, HTTP v1).
 * Uses the same service-account key as the Firebase backup: server/data/firebase-admin.json.
 * Without that file nothing is sent (the in-game notifications still work).
 */
const KEY_FILE = path.resolve(import.meta.dirname, '../../data/firebase-admin.json')
const PROJECT = 'cool-d3c2d'
/** Notification kinds that also go to the phone/PC. */
const PUSH_TYPES = new Set(['ROOM_INVITE', 'FRIEND_REQUEST', 'FRIEND_ACCEPT', 'REWARD', 'MISSION_DONE', 'SYSTEM', 'SECURITY', 'ADMIN', 'GUILD'])
const LINKS: Record<string, string> = { ROOM_INVITE: '/play/friends', FRIEND_REQUEST: '/friends', FRIEND_ACCEPT: '/friends', REWARD: '/mail', MISSION_DONE: '/missions', ADMIN: '/admin/approvals' }

let token: { value: string; until: number } | null = null
async function accessToken() {
  if (token && token.until > Date.now() + 60_000) return token.value
  const sa = await fs.readFile(KEY_FILE, 'utf8').then((t) => JSON.parse(t) as { client_email: string; private_key: string }, () => null)
  if (!sa) return null
  const now = Math.floor(Date.now() / 1000)
  const jwt = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuer(sa.client_email).setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now).setExpirationTime(now + 3600).sign(await importPKCS8(sa.private_key, 'RS256'))
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) })
  if (!r.ok) return null
  const j = (await r.json()) as { access_token: string; expires_in: number }
  token = { value: j.access_token, until: Date.now() + j.expires_in * 1000 }
  return token.value
}

export async function pushReady() {
  return Boolean(await fs.access(KEY_FILE).then(() => true, () => false))
}

/** Sends a notification to every device the player turned push on for. */
export async function sendPush(userId: number, type: string, title: string, body: string) {
  if (!PUSH_TYPES.has(type)) return
  const tokens = await prisma.pushToken.findMany({ where: { userId } })
  if (!tokens.length) return
  const auth = await accessToken()
  if (!auth) return
  const origin = process.env.PUBLIC_SITE ?? 'https://a-fdsfa.vercel.app'
  for (const t of tokens) {
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message: { token: t.token, notification: { title, body: body.slice(0, 180) }, webpush: { fcm_options: { link: origin + (LINKS[type] ?? '/notifications') }, notification: { icon: origin + '/favicon.svg' } } } }),
    }).catch(() => null)
    // the device unsubscribed or the token expired
    if (r && (r.status === 404 || r.status === 400)) await prisma.pushToken.delete({ where: { token: t.token } }).catch(() => {})
  }
}
