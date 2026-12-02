import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { CanvasTexture, DoubleSide, SRGBColorSpace, type Group, type Mesh } from 'three'

/** One equipped cosmetic piece: a shape id plus its colour (or 'rainbow'). */
export interface Gear {
  shape: string
  color: string
}

let rainbowTex: CanvasTexture | null = null
export function rainbowTexture() {
  if (rainbowTex) return rainbowTex
  const c = document.createElement('canvas')
  c.width = 8
  c.height = 64
  const g = c.getContext('2d')!
  const cols = ['#ff3b4e', '#ff9f1c', '#ffd23f', '#3ddc84', '#2e86ff', '#7b5cff']
  cols.forEach((col, i) => {
    g.fillStyle = col
    g.fillRect(0, (i * 64) / cols.length, 8, 64 / cols.length + 1)
  })
  rainbowTex = new CanvasTexture(c)
  rainbowTex.colorSpace = SRGBColorSpace
  return rainbowTex
}

/** Standard material that understands 'rainbow' and an optional metal look. */
export function Mat({ color, metal, glow, rough = 0.6 }: { color: string; metal?: boolean; glow?: boolean; rough?: number }) {
  const rainbow = color === 'rainbow'
  return (
    <meshStandardMaterial
      color={rainbow ? '#ffffff' : color}
      map={rainbow ? rainbowTexture() : null}
      metalness={metal ? 0.85 : 0}
      roughness={metal ? 0.25 : rough}
      emissive={glow ? (rainbow ? '#ffffff' : color) : '#000000'}
      emissiveIntensity={glow ? 0.8 : 0}
      side={DoubleSide}
    />
  )
}

const GOLD = '#ffc21a'

// ───────────────────────── hats (head space; top of hair ≈ y 0.36) ─────────────────────────

export function Hat({ gear }: { gear: Gear }) {
  const { shape, color } = gear
  const halo = useRef<Mesh>(null)
  useFrame(({ clock }) => {
    if (halo.current) halo.current.position.y = 0.66 + Math.sin(clock.elapsedTime * 2) * 0.03
  })
  switch (shape) {
    case 'cap':
      return (
        <group position={[0, 0.3, 0]}>
          <mesh scale={[1, 0.62, 1]}><sphereGeometry args={[0.33, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /><Mat color={color} /></mesh>
          <mesh position={[0, 0.01, 0.3]} rotation={[0.12, 0, 0]}><boxGeometry args={[0.38, 0.03, 0.26]} /><Mat color={color} /></mesh>
          <mesh position={[0, 0.21, 0]}><sphereGeometry args={[0.035, 8, 8]} /><Mat color="#ffffff" /></mesh>
        </group>
      )
    case 'crown':
      return (
        <group position={[0, 0.42, 0]}>
          <mesh><cylinderGeometry args={[0.24, 0.26, 0.14, 20, 1, true]} /><Mat color={color} metal /></mesh>
          {Array.from({ length: 5 }, (_, i) => {
            const a = (i / 5) * Math.PI * 2
            return <mesh key={i} position={[Math.sin(a) * 0.24, 0.13, Math.cos(a) * 0.24]}><coneGeometry args={[0.055, 0.14, 4]} /><Mat color={color} metal /></mesh>
          })}
          <mesh position={[0, 0.01, 0.255]}><octahedronGeometry args={[0.045]} /><Mat color="#ff3b4e" glow /></mesh>
        </group>
      )
    case 'wizard':
      return (
        <group position={[0, 0.36, 0]} rotation={[-0.08, 0, 0.12]}>
          <mesh><cylinderGeometry args={[0.46, 0.46, 0.03, 24]} /><Mat color={color} /></mesh>
          <mesh position={[0, 0.36, 0]} rotation={[0, 0, -0.15]}><coneGeometry args={[0.3, 0.72, 20]} /><Mat color={color} /></mesh>
          <mesh position={[0.05, 0.08, 0.27]}><octahedronGeometry args={[0.05]} /><Mat color={GOLD} glow /></mesh>
        </group>
      )
    case 'bunny':
    case 'cat':
      return (
        <group position={[0, 0.34, 0]}>
          {[-1, 1].map((s) =>
            shape === 'bunny' ? (
              <group key={s} position={[s * 0.14, 0.24, -0.02]} rotation={[0, 0, s * -0.15]}>
                <RoundedBox args={[0.11, 0.46, 0.06]} radius={0.04}><Mat color={color} /></RoundedBox>
                <mesh position={[0, 0, 0.032]}><boxGeometry args={[0.05, 0.34, 0.01]} /><Mat color="#ffb3c6" /></mesh>
              </group>
            ) : (
              <mesh key={s} position={[s * 0.18, 0.08, 0]} rotation={[0, 0, s * -0.25]}><coneGeometry args={[0.11, 0.2, 4]} /><Mat color={color} /></mesh>
            ),
          )}
        </group>
      )
    case 'beanie':
      return (
        <group position={[0, 0.28, -0.01]}>
          <mesh scale={[1, 0.85, 1]}><sphereGeometry args={[0.34, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /><Mat color={color} rough={0.95} /></mesh>
          <mesh position={[0, 0.02, 0]}><cylinderGeometry args={[0.345, 0.345, 0.09, 20]} /><Mat color="#ffffff" rough={0.95} /></mesh>
          <mesh position={[0, 0.32, 0]}><sphereGeometry args={[0.08, 10, 10]} /><Mat color="#ffffff" rough={1} /></mesh>
        </group>
      )
    case 'tophat':
      return (
        <group position={[0, 0.36, 0]} rotation={[0, 0, 0.08]}>
          <mesh><cylinderGeometry args={[0.38, 0.38, 0.03, 24]} /><Mat color={color} /></mesh>
          <mesh position={[0, 0.22, 0]}><cylinderGeometry args={[0.23, 0.22, 0.44, 24]} /><Mat color={color} /></mesh>
          <mesh position={[0, 0.06, 0]}><cylinderGeometry args={[0.232, 0.232, 0.07, 24]} /><Mat color="#ff3b4e" /></mesh>
        </group>
      )
    case 'horns':
      return (
        <group position={[0, 0.34, 0.02]}>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.2, 0.1, 0]} rotation={[0, 0, s * -0.55]}><coneGeometry args={[0.07, 0.3, 10]} /><Mat color={color} /></mesh>
          ))}
        </group>
      )
    case 'halo':
      return (
        <mesh ref={halo} position={[0, 0.66, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.24, 0.035, 10, 32]} />
          <Mat color={color} glow />
        </mesh>
      )
    case 'helmet':
      return (
        <group>
          <RoundedBox args={[0.66, 0.66, 0.62]} radius={0.12} position={[0, 0.05, 0]}><Mat color={color} metal /></RoundedBox>
          <mesh position={[0, 0.04, 0.315]}><boxGeometry args={[0.46, 0.06, 0.01]} /><meshBasicMaterial color="#111111" /></mesh>
          <mesh position={[0, 0.42, -0.05]}><boxGeometry args={[0.06, 0.18, 0.5]} /><Mat color="#ff3b4e" /></mesh>
        </group>
      )
    case 'headphones':
      return (
        <group position={[0, 0.05, 0]}>
          <mesh position={[0, 0.06, 0]} rotation={[0, 0, 0]}><torusGeometry args={[0.36, 0.035, 8, 24, Math.PI]} /><Mat color={color} /></mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.33, -0.02, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.12, 0.12, 0.1, 16]} /><Mat color={color} /></mesh>
          ))}
        </group>
      )
    case 'flowers':
      return (
        <group position={[0, 0.3, 0]}>
          {Array.from({ length: 9 }, (_, i) => {
            const a = (i / 9) * Math.PI * 2
            const cols = ['#ff5fa2', '#ffd23f', '#ffffff', '#a0e7ff']
            return <mesh key={i} position={[Math.sin(a) * 0.31, 0.02, Math.cos(a) * 0.3]}><sphereGeometry args={[0.065, 8, 8]} /><Mat color={color === 'mixed' ? cols[i % 4] : color} /></mesh>
          })}
        </group>
      )
    case 'party':
      return (
        <group position={[0.08, 0.5, 0]} rotation={[0, 0, -0.2]}>
          <mesh><coneGeometry args={[0.16, 0.42, 16]} /><Mat color={color} /></mesh>
          <mesh position={[0, 0.23, 0]}><sphereGeometry args={[0.05, 8, 8]} /><Mat color={GOLD} /></mesh>
        </group>
      )
    default:
      return null
  }
}

// ───────────────────────── glasses (head space; eyes at y≈0.02, face at z 0.265) ─────────────────────────

export function Glasses({ gear }: { gear: Gear }) {
  const { shape, color } = gear
  const z = 0.29
  const bridge = <mesh position={[0, 0.03, z]}><boxGeometry args={[0.08, 0.02, 0.02]} /><Mat color={color} /></mesh>
  const arms = [-1, 1].map((s) => <mesh key={s} position={[s * 0.285, 0.03, 0.12]}><boxGeometry args={[0.02, 0.02, 0.32]} /><Mat color={color} /></mesh>)
  switch (shape) {
    case 'round':
      return <group>{[-0.12, 0.12].map((x) => <mesh key={x} position={[x, 0.02, z]}><torusGeometry args={[0.075, 0.014, 8, 24]} /><Mat color={color} /></mesh>)}{bridge}{arms}</group>
    case 'sun':
      return (
        <group>
          {[-0.12, 0.12].map((x) => (
            <RoundedBox key={x} args={[0.17, 0.11, 0.02]} radius={0.02} position={[x, 0.02, z]}>
              <meshStandardMaterial color={color} metalness={0.6} roughness={0.1} />
            </RoundedBox>
          ))}
          {bridge}{arms}
        </group>
      )
    case 'star':
    case 'heart':
      return (
        <group>
          {[-0.12, 0.12].map((x) => (
            <mesh key={x} position={[x, 0.02, z]} rotation={[Math.PI / 2, shape === 'star' ? Math.PI / 2 : 0, 0]}>
              <cylinderGeometry args={[0.09, 0.09, 0.02, shape === 'star' ? 5 : 3]} />
              <Mat color={color} />
            </mesh>
          ))}
          {bridge}{arms}
        </group>
      )
    case 'visor':
      return (
        <group>
          <RoundedBox args={[0.56, 0.1, 0.03]} radius={0.015} position={[0, 0.03, z]}>
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.9} transparent opacity={0.85} />
          </RoundedBox>
          {arms}
        </group>
      )
    case 'monocle':
      return (
        <group>
          <mesh position={[0.12, 0.02, z]}><torusGeometry args={[0.08, 0.014, 8, 24]} /><Mat color={color} metal /></mesh>
          <mesh position={[0.17, -0.12, z - 0.01]} rotation={[0, 0, 0.3]}><boxGeometry args={[0.01, 0.22, 0.01]} /><Mat color={color} metal /></mesh>
        </group>
      )
    case 'threed':
      return (
        <group>
          <RoundedBox args={[0.5, 0.13, 0.02]} radius={0.01} position={[0, 0.03, z]}><Mat color="#ffffff" /></RoundedBox>
          <mesh position={[-0.12, 0.03, z + 0.012]}><boxGeometry args={[0.15, 0.08, 0.005]} /><meshStandardMaterial color="#ff3b4e" transparent opacity={0.85} /></mesh>
          <mesh position={[0.12, 0.03, z + 0.012]}><boxGeometry args={[0.15, 0.08, 0.005]} /><meshStandardMaterial color="#2e86ff" transparent opacity={0.85} /></mesh>
          {arms}
        </group>
      )
    default:
      return null
  }
}

// ───────────────────────── neck / chest (body space; neck at y≈1.62, chest front z≈0.2) ─────────────────────────

export function NeckGear({ gear }: { gear: Gear }) {
  const { shape, color } = gear
  switch (shape) {
    case 'scarf':
      return (
        <group position={[0, 1.62, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1.25, 0.8, 1]}><torusGeometry args={[0.24, 0.07, 10, 24]} /><Mat color={color} rough={0.95} /></mesh>
          <RoundedBox args={[0.13, 0.36, 0.06]} radius={0.03} position={[0.16, -0.2, 0.2]} rotation={[0, 0, 0.12]}><Mat color={color} rough={0.95} /></RoundedBox>
        </group>
      )
    case 'bell':
      return (
        <group position={[0, 1.6, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1.25, 0.8, 1]}><torusGeometry args={[0.23, 0.025, 8, 24]} /><Mat color="#ff3b4e" /></mesh>
          <mesh position={[0, -0.07, 0.23]}><sphereGeometry args={[0.07, 14, 12]} /><Mat color={color} metal /></mesh>
        </group>
      )
    case 'necklace':
      return (
        <group position={[0, 1.56, 0]}>
          <mesh rotation={[Math.PI / 2 - 0.25, 0, 0]} scale={[1.2, 0.85, 1]}><torusGeometry args={[0.24, 0.012, 6, 32]} /><Mat color={GOLD} metal /></mesh>
          <mesh position={[0, -0.12, 0.22]}><octahedronGeometry args={[0.06]} /><Mat color={color} glow /></mesh>
        </group>
      )
    case 'bowtie':
      return (
        <group position={[0, 1.55, 0.2]}>
          {[-1, 1].map((s) => <mesh key={s} position={[s * 0.07, 0, 0]} rotation={[0, 0, s * -Math.PI / 2]}><coneGeometry args={[0.07, 0.13, 4]} /><Mat color={color} /></mesh>)}
          <mesh><boxGeometry args={[0.05, 0.05, 0.04]} /><Mat color={color} /></mesh>
        </group>
      )
    case 'tie':
      return (
        <group position={[0, 1.38, 0.2]}>
          <mesh position={[0, 0.17, 0]}><boxGeometry args={[0.07, 0.06, 0.03]} /><Mat color={color} /></mesh>
          <mesh rotation={[0, 0, Math.PI / 4]}><boxGeometry args={[0.1, 0.1, 0.02]} /><Mat color={color} /></mesh>
          <mesh position={[0, 0.06, 0]}><boxGeometry args={[0.08, 0.2, 0.02]} /><Mat color={color} /></mesh>
        </group>
      )
    case 'medal':
      return (
        <group position={[0, 1.42, 0.2]}>
          <mesh position={[0, 0.12, 0]}><boxGeometry args={[0.09, 0.16, 0.01]} /><Mat color="#2e86ff" /></mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.07, 0.07, 0.02, 20]} /><Mat color={color} metal /></mesh>
        </group>
      )
    default:
      return null
  }
}

// ───────────────────────── back (body space; back surface at z≈-0.19) ─────────────────────────

function Wing({ side, color, dragon }: { side: number; color: string; dragon?: boolean }) {
  return (
    <group rotation={[0, side * 0.35, side * -0.2]}>
      {(dragon ? [0, 1, 2] : [0, 1, 2, 3]).map((i) => (
        <RoundedBox
          key={i}
          args={dragon ? [0.75 - i * 0.12, 0.08, 0.02] : [0.7 - i * 0.12, 0.13, 0.04]}
          radius={0.01}
          position={[side * (0.38 - i * 0.04), 0.2 - i * 0.15, 0]}
          rotation={[0, 0, side * (0.35 + i * 0.12)]}
        >
          <Mat color={color} rough={0.8} />
        </RoundedBox>
      ))}
      {dragon && (
        <mesh position={[side * 0.3, -0.05, -0.005]} rotation={[0, 0, side * 0.4]}>
          <circleGeometry args={[0.38, 3]} />
          <meshStandardMaterial color={color} transparent opacity={0.75} side={DoubleSide} />
        </mesh>
      )}
    </group>
  )
}

export function BackGear({ gear }: { gear: Gear }) {
  const { shape, color } = gear
  const wings = useRef<Group>(null)
  const flame = useRef<Group>(null)
  const tail = useRef<Group>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (wings.current) {
      const [l, r] = wings.current.children
      if (l && r) {
        l.rotation.y = 0.35 + Math.sin(t * 3) * 0.2
        r.rotation.y = -0.35 - Math.sin(t * 3) * 0.2
      }
    }
    if (flame.current) flame.current.scale.y = 0.8 + Math.sin(t * 30) * 0.2
    if (tail.current) tail.current.rotation.y = Math.sin(t * 2.5) * 0.4
  })
  switch (shape) {
    case 'wings':
    case 'dragon':
      return (
        <group ref={wings} position={[0, 1.38, -0.22]}>
          <Wing side={-1} color={color} dragon={shape === 'dragon'} />
          <Wing side={1} color={color} dragon={shape === 'dragon'} />
        </group>
      )
    case 'bag':
      return (
        <group position={[0, 1.25, -0.3]}>
          <RoundedBox args={[0.5, 0.55, 0.22]} radius={0.06}><Mat color={color} /></RoundedBox>
          <RoundedBox args={[0.36, 0.2, 0.06]} radius={0.03} position={[0, -0.1, -0.13]}><Mat color={color} /></RoundedBox>
        </group>
      )
    case 'jetpack':
      return (
        <group position={[0, 1.25, -0.3]}>
          {[-0.13, 0.13].map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh><cylinderGeometry args={[0.11, 0.11, 0.5, 14]} /><Mat color={color} metal /></mesh>
              <mesh position={[0, 0.28, 0]}><sphereGeometry args={[0.11, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /><Mat color="#ff3b4e" /></mesh>
            </group>
          ))}
          <group ref={flame} position={[0, -0.36, 0]}>
            {[-0.13, 0.13].map((x) => (
              <mesh key={x} position={[x, 0, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.08, 0.24, 10]} /><meshBasicMaterial color="#ff9f1c" transparent opacity={0.85} /></mesh>
            ))}
          </group>
        </group>
      )
    case 'sword':
      return (
        <group position={[0, 1.3, -0.24]} rotation={[0, 0, 0.7]}>
          <mesh><boxGeometry args={[0.12, 0.9, 0.06]} /><Mat color={color} /></mesh>
          <mesh position={[0, 0.5, 0]}><boxGeometry args={[0.28, 0.05, 0.08]} /><Mat color={GOLD} metal /></mesh>
          <mesh position={[0, 0.64, 0]}><cylinderGeometry args={[0.035, 0.035, 0.22, 8]} /><Mat color="#5a3a22" /></mesh>
        </group>
      )
    case 'tail':
      return (
        <group ref={tail} position={[0, 0.9, -0.2]}>
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} position={[0, -0.04 + i * 0.07, -0.12 - i * 0.12]}><sphereGeometry args={[0.09 - i * 0.012, 10, 8]} /><Mat color={color} /></mesh>
          ))}
        </group>
      )
    default:
      return null
  }
}

/** 펫: a small companion floating beside the character. */
export function Pet({ gear }: { gear: Gear }) {
  const g = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (!g.current) return
    const t = clock.elapsedTime
    g.current.position.y = 0.55 + Math.abs(Math.sin(t * 3)) * 0.18
    g.current.rotation.y = Math.sin(t * 0.8) * 0.4
  })
  const c = gear.color
  const eye = (x: number, y: number, z: number) => <mesh position={[x, y, z]}><sphereGeometry args={[0.035, 8, 8]} /><meshStandardMaterial color="#12131c" /></mesh>
  return (
    <group ref={g} position={[0.85, 0.55, -0.35]}>
      {gear.shape === 'slime' && (
        <mesh scale={[1, 0.75, 1]}><sphereGeometry args={[0.22, 16, 12]} /><Mat color={c} rough={0.2} /></mesh>
      )}
      {(gear.shape === 'cat' || gear.shape === 'dog') && (
        <>
          <mesh><boxGeometry args={[0.34, 0.26, 0.42]} /><Mat color={c} /></mesh>
          <mesh position={[0, 0.2, 0.18]}><boxGeometry args={[0.28, 0.24, 0.24]} /><Mat color={c} /></mesh>
          {gear.shape === 'cat'
            ? [-0.08, 0.08].map((x) => <mesh key={x} position={[x, 0.36, 0.18]} rotation={[0, 0, x < 0 ? 0.3 : -0.3]}><coneGeometry args={[0.05, 0.1, 4]} /><Mat color={c} /></mesh>)
            : [-0.15, 0.15].map((x) => <mesh key={x} position={[x, 0.22, 0.18]}><boxGeometry args={[0.05, 0.16, 0.1]} /><Mat color="#5a3a22" /></mesh>)}
          <mesh position={[0, 0.08, -0.26]} rotation={[0.8, 0, 0]}><boxGeometry args={[0.05, 0.05, 0.22]} /><Mat color={c} /></mesh>
          {eye(-0.06, 0.24, 0.31)}{eye(0.06, 0.24, 0.31)}
        </>
      )}
      {gear.shape === 'octo' && (
        <>
          <mesh position={[0, 0.12, 0]}><sphereGeometry args={[0.2, 14, 12]} /><Mat color={c} /></mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => <mesh key={i} position={[Math.cos(i) * 0.13, -0.08, Math.sin(i) * 0.13]}><cylinderGeometry args={[0.03, 0.015, 0.2, 6]} /><Mat color={c} /></mesh>)}
          {eye(-0.07, 0.15, 0.18)}{eye(0.07, 0.15, 0.18)}
        </>
      )}
      {gear.shape === 'dragon' && (
        <>
          <mesh><capsuleGeometry args={[0.12, 0.2, 6, 10]} /><Mat color={c} /></mesh>
          <mesh position={[0, 0.2, 0.12]}><boxGeometry args={[0.2, 0.16, 0.22]} /><Mat color={c} /></mesh>
          {[-1, 1].map((s) => <mesh key={s} position={[s * 0.2, 0.08, -0.04]} rotation={[0, 0, s * 0.6]}><boxGeometry args={[0.24, 0.02, 0.18]} /><Mat color="#c9a6ff" /></mesh>)}
          {eye(-0.05, 0.24, 0.23)}{eye(0.05, 0.24, 0.23)}
        </>
      )}
    </group>
  )
}
