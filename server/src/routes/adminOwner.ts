import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { DEFAULT_BATTLE, DEFAULT_REWARDS } from '../../../shared/progression.ts'
import { prisma } from '../db.ts'
import { bad, forbidden, parse } from '../http.ts'
import { getBattle, getMaintenance, getRewards, live, LIVE_DEFAULTS, setBattle, setLive, setMaintenance, setRewards, type LiveKey } from '../services/config.ts'
import { adminLog } from '../services/economy.ts'

/**
 * 👑 모든 설정: every game setting in one place, for the owner account (ree1203) only.
 * Each value must keep the shape of its default (numbers stay numbers, lists stay lists),
 * and every change is written to the admin log with a one-click undo.
 */
export const OWNER_USERNAME = 'ree1203'
export const adminOwnerRouter = Router()

function ownerOnly(req: Request, _res: Response, next: NextFunction) {
  const u = req.admin
  if (!u || u.role !== 'SUPER_ADMIN' || u.username !== OWNER_USERNAME) return next(forbidden('이 화면은 최고 관리자 ree1203만 쓸 수 있어요.'))
  next()
}

interface Section { label: string; desc: string; group: string; get: () => Promise<unknown>; set: (v: never) => Promise<unknown>; def: unknown }

const LIVE_INFO: Partial<Record<LiveKey, [string, string, string]>> = {
  admin2fa: ['🔐 관리자 2단계 로그인', 'true면 관리자 로그인 때 이메일 확인 코드를 받아요', '서버'],
  tuning: ['🎚️ 조절 값', '초대 보상, 랭크 대기 시간, 무료 지우개, 오늘의 주제 상금, 연습장 회복 속도 같은 숫자', '게임'],
  features: ['🔌 기능 켜기/끄기', '랭크전·레이드·상점·채팅 등 기능 스위치 (false = 꺼짐)', '게임'],
  balance: ['⚖️ 무기 밸런스 배율', '무기 종류별 공격력·속도·방어력 배율 (1 = 기본)', '게임'],
  ai: ['🤖 AI 난이도 세부 값', '난이도별 반응 속도·조준 오차·공격 빈도', '게임'],
  rewardsPlus: ['🎁 추가 보상', '출석 보상, 미니게임 점수당 코인, 주제·레이드 보상', '보상'],
  season: ['🏅 시즌 보상', '시즌 순위별 코인·경험치·보석', '보상'],
  anniversary: ['🎂 가입 기념일 선물', '100일·1년 선물', '보상'],
  comeback: ['👋 복귀 선물', '오래 안 온 플레이어가 돌아오면 주는 선물', '보상'],
  themes: ['🎨 오늘의 주제 바꾸기', '날짜별 주제 단어·이모지·힌트', '콘텐츠'],
  banners: ['📣 메인 배너', '메인 화면 배너 목록', '콘텐츠'],
  words: ['🚫 금지어 추가', '채팅·닉네임에서 막을 단어 목록', '안전'],
  autoSanction: ['🚨 자동 제재', '신고가 몇 번 쌓이면 몇 분 제재할지', '안전'],
  ipBans: ['⛔ IP 차단 목록', '차단된 접속 주소', '안전'],
  alerts: ['🔔 관리자 경고 기준', '시간당 신고·오류, 하루 코인 지급량 경고 기준', '안전'],
  thresholds: ['✋ 승인 필요 기준', '이 금액을 넘으면 다른 관리자 승인이 필요해요', '안전'],
  load: ['🖥️ 서버 부하', '동시에 열 수 있는 전투 수', '서버'],
  schedule: ['⏰ 서버 일정', '자동 재시작 시각, 예약 점검', '서버'],
  preview: ['🧪 시험 모드', '운영진만 먼저 적용해 보는 밸런스·AI 값', '서버'],
  replyTemplates: ['💬 답장 틀', '문의 답장에 쓰는 문장', '서버'],
  scheduledAlerts: ['📅 예약 알림', '정해진 시각에 보내는 전체 알림', '서버'],
  seasonClosed: ['📒 시즌 마감 기록', '이미 마감한 시즌 (보통 건드리지 않아요)', '기록'],
  guildWarDone: ['📒 길드전 마감 기록', '이미 정산한 길드전 (보통 건드리지 않아요)', '기록'],
  themeWinDone: ['📒 주제 1위 지급 기록', '이미 상을 준 날짜 (보통 건드리지 않아요)', '기록'],
}

function sections(): Record<string, Section> {
  const out: Record<string, Section> = {
    rewards: { label: '💰 기본 보상', desc: '승리·패배·무승부 코인과 경험치, 레벨 보상', group: '보상', get: getRewards, set: setRewards as (v: never) => Promise<unknown>, def: DEFAULT_REWARDS },
    battle: { label: '⚔️ 전투 기본값', desc: '전투 시간, 켜진 맵 목록 등', group: '게임', get: getBattle, set: setBattle as (v: never) => Promise<unknown>, def: DEFAULT_BATTLE },
    maintenance: { label: '🚧 점검 모드', desc: 'on을 true로 하면 운영진 말고는 못 들어와요', group: '서버', get: getMaintenance, set: setMaintenance as (v: never) => Promise<unknown>, def: { on: false, message: '', since: null } },
  }
  for (const k of Object.keys(live) as LiveKey[]) {
    const [label, desc, group] = LIVE_INFO[k] ?? [`⚙️ ${k}`, '기타 설정', '기타']
    out['live.' + k] = { label, desc, group, get: async () => live[k], set: (v: never) => setLive(k, v), def: LIVE_DEFAULTS[k] }
  }
  return out
}

/** The new value must look like the default: same kind, and known fields keep their type. */
function shapeError(def: unknown, v: unknown, path = ''): string | null {
  const kind = (x: unknown) => (x === null ? 'null' : Array.isArray(x) ? 'array' : typeof x)
  const at = path || '값'
  if (def === null || def === undefined) return null
  if (kind(def) !== kind(v)) {
    if (kind(def) === 'number' && kind(v) === 'null') return null
    return `${at}: ${({ number: '숫자', string: '글자', boolean: 'true/false', array: '목록 [ ]', object: '묶음 { }' } as Record<string, string>)[kind(def)] ?? kind(def)}여야 해요.`
  }
  if (typeof v === 'number' && !Number.isFinite(v)) return `${at}: 올바른 숫자가 아니에요.`
  if (kind(def) === 'object') {
    for (const [k, dv] of Object.entries(def as object)) {
      if (!(k in (v as object))) continue
      const e = shapeError(dv, (v as Record<string, unknown>)[k], path ? `${path}.${k}` : k)
      if (e) return e
    }
  }
  return null
}

adminOwnerRouter.use('/owner', ownerOnly)

adminOwnerRouter.get('/owner/config', async (_req, res) => {
  const all = sections()
  const rows = await Promise.all(Object.entries(all).map(async ([key, s]) => ({ key, label: s.label, desc: s.desc, group: s.group, value: await s.get(), def: s.def })))
  res.json({ sections: rows })
})

adminOwnerRouter.put('/owner/config/:key', async (req, res) => {
  const s = sections()[String(req.params.key)]
  if (!s) throw bad('없는 설정이에요.')
  const { value } = parse(z.object({ value: z.unknown() }), req.body)
  if (JSON.stringify(value ?? null).length > 200_000) throw bad('값이 너무 커요.')
  const err = shapeError(s.def, value)
  if (err) throw bad(err)
  const before = await s.get()
  await s.set(value as never)
  await adminLog(prisma, req.admin!.id, `👑 모든 설정: ${s.label} 변경`, 'CONFIG', String(req.params.key), JSON.stringify(value).slice(0, 1000), { method: 'PUT', path: `/owner/config/${req.params.key}`, body: { value: before } })
  res.json({ ok: true, value: await s.get() })
})
