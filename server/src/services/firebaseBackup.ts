import { promises as fs } from 'node:fs'
import path from 'node:path'
import { SignJWT, importPKCS8 } from 'jose'
import { Prisma } from '../generated/prisma/client.ts'
import { prisma } from '../db.ts'

/**
 * Firebase 자동 백업: every 30 minutes the game data is copied to the Firebase Realtime Database
 * (/backup/<table>/<id>). The game keeps reading and writing this computer's database as before.
 *
 * Needs server/data/firebase-admin.json (Firebase console → 프로젝트 설정 → 서비스 계정 → 새 비공개 키 생성).
 * For safety, nothing is uploaded while the database is still readable by anyone (test-mode rules).
 */
const DB_URL = 'https://cool-d3c2d-default-rtdb.asia-southeast1.firebasedatabase.app'
const KEY_FILE = path.resolve(import.meta.dirname, '../../data/firebase-admin.json')
const EVERY_MS = 30 * 60 * 1000

/** Tables never copied: login sessions, one-time codes, IP history and reset requests. */
const SKIP = new Set(['Session', 'EmailCode', 'LoginHistory', 'PasswordResetRequest'])
/** Fields never copied (secrets, or big images that can be redrawn from the strokes). */
const DROP_FIELDS = new Set(['tokenHash', 'codeHash', 'previewPng'])

export const backupStatus: { at: string | null; ok: boolean; message: string; rows: number } = { at: null, ok: false, message: '아직 백업하지 않았어요.', rows: 0 }

interface ServiceAccount { client_email: string; private_key: string }

let token: { value: string; until: number } | null = null
async function accessToken(sa: ServiceAccount) {
  if (token && token.until > Date.now() + 60_000) return token.value
  const now = Math.floor(Date.now() / 1000)
  const jwt = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(await importPKCS8(sa.private_key, 'RS256'))
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  })
  if (!r.ok) throw new Error(`Google 인증 실패 (${r.status})`)
  const j = (await r.json()) as { access_token: string; expires_in: number }
  token = { value: j.access_token, until: Date.now() + j.expires_in * 1000 }
  return token.value
}

/** Firebase keys can't contain . $ # [ ] / */
const safeKey = (k: unknown) => String(k).replace(/[.$#[\]/]/g, '_')

function clean(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) {
    if (DROP_FIELDS.has(k) || v === null || v === undefined) continue
    out[k] = v instanceof Date ? v.toISOString() : typeof v === 'bigint' ? Number(v) : v
  }
  return out
}

export async function runBackup() {
  const sa = await fs.readFile(KEY_FILE, 'utf8').then((t) => JSON.parse(t) as ServiceAccount, () => null)
  if (!sa) {
    Object.assign(backupStatus, { ok: false, message: 'Firebase 서비스 계정 키(server/data/firebase-admin.json)가 없어서 백업하지 않았어요.' })
    return
  }
  // never upload while anyone on the internet can read the database
  const open = await fetch(`${DB_URL}/.json?shallow=true`).then((r) => r.ok, () => false)
  if (open) {
    Object.assign(backupStatus, { ok: false, message: 'Firebase 데이터베이스가 누구나 읽을 수 있게 열려 있어서 백업하지 않았어요. 규칙을 잠가 주세요.' })
    console.warn('[backup] skipped: the Firebase database rules are public')
    return
  }
  const auth = await accessToken(sa)
  let rows = 0
  const counts: Record<string, number> = {}
  for (const model of Object.values(Prisma.ModelName)) {
    if (SKIP.has(model)) continue
    const delegate = (prisma as unknown as Record<string, { findMany: () => Promise<Record<string, unknown>[]> }>)[model.charAt(0).toLowerCase() + model.slice(1)]
    if (!delegate?.findMany) continue
    const list = await delegate.findMany()
    const data: Record<string, unknown> = {}
    list.forEach((r, i) => { data[safeKey(r.id ?? r.userId ?? i)] = clean(r) })
    const res = await fetch(`${DB_URL}/backup/${model}.json`, { method: 'PUT', headers: { authorization: `Bearer ${auth}` }, body: JSON.stringify(data) })
    if (!res.ok) throw new Error(`${model} 올리기 실패 (${res.status})`)
    counts[model] = list.length
    rows += list.length
  }
  const at = new Date().toISOString()
  await fetch(`${DB_URL}/backup/_meta.json`, { method: 'PUT', headers: { authorization: `Bearer ${auth}` }, body: JSON.stringify({ at, rows, counts }) })
  Object.assign(backupStatus, { at, ok: true, message: `백업 완료 (${rows.toLocaleString()}줄)`, rows })
  console.log(`[backup] done: ${rows} rows`)
}

export function startBackups() {
  const go = () => runBackup().catch((e) => {
    Object.assign(backupStatus, { ok: false, message: `백업 실패: ${e instanceof Error ? e.message : e}` })
    console.error('[backup]', e)
  })
  setTimeout(go, 60_000)
  setInterval(go, EVERY_MS)
}
