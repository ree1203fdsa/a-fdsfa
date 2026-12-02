import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button, cx, Loading, ScreenHeader } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { toast } from '@/stores/toast'

/** 1:1 운영 메시지: messages from the admin team, and the player's replies. */
export default function MessagesPage() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['staff-messages'], queryFn: () => api.get<{ messages: { id: number; fromUser: boolean; text: string; at: string }[] }>('/messages'), refetchInterval: 20_000 })
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  async function send() {
    setBusy(true)
    try {
      await api.post('/messages', { text })
      setText('')
      await qc.invalidateQueries({ queryKey: ['staff-messages'] })
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const list = q.data?.messages ?? []
  return (
    <div className="pb-10">
      <ScreenHeader title="운영팀 메시지" sub="MESSAGES" />
      <div className="mx-auto max-w-xl space-y-3 px-3">
        {q.isLoading ? <Loading /> : !list.length ? (
          <div className="panel cut-lg p-6 text-center text-dim"><p className="text-5xl">📨</p><p className="mt-2">운영팀이 보낸 메시지가 없어요.</p><p className="text-xs">궁금한 점은 메뉴 → 고객지원에 문의해 주세요.</p></div>
        ) : (
          <>
            <div className="panel cut-lg space-y-2 p-3">
              {list.map((m) => (
                <div key={m.id} className={cx('max-w-[85%] rounded-2xl px-3 py-2 text-sm', m.fromUser ? 'ml-auto bg-accent/25' : 'bg-white/10')}>
                  {!m.fromUser && <p className="text-xs font-bold text-accent">🛡️ 컬러워즈 운영팀</p>}
                  <p className="whitespace-pre-line">{m.text}</p>
                  <p className="text-right text-[10px] text-dim">{new Date(m.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="답장 쓰기" className="h-11 flex-1 rounded-xl border-2 border-white/15 bg-black/30 px-3 outline-none focus:border-accent" />
              <Button loading={busy} disabled={!text.trim()} onClick={send}>보내기</Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
