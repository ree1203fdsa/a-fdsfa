import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { MAPS } from '@shared/maps'
import { Button, cx, Loading, Tabs } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { toast } from '@/stores/toast'
import { useAdmin } from './AdminLayout'

/* ───────── 공통 ───────── */
const useIsSuper = () => useAdmin().data?.admin?.role === 'SUPER_ADMIN'
const input = 'h-9 rounded-lg border border-white/15 bg-black/30 px-2 text-sm outline-none focus:border-accent'
const when = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-')
function Box({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="panel cut-lg space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2"><h3 className="min-w-0 flex-1 font-display text-lg">{title}</h3>{right}</div>
      {children}
    </section>
  )
}
async function act(fn: () => Promise<unknown>, ok: string, after?: () => void) {
  try { await fn(); toast.success(ok); after?.() } catch (e) { const m = errorMessage(e); if (m) toast.error(m) }
}
function useQ<T>(key: string, path: string, refetchInterval?: number) {
  return useQuery({ queryKey: ['admin', key], queryFn: () => api.get<T>(path), refetchInterval })
}
const useRefresh = () => { const qc = useQueryClient(); return () => void qc.invalidateQueries({ queryKey: ['admin'] }) }

/* ───────── 🎚️ 스위치·안전 ───────── */
const FEATURE_NAMES: Record<string, string> = { raid: '👹 보스 레이드', paint: '🖌️ 색칠 땅따먹기', practice: '🎯 연습장', minigames: '🎮 미니게임', shop: '🛒 상점 구매', coupons: '🎁 쿠폰', mapMaker: '🗺️ 맵 만들기', guild: '🛡️ 길드 활동', chat: '💬 로비 채팅', replays: '📺 리플레이' }
interface Safety { features: Record<string, boolean>; thresholds: Record<string, number>; alerts: { reportsPerHour: number; errorsPerHour: number; coinsPerDay: number }; ipBans: { ip: string; reason: string; until: string | null }[]; load: { maxBattles: number } }
export function AdminSafety() {
  const isSuper = useIsSuper()
  const refresh = useRefresh()
  const q = useQ<Safety>('safety', '/admin/safety')
  const errors = useQ<{ errors: { at: string; where: string; message: string; stack: string }[] }>('errors', '/admin/errors', 30_000)
  const [th, setTh] = useState<Record<string, number>>({})
  const [al, setAl] = useState({ reportsPerHour: 10, errorsPerHour: 20, coinsPerDay: 300000 })
  const [bans, setBans] = useState<Safety['ipBans']>([])
  const [load, setLoad] = useState(40)
  useEffect(() => { if (q.data) { setTh(q.data.thresholds); setAl(q.data.alerts); setBans(q.data.ipBans); setLoad(q.data.load.maxBattles) } }, [q.data])
  if (!q.data) return <Loading />
  return (
    <div className="space-y-4">
      <Box title="🎚️ 기능 스위치">
        <p className="text-xs text-dim">문제가 생긴 기능만 잠깐 끌 수 있어요. 꺼진 기능을 쓰려 하면 "잠시 쉬고 있는 기능이에요"라고 나와요.</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(FEATURE_NAMES).map(([k, name]) => {
            const on = q.data.features[k] !== false
            return (
              <button key={k} onClick={() => act(() => api.put('/admin/features', { features: { [k]: !on } }), on ? '껐어요' : '켰어요', refresh)}
                className={cx('flex items-center justify-between rounded-xl border-2 px-3 py-2 text-sm font-bold', on ? 'border-ok/60 bg-ok/15' : 'border-bad/60 bg-bad/15')}>
                <span>{name}</span><span>{on ? 'ON' : 'OFF'}</span>
              </button>
            )
          })}
        </div>
      </Box>
      <Box title="💰 금액 기준 승인 규칙" right={isSuper && <Button size="sm" onClick={() => act(() => api.put('/admin/thresholds', { thresholds: th }), '저장했어요', refresh)}>💾 저장</Button>}>
        <p className="text-xs text-dim">"승인 필요" 일이라도 이 금액 이하면 바로 실행돼요. 0이면 언제나 승인을 받아요. (ree1203만 바꿀 수 있어요)</p>
        <p className="text-sm">코인 지급·회수: <input disabled={!isSuper} type="number" className={cx(input, 'w-28')} value={th['user.coins'] ?? 0} onChange={(e) => setTh({ ...th, 'user.coins': Number(e.target.value) })} /> 개 이하는 바로</p>
        <p className="text-sm">단체 보상 (1명당 코인 + 보석×50): <input disabled={!isSuper} type="number" className={cx(input, 'w-28')} value={th['reward.bulk'] ?? 0} onChange={(e) => setTh({ ...th, 'reward.bulk': Number(e.target.value) })} /> 이하는 바로</p>
      </Box>
      <Box title="🚨 이상 상황 자동 알림 · 📉 경제 경보" right={isSuper && <Button size="sm" onClick={() => act(() => api.put('/admin/alerts', al), '저장했어요', refresh)}>💾 저장</Button>}>
        <p className="text-xs text-dim">기준을 넘으면 ree1203에게 알림이 가요(같은 종류는 1시간에 한 번). 서버가 예고 없이 꺼졌다 켜져도 알려 줘요. 0 = 끄기</p>
        <div className="flex flex-wrap gap-3 text-sm">
          <label>1시간 신고 <input disabled={!isSuper} type="number" className={cx(input, 'w-20')} value={al.reportsPerHour} onChange={(e) => setAl({ ...al, reportsPerHour: Number(e.target.value) })} />건</label>
          <label>1시간 오류 <input disabled={!isSuper} type="number" className={cx(input, 'w-20')} value={al.errorsPerHour} onChange={(e) => setAl({ ...al, errorsPerHour: Number(e.target.value) })} />건</label>
          <label>하루 코인 발행 <input disabled={!isSuper} type="number" className={cx(input, 'w-32')} value={al.coinsPerDay} onChange={(e) => setAl({ ...al, coinsPerDay: Number(e.target.value) })} />개</label>
        </div>
      </Box>
      <Box title="⚡ 서버 부하 보호" right={<Button size="sm" onClick={() => act(() => api.put('/admin/load', { maxBattles: load }), '저장했어요', refresh)}>💾 저장</Button>}>
        <p className="text-sm">동시에 진행할 수 있는 전투 <input type="number" className={cx(input, 'w-20')} value={load} onChange={(e) => setLoad(Number(e.target.value))} />개. 넘으면 새 전투는 "대기 N번째" 줄을 서요.</p>
      </Box>
      <Box title="🌐 접속 차단 목록" right={<Button size="sm" onClick={() => act(() => api.put('/admin/ip-bans', { ipBans: bans }), '저장했어요', refresh)}>💾 저장</Button>}>
        <p className="text-xs text-dim">접속 주소(IP)를 적어요. 끝에 *를 붙이면 그 대역 전체(예: 1.2.3.*). 회원 카드의 로그인 기록에서 주소를 볼 수 있어요.</p>
        {bans.map((b, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <input className={cx(input, 'w-40 font-mono')} value={b.ip} onChange={(e) => setBans(bans.map((x, j) => (j === i ? { ...x, ip: e.target.value } : x)))} />
            <input className={cx(input, 'min-w-40 flex-1')} value={b.reason} onChange={(e) => setBans(bans.map((x, j) => (j === i ? { ...x, reason: e.target.value } : x)))} placeholder="이유" />
            <input type="date" className={input} value={b.until?.slice(0, 10) ?? ''} onChange={(e) => setBans(bans.map((x, j) => (j === i ? { ...x, until: e.target.value ? new Date(e.target.value + 'T23:59:59').toISOString() : null } : x)))} />
            <Button size="sm" variant="secondary" onClick={() => setBans(bans.filter((_, j) => j !== i))}>삭제</Button>
          </div>
        ))}
        <Button size="sm" variant="secondary" onClick={() => setBans([...bans, { ip: '', reason: '', until: null }])}>+ 추가</Button>
      </Box>
      <Box title={`📜 서버 오류 기록 (${errors.data?.errors.length ?? 0})`}>
        <div className="max-h-96 space-y-1 overflow-y-auto">
          {errors.data?.errors.map((e, i) => (
            <details key={i} className="rounded-lg bg-white/5 px-2 py-1 text-xs">
              <summary className="cursor-pointer"><span className="text-dim">{when(e.at)}</span> <b>{e.where}</b> · {e.message}</summary>
              <pre className="mt-1 whitespace-pre-wrap text-[11px] text-dim">{e.stack}</pre>
            </details>
          ))}
          {!errors.data?.errors.length && <p className="text-sm text-dim">오류가 없어요. 👍</p>}
        </div>
      </Box>
    </div>
  )
}

/* ───────── 👥 운영진 ───────── */
interface StaffInfo { stats: { id: number; nickname: string; role: string; roleExpiresAt: string | null; total: number; reports?: number; notices?: number; moderation?: number; approvals: number }[]; memos: { id: number; text: string; pinned: boolean; admin: string; createdAt: string }[]; logins: { at: string; admin: string; ip: string | null; success: boolean; reason: string | null }[] }
export function AdminStaff() {
  const isSuper = useIsSuper()
  const refresh = useRefresh()
  const q = useQ<StaffInfo>('staff-info', '/admin/staff-info')
  const [memo, setMemo] = useState('')
  if (!q.data) return <Loading />
  return (
    <div className="space-y-4">
      <Box title="📊 운영진 활동 (최근 30일)">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-dim"><th>이름</th><th>등급</th><th>전체</th><th>신고·문의</th><th>제재</th><th>공지</th><th>승인 요청</th><th></th></tr></thead>
            <tbody>{q.data.stats.map((s) => (
              <tr key={s.id}><td>{s.nickname}</td><td>{s.role}{s.roleExpiresAt && <span className="text-xs text-[#ffd23f]"> ~{when(s.roleExpiresAt)}</span>}</td><td>{s.total}</td><td>{s.reports ?? 0}</td><td>{s.moderation ?? 0}</td><td>{s.notices ?? 0}</td><td>{s.approvals}</td><td /></tr>
            ))}</tbody>
          </table>
        </div>
      </Box>
      <Box title="⏳ 임시 운영자" right={!isSuper && <span className="text-xs text-dim">ree1203만 지정할 수 있어요</span>}>
        {isSuper && <Button size="sm" onClick={() => { const id = Number(prompt('회원 번호 (회원 카드에서 볼 수 있어요)')); const role = prompt('등급: MODERATOR / OPERATOR / ADMIN', 'MODERATOR'); const days = Number(prompt('며칠 동안?', '7')); if (id && role && days) void act(() => api.post(`/admin/staff/${id}/temp-role`, { role: role.toUpperCase(), days }), '임시 운영자로 지정했어요', refresh) }}>+ 임시 운영자 지정</Button>}
        <p className="text-xs text-dim">기간이 끝나면 저절로 일반 회원으로 돌아가요.</p>
      </Box>
      <Box title="💬 운영진 메모판">
        <div className="flex gap-2"><input className={cx(input, 'flex-1')} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="인수인계, 주의할 점…" /><Button size="sm" onClick={() => act(() => api.post('/admin/memos', { text: memo }), '남겼어요', () => { setMemo(''); refresh() })}>남기기</Button></div>
        {q.data.memos.map((m) => (
          <div key={m.id} className={cx('flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm', m.pinned ? 'bg-[#ffd23f]/15' : 'bg-white/5')}>
            <span className="flex-1 whitespace-pre-line">{m.pinned && '📌 '}{m.text} <span className="text-xs text-dim">— {m.admin} {when(m.createdAt)}</span></span>
            <button className="text-xs" onClick={() => act(() => api.patch(`/admin/memos/${m.id}`, { pinned: !m.pinned }), '바꿨어요', refresh)}>📌</button>
            <button className="text-xs" onClick={() => act(() => api.patch(`/admin/memos/${m.id}`, { remove: true }), '지웠어요', refresh)}>🗑️</button>
          </div>
        ))}
      </Box>
      <Box title="🔑 운영진 로그인 기록">
        <p className="text-xs text-dim">처음 보는 곳에서 들어오면 ree1203에게 알림이 가요.</p>
        <div className="max-h-80 space-y-0.5 overflow-y-auto text-xs">
          {q.data.logins.map((l, i) => <p key={i}>{l.success ? '✅' : '❌'} {when(l.at)} <b>{l.admin}</b> <span className="text-dim">{l.ip} {l.reason}</span></p>)}
        </div>
      </Box>
    </div>
  )
}

/* ───────── 📥 처리함 ───────── */
export function AdminWork() {
  const [tab, setTab] = useState<'bulk' | 'msg' | 'tpl' | 'alerts' | 'trash' | 'ai'>('bulk')
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} items={[{ value: 'bulk', label: '☑️ 여러 명' }, { value: 'msg', label: '📨 1:1 메시지' }, { value: 'tpl', label: '📝 답변 문구' }, { value: 'alerts', label: '📅 알림 예약' }, { value: 'trash', label: '🗑️ 휴지통' }, { value: 'ai', label: '🤖 그림 검사' }]} />
      {tab === 'bulk' && <BulkUsers />}{tab === 'msg' && <Messages />}{tab === 'tpl' && <Templates />}{tab === 'alerts' && <ScheduledAlerts />}{tab === 'trash' && <Trash />}{tab === 'ai' && <Flagged />}
    </div>
  )
}
function BulkUsers() {
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Record<number, string>>({})
  const [action, setAction] = useState('tag')
  const [arg, setArg] = useState('')
  const search = useQuery({ queryKey: ['admin', 'bulk-search', q], queryFn: () => api.get<{ id: number; nickname: string; level: number }[] | { users: { id: number; nickname: string; level: number }[] }>(`/admin/users?q=${encodeURIComponent(q)}`), enabled: q.length > 0 })
  const found = Array.isArray(search.data) ? search.data : search.data?.users ?? []
  const ids = Object.keys(picked).map(Number)
  const run = () => {
    const body: Record<string, unknown> = { ids, action }
    if (action === 'suspend') { body.days = Number(arg) || 1; body.reason = prompt('정지 이유') ?? '' }
    if (action === 'tag' || action === 'untag') body.tag = arg
    if (action === 'mute') body.minutes = Number(arg) || 30
    if (action === 'message') body.text = arg
    void act(() => api.post('/admin/users-bulk', body), '처리했어요', () => setPicked({}))
  }
  return (
    <Box title="☑️ 회원 여러 명 한 번에">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="닉네임으로 찾아서 고르기" className={cx(input, 'w-full')} />
      <div className="flex flex-wrap gap-1.5">{found.slice(0, 20).map((u) => <button key={u.id} onClick={() => setPicked({ ...picked, [u.id]: u.nickname })} className="rounded-lg bg-white/10 px-2 py-1 text-xs">+ {u.nickname}</button>)}</div>
      <div className="flex flex-wrap gap-1.5">{Object.entries(picked).map(([id, n]) => <button key={id} onClick={() => { const p = { ...picked }; delete p[Number(id)]; setPicked(p) }} className="rounded-full bg-accent/30 px-2 py-0.5 text-xs">{n} ✕</button>)}</div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select value={action} onChange={(e) => setAction(e.target.value)} className={input}>
          <option value="tag">🏷️ 태그 붙이기</option><option value="untag">태그 떼기</option><option value="suspend">⛔ 기간 정지(일)</option><option value="unsuspend">정지 풀기</option><option value="mute">🔇 채팅 금지(분)</option><option value="message">📨 운영 메시지</option>
        </select>
        {action !== 'unsuspend' && <input value={arg} onChange={(e) => setArg(e.target.value)} placeholder={action === 'message' ? '메시지 내용' : action.includes('tag') ? '태그' : '숫자'} className={cx(input, 'min-w-40 flex-1')} />}
        <Button size="sm" disabled={!ids.length} onClick={run}>{ids.length}명에게 하기</Button>
      </div>
    </Box>
  )
}
function Messages() {
  const refresh = useRefresh()
  const threads = useQ<{ threads: { userId: number; nickname: string; last: string; at: string; unread: number }[] }>('msg-threads', '/admin/messages', 15_000)
  const [uid, setUid] = useState<number | null>(null)
  const thread = useQuery({ queryKey: ['admin', 'msg', uid], queryFn: () => api.get<{ messages: { id: number; fromUser: boolean; text: string; createdAt: string }[] }>(`/admin/messages/${uid}`), enabled: uid !== null, refetchInterval: 10_000 })
  const [text, setText] = useState('')
  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
      <Box title="📨 대화 목록" right={<Button size="sm" variant="secondary" onClick={() => { const id = Number(prompt('메시지를 보낼 회원 번호')); if (id) setUid(id) }}>+ 새 대화</Button>}>
        {threads.data?.threads.map((t) => <button key={t.userId} onClick={() => setUid(t.userId)} className={cx('block w-full rounded-lg px-2 py-1.5 text-left text-sm', uid === t.userId ? 'bg-accent/25' : 'hover:bg-white/10')}><b>{t.nickname}</b>{t.unread > 0 && <span className="ml-1 rounded-full bg-[#ff4d6d] px-1.5 text-[11px]">{t.unread}</span>}<span className="block truncate text-xs text-dim">{t.last}</span></button>)}
        {!threads.data?.threads.length && <p className="text-sm text-dim">대화가 없어요.</p>}
      </Box>
      {uid === null ? <p className="text-dim">대화를 고르거나 새로 시작하세요. 회원은 운영팀이 먼저 보낸 대화에만 답장할 수 있어요.</p> : (
        <Box title={`회원 #${uid}와의 대화`}>
          <div className="max-h-96 space-y-1.5 overflow-y-auto">
            {thread.data?.messages.map((m) => <div key={m.id} className={cx('max-w-[80%] rounded-xl px-3 py-1.5 text-sm', m.fromUser ? 'bg-white/10' : 'ml-auto bg-accent/25')}>{m.text}<span className="block text-[10px] text-dim">{m.fromUser ? '회원' : '운영팀'} · {when(m.createdAt)}</span></div>)}
          </div>
          <div className="flex gap-2"><input className={cx(input, 'flex-1')} value={text} onChange={(e) => setText(e.target.value)} placeholder="운영팀 이름으로 보내요" /><Button size="sm" onClick={() => act(() => api.post(`/admin/messages/${uid}`, { text }), '보냈어요', () => { setText(''); refresh() })}>보내기</Button></div>
        </Box>
      )}
    </div>
  )
}
function Templates() {
  const q = useQ<{ templates: { id: string; title: string; text: string }[] }>('tpl', '/admin/reply-templates')
  const [list, setList] = useState<{ id: string; title: string; text: string }[]>([])
  useEffect(() => { if (q.data) setList(q.data.templates) }, [q.data])
  return (
    <Box title="📝 답변 문구 모음" right={<Button size="sm" onClick={() => act(() => api.put('/admin/reply-templates', { templates: list }), '저장했어요')}>💾 저장</Button>}>
      <p className="text-xs text-dim">자주 쓰는 답변을 저장해 두고, 📋를 누르면 복사돼요. 문의 답변·신고 처리 칸에 붙여 넣으세요.</p>
      {list.map((t, i) => (
        <div key={t.id} className="space-y-1 rounded-xl bg-white/5 p-2">
          <div className="flex gap-2"><input className={cx(input, 'flex-1')} value={t.title} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} placeholder="제목" />
            <Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard.writeText(t.text); toast.success('복사했어요') }}>📋</Button>
            <Button size="sm" variant="secondary" onClick={() => setList(list.filter((_, j) => j !== i))}>삭제</Button></div>
          <textarea rows={3} className="w-full rounded-lg border border-white/15 bg-black/30 p-2 text-sm" value={t.text} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
        </div>
      ))}
      <Button size="sm" variant="secondary" onClick={() => setList([...list, { id: Date.now().toString(36), title: '', text: '' }])}>+ 문구 추가</Button>
    </Box>
  )
}
function ScheduledAlerts() {
  const q = useQ<{ alerts: { id: string; at: string; title: string; message: string; level: 'info' | 'warning' | 'danger'; sent: boolean }[] }>('sched-alerts', '/admin/scheduled-alerts')
  const [list, setList] = useState<{ id: string; at: string; title: string; message: string; level: 'info' | 'warning' | 'danger'; sent: boolean }[]>([])
  useEffect(() => { if (q.data) setList(q.data.alerts) }, [q.data])
  return (
    <Box title="📅 공지·긴급 알림 예약" right={<Button size="sm" onClick={() => act(() => api.put('/admin/scheduled-alerts', { alerts: list }), '저장했어요')}>💾 저장</Button>}>
      <p className="text-xs text-dim">정한 시간이 되면 접속한 모두에게 알림 창이 떠요. (공지 글은 공지사항 관리에서 "게시 시간"을 미래로 정하면 그때 올라가요)</p>
      {list.map((a, i) => (
        <div key={a.id} className={cx('flex flex-wrap items-center gap-2 rounded-lg p-2', a.sent ? 'bg-white/5 opacity-60' : 'bg-white/10')}>
          <input type="datetime-local" className={input} value={a.at ? new Date(new Date(a.at).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, at: new Date(e.target.value).toISOString(), sent: false } : x)))} />
          <input className={cx(input, 'w-40')} value={a.title} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} placeholder="제목" />
          <input className={cx(input, 'min-w-48 flex-1')} value={a.message} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, message: e.target.value } : x)))} placeholder="내용" />
          <select className={input} value={a.level} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, level: e.target.value as 'info' } : x)))}><option value="info">💬 안내</option><option value="warning">⚠️ 주의</option><option value="danger">🚨 긴급</option></select>
          <span className="text-xs">{a.sent ? '보냄' : '대기'}</span>
          <Button size="sm" variant="secondary" onClick={() => setList(list.filter((_, j) => j !== i))}>삭제</Button>
        </div>
      ))}
      <Button size="sm" variant="secondary" onClick={() => setList([...list, { id: Date.now().toString(36), at: new Date(Date.now() + 3600_000).toISOString(), title: '', message: '', level: 'info', sent: false }])}>+ 예약 추가</Button>
    </Box>
  )
}
function Trash() {
  const refresh = useRefresh()
  const q = useQ<{ items: { kind: string; label: string; id: number; name: string; deletedAt: string }[] }>('trash', '/admin/trash')
  return (
    <Box title="🗑️ 휴지통 (지운 지 30일 안)">
      {q.data?.items.map((t) => (
        <div key={t.kind + t.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1 text-sm">
          <span className="w-20 text-xs text-dim">{t.label}</span><span className="flex-1 truncate">{t.name}</span><span className="text-xs text-dim">{when(t.deletedAt)}</span>
          <Button size="sm" variant="secondary" onClick={() => act(() => api.post(`/admin/trash/${t.kind}/${t.id}/restore`), '되살렸어요', refresh)}>↩️ 되살리기</Button>
        </div>
      ))}
      {!q.data?.items.length && <p className="text-sm text-dim">휴지통이 비어 있어요.</p>}
    </Box>
  )
}
function Flagged() {
  const refresh = useRefresh()
  const q = useQ<{ weapons: { id: number; name: string; owner: string; reason: string | null; previewPng: string }[] }>('flagged', '/admin/flagged')
  return (
    <Box title="🤖 그림 자동 검사">
      <p className="text-xs text-dim">새 무기를 저장하면 이 컴퓨터의 AI가 그림을 한 장씩 확인해요(AI가 켜져 있을 때만). 확인이 필요한 그림만 여기 모여요.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {q.data?.weapons.map((w) => (
          <div key={w.id} className="rounded-xl bg-white/5 p-2 text-sm">
            {w.previewPng && <img src={w.previewPng.startsWith('data:') ? w.previewPng : `data:image/png;base64,${w.previewPng}`} alt="" className="mb-1 aspect-square w-full rounded-lg bg-white object-contain" />}
            <p className="font-bold">{w.name} <span className="text-xs text-dim">by {w.owner}</span></p>
            <p className="text-xs text-[#ff9aa6]">{w.reason}</p>
            <div className="mt-1 flex gap-1"><Button size="sm" variant="secondary" className="flex-1" onClick={() => act(() => api.post(`/admin/flagged/${w.id}`, { hide: false }), '괜찮다고 표시했어요', refresh)}>괜찮음</Button><Button size="sm" className="flex-1" onClick={() => act(() => api.post(`/admin/flagged/${w.id}`, { hide: true }), '숨겼어요', refresh)}>숨기기</Button></div>
          </div>
        ))}
      </div>
      {!q.data?.weapons.length && <p className="text-sm text-dim">확인할 그림이 없어요.</p>}
    </Box>
  )
}

/* ───────── 🧭 분석 ───────── */
export function AdminAnalytics() {
  const funnel = useQ<{ days: number; steps: { name: string; count: number }[] }>('funnel', '/admin/analytics/funnel')
  const ret = useQ<{ cohorts: { date: string; users: number; d1: number; d7: number; d30: number }[] }>('retention', '/admin/analytics/retention')
  const hours = useQ<{ grid: number[][] }>('hours', '/admin/analytics/hours')
  const [mapId, setMapId] = useState('arena')
  const heat = useQuery({ queryKey: ['admin', 'heat', mapId], queryFn: () => api.get<{ replays: number; grid: number; walk: number[]; deaths: number[] }>(`/admin/analytics/mapheat?mapId=${mapId}`) })
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-')
  const maxH = Math.max(1, ...(hours.data?.grid?.flat() ?? [0]))
  const Heat = ({ values, color }: { values: number[]; color: string }) => {
    const m = Math.max(1, ...values)
    const n = heat.data?.grid ?? 1
    return <div className="grid aspect-square w-full max-w-xs gap-px bg-[#1d2a4a]" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>{values.map((v, i) => <span key={i} style={{ background: color, opacity: v ? 0.15 + (v / m) * 0.85 : 0.03 }} />)}</div>
  }
  return (
    <div className="space-y-4">
      <Box title={`🧭 유저 흐름 (최근 ${funnel.data?.days ?? 60}일 가입자)`}>
        {funnel.data?.steps.map((s, i) => (
          <div key={s.name} className="flex items-center gap-2 text-sm">
            <span className="w-36 shrink-0">{i + 1}. {s.name}</span>
            <div className="h-5 flex-1 overflow-hidden rounded bg-white/10"><div className="h-full bg-accent" style={{ width: pct(s.count, funnel.data!.steps[0].count) }} /></div>
            <span className="w-24 text-right font-num text-xs">{s.count}명 · {pct(s.count, funnel.data!.steps[0].count)}</span>
          </div>
        ))}
        <p className="text-xs text-dim">막대가 크게 줄어드는 단계에서 사람들이 많이 그만둬요.</p>
      </Box>
      <Box title="📆 재방문율 (가입한 날 기준)">
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-sm"><thead><tr className="text-left text-xs text-dim"><th>가입일</th><th>가입</th><th>다음 날</th><th>7일 뒤</th><th>30일 뒤</th></tr></thead>
            <tbody>{ret.data?.cohorts.map((c) => <tr key={c.date}><td>{c.date.slice(5)}</td><td>{c.users}</td><td>{pct(c.d1, c.users)}</td><td>{pct(c.d7, c.users)}</td><td>{pct(c.d30, c.users)}</td></tr>)}</tbody></table>
        </div>
      </Box>
      <Box title="⏱️ 시간대별 전투 수 (최근 30일)">
        <div className="overflow-x-auto">
          <div className="grid min-w-[36rem] gap-px text-[10px]" style={{ gridTemplateColumns: '2rem repeat(24, 1fr)' }}>
            <span />{Array.from({ length: 24 }, (_, h) => <span key={h} className="text-center text-dim">{h}</span>)}
            {['일', '월', '화', '수', '목', '금', '토'].map((d, w) => [<span key={d} className="text-dim">{d}</span>, ...(hours.data?.grid?.[w] ?? []).map((v, h) => <span key={d + h} title={`${d} ${h}시: ${v}판`} className="h-5 rounded-sm bg-accent" style={{ opacity: v ? 0.15 + (v / maxH) * 0.85 : 0.04 }} />)])}
          </div>
        </div>
      </Box>
      <Box title="🗺️ 맵 열지도 (최근 리플레이)" right={<select value={mapId} onChange={(e) => setMapId(e.target.value)} className={input}>{Object.values(MAPS).map((m) => <option key={m.id} value={m.id}>{m.emoji} {m.name}</option>)}</select>}>
        {!heat.data ? <Loading /> : heat.data.replays === 0 ? <p className="text-sm text-dim">이 맵의 리플레이가 아직 없어요.</p> : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div><p className="mb-1 text-sm">🚶 많이 다니는 곳</p><Heat values={heat.data.walk} color="#4da3ff" /></div>
            <div><p className="mb-1 text-sm">💀 많이 쓰러지는 곳</p><Heat values={heat.data.deaths} color="#ff4d6d" /></div>
            <p className="text-xs text-dim sm:col-span-2">위쪽이 파랑 팀, 아래쪽이 빨강 팀 출발 자리예요. 리플레이 {heat.data.replays}판으로 만들었어요.</p>
          </div>
        )}
      </Box>
    </div>
  )
}

/* ───────── 🎛️ 조절판 ───────── */
type RP = { attendance: number[]; attendanceGems7: number; minigamePerPoint: Record<string, number>; minigameMax: number; minigameDaily: number; themeCoins: number; raidCoins: number; raidGems: number }
export function AdminTuning() {
  const isSuper = useIsSuper()
  const refresh = useRefresh()
  const rp = useQ<{ rewardsPlus: RP }>('rewards-plus', '/admin/rewards-plus')
  const pv = useQ<{ preview: { on: boolean; balance: Record<string, { damage: number; speed: number; defense: number }>; ai: Record<string, Record<string, number>> } }>('preview', '/admin/preview')
  const sc = useQ<{ key: string; closed: boolean; top: { rank: number; nickname: string; score: number; coins: number; gems: number }[] }>('season-close', '/admin/season-close')
  const tp = useQ<{ tools: { id?: string; name?: string; price?: number; onSale?: boolean; desc: string }[]; papers: { id: string; name: string; unlockLevel: number; default?: number }[] }>('tools-papers', '/admin/tools-papers')
  const gifts = useQ<{ anniversary: { on: boolean; d100: { coins: number; gems: number }; y1: { coins: number; gems: number } }; comeback: { on: boolean; days: number; coins: number; gems: number } }>('gifts', '/admin/gifts')
  const [r, setR] = useState<RP | null>(null)
  const [g, setG] = useState<typeof gifts.data | null>(null)
  const [pvText, setPvText] = useState('')
  useEffect(() => { if (rp.data) setR(rp.data.rewardsPlus) }, [rp.data])
  useEffect(() => { if (gifts.data) setG(gifts.data) }, [gifts.data])
  useEffect(() => { if (pv.data) setPvText(JSON.stringify(pv.data.preview.balance, null, 1)) }, [pv.data])
  const base = rp.data?.rewardsPlus
  const Num = ({ v, set, w = 'w-20' }: { v: number; set: (n: number) => void; w?: string }) => <input type="number" min={0} className={cx(input, w)} value={v} onChange={(e) => set(Number(e.target.value))} />
  const diff = (a: number, b: number | undefined) => (b !== undefined && a !== b ? <span className={cx('ml-1 text-xs', a > b ? 'text-ok' : 'text-[#ff9aa6]')}>({b}→{a})</span> : null)
  return (
    <div className="space-y-4">
      {r && base && <Box title="🎰 확률·보상 조절판" right={<Button size="sm" onClick={() => act(() => api.put('/admin/rewards-plus', r), '저장했어요', refresh)}>💾 저장</Button>}>
        <p className="text-xs text-dim">바꾼 칸 옆에 (전 → 후)가 나와요. 전투 보상은 "게임 관리"에서 바꿔요.</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">출석 1~7일 코인: {r.attendance.map((v, i) => <span key={i}><Num w="w-16" v={v} set={(n) => setR({ ...r, attendance: r.attendance.map((x, j) => (j === i ? n : x)) })} />{diff(v, base.attendance[i])}</span>)}</div>
        <p className="text-sm">7일째 보석 <Num v={r.attendanceGems7} set={(n) => setR({ ...r, attendanceGems7: n })} />{diff(r.attendanceGems7, base.attendanceGems7)} · 오늘의 주제 코인 <Num v={r.themeCoins} set={(n) => setR({ ...r, themeCoins: n })} />{diff(r.themeCoins, base.themeCoins)}</p>
        <p className="text-sm">보스 레이드 승리 코인 <Num v={r.raidCoins} set={(n) => setR({ ...r, raidCoins: n })} />{diff(r.raidCoins, base.raidCoins)} 보석 <Num v={r.raidGems} set={(n) => setR({ ...r, raidGems: n })} />{diff(r.raidGems, base.raidGems)}</p>
        <p className="flex flex-wrap items-center gap-2 text-sm">미니게임 점수당 코인: {Object.entries(r.minigamePerPoint).map(([k, v]) => <span key={k}>{({ stroop: '색깔', pop: '방울', memory: '기억' } as Record<string, string>)[k] ?? k} <Num w="w-16" v={v} set={(n) => setR({ ...r, minigamePerPoint: { ...r.minigamePerPoint, [k]: n } })} />{diff(v, base.minigamePerPoint[k])}</span>)} · 한 번 최대 <Num v={r.minigameMax} set={(n) => setR({ ...r, minigameMax: n })} /> · 하루 <Num w="w-14" v={r.minigameDaily} set={(n) => setR({ ...r, minigameDaily: n })} />번</p>
      </Box>}
      <Box title="🧪 미리 보기 (시험 모드)" right={<div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => { try { void act(() => api.put('/admin/preview', { on: !pv.data?.preview.on, balance: JSON.parse(pvText || '{}'), ai: pv.data?.preview.ai ?? {} }), '저장했어요', refresh) } catch { toast.error('밸런스 칸의 형식이 달라요.') } }}>{pv.data?.preview.on ? '시험 모드 끄기' : '시험 모드 켜기'}</Button>
        <Button size="sm" onClick={() => confirm('시험 설정을 모두에게 적용할까요?') && act(() => api.post('/admin/preview/apply'), '모두에게 적용했어요', refresh)}>✅ 모두에게 적용</Button></div>}>
        <p className="text-xs text-dim">시험 모드를 켜면 <b>운영진이나 "테스터" 태그가 붙은 사람만</b> 있는 전투에서 아래 무기 밸런스가 쓰여요. 괜찮으면 "모두에게 적용"을 눌러요.</p>
        <textarea rows={5} value={pvText} onChange={(e) => setPvText(e.target.value)} placeholder='{"sword": {"damage": 1.1, "speed": 1, "defense": 1}}' className="w-full rounded-lg border border-white/15 bg-black/30 p-2 font-mono text-xs" />
        <p className="text-xs">지금: <b>{pv.data?.preview.on ? '켜짐' : '꺼짐'}</b></p>
      </Box>
      <Box title={`🔁 시즌 마감 (${sc.data?.key ?? ''})`} right={sc.data && !sc.data.closed && <Button size="sm" onClick={() => confirm(`${sc.data!.key} 시즌을 마감하고 상위 ${sc.data!.top.length}명에게 보상을 보낼까요?`) && act(() => api.post('/admin/season-close', { key: sc.data!.key }), '시즌을 마감했어요', refresh)}>🏆 마감하고 보상 보내기</Button>}>
        {sc.data?.closed ? <p className="text-sm text-ok">이미 마감한 시즌이에요.</p> : <p className="text-xs text-dim">지난달 랭킹 상위 10명에게 우편으로 보상을 보내요. 새 시즌은 매달 1일 저절로 열려요.</p>}
        {sc.data?.top.map((t) => <p key={t.rank} className="text-sm">{t.rank}위 {t.nickname} <span className="text-dim">({t.score}점)</span> → 🪙{t.coins} 💎{t.gems}</p>)}
        {!sc.data?.top.length && <p className="text-sm text-dim">지난 시즌 기록이 없어요.</p>}
      </Box>
      <Box title="🎨 그림 도구 · 종이">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-1">{tp.data?.tools.map((t) => t.id && (
            <div key={t.id} className="flex items-center gap-2 text-sm"><span className="flex-1">{t.name}</span>🪙<input type="number" defaultValue={t.price} className={cx(input, 'w-24')} onBlur={(e) => Number(e.target.value) !== t.price && act(() => api.patch(`/admin/tools/${t.id}`, { price: Number(e.target.value) }), '가격을 바꿨어요', refresh)} />
              <Button size="sm" variant="secondary" onClick={() => act(() => api.patch(`/admin/tools/${t.id}`, { onSale: !t.onSale }), '바꿨어요', refresh)}>{t.onSale ? '판매 중' : '판매 안 함'}</Button></div>
          ))}</div>
          <div className="space-y-1">{tp.data?.papers.map((p) => (
            <div key={p.id} className="flex items-center gap-2 text-sm"><span className="flex-1">{p.name}</span>레벨 <input type="number" defaultValue={p.unlockLevel} className={cx(input, 'w-16')} onBlur={(e) => Number(e.target.value) !== p.unlockLevel && act(() => api.patch(`/admin/papers/${p.id}`, { unlockLevel: Number(e.target.value) }), '바꿨어요', refresh)} />에 열림</div>
          ))}</div>
        </div>
      </Box>
      {g && <Box title="🎂 기념일 · 🔙 돌아온 회원 자동 선물" right={<Button size="sm" onClick={() => act(() => api.put('/admin/gifts', g), '저장했어요', refresh)}>💾 저장</Button>}>
        <p className="text-sm"><label><input type="checkbox" checked={g.anniversary.on} onChange={(e) => setG({ ...g, anniversary: { ...g.anniversary, on: e.target.checked } })} /> 기념일 선물</label> · 가입 100일 🪙<Num v={g.anniversary.d100.coins} set={(n) => setG({ ...g, anniversary: { ...g.anniversary, d100: { ...g.anniversary.d100, coins: n } } })} /> 💎<Num w="w-16" v={g.anniversary.d100.gems} set={(n) => setG({ ...g, anniversary: { ...g.anniversary, d100: { ...g.anniversary.d100, gems: n } } })} /> · 1주년 🪙<Num v={g.anniversary.y1.coins} set={(n) => setG({ ...g, anniversary: { ...g.anniversary, y1: { ...g.anniversary.y1, coins: n } } })} /> 💎<Num w="w-16" v={g.anniversary.y1.gems} set={(n) => setG({ ...g, anniversary: { ...g.anniversary, y1: { ...g.anniversary.y1, gems: n } } })} /></p>
        <p className="text-sm"><label><input type="checkbox" checked={g.comeback.on} onChange={(e) => setG({ ...g, comeback: { ...g.comeback, on: e.target.checked } })} /> 돌아온 회원 선물</label> · <Num w="w-16" v={g.comeback.days} set={(n) => setG({ ...g, comeback: { ...g.comeback, days: n } })} />일 넘게 안 오다 돌아오면 🪙<Num v={g.comeback.coins} set={(n) => setG({ ...g, comeback: { ...g.comeback, coins: n } })} /> 💎<Num w="w-16" v={g.comeback.gems} set={(n) => setG({ ...g, comeback: { ...g.comeback, gems: n } })} /></p>
      </Box>}
      <Box title="📦 설정 내보내기 · 가져오기">
        <p className="text-xs text-dim">게임 설정 전체(보상, 밸런스, 스위치, 배너, 금지어, 등급표 등)를 파일로 저장하거나 불러와요. 가져오기는 ree1203만 할 수 있어요.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={async () => { const d = await api.get('/admin/config-export'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = `컬러워즈-설정-${new Date().toISOString().slice(0, 10)}.json`; a.click() }}>⬇ 내보내기</Button>
          {isSuper && <label className="cursor-pointer rounded-xl bg-white/10 px-3 py-1.5 text-sm">⬆ 가져오기<input type="file" accept=".json" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { const j = JSON.parse(await f.text()) as { rows: unknown[] }; if (confirm(`설정 ${j.rows.length}개를 불러와서 지금 설정을 덮어쓸까요?`)) void act(() => api.post('/admin/config-import', { rows: j.rows }), '설정을 불러왔어요', refresh) } catch { toast.error('설정 파일이 아니에요.') } e.target.value = '' }} /></label>}
        </div>
      </Box>
    </div>
  )
}
