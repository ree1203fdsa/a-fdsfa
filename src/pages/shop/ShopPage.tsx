import { GEM_EXCHANGE } from '@shared/items'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { COSMETIC_SLOT_NAMES, PAPER_BY_ID, PROFILE_SLOT_NAMES, type CosmeticSlot, type ProfileSlot } from '@shared/constants'
import { Button, Confirm, cx, ErrorBox, Loading, Pill, ScreenHeader, Tabs } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { sfx } from '@/lib/sound'
import { useAuth } from '@/stores/auth'
import { toast } from '@/stores/toast'

interface ShopItem {
  id: string; category: 'TOOL' | 'COSMETIC' | 'PROFILE' | 'SLOT'; slot: string | null; name: string; description: string
  price: number; gemPrice: number | null; dyeColor?: string | null; effect: Record<string, unknown>; limited: boolean; stock: number | null; available: boolean; owned: boolean; equipped: boolean
}
interface ShopData {
  discount?: number
  coins: number; level: number; slots: number; maxSlots: number; items: ShopItem[]
  papers: { id: string; name: string; unlockLevel: number; unlocked: boolean }[]
}

type Tab = 'tools' | 'papers' | 'character' | 'profile' | 'slots' | 'gems'

const TOOL_ICON: Record<string, string> = {
  tool_ballpoint: '🖊️', tool_eraser: '🧽', tool_pencil: '✏️', tool_marker: '🖍️', tool_highlighter: '🖌️', tool_brush: '🖌️',
  tool_rainbow: '🌈', tool_neon: '💡', tool_gold: '✨', tool_legendary: '🌟',
}
const SLOT_ICON: Record<string, string> = {
  hair: '💇', face: '😊', top: '👕', bottom: '👖', shoes: '👟', gloves: '🧤', hat: '🎩', glasses: '👓', accessory: '🧣',
  color: '🎨', back: '🦸', victory: '🎉', pet: '🐾', frame: '🖼️', background: '🌅', title: '🏷️', decoration: '💖',
}

export default function ShopPage() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'tools'
  const user = useAuth((s) => s.user)!
  const refresh = useAuth((s) => s.refresh)
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopData>('/shop') })
  const [buying, setBuying] = useState<ShopItem | null>(null)
  const [busy, setBusy] = useState(false)

  async function buy() {
    if (!buying) return
    setBusy(true)
    try {
      await api.post('/shop/buy', { itemId: buying.id })
      sfx.coin()
      toast.coin(`${buying.name} 구매 완료!`)
      setBuying(null)
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['shop'] }), qc.invalidateQueries({ queryKey: ['owned'] })])
    } catch (e) {
      sfx.error()
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function equip(item: ShopItem, on: boolean) {
    try {
      await api.post('/items/equip', { itemId: item.id, equip: on })
      sfx.click()
      toast.success(on ? `${item.name} 장착!` : `${item.name} 해제`)
      await qc.invalidateQueries({ queryKey: ['shop'] })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const items = shop.data?.items ?? []
  const coins = user.coins

  return (
    <div className="bg-arena min-h-[100dvh]">
      <ScreenHeader
        title="상점"
        sub="SHOP"
        right={
          <span className="panel cut-lg flex h-11 items-center gap-3 px-3 font-num text-lg font-bold"><span>💎 {(user.gems ?? 0).toLocaleString()}</span><span>🪙 {coins.toLocaleString()}</span></span>
        }
      />
      <div className="mx-auto max-w-5xl space-y-4 p-4">
        {(shop.data?.discount ?? 0) > 0 && <p className="panel cut-lg animate-pulse px-4 py-2 text-center font-display text-lg text-[#ffd23f]">🎉 이벤트 중! 코인 상품 {shop.data!.discount}% 할인</p>}
        <Tabs
          value={tab}
          onChange={(v) => setParams({ tab: v }, { replace: true })}
          items={[
            { value: 'tools', label: '🖌️ 그림 도구' },
            { value: 'papers', label: '📄 종이' },
            { value: 'character', label: '👕 캐릭터' },
            { value: 'profile', label: '🖼️ 프로필' },
            { value: 'slots', label: '🎒 보관함 확장' },
            { value: 'gems', label: '💎 보석 상점' },
          ]}
        />
        {shop.isLoading ? (
          <Loading />
        ) : shop.isError ? (
          <ErrorBox error={shop.error} onRetry={() => void shop.refetch()} />
        ) : tab === 'papers' ? (
          <div>
            <p className="mb-3 text-sm text-dim">종이는 코인으로 사는 게 아니라 <b className="text-text">레벨이 오르면 자동으로 열려요.</b> 종이는 겉모습만 바꾸고 능력치에는 영향이 없어요.</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {shop.data!.papers.map((p) => (
                <div key={p.id} className={cx('panel cut-lg overflow-hidden', !p.unlocked && 'opacity-70')}>
                  <div className="relative h-24" style={{ background: PAPER_BY_ID[p.id]?.bg }}>
                    {!p.unlocked && <div className="absolute inset-0 grid place-items-center bg-black/50 text-2xl">🔒</div>}
                  </div>
                  <div className="p-2.5">
                    <p className="font-bold">{p.name}</p>
                    <p className={cx('text-xs', p.unlocked ? 'text-ok' : 'text-dim')}>{p.unlocked ? '✓ 사용 가능' : `레벨 ${p.unlockLevel}에 열려요`}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'gems' ? (
          <GemTab
            gems={user.gems ?? 0}
            items={items.filter((i) => i.gemPrice)}
            onBuy={setBuying}
            onEquip={equip}
            onExchanged={() => void Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['shop'] })])}
          />
        ) : tab === 'slots' ? (
          <SlotsTab data={shop.data!} coins={coins} onBuy={setBuying} />
        ) : (
          <ItemGrid
            items={items.filter((i) => !i.gemPrice && (tab === 'tools' ? i.category === 'TOOL' : tab === 'character' ? i.category === 'COSMETIC' : i.category === 'PROFILE'))}
            grouped={tab !== 'tools'}
            coins={coins}
            onBuy={setBuying}
            onEquip={equip}
            onOpenWorkshop={() => nav('/workshop')}
          />
        )}
      </div>

      <Confirm
        open={buying !== null}
        title="구매할까요?"
        confirmText={buying?.gemPrice ? `💎 ${buying.gemPrice} 구매` : `🪙 ${buying?.price.toLocaleString()} 구매`}
        loading={busy}
        message={buying && (
          <div className="space-y-2">
            <p><b className="font-display text-lg text-text">{buying.name}</b></p>
            <p>{buying.description}</p>
            <div className="rounded-xl bg-white/5 p-3 font-num">
              <p className="flex justify-between"><span>보유 코인</span><b className="text-text">{coins.toLocaleString()}</b></p>
              <p className="flex justify-between"><span>가격</span><b className="text-bad">- {buying.price.toLocaleString()}</b></p>
              <p className="mt-1 flex justify-between border-t border-white/10 pt-1"><span>구매 후</span><b className="text-accent">{(coins - buying.price).toLocaleString()}</b></p>
            </div>
          </div>
        )}
        onCancel={() => setBuying(null)}
        onConfirm={buy}
      />
    </div>
  )
}

function BuyButton({ item, coins, onBuy }: { item: ShopItem; coins: number; onBuy: (i: ShopItem) => void }) {
  if (!item.available) return <Button size="sm" variant="secondary" disabled className="w-full">판매 종료</Button>
  const short = coins < item.price
  return (
    <Button size="sm" variant={short ? 'secondary' : 'primary'} disabled={short} className="w-full" onClick={() => onBuy(item)}>
      🪙 {item.price.toLocaleString()}{short && <span className="text-[11px] opacity-80">· 부족</span>}
    </Button>
  )
}

function ItemGrid({ items, grouped, coins, onBuy, onEquip, onOpenWorkshop }: {
  items: ShopItem[]; grouped: boolean; coins: number; onBuy: (i: ShopItem) => void; onEquip: (i: ShopItem, on: boolean) => void; onOpenWorkshop: () => void
}) {
  const groups = grouped
    ? [...new Set(items.map((i) => i.slot ?? ''))].map((slot) => ({ slot, list: items.filter((i) => (i.slot ?? '') === slot) }))
    : [{ slot: '', list: items }]
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.slot}>
          {g.slot && (
            <h3 className="mb-2 font-display text-lg">
              {SLOT_ICON[g.slot]} {COSMETIC_SLOT_NAMES[g.slot as CosmeticSlot] ?? PROFILE_SLOT_NAMES[g.slot as ProfileSlot] ?? g.slot}
            </h3>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {g.list.map((item) => {
              const color = typeof item.effect.color === 'string' ? item.effect.color : null
              return (
                <div key={item.id} className={cx('panel cut-lg flex flex-col p-3', item.equipped && '!border-accent')}>
                  <div className="relative mb-2 grid h-20 place-items-center rounded-xl bg-white/5 text-4xl">
                    {item.category === 'TOOL' ? TOOL_ICON[item.id] : SLOT_ICON[item.slot ?? ''] ?? '🎁'}
                    {color && (
                      <span
                        className="absolute bottom-2 right-2 size-5 rounded-full border-2 border-white/60"
                        style={{ background: color === 'rainbow' ? 'conic-gradient(red, orange, yellow, lime, cyan, blue, magenta, red)' : color }}
                      />
                    )}
                    {item.limited && <Pill className="absolute left-1.5 top-1.5 bg-red text-white">한정</Pill>}
                  </div>
                  <p className="font-display leading-tight">{item.name}</p>
                  <p className="mb-2 line-clamp-2 flex-1 text-xs text-dim">{item.description || (typeof item.effect.text === 'string' ? `칭호 "${item.effect.text}"` : '')}</p>
                  {item.owned ? (
                    item.category === 'TOOL' ? (
                      <Button size="sm" variant="ok" className="w-full" onClick={onOpenWorkshop}>✓ 보유 중 · 쓰러 가기</Button>
                    ) : (
                      <div className="flex gap-1">
                        <Button size="sm" variant={item.equipped ? 'secondary' : 'ok'} className="flex-1" onClick={() => onEquip(item, !item.equipped)}>
                          {item.equipped ? '해제하기' : '장착하기'}
                        </Button>
                        {item.category === 'COSMETIC' && typeof item.effect.color === 'string' && <DyeButton item={item} />}
                      </div>
                    )
                  ) : item.price === 0 ? (
                    <Button size="sm" variant="secondary" disabled className="w-full">기본 지급</Button>
                  ) : (
                    <BuyButton item={item} coins={coins} onBuy={onBuy} />
                  )}
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

function SlotsTab({ data, coins, onBuy }: { data: ShopData; coins: number; onBuy: (i: ShopItem) => void }) {
  const item = data.items.find((i) => i.category === 'SLOT')
  const full = data.slots >= data.maxSlots
  return (
    <div className="panel cut-lg mx-auto max-w-md space-y-3 p-5 text-center">
      <p className="text-6xl">🎒</p>
      <p className="font-display text-2xl">보관함 확장</p>
      <p className="text-dim">지금 보관함: <b className="font-num text-lg text-text">{data.slots}칸</b> (최대 {data.maxSlots}칸)</p>
      {item ? (
        <>
          <p className="text-sm text-dim">{item.description}</p>
          {full ? <Button disabled variant="secondary" className="w-full">이미 최대 크기예요</Button> : <BuyButton item={item} coins={coins} onBuy={onBuy} />}
        </>
      ) : (
        <p className="text-dim">지금은 판매하지 않아요.</p>
      )}
    </div>
  )
}

/** 보석 상점: gem-only cosmetics and turning gems into coins. */
function GemTab({ gems, items, onBuy, onEquip, onExchanged }: { gems: number; items: ShopItem[]; onBuy: (i: ShopItem) => void; onEquip: (i: ShopItem, on: boolean) => void; onExchanged: () => void }) {
  const [busy, setBusy] = useState<number | null>(null)
  async function exchange(pack: number) {
    setBusy(pack)
    try {
      await api.post('/shop/exchange', { pack })
      sfx.coin()
      toast.coin(`🪙 +${GEM_EXCHANGE[pack].coins.toLocaleString()}코인으로 바꿨어요!`)
      onExchanged()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="space-y-4">
      <section className="panel cut-lg p-4">
        <p className="font-display text-xl">💎 보석 {gems.toLocaleString()}개</p>
        <p className="mt-1 text-sm text-dim">보석은 시즌 패스 10·20·30단계(20개씩), 보스 레이드 승리(5개), 7일 연속 출석(10개)으로 모아요.</p>
      </section>
      <section>
        <h3 className="mb-2 font-display text-lg">✨ 보석 전용 꾸미기</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {items.map((item) => {
            const short = gems < (item.gemPrice ?? 0)
            return (
              <div key={item.id} className={cx('panel cut-lg flex flex-col p-3', item.equipped && '!border-accent')}>
                <div className="mb-2 grid h-20 place-items-center rounded-xl bg-gradient-to-br from-[#9fe9ff]/25 to-[#7b5cff]/25 text-4xl">{SLOT_ICON[item.slot ?? ''] ?? '🎁'}</div>
                <p className="mb-2 flex-1 font-display leading-tight">{item.name}</p>
                {item.owned ? (
                  <Button size="sm" variant={item.equipped ? 'secondary' : 'ok'} className="w-full" onClick={() => onEquip(item, !item.equipped)}>{item.equipped ? '해제하기' : '장착하기'}</Button>
                ) : (
                  <Button size="sm" variant={short ? 'secondary' : 'primary'} disabled={short} className="w-full" onClick={() => onBuy(item)}>💎 {item.gemPrice}{short && <span className="text-[11px] opacity-80">· 부족</span>}</Button>
                )}
              </div>
            )
          })}
        </div>
      </section>
      <section>
        <h3 className="mb-2 font-display text-lg">🔁 보석 → 코인 바꾸기</h3>
        <div className="grid grid-cols-2 gap-3">
          {GEM_EXCHANGE.map((p, i) => (
            <div key={i} className="panel cut-lg flex flex-col items-center gap-2 p-4">
              <p className="font-display text-xl">💎 {p.gems} → 🪙 {p.coins.toLocaleString()}</p>
              <Button size="sm" className="w-full" disabled={gems < p.gems} loading={busy === i} onClick={() => exchange(i)}>바꾸기</Button>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

/** 꾸미기 염색: pick any colour for an owned cosmetic (100 coins). */
function DyeButton({ item }: { item: ShopItem }) {
  const qc = useQueryClient()
  const refresh = useAuth((st) => st.refresh)
  async function dye(color: string | null) {
    try {
      await api.post('/shop/dye', { itemId: item.id, color })
      sfx.coin()
      toast.success(color ? `${item.name} 염색 완료! (🪙100)` : `${item.name} 원래 색으로 돌렸어요`)
      await Promise.all([qc.invalidateQueries({ queryKey: ['shop'] }), qc.invalidateQueries({ queryKey: ['owned'] }), refresh()])
    } catch (e) { toast.error(errorMessage(e)) }
  }
  const color = typeof item.effect.color === 'string' && item.effect.color.startsWith('#') ? item.effect.color : '#ff4d6d'
  return (
    <span className="flex gap-1">
      <label title="염색하기 (🪙100)" className="grid size-8 cursor-pointer place-items-center rounded-lg bg-white/10 text-sm">
        🎨
        <input type="color" defaultValue={color} className="sr-only" onBlur={(e) => { const c = e.target.value; if (c.toLowerCase() !== color.toLowerCase() && confirm(`이 색으로 염색할까요? (🪙100)`)) void dye(c) }} />
      </label>
      {item.dyeColor && <button title="원래 색으로" onClick={() => void dye(null)} className="grid size-8 place-items-center rounded-lg bg-white/10 text-xs">↺</button>}
    </span>
  )
}
