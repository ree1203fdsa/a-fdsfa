import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Button, cx, Loading, ScreenHeader } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import { toast } from '@/stores/toast'

/** 친구 1:1 채팅 */
export default function DmPage() {
  const { id } = useParams()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['dm', id], queryFn: () => api.get<{ friend: { id: number; nickname: string; title: string | null } | null; canSend: boolean; messages: { id: number; mine: boolean; text: string; at: string }[] }>(`/dm/${id}`) })
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const s = getSocket()
    const on = (m: { fromId: number }) => { if (String(m.fromId) === id) void qc.invalidateQueries({ queryKey: ['dm', id] }) }
    s.on('dm:new', on)
    return () => { s.off('dm:new', on) }
  }, [id, qc])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [q.data?.messages.length])
  async function send() {
    try {
      await api.post(`/dm/${id}`, { text })
      setText('')
      await qc.invalidateQueries({ queryKey: ['dm', id] })
    } catch (e) { toast.error(errorMessage(e)) }
  }
  const f = q.data?.friend
  return (
    <div className="flex h-[100dvh] flex-col">
      <ScreenHeader title={f ? f.nickname : '대화'} sub={f?.title ? `「${f.title}」` : 'CHAT'} />
      <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col px-3 pb-3">
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto py-2">
          {q.isLoading ? <Loading /> : !q.data?.messages.length ? <p className="py-10 text-center text-dim">첫 인사를 보내 보세요! 👋</p> : q.data.messages.map((m) => (
            <div key={m.id} className={cx('max-w-[80%] rounded-2xl px-3 py-1.5 text-sm', m.mine ? 'ml-auto bg-accent/30' : 'bg-white/10')}>
              <p className="whitespace-pre-line break-words">{m.text}</p>
              <p className="text-right text-[10px] text-dim">{new Date(m.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</p>
            </div>
          ))}
          <div ref={end} />
        </div>
        {q.data?.canSend === false ? <p className="text-center text-sm text-dim">친구가 아니라서 대화할 수 없어요.</p> : (
          <form className="safe-pb flex gap-2" style={{ ['--pb' as string]: '0.25rem' }} onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send() }}>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="메시지 보내기" className="h-11 flex-1 rounded-xl border-2 border-white/15 bg-black/30 px-3 outline-none focus:border-accent" />
            <Button type="submit" disabled={!text.trim()}>보내기</Button>
          </form>
        )}
      </div>
    </div>
  )
}
