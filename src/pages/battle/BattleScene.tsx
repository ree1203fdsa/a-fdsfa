import { mutatorScale } from '@shared/mutators'
import { useAuth } from '@/stores/auth'
import { Html, Sparkles } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three'
import { WEAPON_INFO } from '@shared/constants'
import { EMOTES, ITEM_KINDS, type BattleEvent, type BattleInit, type BattlePlayerInfo, type ItemKind } from '@shared/battle'
import { mapForInit } from '@shared/maps'
import { sfx } from '@/lib/sound'
import { battleEvents, interpolatedPlayers, interpolatedProjectiles, useBattle } from '@/stores/battle'
import { Character, lookFromAvatar, type Pose } from '@/three/Character'
import { MapView } from '@/three/battle/MapView'
import { PaintFloor } from './PaintFloor'
import { buildWeapon } from '@/three/weaponMesh'
import type { CameraState } from './useBattleInput'

/** 색약 모드 uses orange/blue (Okabe-Ito) instead of red/blue. */
export const teamColors = (cb: boolean) => (cb ? { RED: '#e69f00', BLUE: '#0072b2' } : { RED: '#ff3048', BLUE: '#1e90ff' })
const TEAM_COLOR = new Proxy({} as Record<'RED' | 'BLUE', string>, { get: (_t, k: string) => teamColors(Boolean(useAuth.getState().user?.settings.colorblind))[k as 'RED' | 'BLUE'] })

function Fighter({ info, isMe, size = 1 }: { info: BattlePlayerInfo; isMe: boolean; size?: number }) {
  const group = useRef<Group>(null)
  const hpBar = useRef<HTMLDivElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const pose = useRef<Pose>({ act: 'idle', at: 0, speed: 0, ranged: WEAPON_INFO[info.weapon.type].style !== 'melee' })
  const last = useRef(new Vector3())
  const weapon = useMemo(() => buildWeapon(info.weapon.strokes, info.weapon.paperId, info.weapon.type, info.weapon.params), [info])
  useEffect(() => () => weapon?.dispose(), [weapon])
  const look = useMemo(() => lookFromAvatar(info.avatar, info.look, TEAM_COLOR[info.team]), [info])

  // emote bubble above the head
  useEffect(() => {
    let hide: ReturnType<typeof setTimeout> | undefined
    const off = battleEvents.on((events: BattleEvent[]) => {
      for (const e of events) {
        if (e.e !== 'emote' || e.who !== info.id || !bubble.current) continue
        bubble.current.textContent = EMOTES[e.i] ?? ''
        bubble.current.style.opacity = '1'
        bubble.current.style.transform = 'translateY(0) scale(1)'
        clearTimeout(hide)
        hide = setTimeout(() => {
          if (!bubble.current) return
          bubble.current.style.opacity = '0'
          bubble.current.style.transform = 'translateY(8px) scale(.6)'
        }, 2600)
      }
    })
    return () => { off(); clearTimeout(hide) }
  }, [info.id])

  useFrame((_, dt) => {
    const p = interpolatedPlayers().get(info.id)
    if (!p || !group.current) return
    group.current.position.set(p.x, p.y, p.z)
    group.current.rotation.y = p.yaw + Math.PI
    const speed = last.current.distanceTo(group.current.position) / Math.max(dt, 0.001)
    last.current.copy(group.current.position)
    pose.current.act = p.act
    pose.current.at = p.at
    pose.current.speed = speed
    if (hpBar.current) {
      hpBar.current.style.width = `${p.hp}%`
      hpBar.current.parentElement!.parentElement!.style.opacity = p.alive ? '1' : '0'
    }
  })

  const ranged = pose.current.ranged
  return (
    <group ref={group}>
      <group scale={(info.boss ? 2.3 : 1) * size}>
      <Character look={look} poseRef={pose} rightHand={weapon && <primitive object={weapon.group} rotation={ranged ? [Math.PI, 0, 0] : [Math.PI / 2 + 0.55, 0, -0.5]} />} />
      </group>
      {(info.weapon.evolved ?? 0) > 0 && <Sparkles count={20 + (info.weapon.evolved ?? 0) * 15} scale={[1.6, 2, 1.6]} position={[0, 1.2, 0]} size={4} speed={1.2} color={['#ff5fa2', '#ffd23f', '#3ddc84'][(info.weapon.evolved ?? 1) - 1] ?? '#ffd23f'} />}
      {(info.weapon.level ?? 1) >= 3 && (
        <Sparkles count={8 + (info.weapon.level ?? 1) * 4} scale={[1.2, 1.4, 1.2]} position={[0.45, 1.2, 0.3]} size={(info.weapon.level ?? 1) * 1.5} speed={0.6} color={(info.weapon.level ?? 1) >= 5 ? '#ffd23f' : '#9fe0ff'} />
      )}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.5, 0.62, 24]} />
        <meshBasicMaterial color={TEAM_COLOR[info.team]} transparent opacity={isMe ? 1 : 0.7} />
      </mesh>
      <Html position={[0, info.boss ? 5.6 : 2.75, 0]} center distanceFactor={info.boss ? 6 : 9} zIndexRange={[10, 0]}>
        <div className="pointer-events-none w-24 select-none text-center">
          <div
            ref={bubble}
            className="mx-auto mb-1 w-fit rounded-2xl border-2 border-[#12131c] bg-white px-2 py-0.5 font-display text-2xl leading-tight text-[#12131c] shadow-[0_3px_0_#12131c] transition-all duration-200"
            style={{ opacity: 0, transform: 'translateY(8px) scale(.6)' }}
          />
          <p className="truncate text-xs font-bold text-white" style={{ textShadow: '0 1px 2px #000' }}>{info.staff && '🛡️'}{isMe ? '나' : info.name}</p>
          <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-black/60">
            <div ref={hpBar} className="h-full rounded-full transition-[width]" style={{ width: '100%', background: TEAM_COLOR[info.team] }} />
          </div>
        </div>
      </Html>
    </group>
  )
}

const PROJ_COLORS = { bullet: '#ffe066', arrow: '#c99a5b', orb: '#b98cff', bomb: '#ff5fa2' } as const

function Projectiles() {
  const pool = useRef<Mesh[]>([])
  const root = useRef<Group>(null)
  const geo = useMemo(() => new SphereGeometry(1, 10, 10), [])
  useFrame(() => {
    const list = interpolatedProjectiles()
    while (pool.current.length < list.length && root.current) {
      const m = new Mesh(geo, new MeshBasicMaterial())
      root.current.add(m)
      pool.current.push(m)
    }
    pool.current.forEach((m, i) => {
      const p = list[i]
      m.visible = Boolean(p)
      if (!p) return
      m.position.set(p.x, p.y, p.z)
      m.scale.setScalar(p.kind === 'bomb' ? 0.3 : p.kind === 'orb' ? 0.22 : 0.11)
      ;(m.material as MeshBasicMaterial).color.set(PROJ_COLORS[p.kind])
    })
  })
  return <group ref={root} />
}

/** 아이템 상자: spinning, bobbing boxes with the power-up's emoji above them. */
function Items() {
  // re-render only when the set of boxes changes, not on every snapshot
  const key = useBattle((s) => (s.latest?.items ?? []).map((i) => `${i.id}:${i.kind}:${i.x}:${i.z}`).join('|'))
  const items = useMemo(() => (key ? key.split('|').map((t) => { const [id, kind, x, z] = t.split(':'); return { id: Number(id), kind: kind as ItemKind, x: Number(x), z: Number(z) } }) : []), [key])
  return <>{items.map((it) => <ItemBox key={it.id} kind={it.kind} x={it.x} z={it.z} />)}</>
}
function ItemBox({ kind, x, z }: { kind: ItemKind; x: number; z: number }) {
  const ref = useRef<Group>(null)
  const k = ITEM_KINDS[kind]
  useFrame(({ clock }) => {
    if (!ref.current) return
    ref.current.rotation.y = clock.elapsedTime * 1.6
    ref.current.position.y = 0.75 + Math.sin(clock.elapsedTime * 3) * 0.15
  })
  return (
    <group position={[x, 0, z]}>
      <group ref={ref}>
        <mesh>
          <boxGeometry args={[0.7, 0.7, 0.7]} />
          <meshStandardMaterial color={k.color} emissive={k.color} emissiveIntensity={0.6} roughness={0.3} />
        </mesh>
      </group>
      <mesh rotation-x={-Math.PI / 2} position-y={0.03}>
        <ringGeometry args={[0.55, 0.85, 24]} />
        <meshBasicMaterial color={k.color} transparent opacity={0.55} />
      </mesh>
      <Html position={[0, 1.65, 0]} center distanceFactor={12} style={{ pointerEvents: 'none', fontSize: 28, filter: 'drop-shadow(0 2px 2px #000)' }}>{k.emoji}</Html>
    </group>
  )
}

interface Fx { id: number; kind: 'hit' | 'ring' | 'text'; x: number; y: number; z: number; r: number; color: string; text?: string; born: number }

function Effects({ me, init }: { me: string; init: BattleInit }) {
  const shooterType = (id: string) => init.players.find((p) => p.id === id)?.weapon.type
  const shooterStyle = (id: string) => { const t = shooterType(id); return t ? WEAPON_INFO[t].style : 'melee' }
  const fx = useRef<Fx[]>([])
  const root = useRef<Group>(null)
  const seq = useRef(0)
  const { clock } = useThree()

  useEffect(() => battleEvents.on((events: BattleEvent[]) => {
    const now = clock.elapsedTime
    for (const e of events) {
      if (e.e === 'hit') {
        fx.current.push({ id: ++seq.current, kind: 'hit', x: e.x, y: e.y, z: e.z, r: 0.4, color: e.blocked ? '#9fd2ff' : e.crit ? '#ffd23f' : '#ffffff', born: now })
        if (e.to === me || e.from === me) {
          if (e.blocked) sfx.block()
          else if (e.crit && e.from === me) sfx.crit()
          else if (e.to === me) sfx.hurt()
          else sfx.hit()
        }
      } else if (e.e === 'special') {
        fx.current.push({ id: ++seq.current, kind: 'ring', x: e.x, y: 0.1, z: e.z, r: e.r, color: '#b98cff', born: now })
        sfx.special()
      } else if (e.e === 'swing' && e.who === me) (e.strong ? sfx.strongSwing : sfx.swing)()
      else if (e.e === 'shot') {
        const style = shooterStyle(e.who)
        if (e.who === me) (style === 'magic' ? sfx.magic : shooterType(e.who) === 'bow' ? sfx.arrow : sfx.shoot)()
      } else if (e.e === 'kill' && (e.from === me || e.to === me)) (e.from === me ? sfx.kill : sfx.knocked)()
      else if (e.e === 'emote') sfx.pop()
    }
    fx.current = fx.current.slice(-40)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [clock, me])

  useFrame(() => {
    const g = root.current
    if (!g) return
    const now = clock.elapsedTime
    fx.current = fx.current.filter((f) => now - f.born < 0.6)
    while (g.children.length < fx.current.length) {
      const m = new Mesh(new SphereGeometry(1, 12, 8), new MeshBasicMaterial({ transparent: true }))
      g.add(m)
    }
    g.children.forEach((child, i) => {
      const m = child as Mesh
      const f = fx.current[i]
      m.visible = Boolean(f)
      if (!f) return
      const k = (now - f.born) / 0.6
      m.position.set(f.x, f.y, f.z)
      const s = f.kind === 'ring' ? f.r * (0.3 + k * 0.7) : f.r * (0.5 + k)
      m.scale.set(s, f.kind === 'ring' ? 0.05 : s, s)
      const mat = m.material as MeshBasicMaterial
      mat.color.set(f.color)
      mat.opacity = 1 - k
    })
  })
  return <group ref={root} />
}

function CameraRig({ cam, me }: { cam: React.RefObject<CameraState>; me: string }) {
  const { camera } = useThree()
  const target = useRef(new Vector3())
  useFrame(() => {
    const players = interpolatedPlayers()
    let p = players.get(me)
    // Spectate a living teammate (or anyone) after dying.
    if (p && !p.alive) p = [...players.values()].find((o) => o.alive && o.id !== me) ?? p
    if (!p || !cam.current) return
    const { yaw, pitch } = cam.current
    target.current.lerp(new Vector3(p.x, p.y + 1.6, p.z), 0.35)
    const dist = 5.2
    const desired = new Vector3(
      target.current.x + Math.sin(yaw) * dist * Math.cos(pitch),
      target.current.y + Math.sin(pitch) * dist + 0.6,
      target.current.z + Math.cos(yaw) * dist * Math.cos(pitch),
    )
    camera.position.lerp(desired, 0.5)
    camera.lookAt(target.current.x - Math.sin(yaw) * 2, target.current.y, target.current.z - Math.cos(yaw) * 2)
  })
  return null
}

export function BattleScene({ init, cam, quality }: { init: BattleInit; cam: React.RefObject<CameraState>; quality: 'low' | 'medium' | 'high' }) {
  const map = mapForInit(init)
  return (
    <>
      <MapView map={map} quality={quality} />
      {init.rule === 'paint' && <PaintFloor half={map.half} />}
      {init.players.map((p) => <Fighter key={p.id} info={p} isMe={p.id === init.you} size={p.boss ? 1 : mutatorScale(init.mutator)} />)}
      <Projectiles />
      <Items />
      <Effects me={init.you} init={init} />
      <CameraRig cam={cam} me={init.you} />
    </>
  )
}
