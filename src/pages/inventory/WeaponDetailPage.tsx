import { EVOLVE_MAX, evolveBonus } from '@shared/mutators'
import { WEAPON_MAX_LEVEL, weaponLevel, weaponLevelBonus } from '@shared/progression'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Group } from 'three'
import { TOOL_BY_ID, WEAPON_INFO } from '@shared/constants'
import { checkWeaponName } from '@shared/text'
import { SpecialBox, StatBars } from '@/components/StatBars'
import { Button, Confirm, ErrorBox, IconButton, Loading, Modal, Pill, ScreenHeader } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { sfx } from '@/lib/sound'
import type { WeaponDetail } from '@/lib/weapons'
import { useAuth } from '@/stores/auth'
import { toast } from '@/stores/toast'
import { downloadGlb, sendGlbToPhone } from '@/three/exportGlb'
import WeaponView from '@/three/WeaponView'

export default function WeaponDetailPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const user = useAuth((s) => s.user)!
  const refresh = useAuth((s) => s.refresh)
  const q = useQuery({ queryKey: ['weapon', id], queryFn: () => api.get<{ weapon: WeaponDetail; own: boolean }>(`/weapons/${id}`) })
  const group = useRef<Group | null>(null)
  const [built, setBuilt] = useState(false)
  const [rename, setRename] = useState<string | null>(null)
  const [confirmDel, setConfirmDel] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const onBuilt = useCallback((g: Group | null) => {
    group.current = g
    setBuilt(Boolean(g))
  }, [])

  if (q.isLoading) return <div className="bg-arena h-[100dvh]"><Loading /></div>
  if (q.isError) return <div className="bg-arena h-[100dvh] p-6"><ErrorBox error={q.error} onRetry={() => void q.refetch()} /></div>
  const w = q.data!.weapon
  const own = q.data!.own
  const equipped = user.equippedWeaponId === w.id
  const info = WEAPON_INFO[w.type]

  async function act(name: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(name)
    try {
      await fn()
      sfx.success()
      toast.success(ok)
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['weapons'] }), qc.invalidateQueries({ queryKey: ['weapon', id] })])
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="bg-arena flex h-[100dvh] flex-col">
      <ScreenHeader
        title={w.name}
        sub={`${info.nameEn} · #${w.id}`}
        right={own && (<div className="flex gap-2">
          <IconButton label={w.inGallery ? '갤러리에서 내리기' : '갤러리에 올리기'} onClick={() => act('gallery', () => api.patch(`/weapons/${w.id}`, { inGallery: !w.inGallery }), w.inGallery ? '갤러리에서 내렸어요.' : '무기 갤러리에 올렸어요! 다른 사람들이 좋아요를 누를 수 있어요.')}>
            {w.inGallery ? '🖼️' : '📤'}
          </IconButton>
          <IconButton label={w.favorite ? '즐겨찾기 해제' : '즐겨찾기'} onClick={() => act('fav', () => api.patch(`/weapons/${w.id}`, { favorite: !w.favorite }), w.favorite ? '즐겨찾기를 해제했어요.' : '즐겨찾기에 추가했어요.')}>
            {w.favorite ? '⭐' : '☆'}
          </IconButton>
        </div>)}
      />
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-[42vh] flex-1">
          <WeaponView strokes={w.strokes} paperId={w.paperId} type={w.type} params={w.modelParams} onBuilt={onBuilt} className="absolute inset-0" />
          {equipped && <Pill className="absolute left-3 top-3 bg-accent text-ink">⚔️ 전투에 장착 중</Pill>}
        </div>
        <aside className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-white/10 bg-ink/30 p-4 scrollbar-thin lg:w-[24rem] lg:border-l">
          <div className="flex items-center gap-3">
            {w.previewPng && <img src={w.previewPng} alt="원본 그림" className="size-16 rounded-lg bg-white object-contain" />}
            <div>
              <p className="font-display text-xl">{info.emoji} {info.name}</p>
              <p className="text-xs text-dim">{new Date(w.createdAt).toLocaleDateString('ko-KR')} 제작 · {w.toolsUsed.map((t) => TOOL_BY_ID[t]?.name).filter(Boolean).join(', ')}</p>
            </div>
          </div>
          {(() => {
            const lv = weaponLevel(w.xp ?? 0)
            return (
              <div className="rounded-2xl border border-[#ffd23f]/40 bg-[#ffd23f]/10 p-3">
                <div className="flex items-center justify-between">
                  <p className="font-display text-lg">⭐ 무기 레벨 {lv.level}{lv.level >= WEAPON_MAX_LEVEL && ' (최고)'}</p>
                  <p className="font-num text-sm text-dim">{lv.need ? `${lv.into} / ${lv.need} XP` : 'MAX'}</p>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-black/40">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#ffd23f] to-[#ff9f1c]" style={{ width: `${lv.need ? (lv.into / lv.need) * 100 : 100}%` }} />
                </div>
                <p className="mt-1.5 text-xs text-dim">전투에서 쓸수록 강해져요(승리 +40, 무승부 +30, 패배 +25 XP). 레벨마다 공격력·방어력 +3%, Lv.3부터 반짝여요.{lv.level > 1 && ` 지금 보너스: +${Math.round((weaponLevelBonus(lv.level) - 1) * 100)}%`}</p>
              </div>
            )
          })()}
          {own && <EvolveBox w={w} onDone={() => void qc.invalidateQueries({ queryKey: ['weapon'] })} />}
          <StatBars stats={w.stats} />
          <SpecialBox type={w.type} />
          {own && (
            <div className="mt-auto space-y-2 pt-2">
              {equipped ? (
                <Button variant="secondary" className="w-full" loading={busy === 'equip'} onClick={() => act('equip', () => api.post('/weapons/unequip'), '장착을 해제했어요.')}>장착 해제</Button>
              ) : (
                <Button size="lg" className="w-full" loading={busy === 'equip'} onClick={() => act('equip', () => api.post(`/weapons/${w.id}/equip`), `${w.name}을(를) 장착했어요!`)}>⚔️ 전투에 장착하기</Button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => setRename(w.name)}>✏️ 이름 바꾸기</Button>
                <Button variant="secondary" loading={busy === 'dup'} onClick={() => act('dup', () => api.post(`/weapons/${w.id}/duplicate`), '무기를 복제했어요.')}>📄 복제</Button>
                <Button
                  variant="blue" disabled={!built} loading={busy === 'phone'}
                  onClick={async () => {
                    if (!group.current) return
                    setBusy('phone')
                    try {
                      const r = await sendGlbToPhone(group.current, w.id)
                      if (!r.enabled) toast.info('휴대폰 자동 저장이 꺼져 있어요.')
                      else if (r.delivered) toast.success(`S22의 ${r.phonePath}에 저장했어요!`)
                      else toast.info('S22가 연결돼 있지 않아 컴퓨터에 보관했어요. 연결되면 자동으로 보내요.')
                    } catch (e) {
                      toast.error(errorMessage(e))
                    } finally {
                      setBusy(null)
                    }
                  }}
                >
                  📲 S22로 보내기
                </Button>
                <Button
                  variant="secondary" disabled={!built}
                  onClick={async () => {
                    if (!group.current) return
                    const bytes = await downloadGlb(group.current, w.name)
                    toast.success(`3D 파일(.glb, ${(bytes / 1024).toFixed(0)}KB)을 이 기기에 저장했어요.`)
                  }}
                >
                  💾 이 기기에 저장
                </Button>
              </div>
              <Button variant="danger" className="w-full" onClick={() => setConfirmDel(true)}>🗑 무기 삭제</Button>
            </div>
          )}
        </aside>
      </div>

      <Modal open={rename !== null} onClose={() => setRename(null)} title="이름 바꾸기">
        <input
          value={rename ?? ''} onChange={(e) => setRename(e.target.value)} maxLength={16} autoFocus
          className="mb-1 h-12 w-full rounded-xl border-2 border-white/15 bg-black/30 px-3 font-display text-lg outline-none focus:border-accent"
        />
        <p className="mb-4 text-xs text-bad">{rename !== null && checkWeaponName(rename)}</p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setRename(null)}>취소</Button>
          <Button
            className="flex-1" disabled={rename === null || Boolean(checkWeaponName(rename))} loading={busy === 'rename'}
            onClick={async () => {
              await act('rename', () => api.patch(`/weapons/${w.id}`, { name: rename!.trim() }), '이름을 바꿨어요.')
              setRename(null)
            }}
          >
            바꾸기
          </Button>
        </div>
      </Modal>
      <Confirm
        open={confirmDel} danger title="무기를 삭제할까요?" confirmText="삭제" loading={busy === 'del'}
        message={<><b className="text-text">{w.name}</b>을(를) 보관함에서 지워요. 삭제한 무기는 되돌릴 수 없어요.{equipped && ' 지금 장착 중인 무기라 장착도 해제돼요.'}</>}
        onCancel={() => setConfirmDel(false)}
        onConfirm={async () => {
          setBusy('del')
          try {
            await api.del(`/weapons/${w.id}`)
            toast.success('무기를 삭제했어요.')
            await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['weapons'] })])
            nav('/inventory', { replace: true })
          } catch (e) {
            toast.error(errorMessage(e))
            setBusy(null)
          }
        }}
      />
    </div>
  )
}

/** 무기 진화: combine with another max-level weapon. */
function EvolveBox({ w, onDone }: { w: { id: number; name: string; level?: number; evolved?: number }; onDone: () => void }) {
  const list = useQuery({ queryKey: ['weapons', 'evolve'], queryFn: () => api.get<{ weapons: { id: number; name: string; level?: number }[] }>('/weapons') })
  const [pick, setPick] = useState<number | ''>('')
  const stage = w.evolved ?? 0
  const ready = (w.level ?? 1) >= WEAPON_MAX_LEVEL
  const mats = (list.data?.weapons ?? []).filter((x) => x.id !== w.id && (x.level ?? 1) >= WEAPON_MAX_LEVEL)
  return (
    <div className="rounded-xl border-2 border-[#c9a6ff]/40 bg-[#7b5cff]/10 p-3 text-sm">
      <p className="font-display text-lg">⚗️ 무기 진화 {stage > 0 ? `${stage}단계` : ''}<span className="ml-1 text-xs text-dim">({stage}/{EVOLVE_MAX})</span></p>
      {stage >= EVOLVE_MAX ? <p className="text-xs text-ok">최고 단계까지 진화했어요! (+{Math.round((evolveBonus(stage) - 1) * 100)}%)</p>
        : !ready ? <p className="text-xs text-dim">레벨 {WEAPON_MAX_LEVEL}이 되면 다른 레벨 {WEAPON_MAX_LEVEL} 무기와 합쳐서 진화할 수 있어요. 진화할 때마다 +8% 강해지고 빛이 나요.</p>
        : !mats.length ? <p className="text-xs text-dim">재료로 쓸 다른 레벨 {WEAPON_MAX_LEVEL} 무기가 필요해요.</p>
        : (
          <div className="mt-1 flex gap-2">
            <select value={pick} onChange={(e) => setPick(e.target.value ? Number(e.target.value) : '')} className="h-9 flex-1 rounded-lg border border-white/15 bg-black/30 px-2">
              <option value="">재료 무기 고르기 (사라져요)</option>
              {mats.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <Button size="sm" disabled={!pick} onClick={async () => {
              if (!pick || !confirm('재료 무기는 사라지고, 이 무기가 진화해요. 계속할까요?')) return
              try { await api.post(`/weapons/${w.id}/evolve`, { materialId: pick }); sfx.levelUp(); toast.success(`⚗️ 진화 성공! ${stage + 1}단계`); setPick(''); onDone() } catch (e) { toast.error(errorMessage(e)) }
            }}>진화!</Button>
          </div>
        )}
    </div>
  )
}
