import { Sparkles, Stars } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BackSide, CanvasTexture, Color, RepeatWrapping, SRGBColorSpace, type Group, type Mesh } from 'three'
import type { MapDef, Obstacle } from '@shared/maps'

function checker(a: string, b: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = a
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = b
  g.fillRect(0, 0, 64, 64)
  g.fillRect(64, 64, 64, 64)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

function SkyDome({ top, bottom }: { top: string; bottom: string }) {
  const uniforms = useMemo(() => ({ top: { value: new Color(top) }, bottom: { value: new Color(bottom) } }), [top, bottom])
  return (
    <mesh scale={90}>
      <sphereGeometry args={[1, 24, 12]} />
      <shaderMaterial
        side={BackSide}
        depthWrite={false}
        uniforms={uniforms}
        vertexShader="varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }"
        fragmentShader="uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.05, 0.6, vP.y)), 1.0); }"
      />
    </mesh>
  )
}

function ObstacleMesh({ o, wall }: { o: Obstacle; wall: string }) {
  const mat = (color: string, extra: Record<string, unknown> = {}) => <meshStandardMaterial color={color} roughness={0.8} {...extra} />
  if (o.kind === 'box') {
    const color = {
      stone: '#7a82b8', log: '#8b5a2b', house: '#e8c99a', iceblock: '#bfe8ff', panel: '#3a3f7a', crate: '#5a5f99',
      obsidian: '#1c1418', castlewall: '#8a8498', throne: '#b8202e', booth: '#ff7aa8', choco: '#5a3220',
    }[o.style] ?? wall
    return (
      <group position={[o.x, 0, o.z]}>
        <mesh position={[0, o.h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[o.w, o.h, o.d]} />
          {mat(color, o.style === 'iceblock' ? { transparent: true, opacity: 0.85, roughness: 0.1, metalness: 0.1 } : o.style === 'panel' ? { emissive: '#4a5aff', emissiveIntensity: 0.25 } : {})}
        </mesh>
        {o.style === 'throne' && (
          <>
            <mesh position={[0, o.h + 0.5, -o.d / 2 + 0.2]} castShadow><boxGeometry args={[o.w, 1, 0.4]} />{mat('#b8202e')}</mesh>
            <mesh position={[0, o.h + 1.1, -o.d / 2 + 0.2]}><boxGeometry args={[o.w * 0.6, 0.25, 0.42]} />{mat('#ffc21a', { metalness: 0.8, roughness: 0.25 })}</mesh>
          </>
        )}
        {o.style === 'castlewall' && [-1, 0, 1].map((k) => (
          <mesh key={k} position={[o.w > o.d ? k * o.w / 3 : 0, o.h + 0.25, o.w > o.d ? 0 : k * o.d / 3]} castShadow>
            <boxGeometry args={[o.w > o.d ? o.w / 5 : o.w, 0.5, o.w > o.d ? o.d : o.d / 5]} />{mat(color)}
          </mesh>
        ))}
        {o.style === 'booth' && (
          <mesh position={[0, o.h + 0.35, 0]} castShadow><coneGeometry args={[Math.max(o.w, o.d) * 0.75, 0.9, 4]} />{mat('#ffffff')}</mesh>
        )}
        {o.style === 'obsidian' && (
          <mesh position={[0, o.h / 2, o.d / 2 + 0.01]}><planeGeometry args={[o.w * 0.7, 0.08]} /><meshBasicMaterial color="#ff6a1a" /></mesh>
        )}
        {o.style === 'house' && (
          <mesh position={[0, o.h + 0.15, 0]} castShadow>
            <boxGeometry args={[o.w + 0.3, 0.3, o.d + 0.3]} />
            {mat('#c48f4d')}
          </mesh>
        )}
        {o.style === 'panel' && (
          <mesh position={[0, o.h + 0.03, 0]}>
            <boxGeometry args={[o.w * 0.8, 0.05, o.d * 0.9]} />
            <meshBasicMaterial color="#7af0ff" />
          </mesh>
        )}
      </group>
    )
  }
  switch (o.style) {
    case 'tree':
    case 'bigtree':
      return (
        <group position={[o.x, 0, o.z]}>
          <mesh position={[0, o.h * 0.25, 0]} castShadow>
            <cylinderGeometry args={[o.r * 0.45, o.r * 0.55, o.h * 0.5, 8]} />
            {mat('#7a4a25')}
          </mesh>
          <mesh position={[0, o.h * 0.65, 0]} castShadow>
            <coneGeometry args={[o.r * 2.2, o.h * 0.7, 8]} />
            {mat('#2f8a3f')}
          </mesh>
          <mesh position={[0, o.h * 0.92, 0]} castShadow>
            <coneGeometry args={[o.r * 1.5, o.h * 0.45, 8]} />
            {mat('#3aa64c')}
          </mesh>
        </group>
      )
    case 'rock':
      return (
        <mesh position={[o.x, o.h * 0.4, o.z]} scale={[1, o.h / o.r / 1.6, 1]} castShadow receiveShadow>
          <dodecahedronGeometry args={[o.r, 0]} />
          {mat('#8a8f9e')}
        </mesh>
      )
    case 'cactus':
      return (
        <group position={[o.x, 0, o.z]}>
          <mesh position={[0, o.h / 2, 0]} castShadow>
            <capsuleGeometry args={[o.r, o.h - o.r * 2, 4, 8]} />
            {mat('#3d9a4a')}
          </mesh>
          <mesh position={[o.r * 1.2, o.h * 0.6, 0]} rotation={[0, 0, -0.4]} castShadow>
            <capsuleGeometry args={[o.r * 0.6, o.h * 0.3, 4, 8]} />
            {mat('#3d9a4a')}
          </mesh>
        </group>
      )
    case 'lavarock':
      return (
        <group position={[o.x, 0, o.z]}>
          <mesh position={[0, o.h * 0.45, 0]} scale={[1, o.h / o.r / 1.5, 1]} castShadow receiveShadow>
            <dodecahedronGeometry args={[o.r, 0]} />
            {mat('#3a2a2a', { emissive: '#ff4a10', emissiveIntensity: 0.15 })}
          </mesh>
        </group>
      )
    case 'castlepillar':
      return (
        <group position={[o.x, 0, o.z]}>
          <mesh position={[0, o.h / 2, 0]} castShadow><cylinderGeometry args={[o.r * 0.8, o.r, o.h, 12]} />{mat('#c8c0b0')}</mesh>
          <mesh position={[0, o.h, 0]} castShadow><boxGeometry args={[o.r * 2.2, 0.35, o.r * 2.2]} />{mat('#a89f90')}</mesh>
          <mesh position={[0, o.h * 0.6, o.r * 0.82]}><planeGeometry args={[o.r * 1.4, o.h * 0.45]} /><meshStandardMaterial color={o.x > 0 ? '#1e90ff' : '#ff3048'} side={2} /></mesh>
        </group>
      )
    case 'carousel':
      return <Carousel o={o} />
    case 'balloon':
      return (
        <group position={[o.x, 0, o.z]}>
          <mesh position={[0, o.h * 0.4, 0]}><cylinderGeometry args={[0.04, 0.04, o.h * 0.8, 6]} />{mat('#ffffff')}</mesh>
          {['#ff3b4e', '#ffd23f', '#2e86ff', '#3ddc84'].map((c, i) => (
            <mesh key={c} position={[Math.cos(i * 1.6) * 0.45, o.h * 0.85 + (i % 2) * 0.35, Math.sin(i * 1.6) * 0.45]} castShadow>
              <sphereGeometry args={[0.38, 14, 12]} />{mat(c, { roughness: 0.3 })}
            </mesh>
          ))}
        </group>
      )
    case 'candycane':
      return (
        <group position={[o.x, 0, o.z]}>
          {Array.from({ length: 8 }, (_, i) => (
            <mesh key={i} position={[0, (i + 0.5) * (o.h / 8), 0]} castShadow>
              <cylinderGeometry args={[o.r, o.r, o.h / 8, 14]} />{mat(i % 2 ? '#ffffff' : '#ff3b4e', { roughness: 0.3 })}
            </mesh>
          ))}
          <mesh position={[o.r * 1.2, o.h, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[o.r * 1.2, o.r, 10, 16, Math.PI]} />{mat('#ff3b4e', { roughness: 0.3 })}</mesh>
        </group>
      )
    case 'lollipop':
      return (
        <group position={[o.x, 0, o.z]}>
          <mesh position={[0, o.h * 0.4, 0]} castShadow><cylinderGeometry args={[0.12, 0.12, o.h * 0.8, 8]} />{mat('#ffffff')}</mesh>
          <mesh position={[0, o.h * 0.85, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[o.r * 1.1, o.r * 1.1, 0.35, 24]} />{mat('#ff5fa2', { roughness: 0.25 })}</mesh>
          <mesh position={[0, o.h * 0.85, 0.18]}><torusGeometry args={[o.r * 0.6, 0.12, 8, 20]} />{mat('#ffffff', { roughness: 0.25 })}</mesh>
        </group>
      )
    case 'gumdrop':
      return (
        <mesh position={[o.x, 0, o.z]} castShadow>
          <sphereGeometry args={[o.r, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={['#3ddc84', '#7b5cff', '#ffd23f'][Math.abs(Math.round(o.x + o.z)) % 3]} roughness={0.15} transparent opacity={0.92} />
        </mesh>
      )
    case 'crystal':
      return (
        <mesh position={[o.x, o.h / 2, o.z]} castShadow>
          <octahedronGeometry args={[o.r * 1.3, 0]} />
          <meshStandardMaterial color="#9fe0ff" emissive="#4fc3ff" emissiveIntensity={0.5} transparent opacity={0.85} roughness={0.1} />
        </mesh>
      )
    case 'reactor':
    case 'beacon':
      return (
        <group position={[o.x, 0, o.z]}>
          <mesh position={[0, o.h / 2, 0]} castShadow>
            <cylinderGeometry args={[o.r, o.r * 1.1, o.h, 16]} />
            {mat('#3a3f7a', { metalness: 0.6, roughness: 0.3 })}
          </mesh>
          <mesh position={[0, o.h + 0.2, 0]}>
            <sphereGeometry args={[o.r * 0.6, 16, 16]} />
            <meshBasicMaterial color={o.style === 'reactor' ? '#7af0ff' : '#ff5ad1'} />
          </mesh>
          <pointLight position={[0, o.h + 0.5, 0]} color={o.style === 'reactor' ? '#7af0ff' : '#ff5ad1'} intensity={6} distance={8} />
        </group>
      )
    default:
      return (
        <mesh position={[o.x, o.h / 2, o.z]} castShadow receiveShadow>
          <cylinderGeometry args={[o.r, o.r * 1.1, o.h, 12]} />
          {mat('#7a82b8')}
        </mesh>
      )
  }
}

function Carousel({ o }: { o: Obstacle }) {
  const spin = useRef<Group>(null)
  useFrame((_, dt) => {
    if (spin.current) spin.current.rotation.y += dt * 0.6
  })
  const r = o.kind === 'circle' ? o.r : 2
  return (
    <group position={[o.x, 0, o.z]}>
      <mesh position={[0, 0.2, 0]} castShadow><cylinderGeometry args={[r, r, 0.4, 24]} /><meshStandardMaterial color="#ffd23f" /></mesh>
      <mesh position={[0, o.h / 2, 0]}><cylinderGeometry args={[0.18, 0.18, o.h, 10]} /><meshStandardMaterial color="#ffffff" metalness={0.6} roughness={0.3} /></mesh>
      <mesh position={[0, o.h + 0.4, 0]} castShadow><coneGeometry args={[r * 1.1, 1, 12]} /><meshStandardMaterial color="#ff5fa2" /></mesh>
      <group ref={spin}>
        {Array.from({ length: 6 }, (_, i) => {
          const a = (i / 6) * Math.PI * 2
          return (
            <group key={i} position={[Math.cos(a) * r * 0.72, 0, Math.sin(a) * r * 0.72]}>
              <mesh position={[0, o.h * 0.55, 0]}><cylinderGeometry args={[0.04, 0.04, o.h * 0.9, 6]} /><meshStandardMaterial color="#ffd23f" metalness={0.7} /></mesh>
              <mesh position={[0, 1, 0]} castShadow><boxGeometry args={[0.35, 0.5, 0.8]} /><meshStandardMaterial color={['#ffffff', '#7b5cff', '#2e86ff'][i % 3]} /></mesh>
            </group>
          )
        })}
      </group>
    </group>
  )
}

function Lava({ x, z, r }: { x: number; z: number; r: number }) {
  const m = useRef<Mesh>(null)
  useFrame(({ clock }) => {
    const mat = m.current?.material as { emissiveIntensity?: number } | undefined
    if (mat) mat.emissiveIntensity = 0.9 + Math.sin(clock.elapsedTime * 2 + x) * 0.3
  })
  return (
    <group position={[x, 0.015, z]}>
      <mesh ref={m} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[r, 28]} />
        <meshStandardMaterial color="#ff5a10" emissive="#ff3a00" emissiveIntensity={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]}><ringGeometry args={[r, r + 0.35, 28]} /><meshStandardMaterial color="#2a1414" /></mesh>
      <pointLight position={[0, 1, 0]} color="#ff6a1a" intensity={6} distance={r * 4} />
    </group>
  )
}

function Pad({ x, z, r }: { x: number; z: number; r: number }) {
  const top = useRef<Mesh>(null)
  useFrame(({ clock }) => {
    if (top.current) top.current.position.y = 0.16 + Math.abs(Math.sin(clock.elapsedTime * 3 + x)) * 0.06
  })
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.06, 0]}><cylinderGeometry args={[r, r * 1.08, 0.12, 24]} /><meshStandardMaterial color="#12131c" /></mesh>
      <mesh ref={top}><cylinderGeometry args={[r * 0.85, r * 0.85, 0.08, 24]} /><meshStandardMaterial color="#3ddc84" emissive="#3ddc84" emissiveIntensity={0.5} /></mesh>
      <mesh position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[r * 0.3, r * 0.45, 3]} /><meshBasicMaterial color="#ffffff" /></mesh>
    </group>
  )
}

export function MapView({ map, quality }: { map: MapDef; quality: 'low' | 'medium' | 'high' }) {
  const tex = useMemo(() => {
    const t = checker(map.theme.ground, map.theme.ground2)
    t.repeat.set(map.half / 2, map.half / 2)
    return t
  }, [map])
  const H = map.half
  const wallH = 2.2
  return (
    <group>
      <SkyDome top={map.theme.sky[0]} bottom={map.theme.sky[1]} />
      {map.id === 'space' && <Stars radius={60} depth={20} count={2000} factor={3} fade />}
      <fog attach="fog" args={[map.theme.fog, H * 1.2, H * 4]} />
      <hemisphereLight args={[map.theme.light, map.theme.ground2, map.id === 'space' ? 0.6 : 1.1]} />
      <directionalLight position={[10, 18, 8]} intensity={map.id === 'space' ? 1.2 : 2} color={map.theme.light} castShadow={quality !== 'low'} shadow-mapSize={[1024, 1024]} shadow-camera-left={-H} shadow-camera-right={H} shadow-camera-top={H} shadow-camera-bottom={-H} />
      <pointLight position={[0, 4, H - 2]} color="#ff3048" intensity={10} distance={14} />
      <pointLight position={[0, 4, -H + 2]} color="#1e90ff" intensity={10} distance={14} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[H * 2, H * 2]} />
        <meshStandardMaterial map={tex} roughness={map.id === 'ice' ? 0.15 : 0.9} metalness={map.id === 'ice' ? 0.2 : 0} />
      </mesh>
      {map.iceZones.map((z, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[z.x, 0.01, z.z]}>
          <circleGeometry args={[z.r, 32]} />
          <meshStandardMaterial color="#a9dcff" transparent opacity={0.6} roughness={0.05} metalness={0.3} />
        </mesh>
      ))}
      {/* team bases */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, H - 4]}>
        <ringGeometry args={[2.6, 3, 40]} />
        <meshBasicMaterial color="#ff3048" transparent opacity={0.7} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, -H + 4]}>
        <ringGeometry args={[2.6, 3, 40]} />
        <meshBasicMaterial color="#1e90ff" transparent opacity={0.7} />
      </mesh>
      {/* boundary walls */}
      {[[0, -H, H * 2, 0.6], [0, H, H * 2, 0.6], [-H, 0, 0.6, H * 2], [H, 0, 0.6, H * 2]].map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, wallH / 2, z]} receiveShadow>
          <boxGeometry args={[w, wallH, d]} />
          <meshStandardMaterial color={map.theme.wall} roughness={0.9} transparent opacity={map.id === 'space' ? 0.5 : 1} emissive={map.id === 'space' ? '#3a2aff' : '#000'} emissiveIntensity={0.4} />
        </mesh>
      ))}
      {map.obstacles.map((o, i) => <ObstacleMesh key={i} o={o} wall={map.theme.wall} />)}
      {map.hazards?.map((h, i) => <Lava key={i} {...h} />)}
      {map.pads?.map((p, i) => <Pad key={i} {...p} />)}
      {quality !== 'low' && map.id === 'volcano' && <Sparkles count={70} scale={[H * 2, 6, H * 2]} position={[0, 2, 0]} size={4} speed={0.6} color="#ff8a3a" />}
      {quality !== 'low' && map.id === 'candy' && <Sparkles count={60} scale={[H * 2, 6, H * 2]} position={[0, 3, 0]} size={4} speed={0.3} color="#ffffff" />}
      {quality !== 'low' && map.id === 'forest' && <Sparkles count={40} scale={[H * 2, 4, H * 2]} position={[0, 2, 0]} size={3} speed={0.3} color="#fff7a0" />}
      {quality !== 'low' && map.id === 'ice' && <Sparkles count={80} scale={[H * 2, 8, H * 2]} position={[0, 4, 0]} size={2} speed={0.4} color="#ffffff" />}
    </group>
  )
}
