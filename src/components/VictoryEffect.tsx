import { useMemo } from 'react'

/** Full-screen celebration overlay for the equipped 승리 효과 (pointer-events: none). */
export function VictoryEffect({ effect, contained }: { effect: string; contained?: boolean }) {
  const bits = useMemo(() => Array.from({ length: 46 }, (_, i) => ({
    left: (i * 37) % 100,
    delay: ((i * 53) % 100) / 40,
    dur: 2.2 + ((i * 29) % 10) / 6,
    size: 0.7 + ((i * 17) % 10) / 10,
    rot: (i * 47) % 360,
    hue: ['#ff3b4e', '#ffd23f', '#3ddc84', '#2e86ff', '#7b5cff', '#ff5fa2', '#ff9f1c'][i % 7],
    x: ((i * 61) % 80) + 10,
    y: ((i * 43) % 50) + 10,
  })), [])
  const pos = contained ? 'absolute' : 'fixed'
  const emoji = effect === 'stars' ? '⭐' : effect === 'hearts' ? '💖' : null

  return (
    <div className={`pointer-events-none ${pos} inset-0 z-40 overflow-hidden`} aria-hidden>
      <style>{`
        @keyframes cw-fall { from { transform: translateY(-10vh) rotate(0deg); } to { transform: translateY(110vh) rotate(540deg); } }
        @keyframes cw-burst { 0% { transform: scale(0); opacity: 1; } 70% { opacity: 1; } 100% { transform: scale(1); opacity: 0; } }
        @keyframes cw-flash { 0%, 100% { opacity: 0; } 8%, 14% { opacity: 1; } 10% { opacity: .2; } }
        @keyframes cw-rise { from { transform: translateY(0) scale(.6); opacity: 0; } 20% { opacity: 1; } to { transform: translateY(-60vh) scale(1.2); opacity: 0; } }
        @keyframes cw-arc { from { opacity: 0; transform: translateY(20%) scale(.9); } to { opacity: .85; transform: none; } }
      `}</style>

      {effect === 'confetti' && bits.map((b, i) => (
        <span key={i} className="absolute top-0 block" style={{
          left: `${b.left}%`, width: `${b.size * 10}px`, height: `${b.size * 16}px`, background: b.hue, borderRadius: 2,
          animation: `cw-fall ${b.dur}s linear ${b.delay}s infinite`, transform: `rotate(${b.rot}deg)`,
        }} />
      ))}

      {effect === 'fireworks' && bits.slice(0, 8).map((b, i) => (
        <span key={i} className="absolute block" style={{
          left: `${b.x}%`, top: `${b.y}%`, width: 180, height: 180, marginLeft: -90, marginTop: -90, borderRadius: '50%',
          background: `radial-gradient(circle, transparent 30%, ${b.hue} 32%, transparent 36%), repeating-conic-gradient(${b.hue} 0 4deg, transparent 4deg 22deg)`,
          WebkitMaskImage: 'radial-gradient(circle, transparent 20%, #000 22%, #000 48%, transparent 50%)',
          maskImage: 'radial-gradient(circle, transparent 20%, #000 22%, #000 48%, transparent 50%)',
          animation: `cw-burst 1.6s ease-out ${b.delay}s infinite`,
        }} />
      ))}

      {effect === 'rainbow' && (
        <div className="absolute inset-x-[-10%] bottom-[-55%] aspect-square rounded-full" style={{
          background: 'radial-gradient(circle, transparent 52%, #7b5cff 52% 55%, #2e86ff 55% 58%, #3ddc84 58% 61%, #ffd23f 61% 64%, #ff9f1c 64% 67%, #ff3b4e 67% 70%, transparent 70%)',
          animation: 'cw-arc 1.2s ease-out forwards',
        }} />
      )}

      {emoji && bits.slice(0, 30).map((b, i) => (
        <span key={i} className="absolute bottom-0 block" style={{
          left: `${b.left}%`, fontSize: `${b.size * 28}px`, animation: `cw-rise ${b.dur + 0.8}s ease-out ${b.delay}s infinite`,
        }}>{emoji}</span>
      ))}

      {effect === 'lightning' && (
        <>
          <div className="absolute inset-0 bg-white" style={{ animation: 'cw-flash 2.4s linear infinite' }} />
          {[18, 50, 82].map((x, i) => (
            <span key={x} className="absolute top-[5%] block text-[9rem] leading-none" style={{ left: `${x}%`, marginLeft: '-3rem', animation: `cw-flash 2.4s linear ${i * 0.3}s infinite`, filter: 'drop-shadow(0 0 20px #ffd23f)' }}>⚡</span>
          ))}
        </>
      )}
    </div>
  )
}
