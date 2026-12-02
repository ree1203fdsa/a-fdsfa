import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { MAPS } from '@shared/maps'
import { CHAPTERS, STAGES, type Stage } from '@shared/story'
import { Button, cx, Loading, ScreenHeader } from '@/components/ui'
import { api } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import { sfx } from '@/lib/sound'
import { toast } from '@/stores/toast'

/** 스토리 모드: "물감이 사라진 세상" */
export default function StoryPage() {
  const q = useQuery({ queryKey: ['story'], queryFn: () => api.get<{ cleared: number }>('/story') })
  const [open, setOpen] = useState<Stage | null>(null)
  const [busy, setBusy] = useState(false)
  if (!q.data) return <div><ScreenHeader title="스토리 모드" sub="STORY" /><Loading /></div>
  const cleared = q.data.cleared
  function start(st: Stage) {
    setBusy(true)
    sfx.click()
    getSocket().emit('story:start', { stage: st.id }, (r: { ok: boolean; error?: string }) => {
      if (!r.ok) { setBusy(false); toast.error(r.error ?? '시작하지 못했어요.') }
    })
  }
  return (
    <div className="pb-10">
      <ScreenHeader title="스토리 모드" sub="물감이 사라진 세상" />
      <div className="mx-auto max-w-3xl space-y-4 px-3">
        <p className="panel cut-lg p-4 text-sm">🎨 세상의 모든 색을 물감 괴물이 먹어 버렸어요. 그림으로 만든 무기로 회색 군단을 물리치고 색을 되찾아요! <b className="text-[#ffd23f]">({cleared}/{STAGES.length} 클리어)</b></p>
        {CHAPTERS.map((ch) => (
          <section key={ch.id} className="space-y-2">
            <h3 className="font-display text-xl">{ch.emoji} {ch.name}</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {STAGES.filter((s) => s.chapter === ch.id).map((st) => {
                const done = st.id <= cleared
                const locked = st.id > cleared + 1
                return (
                  <button key={st.id} disabled={locked} onClick={() => setOpen(st)}
                    className={cx('panel cut-lg flex items-center gap-3 p-3 text-left', locked && 'opacity-45', st.id === cleared + 1 && 'ring-2 ring-[#ffd23f]')}>
                    <span className={cx('grid size-12 shrink-0 place-items-center rounded-xl font-display text-xl', done ? 'bg-ok text-ink' : st.boss ? 'bg-[#ff4d6d]' : 'bg-white/10')}>{locked ? '🔒' : done ? '✔' : st.boss ? '👹' : st.id}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{st.id}. {st.title}</span>
                      <span className="block truncate text-xs text-dim">{MAPS[st.mapId]?.emoji} {MAPS[st.mapId]?.name}{st.rule === 'paint' ? ' · 땅따먹기' : st.boss ? ' · 보스' : ''} · 첫 클리어 🪙{st.coins}{st.gems ? ` 💎${st.gems}` : ''}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </div>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-5" onClick={() => !busy && setOpen(null)}>
          <div onClick={(e) => e.stopPropagation()} className="panel cut-lg w-full max-w-md animate-pop-in space-y-3 p-6">
            <p className="text-center text-5xl">{open.boss ? '👹' : '📖'}</p>
            <h2 className="text-center font-display text-2xl">{open.id}. {open.title}</h2>
            <p className="rounded-xl bg-white/5 p-3 text-sm leading-relaxed">{open.intro}</p>
            {open.id <= cleared && <p className="rounded-xl bg-ok/15 p-3 text-xs">✔ 클리어함 · {open.outro}</p>}
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => setOpen(null)}>닫기</Button>
              <Button className="flex-1" loading={busy} onClick={() => start(open)}>⚔️ 출발!</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
