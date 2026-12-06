import { isIpBanned } from '../services/monitor.ts'
import type { Server } from 'socket.io'
import { accountBlockReason, GAME_COOKIE, parseCookies, userFromToken, verifySocketToken } from '../auth.ts'
import { prisma } from '../db.ts'
import { setupLobby } from './lobby.ts'
import { setupBattleSockets } from '../game/matches.ts'
import { setupRooms } from './rooms.ts'
import { setupModeration } from './moderation.ts'
import { connected, disconnected, setStatus } from './presence.ts'

export function setupRealtime(io: Server) {
  io.use(async (socket, next) => {
    const fwd = String(socket.handshake.headers['x-forwarded-for'] ?? '').split(',')[0].trim()
    if (isIpBanned(fwd || socket.handshake.address)) return next(new Error('IP_BANNED'))
    // Same-origin sockets (local dev) carry the login cookie; Vercel-hosted pages send a signed ticket.
    const ticketUser = verifySocketToken(socket.handshake.auth?.token)
    const user = ticketUser
      ? await prisma.user.findFirst({ where: { id: ticketUser, deletedAt: null } })
      : await userFromToken(parseCookies(socket.handshake.headers.cookie)[GAME_COOKIE], 'GAME')
    if (!user || accountBlockReason(user)) return next(new Error('UNAUTHORIZED'))
    socket.data.userId = user.id
    socket.data.nickname = user.nickname
    socket.data.level = user.level
    socket.data.device = String(socket.handshake.auth?.device ?? '').slice(0, 40)
    next()
  })

  io.on('connection', (socket) => {
    const userId = socket.data.userId as number
    // 한 아이디는 한 기기에서만: a newer device takes over and the older one is told why it stopped.
    // Tabs of the same browser share a device id, so they are left alone.
    const device = socket.data.device as string
    void io.in('user:' + userId).fetchSockets().then((others) => {
      for (const o of others) {
        if (o.id === socket.id || !device || o.data.device === device) continue
        o.emit('session:replaced')
        o.disconnect(true)
      }
    })
    socket.join('user:' + userId)
    connected(userId)
    setupLobby(io, socket)
    setupBattleSockets(io, socket)
    setupRooms(io, socket)
    setupModeration(io, socket)
    socket.on('presence:away', () => setStatus(userId, 'away'))
    socket.on('presence:active', () => setStatus(userId, 'online'))
    socket.on('disconnect', () => disconnected(userId))
  })
}
