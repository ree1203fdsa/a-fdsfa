import type { Server } from 'socket.io'

let io: Server | null = null

export function setIo(server: Server) {
  io = server
}

export function emitToUser(userId: number, event: string, payload: unknown) {
  io?.to('user:' + userId).emit(event, payload)
}

export function emitAll(event: string, payload: unknown) {
  io?.emit(event, payload)
}

/** 접속자 내보내기: drops every connection of a user. */
export function kickUser(userId: number) {
  io?.to('user:' + userId).emit('admin:kicked')
  io?.in('user:' + userId).disconnectSockets(true)
}

export function socketCount() {
  return io?.engine.clientsCount ?? 0
}
