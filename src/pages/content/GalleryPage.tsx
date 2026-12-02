import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { WEAPON_INFO, type WeaponType } from '@shared/constants'
import { cx, Loading, ScreenHeader, Tabs } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { sfx } from '@/lib/sound'
import { toast } from '@/stores/toast'

interface G { id: number; name: string; type: string; level: number; previewPng: string; likes: number; liked: boolean; owner: string; ownerTitle: string | null; mine: boolean }

/** 무기 갤러리 */
export default function GalleryPage() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const [sort, setSort] = useState<'week' | 'popular' | 'new' | 'mine'>('week')
  const q = useQuery({ queryKey: ['gallery', sort], queryFn: () => api.get<{ weapons: G[] }>(`/gallery?sort=${sort === 'mine' ? 'new' : sort}${sort === 'mine' ? '&mine=true' : ''}`) })
  async function like(w: G) {
    try {
      const r = await api.post<{ liked: boolean; likes: number }>(`/gallery/${w.id}/like`)
      if (r.liked) sfx.coin()
      qc.setQueryData(['gallery', sort], (old: { weapons: G[] } | undefined) => old && { weapons: old.weapons.map((x) => (x.id === w.id ? { ...x, liked: r.liked, likes: r.likes } : x)) })
    } catch (e) { toast.error(errorMessage(e)) }
  }
  return (
    <div className="pb-10">
      <ScreenHeader title="무기 갤러리" sub="GALLERY" />
      <div className="mx-auto max-w-5xl space-y-3 px-3">
        <Tabs value={sort} onChange={setSort} items={[{ value: 'week', label: '🔥 이번 주 인기' }, { value: 'popular', label: '❤️ 전체 인기' }, { value: 'new', label: '🆕 새로 올라온' }, { value: 'mine', label: '🙋 내가 올린' }]} />
        <p className="text-xs text-dim">내 무기를 올리려면 보관함 → 무기 → 🖼️ 갤러리에 올리기를 눌러요.</p>
        {q.isLoading ? <Loading /> : !q.data?.weapons.length ? <p className="py-10 text-center text-dim">아직 올라온 무기가 없어요.</p> : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {q.data.weapons.map((w, i) => (
              <div key={w.id} className="panel cut-lg overflow-hidden">
                <button onClick={() => nav(`/inventory/${w.id}`)} className="relative block w-full">
                  <img src={w.previewPng.startsWith('data:') ? w.previewPng : `data:image/png;base64,${w.previewPng}`} alt={w.name} className="aspect-square w-full bg-white object-contain" />
                  {sort === 'week' && i < 3 && <span className="absolute left-1.5 top-1.5 text-2xl">{['🥇', '🥈', '🥉'][i]}</span>}
                  <span className="absolute right-1.5 top-1.5 rounded-md bg-black/60 px-1.5 text-xs">{WEAPON_INFO[w.type as WeaponType]?.emoji} Lv.{w.level}</span>
                </button>
                <div className="flex items-center gap-2 p-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{w.name}</p>
                    <p className="truncate text-xs text-dim">{w.ownerTitle && <span className="text-[#ffd23f]">「{w.ownerTitle}」</span>}{w.owner}</p>
                  </div>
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
