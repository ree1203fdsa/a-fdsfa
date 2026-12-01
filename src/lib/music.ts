/**
 * Background music, synthesised live with Web Audio (no audio files).
 * The 컬러워즈 OST: a main theme, a lobby song, a battle song and a calm workshop song.
 * A lookahead scheduler plays drums, bass, pad, arpeggio, chops and the hook on a 16th-note grid,
 * with a soft echo and a limiter on the master bus.
 */

export type TrackName = 'vocal' | 'theme' | 'lobby' | 'battle' | 'workshop'

// ───────────────────────── note helpers ─────────────────────────

const NOTE: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 }
const midiOf = (n: string) => {
  const m = /^([A-G]#?)(-?\d)$/.exec(n)
  if (!m) { console.warn(`bad note ${n}`); return 60 }
  return NOTE[m[1]] + (Number(m[2]) + 1) * 12
}
const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)
const chord = (s: string) => s.split(' ').map(midiOf)

interface NoteEv { s: number; midi: number; len: number }
/** "E5 - G5 . ..." → notes on a 16-step bar ("-" holds, "." rests). */
function line(bar: string): NoteEv[] {
  const tok = bar.trim().split(/\s+/)
  // a mistyped bar must never stop the game from loading: fix its length and warn
  if (tok.length !== 16) {
    console.warn(`bar needs 16 steps: ${bar}`)
    tok.splice(16)
    while (tok.length < 16) tok.push('.')
  }
  const out: NoteEv[] = []
  tok.forEach((t, i) => {
    if (t === '-' || t === '.') return
    let len = 1
    while (tok[i + len] === '-') len++
    out.push({ s: i, midi: midiOf(t), len })
  })
  return out
}

// ───────────────────────── singing voice ─────────────────────────
//
// A simple formant singer: a buzzy source shaped by three vowel filters.
// Korean lyrics are split into jamo, so each syllable gets its vowel (with glides like ㅑ/ㅘ),
// a consonant puff at the start (ㅅ hiss, ㅋ breath, ㄱ click, ㅁ hum...) and a nasal ending for ㄴ/ㅁ/ㅇ.

type Vowel = 'a' | 'e' | 'i' | 'o' | 'u' | 'eo' | 'eu'
const VOWELS: Record<Vowel, [number, number, number]> = {
  a: [850, 1220, 2810], e: [560, 1900, 2600], i: [330, 2400, 3100], o: [480, 820, 2600],
  u: [360, 780, 2450], eo: [620, 1060, 2650], eu: [390, 1450, 2550],
}
type Onset = 'none' | 'stop' | 'asp' | 'fric' | 'aff' | 'h' | 'nasal' | 'liquid'
interface Syl { ch: string; vowel: Vowel; from?: Vowel; onset: Onset; nasalEnd: boolean }

const MEDIAL: Vowel[] = ['a', 'e', 'a', 'e', 'eo', 'e', 'eo', 'e', 'o', 'a', 'e', 'e', 'o', 'u', 'eo', 'e', 'i', 'u', 'eu', 'i', 'i']
const GLIDE: Record<number, Vowel> = { 2: 'i', 3: 'i', 6: 'i', 7: 'i', 12: 'i', 17: 'i', 9: 'o', 10: 'o', 11: 'o', 14: 'u', 15: 'u', 16: 'u', 19: 'eu' }
const ONSET: Onset[] = ['stop', 'stop', 'nasal', 'stop', 'stop', 'liquid', 'nasal', 'stop', 'stop', 'fric', 'fric', 'none', 'aff', 'aff', 'aff', 'asp', 'asp', 'asp', 'h']

function syllable(ch: string): Syl {
  const code = ch.charCodeAt(0) - 0xac00
  if (code < 0 || code > 11171) return { ch, vowel: 'a', onset: 'none', nasalEnd: false }
  const ini = Math.floor(code / 588)
  const med = Math.floor((code % 588) / 28)
  const fin = code % 28
  return { ch, vowel: MEDIAL[med], from: GLIDE[med], onset: ONSET[ini], nasalEnd: fin === 4 || fin === 16 || fin === 21 }
}

interface VoxEv { s: number; midi: number; len: number; syl: Syl }
/** A sung bar: 16 steps of notes plus the lyric, one syllable per note. */
function vox(notes: string, lyric: string): { evs: VoxEv[]; text: string } {
  const evs = line(notes)
  const syls = [...lyric.replace(/\s+/g, '')]
  if (syls.length !== evs.length) console.warn(`lyric "${lyric}" has ${syls.length} syllables for ${evs.length} notes`)
  while (syls.length < evs.length) syls.push('아')
  // sung notes glide into the next one (legato), up to 3 steps
  return { evs: evs.map((e, i) => ({ ...e, len: Math.max(e.len, Math.min((evs[i + 1]?.s ?? 16) - e.s, 3)), syl: syllable(syls[i]) })), text: lyric }
}
const REST = '. . . . . . . . . . . . . . . .'

// ───────────────────────── songs ─────────────────────────
//
// The 컬러워즈 OST: four original songs that share one short signature motif
// (the "3-3-2" figure 1 → 3 → 1 → 5), so every screen sounds like the same game.
// Each song loops through sections: intro → verse with a build-up → hook chorus (twice) → breakdown.

type Hook = 0 | 1 | 2 // 0 none, 1 soft bell, 2 full lead
type VoxPart = 'verse' | 'chorus' | 'chant'
interface Section { hook: Hook; arp: boolean; drums: 0 | 1 | 2; chops: boolean; build: boolean; pump: boolean; vox?: VoxPart }
const sec = (hook: Hook, arp: boolean, drums: 0 | 1 | 2, extra: Partial<Section> = {}): Section => ({ hook, arp, drums, chops: false, build: false, pump: false, ...extra })

interface Song {
  title: string
  desc: string
  emoji: string
  bpm: number
  swing: number
  style: 'pop' | 'drive' | 'lofi'
  chords: number[][]
  roots: number[]
  hook: NoteEv[][]
  leadType: OscillatorType
  leadOct: number
  sections: Section[]
  /** Sung parts (the vocal OST): one lyric line per bar. */
  vocals?: Partial<Record<VoxPart, { evs: VoxEv[]; text: string }[]>>
  vocalOct?: number
}

const SONGS: Record<TrackName, Song> = {
  // The sung OST: the main theme with lyrics. Verse → chorus (the 3-3-2 motif) twice → "컬러워즈!" chant.
  vocal: {
    title: '컬러워즈 (노래)', desc: '가사가 있는 컬러워즈 주제가', emoji: '🎤',
    bpm: 126, swing: 0.04, style: 'pop',
    chords: ['C4 E4 G4', 'B3 D4 G4', 'C4 E4 A4', 'C4 F4 A4', 'C4 E4 G4', 'B3 D4 G4', 'C4 F4 A4', 'B3 D4 G4'].map(chord),
    roots: ['C2', 'G1', 'A1', 'F1', 'C2', 'G1', 'F1', 'G1'].map(midiOf),
    hook: [
      'C6 . . E6 . . C6 . G5 - . C6 . D6 . .',
      'D6 . . G6 . . D6 . B5 - . D6 . E6 . .',
      'E6 . . A6 . . E6 . C6 - . E6 . D6 . C6',
      'C6 - - - A5 - - - C6 . D6 . F6 - - -',
      'C6 . . E6 . . C6 . G5 - . C6 . D6 . .',
      'D6 . . G6 . . D6 . B5 - . D6 . E6 . .',
      'F6 . . E6 . . C6 . A5 - . C6 . F6 . E6',
      'D6 - - - - - B5 - G5 - - - . . . .',
    ].map(line),
    leadType: 'square', leadOct: -12,
    vocalOct: -12,
    vocals: {
      verse: [
        vox('E5 . E5 . G5 . G5 . E5 . D5 - - - . .', '하얀 종이 위에'),
        vox('D5 . D5 . G5 . G5 . B5 . A5 - - - . .', '선 하나를 그어'),
        vox('C5 . C5 . E5 . E5 . A5 . G5 - - - . .', '작은 붓 끝에서'),
        vox('A5 . G5 . F5 . E5 . F5 . G5 - - - . .', '무기가 태어나'),
        vox('E5 . E5 . G5 . G5 . C6 . B5 - - - . .', '빨강 파랑 노랑'),
        vox('B5 . A5 . G5 . A5 . B5 . D6 - - - . .', '모두 다 섞어서'),
        vox('C6 . C6 . A5 . A5 . C6 . D6 - - - . .', '지금 이 순간에'),
        vox('D6 - . D6 - . E6 - . F6 - - - - . .', '준비됐니'),
      ],
      chorus: [
        vox('C6 . . E6 . . C6 . G5 - . C6 . D6 . .', '그려라 칠해라'),
        vox('D6 . . G6 . . D6 . B5 - . D6 . E6 . .', '세상을 물들여'),
        vox('E6 . . A6 . . E6 . C6 - . E6 . D6 . C6', '붓 하나로 싸워라'),
        vox('C6 - - - A5 - - - C6 . D6 . F6 - - -', '컬러워즈 예'),
        vox('C6 . . E6 . . C6 . G5 - . C6 . D6 . .', '그려라 칠해라'),
        vox('D6 . . G6 . . D6 . B5 - . D6 . E6 . .', '끝까지 물들여'),
        vox('F6 . . E6 . . C6 . A5 - . C6 . F6 . E6', '너와 나의 색깔로'),
        vox('D6 - - - C6 - B5 - C6 - - - . . . .', '컬러워즈'),
      ],
      chant: [
        vox(REST, ''), vox(REST, ''), vox(REST, ''),
        vox('G5 . G5 . A5 . G5 . . . . . . . . .', '컬러워즈'),
        vox(REST, ''), vox(REST, ''), vox(REST, ''),
        vox('G5 . G5 . A5 . G5 . C6 - - - . . . .', '컬러워즈 예'),
      ],
    },
    sections: [
      sec(1, true, 0, { build: true }),
      sec(0, true, 1, { build: true, vox: 'verse' }),
      sec(0, false, 2, { pump: true, vox: 'chorus' }),
      sec(0, true, 2, { pump: true, vox: 'chorus' }),
      sec(1, true, 0, { build: true, vox: 'chant' }),
      sec(0, true, 2, { pump: true, chops: true, vox: 'chorus' }),
    ],
  },

  // Main theme: big, bright and hummable — the motif in C major over C–G–Am–F.
  theme: {
    title: '컬러워즈 메인 테마', desc: '로그인 화면에 흐르는 컬러워즈의 대표곡', emoji: '🎨',
    bpm: 128, swing: 0.04, style: 'pop',
    chords: ['C4 E4 G4', 'B3 D4 G4', 'C4 E4 A4', 'C4 F4 A4', 'C4 E4 G4', 'B3 D4 G4', 'C4 F4 A4', 'B3 D4 G4'].map(chord),
    roots: ['C2', 'G1', 'A1', 'F1', 'C2', 'G1', 'F1', 'G1'].map(midiOf),
    hook: [
      'C6 . . E6 . . C6 . G5 - . C6 . D6 . .',
      'D6 . . G6 . . D6 . B5 - . D6 . E6 . .',
      'E6 . . A6 . . E6 . C6 - . E6 . D6 . C6',
      'C6 - - - A5 - - - C6 . D6 . F6 - - -',
      'C6 . . E6 . . C6 . G5 - . C6 . D6 . .',
      'D6 . . G6 . . D6 . B5 - . D6 . E6 . .',
      'F6 . . E6 . . C6 . A5 - . C6 . F6 . E6',
      'D6 - - - - - B5 - G5 - - - . . . .',
    ].map(line),
    leadType: 'square', leadOct: -12,
    sections: [
      sec(1, true, 0, { build: true }),
      sec(0, true, 1, { chops: true, build: true }),
      sec(2, false, 2, { chops: true, pump: true }),
      sec(2, true, 2, { chops: true, pump: true }),
      sec(1, true, 0, { build: true }),
      sec(2, true, 2, { chops: true, pump: true }),
    ],
  },

  // Lobby: bouncy and catchy, the motif in A minor over Am–F–C–G.
  lobby: {
    title: '물감 광장', desc: '메인 화면과 메뉴에서 흐르는 신나는 곡', emoji: '🏰',
    bpm: 118, swing: 0.06, style: 'pop',
    chords: ['A3 C4 E4', 'A3 C4 F4', 'G3 C4 E4', 'G3 B3 D4', 'A3 C4 E4', 'A3 C4 F4', 'G3 C4 E4', 'G3 B3 D4'].map(chord),
    roots: ['A1', 'F1', 'C2', 'G1', 'A1', 'F1', 'C2', 'G1'].map(midiOf),
    hook: [
      'A5 . . C6 . . A5 . E5 - . G5 . E5 . .',
      'A5 . . C6 . . A5 . F5 - . A5 . G5 . .',
      'G5 . . C6 . . G5 . E5 - . G5 . E5 . D5',
      'D5 - - - B4 - - - D5 . E5 . G5 - - -',
      'A5 . . C6 . . A5 . E5 - . G5 . E5 . .',
      'A5 . . C6 . . A5 . F5 - . A5 . G5 . .',
      'G5 . . C6 . . E6 . D6 - . C6 . D6 . .',
      'B5 - - - G5 - - - . . . . . . . .',
    ].map(line),
    leadType: 'square', leadOct: -12,
    sections: [
      sec(1, true, 1),
      sec(0, false, 2, { chops: true, build: true }),
      sec(2, false, 2, { chops: true, pump: true }),
      sec(2, true, 2, { chops: true, pump: true }),
      sec(1, true, 0, { build: true }),
    ],
  },

  // Battle: fast and driving, galloping bass and a saw lead.
  battle: {
    title: '컬러 배틀', desc: '전투 중에 흐르는 빠르고 강한 곡', emoji: '⚔️',
    bpm: 150, swing: 0, style: 'drive',
    chords: ['A3 C4 E4', 'A3 C4 E4', 'F3 A3 C4', 'G3 B3 D4', 'A3 C4 E4', 'A3 C4 E4', 'F3 A3 C4', 'E3 G#3 B3'].map(chord),
    roots: ['A1', 'A1', 'F1', 'G1', 'A1', 'A1', 'F1', 'E1'].map(midiOf),
    hook: [
      'A5 . . C6 . . A5 . E6 - . D6 . C6 . .',
      'A5 . . C6 . . A5 . G5 - - - E5 . G5 .',
      'F5 . . A5 . . F5 . C6 - . A5 . F5 . A5',
      'G5 - - - B5 - - - D6 - - - B5 . G5 .',
      'A5 . . C6 . . A5 . E6 - . D6 . C6 . .',
      'A5 . . C6 . . A5 . E6 - - - G6 - E6 .',
      'F6 - E6 - D6 - C6 - A5 - C6 - D6 - - -',
      'E6 - - - B5 - - - G#5 - - - E5 - - -',
    ].map(line),
    leadType: 'sawtooth', leadOct: -12,
    sections: [
      sec(0, true, 1),
      sec(0, true, 2, { chops: true, build: true }),
      sec(2, false, 2, { chops: true, pump: true }),
      sec(2, true, 2, { chops: true, pump: true }),
      sec(1, true, 1, { build: true }),
    ],
  },

  // Workshop: calm lo-fi with the motif on a soft bell.
  workshop: {
    title: '조용한 작업실', desc: '무기를 그릴 때 흐르는 잔잔한 곡', emoji: '🖌️',
    bpm: 90, swing: 0.14, style: 'lofi',
    chords: ['F3 A3 C4 E4', 'E3 G3 B3 D4', 'D3 F3 A3 C4', 'C3 E3 G3 B3'].map(chord),
    roots: ['F2', 'E2', 'D2', 'C2'].map(midiOf),
    hook: [
      'A5 . . C6 . . A5 . E6 - - - . . . .',
      'D6 . . B5 . . G5 . B5 - - - . . . .',
      'C6 . . A5 . . F5 . A5 - - - C6 . . .',
      'B5 - - - G5 - - - E5 - - - . . . .',
    ].map(line),
    leadType: 'triangle', leadOct: -12,
    sections: [
      sec(0, true, 1),
      sec(1, false, 1),
      sec(1, true, 1),
      sec(0, true, 0),
    ],
  },
}

/** One step of a song: drums, bass, pad, arpeggio, vocal-like chops and the hook. */
function playStep(song: Song, p: Player, s: number, bar: number, sc: Section, t: number) {
  const bars = song.chords.length
  const b = bar % bars
  const ch = song.chords[b]
  const root = song.roots[b]
  const beat = p.step * 4
  const lastBar = sc.build && b === bars - 1
  const buildBars = sc.build && b >= bars - 2

  // drums
  if (song.style === 'lofi') {
    if (sc.drums) {
      if (s === 0 || s === 7 || s === 10) p.kick(t, s === 0 ? 0.55 : 0.4)
      if (s === 4 || s === 12) p.snare(t, 0.22)
      if (s % 2 === 0) p.hat(t, s % 4 === 0 ? 0.08 : 0.05, false)
    }
  } else {
    if (s === 0 && b === 0 && sc.drums === 2) p.crash(t, 0.3)
    if (sc.drums === 2) {
      const dropKick = lastBar && s >= 8
      if (s % 4 === 0 && !dropKick) p.kick(t, 1)
      if (song.style === 'drive' && s === 14 && !dropKick) p.kick(t, 0.7)
      if (s === 4 || s === 12) p.clap(t, 0.6)
      if (s % 4 === 2) p.hat(t, 0.2, true)
      else p.hat(t, s % 2 === 0 ? 0.1 : 0.06, false)
    } else if (sc.drums === 1) {
      if (s === 0 || s === 8 || (song.style === 'drive' && s === 10)) p.kick(t, 0.8)
      if (s === 12) p.clap(t, 0.35)
      if (s % 2 === 0) p.hat(t, s % 4 === 0 ? 0.12 : 0.08, false)
    }
    // build-up: a snare roll that speeds up and a rising whoosh into the next section
    if (buildBars) {
      if (b === bars - 2 && s === 0) p.riser(t, p.bar * 2, 0.16)
      const every = b === bars - 2 ? 4 : s < 8 ? 2 : 1
      if (s % every === 0) p.snare(t, 0.18 + ((b - (bars - 2)) * 16 + s) * 0.014)
    }
  }

  // bass
  if (song.style === 'lofi') {
    if (s === 0 || s === 10) p.bass(t, root, p.step * (s === 0 ? 8 : 5), 0.45, 'sine')
  } else if (!(lastBar && s >= 12)) {
    const pop: Record<number, number> = { 0: 0, 3: 0, 6: 12, 8: 0, 10: 12, 12: 0, 14: 7 }
    if (song.style === 'pop') {
      if (sc.drums && s in pop) p.bass(t, root + pop[s], p.step * 1.6, 0.5)
      else if (!sc.drums && s === 0) p.bass(t, root, p.bar * 0.9, 0.35, 'triangle')
    } else if (s % 4 !== 1) {
      p.bass(t, root + (s % 8 === 6 ? 12 : 0), p.step * 0.9, 0.5)
    }
  }

  // pad (breathes with the kick in the chorus)
  if (s === 0) p.pad(t, ch, p.bar * 0.98, song.style === 'lofi' ? 0.07 : 0.09, sc.pump && sc.drums === 2, beat)
  if (song.style === 'lofi' && (s === 0 || s === 7)) p.keys(t, ch, p.step * 6, 0.08)

  // arpeggio
  if (sc.arp) {
    if (song.style === 'lofi') {
      if (s % 3 === 0) p.keys(t, [ch[(s / 3) % ch.length] + 12], p.step * 2, 0.045)
    } else {
      const notes = [...ch, ch[0] + 12]
      const order = [0, 1, 2, 3, 2, 1, 2, 3]
      if (song.style === 'pop') p.pluck(t, notes[order[s % 8]] + 12, 0.1, s % 4 === 0 ? 0.11 : 0.07)
      else if (s % 2 === 1) p.pluck(t, notes[order[(s >> 1) % 8]] + 12, 0.08, 0.08)
    }
  }

  // vocal-like chops answering the hook
  if (sc.chops && (s === 3 || s === 6 || s === 10)) p.chop(t, s === 10 ? ch[0] + 24 : s === 6 ? ch[1] + 12 : ch[2] + 12, 0.12)

  // the singer (an octave-lower double makes the chorus and the chant sound like a group)
  const part = sc.vox ? song.vocals?.[sc.vox]?.[b] : undefined
  if (part) {
    for (const n of part.evs) {
      if (n.s !== s) continue
      const m = n.midi + (song.vocalOct ?? 0)
      p.voice(t, m, n.len * p.step, n.syl, 0.2)
      if (sc.vox !== 'verse') p.voice(t, m - 12, n.len * p.step, n.syl, 0.08)
    }
  }

  // the hook
  if (sc.hook) {
    for (const n of song.hook[b]) {
      if (n.s !== s) continue
      if (sc.hook === 2) p.lead(t, n.midi + song.leadOct, n.len * p.step, song.style === 'drive' ? 0.12 : 0.14, song.leadType, true)
      else p.bell(t, n.midi, n.len * p.step, song.style === 'lofi' ? 0.09 : 0.11)
    }
  }
}

// ───────────────────────── synth ─────────────────────────

class Player {
  readonly ctx: AudioContext
  readonly out: GainNode
  readonly echo: GainNode
  private noise: AudioBuffer
  step = 0.125
  bar = 2

  constructor(ctx: AudioContext) {
    this.ctx = ctx
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -14
    limiter.ratio.value = 8
    limiter.connect(ctx.destination)
    this.out = ctx.createGain()
    this.out.gain.value = 0
    this.out.connect(limiter)

    // soft dotted-8th echo for lead / plucks
    this.echo = ctx.createGain()
    this.echo.gain.value = 0.28
    const delay = ctx.createDelay(1)
    const fb = ctx.createGain()
    fb.gain.value = 0.3
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 2600
    this.echo.connect(delay).connect(tone).connect(fb).connect(delay)
    tone.connect(this.out)
    this.delay = delay

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  readonly delay: DelayNode

  private env(t: number, peak: number, attack: number, decay: number, to: AudioNode = this.out) {
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
    g.connect(to)
    return g
  }
  private osc(type: OscillatorType, freq: number, t: number, end: number, to: AudioNode, detune = 0) {
    const o = this.ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    o.detune.value = detune
    o.connect(to)
    o.start(t)
    o.stop(end)
    return o
  }
  private noiseHit(t: number, dur: number, filter: BiquadFilterType, freq: number, peak: number) {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    const f = this.ctx.createBiquadFilter()
    f.type = filter
    f.frequency.value = freq
    src.connect(f).connect(this.env(t, peak, 0.002, dur))
    src.start(t, Math.random() * 0.5)
    src.stop(t + dur + 0.05)
  }

  kick(t: number, v: number) {
    const g = this.env(t, v, 0.003, 0.32)
    const o = this.osc('sine', 150, t, t + 0.4, g)
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14)
  }
  snare(t: number, v: number) {
    this.noiseHit(t, 0.16, 'highpass', 1400, v * 0.6)
    this.osc('triangle', 190, t, t + 0.12, this.env(t, v * 0.4, 0.002, 0.09))
  }
  hat(t: number, v: number, open: boolean) {
    this.noiseHit(t, open ? 0.22 : 0.035, 'highpass', 7500, v)
  }
  crash(t: number, v: number) {
    this.noiseHit(t, 1.4, 'highpass', 4500, v)
  }
  bass(t: number, midi: number, dur: number, v: number, type: OscillatorType = 'sawtooth') {
    const f = this.ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.Q.value = 5
    f.frequency.setValueAtTime(1100, t)
    f.frequency.exponentialRampToValueAtTime(220, t + Math.max(0.08, dur))
    f.connect(this.env(t, v * 0.5, 0.006, dur + 0.06))
    this.osc(type, hz(midi), t, t + dur + 0.12, f)
  }
  pad(t: number, notes: number[], dur: number, v: number, pump = false, beat = 0.5) {
    const f = this.ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 1500
    const g = this.ctx.createGain()
    const top = v / notes.length
    if (pump) {
      // sidechain-style "breathing": ducks on every beat and swells back
      for (let k = 0; k * beat < dur - 0.06; k++) {
        const tt = t + k * beat
        g.gain.setValueAtTime(top * 0.12, tt)
        g.gain.linearRampToValueAtTime(top * 1.25, tt + beat * 0.6)
      }
      g.gain.setValueAtTime(top, t + dur - 0.05)
      g.gain.linearRampToValueAtTime(0.0001, t + dur)
    } else {
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(top, t + Math.min(0.25, dur * 0.3))
      g.gain.setValueAtTime(top, t + dur * 0.8)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    }
    f.connect(g).connect(this.out)
    for (const n of notes) for (const det of [-7, 7]) this.osc('sawtooth', hz(n), t, t + dur + 0.05, f, det)
  }
  clap(t: number, v: number) {
    for (let i = 0; i < 3; i++) this.noiseHit(t + i * 0.011, i === 2 ? 0.14 : 0.02, 'bandpass', 1300, v * 0.55)
  }
  riser(t: number, dur: number, v: number) {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const f = this.ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = 2
    f.frequency.setValueAtTime(300, t)
    f.frequency.exponentialRampToValueAtTime(7000, t + dur)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(v, t + dur)
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05)
    src.connect(f).connect(g).connect(this.out)
    src.start(t)
    src.stop(t + dur + 0.1)
  }
  chop(t: number, midi: number, v: number) {
    const f = this.ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = 1.4
    f.frequency.value = Math.min(4000, hz(midi) * 2.2)
    const g = this.env(t, v, 0.004, 0.12)
    g.connect(this.echo)
    f.connect(g)
    for (const [type, det] of [['square', 0], ['sawtooth', 9]] as const) {
      const o = this.osc(type, hz(midi + 1), t, t + 0.18, f, det)
      o.frequency.exponentialRampToValueAtTime(hz(midi), t + 0.035)
    }
  }
  bell(t: number, midi: number, dur: number, v: number) {
    const len = Math.max(0.6, dur + 0.45)
    const g = this.env(t, v, 0.003, len)
    g.connect(this.echo)
    const carrier = this.osc('sine', hz(midi), t, t + len + 0.05, g)
    const mod = this.ctx.createOscillator()
    const depth = this.ctx.createGain()
    mod.frequency.value = hz(midi) * 3
    depth.gain.setValueAtTime(hz(midi) * 1.6, t)
    depth.gain.exponentialRampToValueAtTime(hz(midi) * 0.05, t + 0.5)
    mod.connect(depth).connect(carrier.frequency)
    mod.start(t)
    mod.stop(t + len + 0.05)
    this.osc('sine', hz(midi) * 2, t, t + 0.4, this.env(t, v * 0.25, 0.002, 0.35))
  }
  pluck(t: number, midi: number, dur: number, v: number) {
    const g = this.env(t, v, 0.003, dur + 0.12)
    g.connect(this.echo)
    this.osc('triangle', hz(midi), t, t + dur + 0.2, g)
  }
  keys(t: number, notes: number[], dur: number, v: number) {
    for (const n of notes) {
      const g = this.env(t, v / Math.sqrt(notes.length), 0.004, dur)
      g.connect(this.echo)
      this.osc('sine', hz(n), t, t + dur + 0.1, g)
      this.osc('sine', hz(n) * 2, t, t + 0.3, this.env(t, (v * 0.35) / notes.length, 0.002, 0.25))
    }
  }
  lead(t: number, midi: number, dur: number, v: number, type: OscillatorType, wide = false) {
    const f = this.ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = type === 'sawtooth' ? 3200 : 2400
    const g = this.ctx.createGain()
    const hold = Math.max(0.06, dur - 0.04)
    g.gain.setValueAtTime(0.0001, t)
    const peak = wide ? v * 0.6 : v
    g.gain.exponentialRampToValueAtTime(peak, t + 0.015)
    g.gain.setValueAtTime(peak * 0.8, t + hold)
    g.gain.exponentialRampToValueAtTime(0.0001, t + hold + 0.12)
    f.connect(g)
    g.connect(this.out)
    g.connect(this.echo)
    const o = this.osc(type, hz(midi), t, t + hold + 0.15, f)
    if (wide) for (const det of [-11, 11]) this.osc(type, hz(midi), t, t + hold + 0.15, f, det)
    if (dur > 0.25) {
      // gentle vibrato on held notes
      const lfo = this.ctx.createOscillator()
      const depth = this.ctx.createGain()
      lfo.frequency.value = 5.5
      depth.gain.setValueAtTime(0, t)
      depth.gain.linearRampToValueAtTime(hz(midi) * 0.006, t + 0.25)
      lfo.connect(depth).connect(o.frequency)
      lfo.start(t)
      lfo.stop(t + hold + 0.15)
    }
  }
  /** One sung syllable: consonant puff, then a vowel shaped by three formant filters, with scoop and vibrato. */
  voice(t: number, midi: number, dur: number, syl: Syl, v: number) {
    const ctx = this.ctx
    const f0 = hz(midi)
    switch (syl.onset) {
      case 'fric': this.noiseHit(t, 0.07, 'highpass', 5200, v * 0.5); break
      case 'aff': this.noiseHit(t, 0.045, 'highpass', 3600, v * 0.5); break
      case 'asp': this.noiseHit(t, 0.045, 'bandpass', 2400, v * 0.45); break
      case 'stop': this.noiseHit(t, 0.014, 'bandpass', 1800, v * 0.45); break
      case 'h': this.noiseHit(t, 0.06, 'bandpass', 1500, v * 0.3); break
    }
    const vt = t + (({ fric: 0.05, aff: 0.03, asp: 0.03, h: 0.04, stop: 0.01 } as Partial<Record<Onset, number>>)[syl.onset] ?? 0.005)
    const end = t + dur
    const soft = syl.onset === 'nasal' || syl.onset === 'liquid'
    const attack = soft ? 0.05 : 0.025
    const hold = Math.max(vt + attack + 0.02, end - 0.05)
    const stopAt = hold + 0.14

    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, vt)
    g.gain.exponentialRampToValueAtTime(v, vt + attack)
    g.gain.setValueAtTime(v, hold)
    g.gain.exponentialRampToValueAtTime(0.0001, hold + 0.09)
    g.connect(this.out)
    g.connect(this.echo)

    const target = VOWELS[syl.vowel]
    const from = syl.from ? VOWELS[syl.from] : soft ? ([280, target[1] * 0.8, target[2]] as const) : null
    const src = ctx.createGain()
    const breath = ctx.createGain()
    breath.gain.value = 0.06
    target.forEach((F, k) => {
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.Q.value = F / [80, 110, 150][k]
      if (from) {
        bp.frequency.setValueAtTime(from[k], vt)
        bp.frequency.linearRampToValueAtTime(F, vt + 0.09)
      } else bp.frequency.setValueAtTime(F, vt)
      if (syl.nasalEnd && hold - 0.12 > vt + 0.1) {
        bp.frequency.setValueAtTime(F, hold - 0.12)
        bp.frequency.linearRampToValueAtTime(k === 0 ? 270 : F * 0.75, hold)
      }
      const amp = ctx.createGain()
      amp.gain.value = [2.2, 1.5, 0.7][k]
      src.connect(bp)
      breath.connect(bp)
      bp.connect(amp).connect(g)
    })

    const lfo = ctx.createOscillator()
    const depth = ctx.createGain()
    lfo.frequency.value = 5.3
    depth.gain.setValueAtTime(0, vt)
    if (dur > 0.28) depth.gain.linearRampToValueAtTime(f0 * 0.014, vt + Math.min(0.45, dur * 0.7))
    lfo.connect(depth)
    for (const det of [0, 8]) {
      const o = this.osc('sawtooth', f0 * 0.965, vt, stopAt, src, det)
      o.frequency.exponentialRampToValueAtTime(f0, vt + 0.07)
      depth.connect(o.frequency)
    }
    lfo.start(vt)
    lfo.stop(stopAt)

    const n = ctx.createBufferSource()
    n.buffer = this.noise
    n.loop = true
    n.connect(breath)
    n.start(vt, Math.random() * 0.5)
    n.stop(stopAt)
  }
}

// ───────────────────────── scheduler ─────────────────────────

let player: Player | null = null
let timer: ReturnType<typeof setInterval> | null = null
let current: TrackName | null = null
let pending: TrackName | null = null
let switching = false
let stepNo = 0
let nextTime = 0
let songStart = 0
let level = 0.6

function songFor(name: TrackName) {
  return SONGS[name]
}

function tick() {
  if (!player || !current || switching) return
  const ctx = player.ctx
  const song = songFor(current)
  const step = 60 / song.bpm / 4
  player.step = step
  player.bar = step * 16
  const barsPerSection = song.chords.length
  while (nextTime < ctx.currentTime + 0.15) {
    const s = stepNo % 16
    const barNo = Math.floor(stepNo / 16)
    // switch songs on a bar line so the change sounds musical
    if (pending && s === 0) {
      fadeTo(0, 0.5)
      const next = pending
      pending = null
      switching = true
      setTimeout(() => {
        switching = false
        current = next
        stepNo = 0
        if (player) nextTime = player.ctx.currentTime + 0.05
        songStart = nextTime
        fadeTo(level, 1.2)
      }, 550)
      return
    }
    const sec = song.sections[Math.floor(barNo / barsPerSection) % song.sections.length]
    const t = nextTime + (s % 2 === 1 ? song.swing * step : 0)
    try {
      playStep(song, player, s, barNo, sec, t)
    } catch { /* never let a bad note stop the music */ }
    nextTime += step
    stepNo++
  }
}

function fadeTo(v: number, sec: number) {
  if (!player) return
  const g = player.out.gain
  const now = player.ctx.currentTime
  g.cancelScheduledValues(now)
  g.setValueAtTime(g.value, now)
  g.linearRampToValueAtTime(v, now + sec)
}

/** Starts (or switches to) a song. `volume` is 0–1. */
export function playMusic(ctx: AudioContext, name: TrackName, volume: number) {
  level = Math.max(0, Math.min(1, volume)) * 0.55
  if (!player || player.ctx !== ctx) player = new Player(ctx)
  if (!timer) {
    current = name
    stepNo = 0
    nextTime = ctx.currentTime + 0.1
    songStart = nextTime
    fadeTo(level, 1.5)
    timer = setInterval(tick, 25)
    return
  }
  if (name !== current) pending = name
  else fadeTo(level, 0.3)
}

export function setMusicVolume(volume: number) {
  level = Math.max(0, Math.min(1, volume)) * 0.55
  if (timer) fadeTo(level, 0.3)
}

export function stopMusic() {
  if (!timer) return
  fadeTo(0, 0.6)
  const t = timer
  timer = null
  current = null
  pending = null
  switching = false
  setTimeout(() => clearInterval(t), 650)
}

export function musicPlaying() {
  return timer !== null
}

/** Renders a song offline (for checking levels without speakers). */
export async function renderSong(name: TrackName, seconds: number, sampleRate = 22050) {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate)
  const p = new Player(ctx as unknown as AudioContext)
  p.out.gain.value = 0.55
  const song = SONGS[name]
  const step = 60 / song.bpm / 4
  p.step = step
  p.bar = step * 16
  for (let n = 0; n * step < seconds - 0.5; n++) {
    const bar = Math.floor(n / 16)
    const sec = song.sections[Math.floor(bar / song.chords.length) % song.sections.length]
    playStep(song, p, n % 16, bar, sec, n * step + (n % 2 ? song.swing * step : 0) + 0.01)
  }
  return ctx.startRendering()
}

/** The OST track list for the music room: title, description and full loop length. */
export const OST: { id: TrackName; title: string; desc: string; emoji: string; seconds: number }[] = (Object.keys(SONGS) as TrackName[]).map((id) => {
  const song = SONGS[id]
  const bars = song.chords.length * song.sections.length
  return { id, title: song.title, desc: song.desc, emoji: song.emoji, seconds: Math.round((bars * 16 * 60) / song.bpm / 4) }
})

/** Which song is playing and how far into its loop (seconds), for lyrics and progress bars. */
export function musicPosition(): { track: TrackName | null; seconds: number } {
  if (!player || !current || switching) return { track: null, seconds: 0 }
  const song = SONGS[current]
  const loop = (song.chords.length * song.sections.length * 16 * 60) / song.bpm / 4
  return { track: current, seconds: Math.max(0, player.ctx.currentTime - songStart) % loop }
}

/** Lyric lines of a sung song with the second each one starts (empty for instrumentals). */
export function lyricsOf(id: TrackName): { at: number; text: string }[] {
  const song = SONGS[id]
  const barSec = (16 * 60) / song.bpm / 4
  const out: { at: number; text: string }[] = []
  song.sections.forEach((sc, k) => {
    const lines = sc.vox ? song.vocals?.[sc.vox] : undefined
    lines?.forEach((l, b) => {
      if (l.text) out.push({ at: (k * song.chords.length + b) * barSec + (l.evs[0]?.s ?? 0) * (barSec / 16), text: l.text })
    })
  })
  return out
}
