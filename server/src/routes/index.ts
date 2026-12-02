import { dmRouter } from './dm.ts'
import { galleryRouter } from './gallery.ts'
import { achievementsRouter } from './achievements.ts'
import { rankQueueSize } from '../game/ranked.ts'
import { touchActivity } from '../services/monitor.ts'
import { messagesRouter } from './messages.ts'
import { live } from '../services/config.ts'
import { todayTheme } from '../services/theme.ts'
import { publicExtrasRouter } from './extras.ts'
import { mapsRouter } from './maps.ts'
import { emailMeRouter } from './email.ts'
import { guildsRouter } from './guilds.ts'
import { seasonRouter } from './season.ts'
import { highlightsRouter, replaysRouter } from './replays.ts'
import { minigamesRouter } from './minigames.ts'
import { Router } from 'express'
import { startOfKstMonth, nextKstMidnight } from '../../../shared/progression.ts'
import { requireUser } from '../auth.ts'
import { prisma } from '../db.ts'
import { missionList, missionsRouter } from './missions.ts'
import { draftsRouter, weaponsRouter } from './weapons.ts'
import { phoneRouter } from './phone.ts'
import { itemsRouter, shopRouter } from './shop.ts'
import { blocksRouter, friendsRouter } from './friends.ts'
import { codexRouter, contestRouter, rankingRouter, reportsRouter } from './content.ts'
import { attendanceRouter, mailRouter, meRouter, notificationsRouter, profileRouter } from './account.ts'

export const apiRouter = Router()

apiRouter.use(requireUser)
apiRouter.use('/missions', missionsRouter)
apiRouter.use('/weapons', weaponsRouter)
apiRouter.use('/drafts', draftsRouter)
apiRouter.use('/phone', phoneRouter)
apiRouter.use('/shop', shopRouter)
apiRouter.use('/items', itemsRouter)
apiRouter.use('/attendance', attendanceRouter)
apiRouter.use('/notifications', notificationsRouter)
apiRouter.use('/mail', mailRouter)
apiRouter.use('/me/email', emailMeRouter)
apiRouter.use('/me', meRouter)
apiRouter.use('/profile', profileRouter)
apiRouter.use('/friends', friendsRouter)
apiRouter.use('/guilds', guildsRouter)
apiRouter.use('/maps', mapsRouter)
apiRouter.use('/season', seasonRouter)
apiRouter.use('/replays', replaysRouter)
apiRouter.use('/highlights', highlightsRouter)
apiRouter.use('/minigames', minigamesRouter)
apiRouter.use('/', publicExtrasRouter)
apiRouter.use('/messages', messagesRouter)
apiRouter.use('/achievements', achievementsRouter)
apiRouter.use('/gallery', galleryRouter)
apiRouter.use('/dm', dmRouter)
apiRouter.get('/rank', async (req, res) => {
  const me = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { rankPoints: true, rankGames: true } })
  const top = await prisma.user.findMany({ where: { deletedAt: null, rankGames: { gt: 0 } }, orderBy: { rankPoints: 'desc' }, take: 50, select: { id: true, nickname: true, level: true, rankPoints: true, rankGames: true } })
  const above = await prisma.user.count({ where: { deletedAt: null, rankGames: { gt: 0 }, rankPoints: { gt: me.rankPoints } } })
  res.json({ me: { ...me, place: me.rankGames ? above + 1 : null }, top, waiting: rankQueueSize() })
})
apiRouter.get('/story', async (req, res) => {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { storyCleared: true } })
  res.json({ cleared: u.storyCleared })
})
apiRouter.get('/theme/today', (_req, res) => { res.json(todayTheme()) })
apiRouter.use('/blocks', blocksRouter)
apiRouter.use('/ranking', rankingRouter)
apiRouter.use('/codex', codexRouter)
apiRouter.use('/contests', contestRouter)
apiRouter.use('/reports', reportsRouter)

/** Current season = current calendar month (KST); score = sum of match scores this month. */
async function seasonTop(userId: number) {
  const since = startOfKstMonth()
  const rows = await prisma.matchParticipant.groupBy({
    by: ['userId'],
    where: { userId: { not: null }, createdAt: { gte: since }, validParticipation: true },
    _sum: { score: true },
    orderBy: { _sum: { score: 'desc' } },
    take: 100,
  })
  const top = rows.slice(0, 3)
  const users = await prisma.user.findMany({
    where: { id: { in: top.map((r) => r.userId!) } },
    select: { id: true, nickname: true, level: true },
  })
  const myIndex = rows.findIndex((r) => r.userId === userId)
  return {
    top: top.map((r, i) => ({ rank: i + 1, score: r._sum.score ?? 0, ...users.find((u) => u.id === r.userId)! })),
    me: myIndex >= 0 ? { rank: myIndex + 1, score: rows[myIndex]._sum.score ?? 0 } : null,
  }
}

apiRouter.get('/home', async (req, res) => {
  void touchActivity(req.user!.id, req.user!.lastLoginAt)
  const now = new Date()
  const userId = req.user!.id
  const [notices, events, unread, season, missions] = await Promise.all([
    prisma.notice.findMany({
      where: { deletedAt: null, publishAt: { lte: now } },
      orderBy: [{ pinned: 'desc' }, { publishAt: 'desc' }],
      take: 5,
      select: { id: true, title: true, body: true, pinned: true, publishAt: true },
    }),
    prisma.gameEvent.findMany({
      where: { deletedAt: null, active: true, startAt: { lte: now }, endAt: { gt: now } },
      orderBy: { endAt: 'asc' },
      select: { id: true, title: true, description: true, endAt: true, coinBonus: true },
    }),
    prisma.notification.count({ where: { userId, read: false } }),
    seasonTop(userId),
    missionList(userId),
  ])
  res.json({
    notices, events, unread, season,
    banners: live.banners.filter((b) => b.active),
    features: live.features,
    staffMessages: await prisma.staffMessage.count({ where: { userId, fromUser: false, readAt: null } }),
    theme: todayTheme(),
    dailyMissions: missions.filter((m) => m.period === 'DAILY'),
    dailyResetAt: nextKstMidnight(),
  })
})
