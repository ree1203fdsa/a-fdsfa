import { live } from './config.ts'
import crypto from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { prisma, parseJson } from '../db.ts'
import { HttpError } from '../http.ts'
import { adminLog, notify } from './economy.ts'
import { emitToUser } from './hub.ts'

/**
 * 관리자 일 3등급
 *  - super    👑 ree1203(최고 관리자)만 할 수 있어요.
 *  - approval ✋ 운영자가 하면 "승인 요청"이 되고, 최고 관리자가 승인해야 실제로 실행돼요. 최고 관리자는 바로 실행.
 *  - free     ✅ 권한 있는 운영자가 바로 해요.
 * 최고 관리자는 관리자 센터에서 등급을 바꿀 수 있어요 (permission settings).
 */
export type Tier = 'super' | 'approval' | 'free'

export const ADMIN_ACTIONS = {
  // 회원
  'user.suspend': { name: '회원 기간 정지·해제', group: '회원', tier: 'free' },
  'user.profile': { name: '회원 닉네임·소개 수정', group: '회원', tier: 'free' },
  'user.ban': { name: '회원 영구 정지', group: '회원', tier: 'approval' },
  'user.coins': { name: '코인 지급·회수', group: '회원', tier: 'approval' },
  'user.xp': { name: '경험치 지급·회수', group: '회원', tier: 'approval' },
  'user.role': { name: '운영진 등급 바꾸기', group: '회원', tier: 'super' },
  'user.tag': { name: '회원 태그·메모', group: '회원', tier: 'free' },
  'user.recovery': { name: '계정 복구(비밀번호·복구 코드)', group: '회원', tier: 'free' },
  'user.kick': { name: '접속자 내보내기', group: '회원', tier: 'free' },
  'user.mute': { name: '채팅 금지', group: '회원', tier: 'free' },
  'reward.bulk': { name: '단체 보상 보내기', group: '회원', tier: 'approval' },
  'mail.send': { name: '우편 보내기(보상 포함)', group: '회원', tier: 'approval' },
  // 무기·상점
  'weapon.hide': { name: '무기·그림 숨기기', group: '무기·상점', tier: 'free' },
  'weapon.edit': { name: '무기 능력치 수정', group: '무기·상점', tier: 'approval' },
  'weapon.delete': { name: '무기 삭제', group: '무기·상점', tier: 'approval' },
  'weapon.give': { name: '무기 지급', group: '무기·상점', tier: 'approval' },
  'shop.edit': { name: '상점 상품 추가·수정·삭제', group: '무기·상점', tier: 'approval' },
  'shop.refund': { name: '구매 환불', group: '무기·상점', tier: 'approval' },
  'coupon.edit': { name: '쿠폰 코드 만들기·끄기', group: '무기·상점', tier: 'approval' },
  // 게임
  'game.config': { name: '전투·보상 설정', group: '게임', tier: 'approval' },
  'game.balance': { name: '무기 밸런스 배율', group: '게임', tier: 'approval' },
  'game.ai': { name: 'AI 난이도 조절', group: '게임', tier: 'approval' },
  'season.edit': { name: '시즌 보상 수정·별 지급', group: '게임', tier: 'approval' },
  'event.edit': { name: '이벤트 만들기·예약(코인 배율·할인)', group: '게임', tier: 'approval' },
  'mission.edit': { name: '미션 관리', group: '게임', tier: 'free' },
  'contest.edit': { name: '무기 대회·토너먼트 운영', group: '게임', tier: 'free' },
  'tournament.reward': { name: '토너먼트 우승 보상 지급', group: '게임', tier: 'approval' },
  'theme.edit': { name: '오늘의 주제 정하기', group: '게임', tier: 'free' },
  'map.manage': { name: '유저 맵 숨기기·추천', group: '게임', tier: 'free' },
  'live.endBattle': { name: '전투 강제 종료', group: '게임', tier: 'free' },
  'live.closeRoom': { name: '방 해산', group: '게임', tier: 'free' },
  // 소통
  'notice.edit': { name: '공지 쓰기', group: '소통', tier: 'free' },
  'notice.alert': { name: '긴급 알림 보내기', group: '소통', tier: 'free' },
  'banner.edit': { name: '메인 화면 배너', group: '소통', tier: 'free' },
  'words.edit': { name: '금지어·자동 제재', group: '소통', tier: 'free' },
  'chat.manage': { name: '채팅 기록·지우기', group: '소통', tier: 'free' },
  'survey.edit': { name: '설문 조사', group: '소통', tier: 'free' },
  'patch.edit': { name: '업데이트 소식', group: '소통', tier: 'free' },
  'report.handle': { name: '신고·문의 처리', group: '소통', tier: 'free' },
  // 시스템
  'sheet.edit': { name: '데이터 시트 값 고치기', group: '시스템', tier: 'approval' },
  'server.maintenance': { name: '점검 모드', group: '시스템', tier: 'approval' },
  'backup.now': { name: '지금 백업하기', group: '시스템', tier: 'free' },
  'backup.restore': { name: '백업으로 되돌리기', group: '시스템', tier: 'super' },
  'server.schedule': { name: '서버 일정(자동 재시작·점검 예약)', group: '시스템', tier: 'super' },
  'log.undo': { name: '관리자 기록 되돌리기', group: '시스템', tier: 'super' },
  'perm.edit': { name: '권한·등급표 바꾸기', group: '시스템', tier: 'super' },
  'admin.2fa': { name: '관리자 2단계 로그인 설정', group: '시스템', tier: 'super' },
  'feature.toggle': { name: '기능 스위치 켜고 끄기', group: '시스템', tier: 'approval' },
  'amount.rules': { name: '금액 기준 승인 규칙', group: '시스템', tier: 'super' },
  'alerts.edit': { name: '이상 상황 알림 기준', group: '시스템', tier: 'super' },
  'ip.ban': { name: '접속 차단 목록', group: '시스템', tier: 'approval' },
  'server.load': { name: '서버 부하 보호', group: '시스템', tier: 'approval' },
  'config.import': { name: '설정 가져오기', group: '시스템', tier: 'super' },
  'staff.temp': { name: '임시 운영자 지정', group: '운영진', tier: 'super' },
  'staff.memo': { name: '운영진 메모판', group: '운영진', tier: 'free' },
  'user.bulk': { name: '회원 여러 명 한 번에 처리', group: '회원', tier: 'approval' },
  'message.send': { name: '1:1 운영 메시지', group: '회원', tier: 'free' },
  'gifts.edit': { name: '기념일·복귀 자동 선물 설정', group: '회원', tier: 'approval' },
  'reply.templates': { name: '답변 문구 모음', group: '소통', tier: 'free' },
  'alert.schedule': { name: '공지·알림 예약', group: '소통', tier: 'free' },
  'trash.restore': { name: '휴지통에서 되살리기', group: '시스템', tier: 'free' },
  'ai.flag': { name: '그림 자동 검사 처리', group: '무기·상점', tier: 'free' },
  'rewards.plus': { name: '확률·보상 조절판', group: '게임', tier: 'approval' },
  'preview.edit': { name: '미리 보기(시험 모드) 설정', group: '게임', tier: 'free' },
  'preview.apply': { name: '시험 설정을 모두에게 적용', group: '게임', tier: 'approval' },
  'season.close': { name: '시즌 마감·랭킹 보상', group: '게임', tier: 'approval' },
  'tools.edit': { name: '그림 도구·종이 관리', group: '무기·상점', tier: 'approval' },
} as const satisfies Record<string, { name: string; group: string; tier: Tier }>
export type ActionKey = keyof typeof ADMIN_ACTIONS

/** How big an action is, for 금액 기준 승인. */
const AMOUNT: Partial<Record<ActionKey, (b: Record<string, unknown>) => number>> = {
  'user.coins': (b) => Math.abs(Number(b.amount) || 0),
  'reward.bulk': (b) => (Number(b.coins) || 0) + (Number(b.gems) || 0) * 50,
}

/** The approve/undo actions and tier editing can never be moved away from the super admin. */
const LOCKED: ActionKey[] = ['perm.edit', 'user.role', 'backup.restore', 'log.undo', 'admin.2fa']

let overrides: Partial<Record<ActionKey, Tier>> = {}
export const tierOf = (k: ActionKey): Tier => (LOCKED.includes(k) ? 'super' : overrides[k] ?? ADMIN_ACTIONS[k].tier)

export async function loadTiers() {
  const row = await prisma.gameConfig.findUnique({ where: { key: 'adminTiers' } })
  overrides = parseJson<Partial<Record<ActionKey, Tier>>>(row?.value, {})
}
export async function saveTiers(next: Record<string, string>) {
  const clean: Partial<Record<ActionKey, Tier>> = {}
  for (const [k, v] of Object.entries(next)) if (k in ADMIN_ACTIONS && !LOCKED.includes(k as ActionKey) && ['super', 'approval', 'free'].includes(v)) clean[k as ActionKey] = v as Tier
  await prisma.gameConfig.upsert({ where: { key: 'adminTiers' }, create: { key: 'adminTiers', value: JSON.stringify(clean) }, update: { value: JSON.stringify(clean) } })
  overrides = clean
}
export function tierTable() {
  return (Object.keys(ADMIN_ACTIONS) as ActionKey[]).map((k) => ({ key: k, ...ADMIN_ACTIONS[k], tier: tierOf(k), defaultTier: ADMIN_ACTIONS[k].tier, locked: LOCKED.includes(k) }))
}

// ── internal replay (an approved request runs again on the server as the approver) ──
const SECRET = crypto.randomBytes(24).toString('hex')
const PORT = Number(process.env.PORT ?? 3001)

declare module 'express-serve-static-core' {
  interface Request { approval?: { id: number; requesterId: number } }
}

/** Placed before the admin routes: lets an approved request run with the approver as the admin. */
export async function internalApproval(req: Request, _res: Response, next: NextFunction) {
  const secret = req.header('x-cw-internal')
  if (!secret) return next()
  const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')
  if (secret !== SECRET || !loopback) return next(new HttpError(403, '잘못된 요청이에요.', 'FORBIDDEN'))
  const approverId = Number(req.header('x-cw-approver'))
  const approvalId = Number(req.header('x-cw-approval') ?? 0)
  const approver = await prisma.user.findUnique({ where: { id: approverId } })
  if (!approver || approver.role !== 'SUPER_ADMIN') return next(new HttpError(403, '승인자를 확인하지 못했어요.', 'FORBIDDEN'))
  req.admin = approver
  const reqRow = approvalId ? await prisma.approvalRequest.findUnique({ where: { id: approvalId } }) : null
  req.approval = { id: approvalId, requesterId: reqRow?.requesterId ?? approverId }
  next()
}

async function replay(method: string, path: string, body: string, approverId: number, approvalId: number) {
  const r = await fetch(`http://127.0.0.1:${PORT}/api/admin${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-requested-with': 'colorwars', 'x-cw-internal': SECRET, 'x-cw-approver': String(approverId), 'x-cw-approval': String(approvalId) },
    body: ['GET', 'HEAD'].includes(method) ? undefined : body,
  })
  const text = await r.text()
  return { ok: r.ok, status: r.status, text: text.slice(0, 500) }
}

/** Route guard: applies the action's tier for the signed-in admin. */
export function gate(key: ActionKey) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const a = req.admin!
    if (req.approval || a.role === 'SUPER_ADMIN') return next()
    const tier = tierOf(key)
    if (tier === 'super') return next(new HttpError(403, '최고 관리자(ree1203)만 할 수 있는 일이에요.', 'SUPER_ONLY'))
    if (tier === 'free') return next()
    // 금액 기준 승인: small amounts don't need approval
    const limit = live.thresholds[key]
    const amount = AMOUNT[key]?.(req.body ?? {})
    if (limit && amount !== undefined && amount <= limit) return next()
    const path = req.originalUrl.replace(/^\/api\/admin/, '')
    const body = JSON.stringify(req.body ?? {})
    const summary = `${ADMIN_ACTIONS[key].name} · ${req.method} ${path}${body !== '{}' ? ` · ${body.slice(0, 160)}` : ''}`
    const row = await prisma.approvalRequest.create({ data: { requesterId: a.id, actionKey: key, method: req.method, path, body, summary } })
    const supers = await prisma.user.findMany({ where: { role: 'SUPER_ADMIN', deletedAt: null }, select: { id: true } })
    for (const s of supers) {
      await notify(prisma, s.id, 'ADMIN', '✋ 승인 요청이 왔어요', `${a.nickname}: ${ADMIN_ACTIONS[key].name}`, { approvalId: row.id })
      emitToUser(s.id, 'admin:approval', { id: row.id })
    }
    await adminLog(prisma, a.id, `승인 요청: ${ADMIN_ACTIONS[key].name}`, 'APPROVAL', row.id, summary)
    res.status(202).json({ pending: true, approvalId: row.id, message: '승인 요청을 보냈어요. 최고 관리자(ree1203)가 승인하면 실행돼요.' })
  }
}

/** Super admin decides a request; an approved one runs right away as the approver. */
export async function decide(id: number, approverId: number, approve: boolean, reason = '') {
  const row = await prisma.approvalRequest.findUnique({ where: { id } })
  if (!row) throw new HttpError(404, '승인 요청을 찾을 수 없어요.', 'NOT_FOUND')
  if (row.status !== 'PENDING') throw new HttpError(400, '이미 처리된 요청이에요.', 'DONE')
  const name = ADMIN_ACTIONS[row.actionKey as ActionKey]?.name ?? row.actionKey
  if (!approve) {
    await prisma.approvalRequest.update({ where: { id }, data: { status: 'REJECTED', decidedById: approverId, decidedAt: new Date(), result: reason } })
    await notify(prisma, row.requesterId, 'ADMIN', '❌ 승인 요청이 거절됐어요', `${name}${reason ? ` (사유: ${reason})` : ''}`)
    await adminLog(prisma, approverId, `승인 거절: ${name}`, 'APPROVAL', id, reason)
    return { status: 'REJECTED' }
  }
  await prisma.approvalRequest.update({ where: { id }, data: { status: 'APPROVING', decidedById: approverId, decidedAt: new Date() } })
  const r = await replay(row.method, row.path, row.body, approverId, id)
  const status = r.ok ? 'APPROVED' : 'FAILED'
  await prisma.approvalRequest.update({ where: { id }, data: { status, result: r.text } })
  await notify(prisma, row.requesterId, 'ADMIN', r.ok ? '✅ 승인되어 실행됐어요' : '⚠️ 승인됐지만 실행에 실패했어요', name)
  await adminLog(prisma, approverId, `승인: ${name}`, 'APPROVAL', id, r.ok ? '' : r.text)
  return { status, result: r.text }
}

/** Runs a stored "undo" request (super admin only). */
export async function runUndo(undo: { method: string; path: string; body?: unknown }, approverId: number) {
  return replay(undo.method, undo.path, JSON.stringify(undo.body ?? {}), approverId, 0)
}
