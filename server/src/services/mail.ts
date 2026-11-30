import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import nodemailer, { type Transporter } from 'nodemailer'

/**
 * Mail settings live in server/data/mail.json (never committed):
 * { "host": "smtp.gmail.com", "port": 465, "user": "you@gmail.com", "pass": "16자리 앱 비밀번호", "from": "컬러워즈 <you@gmail.com>" }
 * Environment variables MAIL_HOST / MAIL_PORT / MAIL_USER / MAIL_PASS / MAIL_FROM work too.
 */
interface MailConfig { host: string; port: number; user: string; pass: string; from: string }

const FILE = path.resolve(import.meta.dirname, '../../data/mail.json')
let transporter: Transporter | null = null
let loadedAt = 0
let config: MailConfig | null = null

function load(): MailConfig | null {
  if (Date.now() - loadedAt < 30_000) return config
  loadedAt = Date.now()
  let c: Partial<MailConfig> = {}
  try {
    if (existsSync(FILE)) c = JSON.parse(readFileSync(FILE, 'utf8')) as Partial<MailConfig>
  } catch { /* bad file → treated as not configured */ }
  const host = process.env.MAIL_HOST ?? c.host ?? 'smtp.gmail.com'
  const user = process.env.MAIL_USER ?? c.user
  const pass = process.env.MAIL_PASS ?? c.pass
  const next = user && pass ? { host, port: Number(process.env.MAIL_PORT ?? c.port ?? 465), user, pass: String(pass).replace(/\s/g, ''), from: process.env.MAIL_FROM ?? c.from ?? `컬러워즈 <${user}>` } : null
  if (JSON.stringify(next) !== JSON.stringify(config)) {
    config = next
    transporter = next ? nodemailer.createTransport({ host: next.host, port: next.port, secure: next.port === 465, auth: { user: next.user, pass: next.pass } }) : null
  }
  return config
}

export const mailReady = () => Boolean(load())

export async function sendMail(to: string, subject: string, text: string, html: string) {
  const c = load()
  if (!c || !transporter) throw new Error('MAIL_NOT_CONFIGURED')
  await transporter.sendMail({ from: c.from, to, subject, text, html })
}

/** Simple branded mail with a big 6-digit code. */
export function codeMail(title: string, intro: string, code: string) {
  const text = `${title}\n\n${intro}\n\n인증 코드: ${code}\n\n15분 안에 입력해 주세요. 본인이 요청하지 않았다면 이 메일을 무시해 주세요.\n\n- 컬러워즈`
  const html = `<div style="font-family:sans-serif;max-width:420px;margin:auto;padding:24px;border-radius:16px;background:#121a3d;color:#fff">
  <h2 style="margin:0 0 8px">🎨 컬러워즈</h2>
  <p style="margin:0 0 4px;font-size:18px;font-weight:bold">${title}</p>
  <p style="color:#cfd6ff">${intro}</p>
  <p style="font-size:34px;letter-spacing:8px;font-weight:bold;background:#ffd23f;color:#2a1a00;text-align:center;border-radius:12px;padding:12px">${code}</p>
  <p style="color:#9aa3d9;font-size:12px">15분 안에 입력해 주세요. 본인이 요청하지 않았다면 이 메일을 무시해 주세요.</p>
</div>`
  return { text, html }
}
