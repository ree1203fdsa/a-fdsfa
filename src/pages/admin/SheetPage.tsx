import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cx } from '@/components/ui'
import { api } from '@/lib/api'

interface SheetInfo { id: string; name: string; count: number }
interface SheetData { id: string; total: number; truncated: boolean; columns: string[]; rows: unknown[][] }

/** A1, B1 … Z1, AA1 … */
const colName = (i: number) => {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
const text = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))

function downloadCsv(name: string, columns: string[], rows: unknown[][]) {
  const esc = (v: unknown) => `"${text(v).replace(/"/g, '""')}"`
  const csv = '﻿' + [columns.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = `컬러워즈_${name.replace(/[^\p{L}\p{N}]+/gu, '_')}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** 데이터 시트: all game information in a spreadsheet-style view (sheet tabs, cell grid, formula bar). */
export function AdminSheets() {
  const list = useQuery({ queryKey: ['admin', 'sheets'], queryFn: () => api.get<{ sheets: SheetInfo[] }>('/admin/sheets') })
  const [sheet, setSheet] = useState('g_weapons')
  const data = useQuery({ queryKey: ['admin', 'sheet', sheet], queryFn: () => api.get<SheetData>(`/admin/sheets/${sheet}`) })
  const [sel, setSel] = useState<{ r: number; c: number }>({ r: 0, c: 0 })
  const [sort, setSort] = useState<{ c: number; dir: 1 | -1 } | null>(null)
  const [filter, setFilter] = useState('')
  const grid = useRef<HTMLDivElement>(null)

  useEffect(() => { setSel({ r: 0, c: 0 }); setSort(null); setFilter('') }, [sheet])

  const rows = useMemo(() => {
    let r = data.data?.rows ?? []
    const f = filter.trim().toLowerCase()
    if (f) r = r.filter((row) => row.some((v) => text(v).toLowerCase().includes(f)))
    if (sort) {
      r = [...r].sort((a, b) => {
        const x = a[sort.c], y = b[sort.c]
        const nx = typeof x === 'number' ? x : Number(x), ny = typeof y === 'number' ? y : Number(y)
        const cmp = !Number.isNaN(nx) && !Number.isNaN(ny) && text(x) !== '' && text(y) !== '' ? nx - ny : text(x).localeCompare(text(y), 'ko')
        return cmp * sort.dir
      })
    }
    return r
  }, [data.data, filter, sort])

  const cols = data.data?.columns ?? []
  const current = list.data?.sheets.find((s) => s.id === sheet)
  const selValue = sel.r === 0 ? cols[sel.c] : rows[sel.r - 1]?.[sel.c]

  // arrow keys move the selection like a spreadsheet
  function onKey(e: React.KeyboardEvent) {
    const max = { r: rows.length, c: cols.length - 1 }
    const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [1, 0], Tab: [0, 1] }[e.key]
    if (!d) return
    e.preventDefault()
    const next = { r: Math.max(0, Math.min(max.r, sel.r + d[0])), c: Math.max(0, Math.min(max.c, sel.c + d[1])) }
    setSel(next)
    grid.current?.querySelector(`[data-cell="${next.r}-${next.c}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  const widths = useMemo(() => cols.map((c, i) => {
    const sample = [c, ...(data.data?.rows ?? []).slice(0, 60).map((r) => text(r[i]))]
    return Math.max(72, Math.min(260, Math.max(...sample.map((s) => s.length)) * 8 + 20))
  }), [cols, data.data])

  return (
    <div className="flex h-[calc(100dvh-7rem)] min-h-[28rem] flex-col overflow-hidden rounded-xl border border-[#c8c6c4] bg-white text-[13px] text-[#201f1e] shadow-lg lg:h-[calc(100dvh-4rem)]">
      {/* ribbon */}
      <div className="flex flex-wrap items-center gap-2 bg-[#217346] px-3 py-2 text-white">
        <span className="font-bold">📊 컬러워즈 데이터 시트</span>
        <span className="hidden text-xs text-white/80 sm:inline">{current?.name} · {data.data ? `${data.data.total.toLocaleString()}줄${data.data.truncated ? ' (앞 3,000줄만 표시)' : ''}` : ''}</span>
        <div className="flex-1" />
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="🔍 이 시트에서 찾기" className="h-8 w-40 rounded bg-white/95 px-2 text-[#201f1e] outline-none sm:w-56" />
        <button onClick={() => { void list.refetch(); void data.refetch() }} className="h-8 rounded bg-white/15 px-2 hover:bg-white/25">↻ 새로고침</button>
        <button disabled={!data.data} onClick={() => data.data && downloadCsv(current?.name ?? sheet, cols, rows)} className="h-8 rounded bg-white/15 px-2 hover:bg-white/25">⬇ 엑셀(CSV) 받기</button>
      </div>

      {/* formula bar */}
      <div className="flex items-stretch border-b border-[#c8c6c4] bg-[#f3f2f1]">
        <span className="w-20 shrink-0 border-r border-[#c8c6c4] px-2 py-1 text-center font-mono">{colName(sel.c)}{sel.r + 1}</span>
        <span className="shrink-0 border-r border-[#c8c6c4] px-2 py-1 italic text-[#605e5c]">fx</span>
        <span className="min-w-0 flex-1 truncate bg-white px-2 py-1" title={text(selValue)}>{text(selValue)}</span>
      </div>

      {/* grid */}
      <div ref={grid} tabIndex={0} onKeyDown={onKey} className="relative min-h-0 flex-1 overflow-auto outline-none">
        {data.isLoading ? (
          <p className="p-6 text-center text-[#605e5c]">시트를 불러오는 중...</p>
        ) : data.error ? (
          <p className="p-6 text-center text-[#a4262c]">불러오지 못했어요. 새로고침을 눌러 주세요.</p>
        ) : (
          <table className="border-separate border-spacing-0" style={{ tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: 52 }} />
              {widths.map((w, i) => <col key={i} style={{ width: w }} />)}
            </colgroup>
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-30 border-b border-r border-[#c8c6c4] bg-[#e1dfdd]" />
                {cols.map((_, i) => (
                  <th key={i} className={cx('sticky top-0 z-20 border-b border-r border-[#c8c6c4] bg-[#f3f2f1] px-1 font-normal text-[#605e5c]', sel.c === i && 'bg-[#d2e8da] text-[#217346]')}>{colName(i)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* row 1 = column titles (click to sort) */}
              <tr>
                <td className={cx('sticky left-0 z-10 border-b border-r border-[#c8c6c4] bg-[#f3f2f1] text-center text-[#605e5c]', sel.r === 0 && 'bg-[#d2e8da] text-[#217346]')}>1</td>
                {cols.map((c, i) => (
                  <td key={i} data-cell={`0-${i}`}
                    onClick={() => { setSel({ r: 0, c: i }); setSort((s) => (s?.c === i ? (s.dir === 1 ? { c: i, dir: -1 } : null) : { c: i, dir: 1 })) }}
                    className={cx('cursor-pointer truncate border-b border-r border-[#e1dfdd] bg-[#f8f8f8] px-2 py-1 font-bold', sel.r === 0 && sel.c === i && 'outline outline-2 -outline-offset-2 outline-[#217346]')}>
                    {c}{sort?.c === i ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
                  </td>
                ))}
              </tr>
              {rows.map((row, r) => (
                <tr key={r} style={{ contentVisibility: 'auto', containIntrinsicSize: '24px' }}>
                  <td className={cx('sticky left-0 z-10 border-b border-r border-[#c8c6c4] bg-[#f3f2f1] text-center text-[#605e5c]', sel.r === r + 1 && 'bg-[#d2e8da] text-[#217346]')}>{r + 2}</td>
                  {row.map((v, c) => (
                    <td key={c} data-cell={`${r + 1}-${c}`} onClick={() => setSel({ r: r + 1, c })} title={text(v)}
                      className={cx('h-6 truncate border-b border-r border-[#e1dfdd] px-2', typeof v === 'number' && 'text-right tabular-nums', sel.r === r + 1 && sel.c === c && 'outline outline-2 -outline-offset-2 outline-[#217346]')}>
                      {typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : text(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* sheet tabs */}
      <div className="flex shrink-0 items-stretch overflow-x-auto border-t border-[#c8c6c4] bg-[#f3f2f1] scrollbar-thin">
        {(list.data?.sheets ?? []).map((s) => (
          <button key={s.id} onClick={() => setSheet(s.id)}
            className={cx('shrink-0 whitespace-nowrap border-r border-[#c8c6c4] px-3 py-1.5', sheet === s.id ? 'border-b-[3px] border-b-[#217346] bg-white font-bold text-[#217346]' : 'text-[#3b3a39] hover:bg-[#e1dfdd]')}>
            {s.name} <span className="text-[11px] text-[#8a8886]">{s.count}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
