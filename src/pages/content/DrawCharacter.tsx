import { useState } from 'react'
import { avatarFromSuggestion, type Avatar } from '@shared/avatar'
import { TOOL_BY_ID } from '@shared/constants'
import type { Stroke } from '@shared/weapon'
import { cx } from '@/components/ui'
import { DrawingCanvas, type View } from '@/draw/DrawingCanvas'
import { GUIDE, readDrawing, type Part } from '@/draw/characterColors'
import { renderPng } from '@/draw/render'
import { api, errorMessage } from '@/lib/api'
import { sfx } from '@/lib/sound'

export interface DrawResult {
  avatar: Avatar
  name: string | null
  description: string
  usedAi: boolean
  /** Shop items that match things drawn on the character (hat, glasses, back). */
  suggestedItems: string[]
}

interface AiChar { fields: Record<string, string>; name: string | null; description: string }

const COLORS = [
  '#1c1c24', '#ffffff', '#9aa0a6', '#ffd8b5', '#e0a878', '#6b3a1a', '#ff3b4e', '#ff9f1c', '#ffd23f',
  '#3ddc84', '#1fb5a8', '#2e86ff', '#1e3a8a', '#7b5cff', '#ff5fa2', '#e8ecff',
]
const PENS = [
  { id: 'ballpoint', name: '얇은 펜', width: 6 },
  { id: 'marker', name: '굵은 펜', width: 22 },
  { id: 'eraser', name: '지우개', width: 40 },
] as const

const ITEM_FOR: Record<string, Record<string, string>> = {
  hat: Object.fromEntries(['cap', 'crown', 'wizard', 'bunny', 'beanie', 'tophat', 'horns', 'halo', 'helmet', 'headphones', 'party', 'cat'].map((s) => [s, `cos_hat_${s}`])),
  glasses: Object.fromEntries(['round', 'sun', 'star', 'heart', 'visor'].map((s) => [s, `cos_glasses_${s}`])),
  back: Object.fromEntries(['cape', 'wings', 'dragon', 'bag', 'jetpack', 'tail'].map((s) => [s, `cos_back_${s}`])),
}

function Guide() {
  return (
    <svg viewBox="0 0 1000 1000" className="h-full w-full">
      {(Object.entries(GUIDE) as [Part, (typeof GUIDE)[Part]][]).map(([k, b]) => (
        <g key={k}>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={k === 'face' ? 40 : 24} fill="none" stroke="#7b8cff" strokeOpacity="0.45" strokeWidth="5" strokeDasharray="18 14" />
          <text x={b.x + b.w / 2} y={b.y + b.h / 2 + 12} textAnchor="middle" fontSize="34" fill="#7b8cff" fillOpacity="0.45" fontWeight="700">{b.label}</text>
        </g>
      ))}
      {/* arms */}
      {[175, 735].map((x) => <rect key={x} x={x} y={400} width={90} height={230} rx={24} fill="none" stroke="#7b8cff" strokeOpacity="0.3" strokeWidth="5" strokeDasharray="18 14" />)}
    </svg>
  )
}

/** Full-screen drawing step: the player draws a character, AI + colour reading turn it into a blocky avatar. */
export function DrawCharacter({ base, onDone, onCancel }: { base: Avatar; onDone: (r: DrawResult) => void; onCancel: () => void }) {
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [undone, setUndone] = useState<Stroke[]>([])
  const [pen, setPen] = useState<(typeof PENS)[number]>(PENS[1])
  const [color, setColor] = useState('#2e86ff')
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 })
  const [guide, setGuide] = useState(true)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const tool = { ...TOOL_BY_ID[pen.id], minWidth: 2, maxWidth: 60 }

  async function convert() {
    if (strokes.length < 3) {
      setNote('캐릭터를 조금 더 그려 주세요. 안내선의 머리, 얼굴, 옷, 바지, 신발 자리에 색을 칠하면 좋아요.')
      sfx.error()
      return
    }
    setBusy(true)
    setNote(null)
    const read = readDrawing(strokes)
    const fromColors: Record<string, string> = {
      ...(read.colors.hair ? { hairColor: read.colors.hair } : {}),
      ...(read.colors.face ? { skin: read.colors.face } : {}),
      ...(read.colors.shirt ? { shirt: read.colors.shirt, emblem: read.colors.shirt === '#ffd23f' ? '#ff3b4e' : '#ffd23f' } : {}),
      ...(read.colors.pants ? { pants: read.colors.pants } : {}),
      ...(read.colors.shoes ? { shoes: read.colors.shoes } : {}),
      ...(read.hairStyle ? { hairStyle: read.hairStyle } : {}),
    }
    let ai = null as AiChar | null
    try {
      const r = await api.post<{ suggestion: AiChar | null; available: boolean }>('/me/avatar/ai', { image: renderPng(strokes, null, 320) })
      ai = r.suggestion
    } catch (e) {
      setNote(errorMessage(e))
    }
    // AI decides shapes (hair style, eyes, mouth, build); colours read from the drawing win over AI colours.
    const merged: Record<string, string> = { ...(ai?.fields ?? {}), ...fromColors }
    // hair drawn down beside the face is a sure sign of long hair; otherwise trust the AI's pick
    if (ai?.fields.hairStyle && read.hairStyle !== 'long') merged.hairStyle = ai.fields.hairStyle
    // a face part the player left blank should not turn the skin black
    if (!read.colors.face || read.coverage.face < 0.02) delete merged.skin
    const avatar = { ...avatarFromSuggestion(merged, base), created: base.created }
    const suggestedItems = ai
      ? (['hat', 'glasses', 'back'] as const).map((slot) => ITEM_FOR[slot][ai!.fields[slot] ?? '']).filter((x): x is string => Boolean(x))
      : []
    setBusy(false)
    sfx.success()
    onDone({ avatar, name: ai?.name ?? null, description: ai?.description ?? '', usedAi: Boolean(ai), suggestedItems })
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[linear-gradient(#2f6bff,#6fa8ff_50%,#bcd6ff)] text-white">
      <header className="flex items-center gap-3 p-3">
        <button onClick={onCancel} disabled={busy} className="grid size-12 place-items-center rounded-2xl border border-white/15 bg-[#141a3a]/85 text-2xl shadow-lg" aria-label="닫기">✕</button>
        <div className="rounded-2xl border border-white/10 bg-[#141a3a]/85 px-4 py-2 shadow-lg">
          <h2 className="font-display text-xl">🎨 캐릭터 그리기</h2>
          <p className="text-xs text-white/80">안내선에 맞춰 머리카락, 얼굴, 옷, 바지, 신발을 색칠해 보세요. AI가 보고 3D 캐릭터로 만들어요.</p>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-3 lg:flex-row">
        <main className="relative min-h-[50vh] flex-1 overflow-hidden rounded-[1.75rem] border-2 border-white/30 bg-white/10">
          <DrawingCanvas
            strokes={strokes} paperId="white" tool={tool} color={color} width={pen.width} panMode={false}
            view={view} onView={setView} disabled={busy}
            onStroke={(s) => { setStrokes((x) => [...x, s]); setUndone([]) }}
            overlay={guide ? <Guide /> : null}
          />
          {busy && (
            <div className="absolute inset-0 grid place-items-center bg-[#0b0f24]/60 backdrop-blur-sm">
              <div className="text-center">
                <span className="mx-auto mb-3 block size-12 animate-spin rounded-full border-4 border-white border-t-transparent" />
                <p className="font-display text-xl">AI가 그림을 보고 있어요...</p>
                <p className="text-sm text-white/80">보통 10~30초 걸려요</p>
              </div>
            </div>
          )}
        </main>

        <aside className="flex w-full flex-col gap-4 rounded-[1.75rem] border-2 border-[#4fb8ff]/70 bg-[#121a3d]/90 p-4 shadow-[0_0_24px_rgba(79,184,255,.35)] lg:w-80">
          <div className="grid grid-cols-3 gap-2">
            {PENS.map((p) => (
              <button
                key={p.id}
                onClick={() => { sfx.click(); setPen(p) }}
                className={cx('rounded-xl border-2 py-2 font-display text-sm', pen.id === p.id ? 'border-[#ffd23f] bg-[#ffd23f] text-[#2a1a00]' : 'border-white/15 bg-white/5')}
              >
                {p.id === 'eraser' ? '🧽' : p.id === 'marker' ? '🖍️' : '🖊️'} {p.name}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-8 gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                aria-label={c}
                onClick={() => { sfx.click(); setColor(c); if (pen.id === 'eraser') setPen(PENS[1]) }}
                className={cx('aspect-square rounded-lg border-[3px]', color === c && pen.id !== 'eraser' ? 'scale-110 border-[#ffd23f]' : 'border-white/20')}
                style={{ background: c }}
              />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <button onClick={() => { const last = strokes.at(-1); if (last) { setStrokes(strokes.slice(0, -1)); setUndone([...undone, last]) } }} disabled={!strokes.length || busy} className="rounded-xl border border-white/15 bg-white/5 py-2 disabled:opacity-40">↶ 취소</button>
            <button onClick={() => { const s = undone.at(-1); if (s) { setStrokes([...strokes, s]); setUndone(undone.slice(0, -1)) } }} disabled={!undone.length || busy} className="rounded-xl border border-white/15 bg-white/5 py-2 disabled:opacity-40">↷ 다시</button>
            <button onClick={() => { setStrokes([]); setUndone([]) }} disabled={!strokes.length || busy} className="rounded-xl border border-white/15 bg-white/5 py-2 disabled:opacity-40">🗑️ 새로</button>
          </div>
          <label className="flex items-center justify-between text-sm">
            안내선 보이기
            <input type="checkbox" className="size-5" checked={guide} onChange={(e) => setGuide(e.target.checked)} />
          </label>
          {note && <p className="rounded-xl border border-[#ffd23f]/50 bg-[#ffd23f]/10 px-3 py-2 text-sm text-[#ffe7a0]">{note}</p>}
          <div className="flex-1" />
          <button
            onClick={() => void convert()}
            disabled={busy}
            className="h-16 rounded-2xl border-2 border-[#c9a6ff] bg-gradient-to-b from-[#a46bff] to-[#6a2ee0] font-display text-2xl shadow-[0_5px_0_#3c1680] transition active:translate-y-0.5 disabled:opacity-60"
          >
            ✨ 3D로 만들기
          </button>
        </aside>
      </div>
    </div>
  )
}
