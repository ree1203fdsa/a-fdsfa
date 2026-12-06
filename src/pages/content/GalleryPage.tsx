import { ReportButton } from '@/components/ReportButton'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { WEAPON_INFO, type WeaponType } from '@shared/constants'
import { MAPS } from '@shared/maps'
import { cx, Loading, ScreenHeader, Tabs } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { sfx } from '@/lib/sound'
import { toast } from '@/stores/toast'

interface ThemeData {
  weapons: G[]
  theme?: { word: string; emoji: string; hint: string }
  yesterday?: { theme: string; id: number; name: string; previewPng: string; likes: number; owner: string } | null
  maps?: { id: number; name: string; theme: string; likes: number; plays: number; owner: string; featured: boolean }[]
}
const png = (p: string) => (p.startsWith('data:') ? p : `data:image/png;base64,${p}`)

/** 오늘의 주제 전시관: today's theme, yesterday's winner and recommended maps. */
function ThemeHeader({ d, onMap, onDraw, onOpen }: { d: ThemeData; onMap: () => void; onDraw: () => void; onOpen: (id: number) => void }) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <div className="panel cut-lg flex items-center gap-3 p-3 md:col-span-2">
        <span className="text-5xl">{d.theme!.emoji}</span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl">오늘의 주제: {d.theme!.word}</p>
          <p className="text-xs text-dim">{d.theme!.hint} · ❤️ 좋아요가 곧 투표예요. 하루 1위는 다음 날 🪙500 · 💎5 · 칭호 「오늘의 화가」를 받아요!</p>
        </div>
        <button onClick={onDraw} className="gloss shrink-0 rounded-xl bg-gradient-to-b from-[#ffe25a] to-[#f0a400] px-3 py-2 text-sm font-bold text-ink">🖌️ 그리러 가기</button>
      </div>
      {d.yesterday ? (
        <button onClick={() => onOpen(d.yesterday!.id)} className="panel cut-lg flex items-center gap-2 p-2 text-left">
          <img src={png(d.yesterday.previewPng)} alt="" className="size-16 rounded-lg bg-white object-contain" />
          <span className="min-w-0"><span className="block text-xs text-[#ffd23f]">👑 어제 주제 1위 · {d.yesterday.theme}</span><span className="block truncate font-bold">{d.yesterday.name}</span><span className="block text-xs text-dim">{d.yesterday.owner} · ❤️ {d.yesterday.likes}</span></span>
        </button>
      ) : <div className="panel cut-lg grid place-items-center p-3 text-center text-xs text-dim">어제 주제 1위가 아직 없어요.</div>}
      {!!d.maps?.length && (
        <div className="panel cut-lg p-3 md:col-span-3">
          <p className="mb-2 flex items-center font-display text-lg">🗺️ 추천 공개 맵<button onClick={onMap} className="ml-auto text-xs text-dim underline">맵 제작소에서 추천하기 ›</button></p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {d.maps.map((m) => (
              <div key={m.id} className="w-40 shrink-0 rounded-xl bg-white/5 p-2 text-sm">
                <p className="truncate font-bold">{m.featured && '⭐ '}{MAPS[m.theme]?.emoji} {m.name}</p>
                <p className="truncate text-xs text-dim">{m.owner} · 👍 {m.likes} · ⚔️ {m.plays}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

interface G { id: number; name: string; type: string; level: number; previewPng: string; likes: number; liked: boolean; owner: string; ownerTitle: string | null; mine: boolean }

/** 무기 갤러리 */
export default function GalleryPage() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const [sort, setSort] = useState<'theme' | 'week' | 'popular' | 'new' | 'mine'>('theme')
  const q = useQuery({ queryKey: ['gallery', sort], queryFn: () => api.get<ThemeData>(sort === 'theme' ? '/gallery/theme' : `/gallery?sort=${sort === 'mine' ? 'new' : sort}${sort === 'mine' ? '&mine=true' : ''}`) })
  async function like(w: G) {
    try {
      const r = await api.post<{ liked: boolean; likes: number }>(`/gallery/${w.id}/like`)
      if (r.liked) sfx.coin()
      qc.setQueryData(['gallery', sort], (old: ThemeData | undefined) => old && { ...old, weapons: old.weapons.map((x) => (x.id === w.id ? { ...x, liked: r.liked, likes: r.likes } : x)) })
    } catch (e) { toast.error(errorMessage(e)) }
  }
  return (
    <div className="pb-10">
      <ScreenHeader title="무기 갤러리" sub="GALLERY" />
      <div className="mx-auto max-w-5xl space-y-3 px-3">
        <Tabs value={sort} onChange={setSort} items={[{ value: 'theme', label: '🎨 오늘의 주제' }, { value: 'week', label: '🔥 이번 주 인기' }, { value: 'popular', label: '❤️ 전체 인기' }, { value: 'new', label: '🆕 새로 올라온' }, { value: 'mine', label: '🙋 내가 올린' }]} />
        {sort === 'theme' && q.data?.theme ? <ThemeHeader d={q.data} onMap={() => nav('/maps')} onDraw={() => nav('/workshop')} onOpen={(id) => nav(`/inventory/${id}`)} /> : <p className="text-xs text-dim">내 무기를 올리려면 보관함 → 무기 → 🖼️ 갤러리에 올리기를 눌러요.</p>}
        {q.isLoading ? <Loading /> : !q.data?.weapons.length ? <p className="py-10 text-center text-dim">{sort === 'theme' ? '아직 오늘의 주제 무기가 없어요. 첫 번째로 올려 보세요!' : '아직 올라온 무기가 없어요.'}</p> : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {q.data.weapons.map((w, i) => (
              <div key={w.id} className="panel cut-lg overflow-hidden">
                <button onClick={() => nav(`/inventory/${w.id}`)} className="relative block w-full">
                  <img src={w.previewPng.startsWith('data:') ? w.previewPng : `data:image/png;base64,${w.previewPng}`} alt={w.name} className="aspect-square w-full bg-white object-contain" />
                  {(sort === 'week' || sort === 'theme') && i < 3 && w.likes > 0 && <span className="absolute left-1.5 top-1.5 text-2xl">{['🥇', '🥈', '🥉'][i]}</span>}
                  <span className="absolute right-1.5 top-1.5 rounded-md bg-black/60 px-1.5 text-xs">{WEAPON_INFO[w.type as WeaponType]?.emoji} Lv.{w.level}</span>
                </button>
                <div className="flex items-center gap-2 p-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{w.name}</p>
                    <p className="truncate text-xs text-dim">{w.ownerTitle && <span className="text-[#ffd23f]">「{w.ownerTitle}」</span>}{w.owner}</p>
                  </div>
                  {!w.mine && <ReportButton targetType="WEAPON" targetId={`gallery:${w.id}`} context={`전시관: ${w.name} (${w.owner})`} label="🚨" className="text-sm" />}
                  <button onClick={() => like(w)} disabled={w.mine} className={cx('rounded-full px-2 py-1 text-sm font-bold', w.liked ? 'bg-[#ff4d6d] text-white' : 'bg-white/10')}>{w.liked ? '❤️' : '🤍'} {w.likes}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
