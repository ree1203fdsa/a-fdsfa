import { themeOf } from '../../../shared/dailyTheme.ts'
import { kstDateKey } from '../../../shared/progression.ts'
import { live } from './config.ts'

/** 오늘의 그림 주제: the admin's pick for the date, otherwise the automatic one. */
export function todayTheme(date = kstDateKey()) {
  const o = live.themes[date]
  return o ? { date, ...o } : themeOf(date)
}
