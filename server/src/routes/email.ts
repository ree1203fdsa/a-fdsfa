import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { checkPassword } from '../../../shared/text.ts'
import { prisma } from '../db.ts'
import { bad, conflict, parse, rateLimit } from '../http.ts'
import { meView, sha256 } from '../auth.ts'
import { notify } from '../services/economy.ts'
import { codeMail, mailReady, sendMail } from '../services/mail.ts'
import { verifiedEmailFromToken } from '../services/firebaseAuth.ts'
import { firebaseReady } from '../../../shared/firebase.ts'

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[A-Za-z]{2,}$/
const CODE_MIN = 15
const mask = (e: string) => e.replace(/^(.{1,2})[^@]*(@.*)$/, (_m, a: string, b: string) => `${a}***${b}`)
const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')

async function issue(userId: number, kind: 'VERIFY' | 'RESET', email: string) {
  // one live code per user and kind
  await prisma.emailCode.updateMany({ where: { userId, kind, usedAt: null }, data: { usedAt: new Date() } })
  const code = newCode()
  await prisma.emailCode.create({ data: { userId, kind, email, codeHash: sha256(`${userId}:${kind}:${code}`), expiresAt: new Date(Date.now() + CODE_MIN * 60_000) } })
  return code
}

/** Checks a code; wrong guesses count, 5 wrong tries burn it. */
async function consume(userId: number, kind: 'VERIFY' | 'RESET', code: string) {
  const row = await prisma.emailCode.findFirst({ where: { userId, kind, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { id: 'desc' } })
  if (!row) throw bad('코드가 없거나 시간이 지났어요. 코드를 다시 받아 주세요.')
  if (row.codeHash !== sha256(`${userId}:${kind}:${code.trim()}`)) {
    const attempts = row.attempts + 1
    await prisma.emailCode.update({ where: { id: row.id }, data: { attempts, ...(attempts >= 5 ? { usedAt: new Date() } : {}) } })
    throw bad(attempts >= 5 ? '코드를 너무 많이 틀렸어요. 코드를 다시 받아 주세요.' : `코드가 맞지 않아요. (${5 - attempts}번 더 시도할 수 있어요)`)
  }
  await prisma.emailCode.update({ where: { id: row.id }, data: { usedAt: new Date() } })
  return row
}

async function deliver(to: string, title: string, intro: string, code: string) {
  const m = codeMail(title, intro, code)
  try {
    await sendMail(to, `[컬러워즈] ${title}`, m.text, m.html)
  } catch (e) {
    console.error('[mail]', e instanceof Error ? e.message : e)
    throw bad(mailReady() ? '메일을 보내지 못했어요. 주소를 확인하거나 잠시 후 다시 시도해 주세요.' : '아직 메일 발송이 설정되지 않았어요. 운영진에게 문의해 주세요.', 'MAIL_FAILED')
  }
}

// ── for logged-in players: register / verify / remove an email ──
export const emailMeRouter = Router()

emailMeRouter.get('/', (req, res) => {
  const u = req.user!
  res.json({ email: u.email ? mask(u.email) : null, verified: u.emailVerified, mailReady: mailReady(), firebase: firebaseReady() })
})

emailMeRouter.post('/', rateLimit('email-set', 6, 3600_000), async (req, res) => {
  const body = parse(z.object({ email: z.string().trim().toLowerCase().max(254), password: z.string() }), req.body)
  const u = req.user!
  if (!EMAIL_RE.test(body.email)) throw bad('이메일 주소 형식이 올바르지 않아요.')
  if (!(await bcrypt.compare(body.password, u.passwordHash))) throw bad('비밀번호가 올바르지 않아요.')
  const taken = await prisma.user.findFirst({ where: { email: body.email, emailVerified: true, NOT: { id: u.id } } })
  if (taken) throw conflict('다른 계정에서 이미 인증한 이메일이에요.')
  const code = await issue(u.id, 'VERIFY', body.email)
  await deliver(body.email, '이메일 인증 코드', `${u.nickname}님, 컬러워즈 계정에 이 이메일을 연결하려면 아래 코드를 입력해 주세요.`, code)
  res.json({ ok: true, sentTo: mask(body.email) })
})

emailMeRouter.post('/verify', rateLimit('email-verify', 20, 3600_000), async (req, res) => {
  const { code } = parse(z.object({ code: z.string().trim().regex(/^\d{6}$/, '6자리 숫자 코드를 입력해 주세요.') }), req.body)
  const u = req.user!
  const row = await consume(u.id, 'VERIFY', code)
  const taken = await prisma.user.findFirst({ where: { email: row.email, NOT: { id: u.id } } })
  if (taken?.emailVerified) throw conflict('다른 계정에서 이미 인증한 이메일이에요.')
  if (taken) await prisma.user.update({ where: { id: taken.id }, data: { email: null, emailVerified: false } })
  const fresh = await prisma.user.update({ where: { id: u.id }, data: { email: row.email, emailVerified: true } })
  await notify(prisma, u.id, 'SECURITY', '이메일이 인증되었어요', '비밀번호를 잊으면 이 이메일로 다시 찾을 수 있어요.')
  res.json({ ok: true, user: meView(fresh) })
})

async function proven(idToken: string) {
  try {
    return await verifiedEmailFromToken(idToken)
  } catch (e) {
    console.warn('[firebase token]', e instanceof Error ? e.message : e)
    throw bad('이메일 확인 정보가 올바르지 않거나 시간이 지났어요. 메일의 링크를 다시 받아 주세요.')
  }
}

// Firebase email link: the player clicked the link Google mailed them, so they own this address.
emailMeRouter.post('/firebase', rateLimit('email-firebase', 20, 3600_000), async (req, res) => {
  const { idToken } = parse(z.object({ idToken: z.string().min(20).max(4096) }), req.body)
  const u = req.user!
  const email = await proven(idToken)
  const taken = await prisma.user.findFirst({ where: { email, NOT: { id: u.id } } })
  if (taken?.emailVerified) throw conflict('다른 계정에서 이미 인증한 이메일이에요.')
  if (taken) await prisma.user.update({ where: { id: taken.id }, data: { email: null, emailVerified: false } })
  const fresh = await prisma.user.update({ where: { id: u.id }, data: { email, emailVerified: true } })
  await notify(prisma, u.id, 'SECURITY', '이메일이 인증되었어요', '비밀번호를 잊으면 이 이메일로 다시 찾을 수 있어요.')
  res.json({ ok: true, user: meView(fresh) })
})

emailMeRouter.delete('/', async (req, res) => {
  const u = req.user!
  await prisma.user.update({ where: { id: u.id }, data: { email: null, emailVerified: false } })
  res.json({ ok: true })
})

// ── for players who forgot their password ──
export const emailResetRouter = Router()

emailResetRouter.post('/request', rateLimit('email-reset', 5, 3600_000), async (req, res) => {
  const { username } = parse(z.object({ username: z.string().trim().toLowerCase().min(1).max(40) }), req.body)
  const u = await prisma.user.findFirst({ where: { OR: [{ username }, { email: username }], deletedAt: null } })
  // Same answer whether or not the account exists, so nobody can probe accounts.
  if (u?.email && u.emailVerified) {
    const code = await issue(u.id, 'RESET', u.email)
    await deliver(u.email, '비밀번호 재설정 코드', `${u.nickname}님, 비밀번호를 다시 정하려면 아래 코드를 입력해 주세요.`, code)
  }
  res.json({ ok: true, message: '인증된 이메일이 있는 계정이라면 메일로 코드를 보냈어요. 메일함(스팸함 포함)을 확인해 주세요.', mailReady: mailReady() })
})

// Firebase email link reset: the link proves the email, then the player picks a new password.
emailResetRouter.post('/firebase', rateLimit('email-reset-firebase', 20, 3600_000), async (req, res) => {
  const body = parse(z.object({ idToken: z.string().min(20).max(4096), password: z.string(), confirm: z.string() }), req.body)
  const email = await proven(body.idToken)
  const u = await prisma.user.findFirst({ where: { email, emailVerified: true, deletedAt: null } })
  if (!u) throw bad('이 이메일로 인증된 계정이 없어요. 설정에서 이메일을 인증한 계정만 이 방법을 쓸 수 있어요.')
  const e = checkPassword(body.password, u.username)
  if (e) throw bad(e)
  if (body.password !== body.confirm) throw bad('새 비밀번호 확인이 일치하지 않아요.')
  await prisma.$transaction([
    prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(body.password, 10), failedLogins: 0, lockedUntil: null } }),
    prisma.session.deleteMany({ where: { userId: u.id } }),
  ])
  await notify(prisma, u.id, 'SECURITY', '이메일로 비밀번호를 다시 정했어요', '모든 기기에서 로그아웃되었어요. 본인이 아니라면 운영진에게 알려 주세요.')
  res.json({ ok: true, username: u.username })
})

// tells the reset page whether the email has an account (only after the link proved ownership)
emailResetRouter.post('/firebase/check', rateLimit('email-reset-firebase', 20, 3600_000), async (req, res) => {
  const { idToken } = parse(z.object({ idToken: z.string().min(20).max(4096) }), req.body)
  const email = await proven(idToken)
  const u = await prisma.user.findFirst({ where: { email, emailVerified: true, deletedAt: null }, select: { username: true } })
  res.json({ found: Boolean(u), username: u?.username ?? null })
})

emailResetRouter.post('/confirm', rateLimit('email-reset-confirm', 20, 3600_000), async (req, res) => {
  const body = parse(z.object({ username: z.string().trim().toLowerCase(), code: z.string().trim(), password: z.string(), confirm: z.string() }), req.body)
  const u = await prisma.user.findFirst({ where: { OR: [{ username: body.username }, { email: body.username }], deletedAt: null } })
  if (!u) throw bad('코드가 없거나 시간이 지났어요. 코드를 다시 받아 주세요.')
  const e = checkPassword(body.password, u.username)
  if (e) throw bad(e)
  if (body.password !== body.confirm) throw bad('새 비밀번호 확인이 일치하지 않아요.')
  await consume(u.id, 'RESET', body.code)
  await prisma.$transaction([
    prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(body.password, 10), failedLogins: 0, lockedUntil: null } }),
    prisma.session.deleteMany({ where: { userId: u.id } }),
  ])
  await notify(prisma, u.id, 'SECURITY', '이메일로 비밀번호를 다시 정했어요', '모든 기기에서 로그아웃되었어요. 본인이 아니라면 운영진에게 알려 주세요.')
  res.json({ ok: true })
})

