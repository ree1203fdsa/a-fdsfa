import { useAuth } from '@/stores/auth'
import { guestPrefs } from './guestPrefs'
import { playMusic, setMusicVolume as setSynthVolume, stopMusic, type TrackName } from './music'
import { playSongFile, setSongFileVolume, songFileKnown, songFileReady, stopSongFile } from './songFile'

let ctx: AudioContext | null = null

export function audio() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    ctx = new AC()
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function volume() {
  const user = useAuth.getState().user
  if (!user) return guestPrefs().sound ? 0.8 : 0
  const v = user.settings?.sfx ?? 80
  return Math.max(0, Math.min(100, v)) / 100
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', delay = 0, gain = 0.2, slideTo?: number) {
  const a = audio()
  const vol = volume() * gain
  if (!a || vol <= 0) return
  const t = a.currentTime + delay
  const o = a.createOscillator()
  const g = a.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(a.destination)
  o.start(t)
  o.stop(t + dur + 0.02)
}

// ── background music lives in music.ts; these wrappers keep the volume tied to settings ──
function bgmVolume() {
  const user = useAuth.getState().user
  if (!user) return guestPrefs().sound ? 0.5 : 0
  const v = user.settings?.bgm ?? 60
  return Math.max(0, Math.min(100, v)) / 100
}

/** Starts or switches the background song (call after a user gesture). */
let wanted: TrackName | null = null

export function startBgm(track: TrackName = 'lobby') {
  wanted = track
  const vol = bgmVolume()
  if (vol <= 0) return stopBgm()
  // the main theme uses the Suno song file when it has been added to the site
  if (track === 'theme') {
    const known = songFileKnown()
    if (known === null) {
      void songFileReady().then(() => { if (wanted === track) startBgm(track) })
    } else if (known) {
      stopMusic()
      playSongFile(vol)
      return
    }
  }
  stopSongFile()
  const a = audio()
  if (a) playMusic(a, track, vol)
}

export function stopBgm() {
  wanted = null
  stopMusic()
  stopSongFile()
}

export function setMusicVolume(volume: number) {
  setSynthVolume(volume)
  setSongFileVolume(volume)
}

let noiseBuf: AudioBuffer | null = null
/** Filtered white-noise burst (whooshes, impacts, cymbals). */
function noise(dur: number, type: BiquadFilterType, freq: number, gain: number, delay = 0, sweepTo?: number, q = 1) {
  const a = audio()
  const vol = volume() * gain
  if (!a || vol <= 0) return
  if (!noiseBuf || noiseBuf.sampleRate !== a.sampleRate) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  const t = a.currentTime + delay
  const src = a.createBufferSource()
  src.buffer = noiseBuf
  const f = a.createBiquadFilter()
  f.type = type
  f.Q.value = q
  f.frequency.setValueAtTime(freq, t)
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur)
  const g = a.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(a.destination)
  src.start(t, Math.random() * 0.4)
  src.stop(t + dur + 0.05)
}
/** Bell-like note: sine with a quiet octave harmonic. */
const bell = (f: number, dur: number, delay: number, gain: number) => {
  tone(f, dur, 'sine', delay, gain)
  tone(f * 2, dur * 0.6, 'sine', delay, gain * 0.3)
}

export const sfx = {
  click: () => { tone(720, 0.06, 'triangle', 0, 0.12, 520); noise(0.03, 'highpass', 3000, 0.03) },
  coin: () => { tone(988, 0.07, 'square', 0, 0.07); tone(1319, 0.2, 'square', 0.07, 0.07); bell(2637, 0.25, 0.08, 0.04) },
  success: () => [523, 659, 784, 1047].forEach((f, i) => bell(f, 0.28, i * 0.08, 0.13)),
  error: () => { tone(330, 0.12, 'square', 0, 0.07, 300); tone(220, 0.22, 'square', 0.12, 0.07, 180) },
  levelUp: () => {
    ;[523, 659, 784, 1047, 1319].forEach((f, i) => bell(f, 0.3, i * 0.09, 0.14))
    ;[523, 659, 784].forEach((f) => tone(f, 0.7, 'triangle', 0.5, 0.06))
    noise(0.6, 'highpass', 6000, 0.05, 0.45)
  },
  hit: () => { tone(150, 0.14, 'sine', 0, 0.3, 55); noise(0.09, 'lowpass', 2200, 0.18) },
  crit: () => { tone(200, 0.16, 'sine', 0, 0.3, 60); noise(0.12, 'bandpass', 3200, 0.2, 0, 900, 2); bell(1568, 0.18, 0.02, 0.06) },
  block: () => { tone(1250, 0.18, 'square', 0, 0.05); tone(1330, 0.16, 'square', 0, 0.04); noise(0.12, 'bandpass', 4200, 0.12, 0, undefined, 6) },
  hurt: () => { tone(260, 0.18, 'sawtooth', 0, 0.06, 120); noise(0.1, 'lowpass', 1200, 0.15) },
  swing: () => noise(0.16, 'bandpass', 700, 0.14, 0, 2600, 1.5),
  strongSwing: () => { noise(0.3, 'bandpass', 400, 0.2, 0, 1800, 1.2); tone(110, 0.25, 'sine', 0.05, 0.12, 60) },
  shoot: () => { tone(1500, 0.11, 'square', 0, 0.05, 280); noise(0.05, 'highpass', 2500, 0.08) },
  arrow: () => { tone(330, 0.18, 'triangle', 0, 0.1, 300); noise(0.14, 'bandpass', 1800, 0.07, 0.02, 4000, 2) },
  magic: () => { tone(660, 0.25, 'sine', 0, 0.08, 1320); tone(990, 0.25, 'sine', 0.04, 0.05, 1980); noise(0.25, 'highpass', 5000, 0.04) },
  special: () => { noise(0.6, 'lowpass', 300, 0.3, 0, 3000); tone(80, 0.5, 'sine', 0.05, 0.3, 40); bell(1047, 0.4, 0.1, 0.06) },
  kill: () => { bell(1319, 0.2, 0, 0.13); bell(1760, 0.35, 0.1, 0.13) },
  knocked: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.22, 'triangle', i * 0.12, 0.1)),
  bounce: () => tone(220, 0.3, 'sine', 0, 0.2, 880),
  pop: () => { tone(900, 0.07, 'sine', 0, 0.12, 1400); noise(0.03, 'highpass', 4000, 0.03) },
  countdown: () => tone(880, 0.12, 'square', 0, 0.06),
  go: () => { tone(1320, 0.3, 'square', 0, 0.07); bell(1760, 0.3, 0, 0.06) },
  victory: () => {
    ;[523, 523, 523, 659, 784].forEach((f, i) => tone(f, i < 3 ? 0.1 : 0.22, 'square', [0, 0.12, 0.24, 0.36, 0.52][i], 0.07))
    ;[523, 659, 784, 1047].forEach((f) => tone(f, 1, 'triangle', 0.75, 0.06))
    noise(0.9, 'highpass', 6000, 0.06, 0.75)
  },
  defeat: () => { [392, 370, 349, 330].forEach((f, i) => tone(f, 0.3, 'triangle', i * 0.22, 0.09)); tone(165, 0.8, 'sine', 0.9, 0.12) },
  draw: () => tone(1200 + Math.random() * 200, 0.03, 'sine', 0, 0.02),
}
