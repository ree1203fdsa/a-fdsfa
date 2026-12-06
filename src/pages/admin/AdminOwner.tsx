import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Button, cx, Loading } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { toast } from '@/stores/toast'
import { useAdmin } from './AdminLayout'

export const OWNER_USERNAME = 'ree1203'
export const useIsOwner = () => {
  const a = useAdmin().data?.admin
  return a?.role === 'SUPER_ADMIN' && a.username === OWNER_USERNAME
}

interface Row { key: string; label: string; desc: string; group: string; value: unknown; def: unknown }
type Json = null | boolean | number | string | Json[] | { [k: string]: Json }

const isObj = (v: unknown): v is Record<string, Json> => !!v && typeof v === 'object' && !Array.isArray(v)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** 👑 모든 설정: every game setting, editable by the owner (ree1203) only. */
export function AdminOwner() {
  const owner = useIsOwner()
  const q = useQuery({ queryKey: ['admin', 'owner-config'], queryFn: () => api.get<{ sections: Row[] }>('/admin/owner/config'), enabled: owner })
  const [group, setGroup] = useState('전체')
  const [find, setFind] = useState('')
  if (!owner) return <div className="panel cut-lg p-6 text-center">🔒 이 화면은 최고 관리자 <b>ree1203</b>만 쓸 수 있어요.</div>
  if (!q.data) return <Loading />
  const groups = ['전체', ...Array.from(new Set(q.data.sections.map((s) => s.group)))]
  const f = find.trim().toLowerCase()
  const list = q.data.sections.filter((s) => (group === '전체' || s.group === group) && (!f || (s.label + s.desc + s.key + JSON.stringify(s.value)).toLowerCase().includes(f)))
  return (
    <div className="space-y-3">
      <div className="panel cut-lg space-y-2 p-4">
        <h2 className="font-display text-xl">👑 모든 설정 <span className="text-sm text-dim">(ree1203 전용)</span></h2>
        <p className="text-sm text-dim">게임의 설정값을 한곳에서 바꿔요. 저장하면 바로 적용되고, 바꾼 기록은 <b>서버 상태·기록 → 관리 기록</b>에 남아서 한 번에 되돌릴 수 있어요.</p>
        <div className="flex flex-wrap gap-1.5">
          {groups.map((g) => <button key={g} onClick={() => setGroup(g)} className={cx('rounded-xl px-3 py-1.5 text-sm font-bold', group === g ? 'bg-accent text-ink' : 'bg-white/10')}>{g}</button>)}
        </div>
        <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="설정 찾기 (예: 초대, 코인, 랭크)" className="w-full rounded-xl border-2 border-white/15 bg-black/30 px-3 py-2 text-sm outline-none focus:border-accent" />
      </div>
      {list.map((s) => <SectionCard key={s.key} row={s} />)}
      {!list.length && <p className="p-6 text-center text-dim">찾는 설정이 없어요.</p>}
    </div>
  )
}

function SectionCard({ row }: { row: Row }) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [val, setVal] = useState<Json>(row.value as Json)
  const [raw, setRaw] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setVal(row.value as Json) }, [row.value])
  const changed = !same(val, row.value)
  const isDefault = same(row.value, row.def)
  const simple = useMemo(() => canForm(row.value as Json), [row.value])

  async function save(v: unknown) {
    setBusy(true)
    try {
      await api.put(`/admin/owner/config/${encodeURIComponent(row.key)}`, { value: v })
      toast.success(`${row.label} 저장했어요.`)
      await qc.invalidateQueries({ queryKey: ['admin', 'owner-config'] })
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  function saveRaw() {
    let v: unknown
    try { v = JSON.parse(text || JSON.stringify(val)) } catch { return toast.error('JSON 모양이 올바르지 않아요. 쉼표나 따옴표를 확인해 주세요.') }
    void save(v)
  }

  return (
    <section className="panel cut-lg p-4">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-left">
        <div className="min-w-0 flex-1">
          <p className="font-bold">{row.label} {!isDefault && <span className="ml-1 rounded-md bg-accent/20 px-1.5 text-xs text-accent">바꿈</span>}</p>
          <p className="truncate text-xs text-dim">{row.desc}</p>
        </div>
        <span className="text-dim">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {raw || !simple ? (
            <textarea value={text || JSON.stringify(val, null, 2)} onChange={(e) => setText(e.target.value)} rows={Math.min(20, JSON.stringify(val, null, 2).split('\n').length + 1)} spellCheck={false} className="w-full rounded-xl border-2 border-white/15 bg-black/40 p-3 font-mono text-xs outline-none focus:border-accent" translate="no" />
          ) : (
            <Fields value={val} def={row.def as Json} onChange={setVal} />
          )}
          <div className="flex flex-wrap gap-2">
            {raw || !simple
              ? <Button size="sm" loading={busy} onClick={saveRaw}>💾 저장</Button>
              : <Button size="sm" loading={busy} disabled={!changed} onClick={() => void save(val)}>💾 저장</Button>}
            {simple && <Button size="sm" variant="secondary" onClick={() => { setRaw(!raw); setText('') }}>{raw ? '🧩 칸으로 보기' : '{ } JSON으로 보기'}</Button>}
            <Button size="sm" variant="secondary" onClick={() => { setVal(row.value as Json); setText('') }}>↩️ 저장 전으로</Button>
            {!isDefault && <Button size="sm" variant="secondary" onClick={() => { if (confirm(`${row.label}을(를) 처음 값으로 되돌릴까요?`)) void save(row.def) }}>🔄 처음 값으로</Button>}
          </div>
        </div>
      )}
    </section>
  )
}

/** Objects made of numbers, true/false and text (one level of nesting) get input boxes; anything else is edited as JSON. */
function canForm(v: Json, depth = 0): boolean {
  if (!isObj(v)) return false
  return Object.values(v).every((x) => x === null || ['number', 'boolean', 'string'].includes(typeof x) || (depth < 1 && isObj(x) && canForm(x, depth + 1)))
}

function Fields({ value, def, onChange }: { value: Json; def: Json; onChange: (v: Json) => void }) {
  if (!isObj(value)) return null
  const d = isObj(def) ? def : {}
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {Object.entries(value).map(([k, v]) => {
        const set = (nv: Json) => onChange({ ...value, [k]: nv })
        const name = LABELS[k] ?? k
        if (isObj(v)) {
          return (
            <div key={k} className="rounded-xl border border-white/10 p-2 sm:col-span-2">
              <p className="mb-1 text-xs font-bold text-dim" translate="no">{name}</p>
              <Fields value={v} def={d[k] ?? null} onChange={set} />
            </div>
          )
        }
        const dv = d[k]
        const diff = dv !== undefined && !same(dv, v)
        return (
          <label key={k} className={cx('flex items-center gap-2 rounded-xl border px-2 py-1.5 text-sm', diff ? 'border-accent/60' : 'border-white/10')}>
            <span className="min-w-0 flex-1 truncate" title={k} translate="no">{name}{diff && <span className="ml-1 text-xs text-dim">(처음 {String(dv)})</span>}</span>
            {typeof v === 'boolean' ? (
              <input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} className="h-5 w-5" />
            ) : typeof v === 'number' || (v === null && typeof dv === 'number') ? (
              <input type="number" value={v ?? ''} onChange={(e) => set(e.target.value === '' ? null : Number(e.target.value))} className="w-28 rounded-lg bg-black/40 px-2 py-1 text-right outline-none focus:ring-2 focus:ring-accent" />
            ) : (
              <input value={v === null ? '' : String(v)} onChange={(e) => set(e.target.value)} className="w-40 rounded-lg bg-black/40 px-2 py-1 outline-none focus:ring-2 focus:ring-accent" />
            )}
          </label>
        )
      })}
    </div>
  )
}

/** Friendly names for common setting fields. */
const LABELS: Record<string, string> = {
  inviteCoins: '초대 보상 코인', inviteGems: '초대 보상 보석', inviteMax: '초대 보상 최대 인원',
  galleryHideReports: '전시관 자동 숨김 신고 수', rankBotAfterSec: '랭크 AI 자동 매칭 (초)', rankBotNowSec: '"지금 AI와 하기" 버튼 (초)',
  rankLeavePenalty: '랭크전 탈주 감점', freeEraserWeapons: '무료 지우개 무기 수', themeWinCoins: '주제 1위 코인', themeWinGems: '주제 1위 보석',
  items: '전투 아이템 상자', itemEverySec: '아이템 상자 간격 (초)', fever: '마지막 30초 피버 타임',
  practiceChallengeSec: '연습 도전 시간 (초)', practiceHpRegen: '연습장 체력 회복/초', practiceSpRegen: '연습장 특수 게이지/초',
  ranked: '랭크전', raid: '레이드', paint: '색칠 모드', practice: '연습장', minigames: '미니게임', shop: '상점', coupons: '쿠폰', mapMaker: '맵 만들기', guild: '길드', chat: '채팅', replays: '리플레이',
  on: '켜기', message: '안내 문구', reports: '신고 수', minutes: '제재 시간 (분)', maxBattles: '최대 동시 전투', days: '며칠 안 왔을 때', coins: '코인', gems: '보석', xp: '경험치',
  reportsPerHour: '시간당 신고 경고', errorsPerHour: '시간당 오류 경고', coinsPerDay: '하루 코인 지급 경고', damage: '공격력 배율', speed: '속도 배율', defense: '방어력 배율',
}
