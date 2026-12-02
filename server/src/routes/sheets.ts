import { Router } from 'express'
import { ATTENDANCE_REWARDS, PAPERS, TOOLS, WEAPON_INFO, WEAPON_TYPES } from '../../../shared/constants.ts'
import { THEMES } from '../../../shared/dailyTheme.ts'
import { GEM_EXCHANGE, ITEM_SEEDS } from '../../../shared/items.ts'
import { MAPS } from '../../../shared/maps.ts'
import { MINIGAMES } from '../../../shared/minigames.ts'
import { SEASON_REWARDS, SEASON_STARS } from '../../../shared/season.ts'
import { Prisma } from '../generated/prisma/client.ts'
import { prisma } from '../db.ts'
import { notFound } from '../http.ts'

/**
 * 데이터 시트 (admin): every piece of game information as spreadsheet-like sheets —
 * the game's design tables (weapons, items, maps, rewards...) and every database table.
 * Secrets (password hashes, session tokens, codes) are never sent.
 */
export const sheetsRouter = Router()

type Row = Record<string, unknown>

const GAME_SHEETS: { id: string; name: string; rows: () => Row[] }[] = [
  {
    id: 'g_weapons', name: '📘 무기 종류', rows: () => WEAPON_TYPES.map((t) => {
      const w = WEAPON_INFO[t]
      return { 아이디: w.id, 이름: w.name, 영어: w.nameEn, 아이콘: w.emoji, 공격방식: w.style, 공격력: w.base.attack, 속도: w.base.speed, 범위: w.base.area, 사거리: w.base.range, 무게: w.base.weight, 방어력: w.base.defense, 특수기술: w.specialName, 특수설명: w.specialDesc, 설명: w.desc }
    }),
  },
  { id: 'g_items', name: '📘 아이템', rows: () => ITEM_SEEDS.map((i) => ({ 아이디: i.id, 종류: i.category, 부위: i.slot ?? '', 이름: i.name, 코인가격: i.price, 보석가격: i.gemPrice ?? '', 한정: i.limited ? 'O' : '', 시즌전용: i.seasonOnly ? 'O' : '', 설명: i.description })) },
  { id: 'g_tools', name: '📘 그림 도구', rows: () => TOOLS.map((t) => ({ ...t } as Row)) },
  { id: 'g_papers', name: '📘 종이', rows: () => PAPERS.map((p) => ({ ...p } as Row)) },
  {
    id: 'g_maps', name: '📘 맵', rows: () => Object.values(MAPS).map((m) => ({ 아이디: m.id, 이름: m.name, 아이콘: m.emoji, 설명: m.desc, 크기: m.half * 2, 장애물수: m.obstacles.length, 얼음: m.iceZones.length, 용암: m.hazards?.length ?? 0, 점프대: m.pads?.length ?? 0, 미끄럼: m.friction })),
  },
  { id: 'g_season', name: '📘 시즌 패스 보상', rows: () => SEASON_REWARDS.map((r) => ({ 단계: r.tier, 필요한별: r.tier * 5, 보상: r.label, 코인: r.coins, 경험치: r.xp, 보석: r.gems, 아이템: r.itemId ?? '' })) },
  { id: 'g_stars', name: '📘 별 얻는 법', rows: () => Object.entries(SEASON_STARS).map(([k, v]) => ({ 방법: ({ WIN: '전투 승리', DRAW: '전투 무승부', LOSS: '전투 패배', MISSION: '미션 보상 받기', ATTEND: '출석 체크' } as Record<string, string>)[k] ?? k, 별: v })) },
  { id: 'g_themes', name: '📘 오늘의 주제', rows: () => THEMES.map((t, i) => ({ 번호: i + 1, 주제: t.word, 아이콘: t.emoji, 힌트: t.hint })) },
  { id: 'g_attend', name: '📘 출석 보상', rows: () => ATTENDANCE_REWARDS.map((c, i) => ({ 일차: i + 1, 코인: c, 보석: i === 6 ? 10 : 0 })) },
  { id: 'g_minigames', name: '📘 미니게임', rows: () => MINIGAMES.map((m) => ({ 아이디: m.id, 이름: m.name, 설명: m.desc, 점수당코인: m.perPoint })) },
  { id: 'g_gems', name: '📘 보석 바꾸기', rows: () => GEM_EXCHANGE.map((g) => ({ 보석: g.gems, 코인: g.coins })) },
]

const TABLE_NAMES: Record<string, string> = {
  User: '회원', Weapon: '무기', WeaponDraft: '그림 임시저장', Item: '상점 아이템', UserItem: '가진 아이템', Paper: '종이', Friendship: '친구',
  Block: '차단', Room: '방', RoomMember: '방 참가자', Match: '전투', MatchParticipant: '전투 참가 기록', Mission: '미션', UserMission: '미션 진행',
  Attendance: '출석', RewardLedger: '보상 기록', CoinTransaction: '코인 기록', Notification: '알림', Mail: '우편', Purchase: '구매 기록',
  Report: '신고', AdminLog: '관리자 기록', Notice: '공지', GameEvent: '이벤트', GameConfig: '게임 설정', UserCodex: '도감',
  Contest: '무기 대회', ContestEntry: '대회 참가', ContestVote: '대회 투표', SupportTicket: '문의', Guild: '길드', GuildMember: '길드원',
  GuildMessage: '길드 채팅', CustomMap: '직접 그린 맵', SeasonPass: '시즌 패스', RankingSnapshot: '랭킹 기록',
}
const SKIP = new Set(['Session', 'EmailCode', 'PasswordResetRequest', 'LoginHistory'])
const HIDE = new Set(['passwordHash', 'recoveryCodeHash', 'tokenHash', 'codeHash'])
const MAX_ROWS = 3000

const tables = () => Object.values(Prisma.ModelName).filter((m) => !SKIP.has(m))
const delegate = (model: string) =>
  (prisma as unknown as Record<string, { findMany: (a?: object) => Promise<Row[]>; count: () => Promise<number> }>)[model.charAt(0).toLowerCase() + model.slice(1)]

function cell(k: string, v: unknown): unknown {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString().replace('T', ' ').slice(0, 19)
  if (k === 'previewPng') return v ? '(그림)' : ''
  if (typeof v === 'string' && v.length > 300) return v.slice(0, 300) + '…'
  if (typeof v === 'bigint') return Number(v)
  return v
}

sheetsRouter.get('/', async (_req, res) => {
  const data = await Promise.all(tables().map(async (m) => ({ id: 't_' + m, name: `🗄️ ${TABLE_NAMES[m] ?? m}`, count: await delegate(m)?.count().catch(() => 0) ?? 0 })))
  res.json({ sheets: [...GAME_SHEETS.map((g) => ({ id: g.id, name: g.name, count: g.rows().length })), ...data] })
})

sheetsRouter.get('/:id', async (req, res) => {
  const id = String(req.params.id)
  const game = GAME_SHEETS.find((g) => g.id === id)
  let rows: Row[]
  let total: number
  if (game) {
    rows = game.rows()
    total = rows.length
  } else {
    const model = id.startsWith('t_') ? id.slice(2) : ''
    if (!tables().includes(model as Prisma.ModelName)) throw notFound('없는 시트예요.')
    const d = delegate(model)
    total = await d.count()
    rows = await d.findMany({ take: MAX_ROWS })
  }
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => !HIDE.has(k))
  res.json({
    id, total, truncated: total > rows.length, columns,
    rows: rows.map((r) => columns.map((c) => cell(c, r[c]))),
  })
})
