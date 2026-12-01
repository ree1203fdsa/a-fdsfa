/**
 * The 컬러워즈 song made with Suno, played from an audio file (public/music/colorwars-suno.mp3).
 * Until that file exists, everything falls back to the synthesised music, so nothing breaks.
 */

export const SONG_FILE = {
  title: '컬러워즈 (수노 버전)',
  desc: '수노로 만든 컬러워즈 주제가',
  emoji: '🌟',
  src: '/music/colorwars-suno.mp3',
}

export const SONG_FILE_LYRICS = `[1절]
하얀 종이 위에
선 하나를 그어
작은 붓 끝에서
무기가 태어나

빨강 파랑 노랑
모두 다 섞어서
지금 이 순간에
준비됐니?

[후렴]
그려라 칠해라
세상을 물들여
붓 하나로 싸워라
컬러워즈 예!
그려라 칠해라
끝까지 물들여
너와 나의 색깔로
컬러워즈!

[2절]
번쩍이는 칼날
통통 튀는 망치
내가 그린 대로
모두 살아나요

친구야 손잡고
끝까지 가 보자
지금 이 무대 위
소리 질러!

[후렴]

[브리지]
빨강이 번지고
파랑이 흐르고
노랑이 빛나면
우리가 이긴다

컬러워즈! 컬러워즈!
컬러워즈 예!

[마지막 후렴]
너와 나의 색깔로
컬러워즈`

let ready: boolean | null = null
let checking: Promise<boolean> | null = null

/** Whether the song file is on the site (checked once; a missing file returns the app page, not audio). */
export function songFileReady(): Promise<boolean> {
  if (ready !== null) return Promise.resolve(ready)
  checking ??= fetch(SONG_FILE.src, { method: 'HEAD', cache: 'no-store' })
    .then((r) => r.ok && (r.headers.get('content-type') ?? '').startsWith('audio'))
    .catch(() => false)
    .then((ok) => (ready = ok))
  return checking
}
export const songFileKnown = () => ready

let el: HTMLAudioElement | null = null
let fade: ReturnType<typeof setInterval> | null = null
let target = 0

function rampTo(v: number, ms: number, then?: () => void) {
  if (!el) return
  if (fade) clearInterval(fade)
  const from = el.volume
  const start = performance.now()
  fade = setInterval(() => {
    if (!el) return
    const k = Math.min(1, (performance.now() - start) / ms)
    el.volume = Math.max(0, Math.min(1, from + (v - from) * k))
    if (k >= 1) {
      if (fade) clearInterval(fade)
      fade = null
      then?.()
    }
  }, 40)
}

/** Plays the song file on loop (volume 0–1). */
export function playSongFile(volume: number, fromStart = false) {
  target = Math.max(0, Math.min(1, volume)) * 0.8
  if (!el) {
    el = new Audio(SONG_FILE.src)
    el.loop = true
    el.preload = 'auto'
    el.volume = 0
  }
  if (fromStart) el.currentTime = 0
  if (el.paused) {
    el.volume = 0
    void el.play().catch(() => { /* not allowed yet (no tap) */ })
  }
  rampTo(target, 1200)
}

export function setSongFileVolume(volume: number) {
  target = Math.max(0, Math.min(1, volume)) * 0.8
  if (el && !el.paused) rampTo(target, 300)
}

export function stopSongFile() {
  if (!el || el.paused) return
  rampTo(0, 600, () => el?.pause())
}

export function songFilePlaying() {
  return Boolean(el && !el.paused)
}

/** Current position and length in seconds (for the music room's progress bar). */
export function songFilePosition() {
  return { seconds: el?.currentTime ?? 0, duration: el && Number.isFinite(el.duration) ? el.duration : 0 }
}
