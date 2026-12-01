import { useEffect, useState } from 'react'
import { cx, ScreenHeader } from '@/components/ui'
import { lyricsOf, musicPosition, OST, playMusic, stopMusic, type TrackName } from '@/lib/music'
import { SONG_FILE, SONG_FILE_LYRICS, playSongFile, songFilePosition, songFileReady, stopSongFile } from '@/lib/songFile'
import { audio, sfx } from '@/lib/sound'
import { useAuth } from '@/stores/auth'

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

type Pick = TrackName | 'suno'

/** The 컬러워즈 OST music room: every song of the game, ready to play on loop. */
export default function OstPage() {
  const bgm = useAuth((s) => s.user?.settings.bgm ?? 60)
  const [playing, setPlaying] = useState<Pick | null>(null)
  const [pos, setPos] = useState(0)
  const [fileLen, setFileLen] = useState(138)
  const [hasFile, setHasFile] = useState(false)

  // Even if background music is turned off in settings, pressing play here should be heard.
  const vol = bgm > 0 ? bgm / 100 : 0.6

  const start = (id: Pick) => {
    if (id === 'suno') {
      stopMusic()
      playSongFile(vol, true)
    } else {
      stopSongFile()
      const a = audio()
      if (!a) return
      playMusic(a, id, vol)
    }
    setPlaying(id)
  }
  const play = (id: Pick) => {
    sfx.click()
    start(id)
  }
  const stop = () => {
    sfx.click()
    stopMusic()
    stopSongFile()
    setPlaying(null)
  }

  // start with the Suno song if it has been added (otherwise the sung OST); stop when leaving
  useEffect(() => {
    let alive = true
    void songFileReady().then((ok) => {
      if (!alive) return
      setHasFile(ok)
      start(ok ? 'suno' : 'vocal')
    })
    return () => {
      alive = false
      stopMusic()
      stopSongFile()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!playing) return
    // follows the real playback position, so the lyrics stay in time with the singer
    const t = setInterval(() => {
      if (playing === 'suno') {
        const p = songFilePosition()
        setPos(p.seconds)
        if (p.duration) setFileLen(p.duration)
      } else {
        const p = musicPosition()
        setPos(p.track === playing ? p.seconds : 0)
      }
    }, 100)
    return () => clearInterval(t)
  }, [playing])

  const tracks: { id: Pick; title: string; desc: string; emoji: string; seconds: number }[] = [
    ...(hasFile ? [{ id: 'suno' as const, title: SONG_FILE.title, desc: SONG_FILE.desc, emoji: SONG_FILE.emoji, seconds: Math.round(fileLen) }] : []),
    ...OST,
  ]
  const current = tracks.find((t) => t.id === playing)
  const elapsed = current ? Math.min(pos, current.seconds) : 0
  const lyrics = playing && playing !== 'suno' ? lyricsOf(playing) : []
  const li = lyrics.findLastIndex((l) => l.at <= elapsed + 0.05)

  return (
    <div className="bg-arena min-h-full pb-10">
      <ScreenHeader title="OST 음악실" sub="COLOR WARS SOUNDTRACK" />
      <div className="safe-pb mx-auto max-w-2xl space-y-3 px-3" style={{ ['--pb' as string]: '1rem' }}>
        <section className="panel cut-lg flex items-center gap-4 p-4">
          <div className={cx('grid size-20 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#ff5fa2] via-[#ffd23f] to-[#3ddc84] text-4xl shadow-lg', playing && 'animate-pulse')}>
            {current?.emoji ?? '🎵'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-dim">{playing ? '지금 듣는 곡' : '멈춤'}</p>
            <p className="font-display truncate text-xl">{current?.title ?? '곡을 골라 주세요'}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: current ? `${(elapsed / Math.max(1, current.seconds)) * 100}%` : '0%' }} />
            </div>
            <p className="mt-1 text-xs text-dim">{current ? `${fmt(elapsed)} / ${fmt(current.seconds)} · 끝나면 처음부터 다시 나와요` : ' '}</p>
          </div>
          {playing && (
            <button onClick={stop} aria-label="멈추기" className="grid size-12 shrink-0 place-items-center rounded-2xl border border-white/15 bg-white/10 text-2xl active:scale-95">⏹</button>
          )}
        </section>

        {lyrics.length > 0 && (
          <section className="panel cut-lg p-4 text-center">
            <p className="mb-2 text-xs font-bold text-dim">🎤 가사</p>
            <p className="text-sm text-white/40">{lyrics[li - 1]?.text ?? ' '}</p>
            <p key={li} className="animate-fade-up font-display text-2xl text-[#ffd23f]">{li >= 0 ? lyrics[li].text : '♪ 곧 노래가 시작돼요'}</p>
            <p className="text-sm text-white/55">{lyrics[li + 1]?.text ?? lyrics[0]?.text}</p>
          </section>
        )}
        {playing === 'suno' && (
          <section className="panel cut-lg p-4">
            <p className="mb-2 text-center text-xs font-bold text-dim">🎤 가사</p>
            <div className="max-h-64 overflow-y-auto whitespace-pre-line text-center leading-7">
              {SONG_FILE_LYRICS.split('\n').map((l, i) => (
                <p key={i} className={l.startsWith('[') ? 'mt-2 text-xs font-bold text-accent' : 'text-white/90'}>{l || ' '}</p>
              ))}
            </div>
          </section>
        )}

        <p className="px-1 text-sm text-dim">모든 곡이 같은 <b className="text-white">"컬러워즈 멜로디"</b>로 만들었어요. 화면마다 곡은 달라도 같은 노래처럼 들려요.</p>

        <ul className="space-y-2">
          {tracks.map((t, i) => (
            <li key={t.id}>
              <button
                onClick={() => (playing === t.id ? stop() : play(t.id))}
                className={cx('panel cut-lg flex w-full items-center gap-3 p-3 text-left transition active:scale-[0.99]', playing === t.id && 'ring-2 ring-accent')}
              >
                <span className="w-6 text-center font-display text-lg text-dim">{i + 1}</span>
                <span className="text-3xl">{t.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{t.title}</span>
                  <span className="block truncate text-xs text-dim">{t.desc}</span>
                </span>
                <span className="text-xs text-dim">{fmt(t.seconds)}</span>
                <span className={cx('grid size-10 shrink-0 place-items-center rounded-full text-lg', playing === t.id ? 'bg-accent text-[#141a3a]' : 'bg-white/10')}>
                  {playing === t.id ? '⏸' : '▶'}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {bgm <= 0 && <p className="px-1 text-xs text-dim">설정에서 배경음악을 꺼 두셨어요. 이 화면에서만 들리고, 나가면 다시 꺼져요.</p>}
      </div>
    </div>
  )
}
