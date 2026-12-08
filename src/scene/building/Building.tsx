import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Snapshot } from '@shared/protocol'
import type { Quality } from '../bot/materials'
import type { Meeting } from '../motion/placement'
import { BusinessCardBoard } from '../room/BusinessCardBoard'
import { Desk, Plant } from '../room/Furniture'
import { woodTexture } from '../room/signs'
import { Bench, Chair, CoffeeTable, DomePendant, Kitchen, LinearPendant, MeetingTable, Reception, Rug, Shadows, Sofa, StudioSet, TeamTable, WallScreen } from './furniture'
import type { FurniturePiece, Layout, Rect, RoomKind, RoomPlan, Seat, Vec3 } from './layout'
import { screenLines } from './screens'
import { WallMount, Walls, centerOf } from './Walls'

export interface BuildingProps {
  layout: Layout
  snapshot: Snapshot
  meetings: Meeting[]
  night: boolean
  quality: Quality
  /** Walls and wall screens cut instead of easing. */
  reducedMotion: boolean
  /** First person: every wall stands whole (no dollhouse cut). */
  walking?: boolean
  /** Without it the doors take no taps (their hit boxes would swallow taps on bots seen through a doorway). */
  onDoorClick?: (roomId: string) => void
}

// Each wing's rug carries its team colour (the slot order of the approved plan).
const RUG: Record<string, [string, string]> = { N: ['#d9c08a', '#b39a64'], W: ['#9fc0b8', '#77988f'], E: ['#d8a896', '#b07f6d'], SW: ['#c8b6d8', '#9f8daf'], SE: ['#b8cfa0', '#8fa678'] }
const SCREEN_W = 2.2

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size })
  draw(c.getContext('2d')!, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}
/** Limestone tiles, 1.2 × 0.6 m in running bond; the texture covers 2.4 m. */
const stone = (base: string) =>
  canvasTexture(1024, (g, s) => {
    const [tw, th] = [s / 2, s / 4]
    const tint = [0.05, -0.04, 0.02, -0.06, 0.07, -0.02, 0.04, -0.05]
    for (let row = 0; row < 4; row++)
      for (let i = -1; i < 2; i++) {
        const x = i * tw + ((row % 2) * tw) / 2
        const k = tint[row * 2 + (((i % 2) + 2) % 2)]
        g.fillStyle = base
        g.fillRect(x, row * th, tw, th)
        g.fillStyle = k > 0 ? `rgba(255,250,240,${k})` : `rgba(110,90,70,${-k})`
        g.fillRect(x, row * th, tw, th)
        g.fillStyle = 'rgba(110,95,80,0.4)'
        g.fillRect(x, row * th, 3, th)
      }
    for (let row = 0; row < 4; row++) g.fillRect(0, row * th, s, 3)
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = `rgba(90,75,60,${rnd(0.03, 0.09)})`
      g.fillRect(rnd(0, s), rnd(0, s), 2, 2)
    }
  })
/** Speckled floors: carpet (fine, same hue), terrazzo (coloured chips), concrete. */
const speck = (base: string, chips: string[], n: number, r: [number, number]) =>
  canvasTexture(512, (g, s) => {
    g.fillStyle = base
    g.fillRect(0, 0, s, s)
    for (let i = 0; i < n; i++) {
      g.fillStyle = chips[i % chips.length]
      g.beginPath()
      g.arc(rnd(0, s), rnd(0, s), rnd(...r), 0, Math.PI * 2)
      g.fill()
    }
  })

// One texture per floor kind, cloned per room for its own repeat (clones share the image on the GPU). [texture, metres it covers, roughness]
let floors: Record<RoomKind, [THREE.Texture, number, number]> | undefined
const floorsOf = () =>
  (floors ??= {
    wing: [woodTexture('#b98552', [1, 1]), 6, 0.55],
    hall: [stone('#ddd5c8'), 2.4, 0.35],
    meeting: [speck('#66705f', ['#5b6555', '#727c6b', '#606a59', '#6b745f'], 9000, [0.6, 1.4]), 1.5, 1],
    entrance: [speck('#e2dacd', ['#b58f6a', '#8f9a8c', '#c9b6a0', '#6e665e', '#d8a896'], 700, [1.5, 5]), 2, 0.4],
    studio: [speck('#5a5550', ['#625d57', '#524d48', '#5e5853'], 4000, [1, 3]), 3, 0.7],
  })

function Floor({ room }: { room: RoomPlan }) {
  const { rect } = room
  const [w, d] = [rect.maxX - rect.minX, rect.maxZ - rect.minZ]
  const material = useMemo(() => {
    const [base, size, roughness] = floorsOf()[room.kind]
    const map = base.clone()
    map.repeat.set(w / size, d / size)
    return new THREE.MeshStandardMaterial({ map, roughness })
  }, [room.kind, w, d])
  useEffect(() => () => material.dispose(), [material])
  const [cx, , cz] = centerOf(rect)
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[cx, 0, cz]} material={material} receiveShadow>
        <planeGeometry args={[w, d]} />
      </mesh>
      <mesh position={[cx, -0.16, cz]}>
        <boxGeometry args={[w + 0.24, 0.3, d + 0.24]} />
        <meshStandardMaterial color="#5b3b22" roughness={0.7} />
      </mesh>
    </group>
  )
}

/** A piece's centre, and its size along its own x (w) and z (d) once turned to `facing`. */
function placed(rect: Rect, facing: number) {
  const [dx, dz] = [rect.maxX - rect.minX, rect.maxZ - rect.minZ]
  const side = Math.abs(Math.sin(facing)) > 0.5
  return { pos: centerOf(rect), w: side ? dz : dx, d: side ? dx : dz }
}
const dirOf = (facing: number): [number, number] => [Math.sin(facing), Math.cos(facing)]
const at = (s: Seat, ahead: number, y = s.pos[1]): Vec3 => [s.pos[0] + dirOf(s.facing)[0] * ahead, y, s.pos[2] + dirOf(s.facing)[1] * ahead]

function Piece({ f, tone, hi }: { f: FurniturePiece; tone: 0 | 1; hi: boolean }) {
  const { pos, w, d } = placed(f.rect, f.facing)
  const body = (() => {
    switch (f.kind) {
      case 'team-table': return <TeamTable w={w} d={d} hi={hi} />
      case 'meeting-table': return <MeetingTable w={w} d={d} hi={hi} />
      case 'sofa': return <Sofa w={w} tone={tone} hi={hi} />
      case 'coffee-table': return <CoffeeTable w={w} d={d} hi={hi} />
      case 'kitchen': return <Kitchen w={w} d={d} hi={hi} />
      case 'reception': return <Reception w={w} d={d} hi={hi} />
      case 'bench': return <Bench w={w} hi={hi} />
      case 'plant': return <Plant scale={w / 0.44} />
      case 'desk': return null // drawn with its chair from layout.desks
    }
  })()
  return body && <group position={pos} rotation-y={f.facing}>{body}</group>
}

function DoorHit({ room, onDoorClick }: { room: RoomPlan; onDoorClick: (roomId: string) => void }) {
  const glow = useRef<THREE.MeshStandardMaterial>(null)
  const width = room.walls.find((w) => w.door)?.door?.width ?? 1.2
  const hover = (on: boolean) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    document.body.style.cursor = on ? 'pointer' : ''
    if (glow.current) glow.current.emissiveIntensity = on ? 0.9 : 0
  }
  useEffect(() => () => void (document.body.style.cursor = ''), [])
  return (
    <group position={room.door.pos} rotation-y={room.door.facing}>
      <mesh position-y={1.05} visible={false} onPointerOver={hover(true)} onPointerOut={hover(false)} onClick={(e) => (e.stopPropagation(), onDoorClick(room.id))}>
        <boxGeometry args={[width, 2.1, 0.9]} />
      </mesh>
      {/* the doormat warms up under the pointer: this door can be clicked */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.012, 0.42]}>
        <planeGeometry args={[width - 0.1, 0.56]} />
        <meshStandardMaterial ref={glow} color="#3a2a1e" emissive="#ffb35c" emissiveIntensity={0} roughness={1} />
      </mesh>
    </group>
  )
}

/**
 * Merges the static furniture under it into one mesh per look once it has mounted, so ~1,000 small meshes cost a few
 * dozen draw calls. Rebuilt whenever `deps` change; nothing under it may change otherwise or take pointer events.
 */
function Batched({ deps, children }: { deps: unknown[]; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null)
  useLayoutEffect(() => {
    const root = ref.current!
    root.updateWorldMatrix(true, true)
    const inv = root.matrixWorld.clone().invert()
    const looks = new Map<string, { material: THREE.Material; shadow: boolean; meshes: THREE.Mesh[] }>()
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const m = o.material as THREE.MeshStandardMaterial
      const key = [m.type, m.map?.uuid, m.color?.getHexString(), m.roughness, m.metalness, m.emissive?.getHexString(), m.emissiveIntensity, m.side, m.transparent, m.opacity, o.castShadow].join('|')
      const look = looks.get(key) ?? { material: m, shadow: o.castShadow, meshes: [] }
      look.meshes.push(o)
      looks.set(key, look)
    })
    const added: THREE.Mesh[] = []
    const hidden: THREE.Mesh[] = []
    for (const { material, shadow, meshes } of looks.values()) {
      if (meshes.length < 2) continue
      const parts = meshes.map((o) => o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld)))
      const merged = mergeGeometries(parts)
      parts.forEach((g) => g.dispose())
      if (!merged) continue // mismatched attributes: leave those meshes as they are
      const mesh = Object.assign(new THREE.Mesh(merged, material), { castShadow: shadow, receiveShadow: true })
      root.add(mesh)
      added.push(mesh)
      for (const o of meshes) {
        o.visible = false
        hidden.push(o)
      }
    }
    return () => {
      for (const m of added) {
        root.remove(m)
        m.geometry.dispose()
      }
      for (const o of hidden) o.visible = true
    }
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return <group ref={ref}>{children}</group>
}

/** The generated building (spec §6): floors per space, walls with the dollhouse cutaway, furniture, screens, lights. */
export function Building({ layout, snapshot, meetings, night, quality, reducedMotion, walking, onDoorClick }: BuildingProps) {
  const hi = quality === 'high'
  const light = night && hi
  const sofas = layout.furniture.filter((f) => f.kind === 'sofa')
  const hall = layout.furniture.filter((f) => f.roomId === 'hall' || f.roomId === 'entrance')
  return (
    <Shadows.Provider value={hi}>
      <group>
        {layout.rooms.map((r) => (
          <Floor key={r.id} room={r} />
        ))}
        <Walls layout={layout} night={night} quality={quality} reducedMotion={reducedMotion} walking={walking} />

        <Batched deps={[layout, night, hi]}>
          {Object.entries(layout.desks).map(([id, s]) => (
            <group key={id} position={s.pos} rotation-y={s.facing}>
              <Desk lampOn={night} light={false} />
            </group>
          ))}
          {layout.furniture.map((f, i) => (
            <Piece key={i} f={f} tone={(sofas.indexOf(f) % 2) as 0 | 1} hi={hi} />
          ))}
          {layout.rooms.map((r) => {
            const { table, screen } = r
            const piece = layout.furniture.find((f) => f.roomId === r.id && (f.kind === 'team-table' || f.kind === 'meeting-table'))
            const p = piece && placed(piece.rect, piece.facing)
            const roomW = screen && (Math.abs(Math.sin(screen.facing)) > 0.5 ? r.rect.maxZ - r.rect.minZ : r.rect.maxX - r.rect.minX)
            const [ux, uz] = screen ? [Math.cos(screen.facing), -Math.sin(screen.facing)] : [0, 0]
            const rug = RUG[r.slot]
            return (
              <group key={r.id}>
                {table && [...table.chairs, ...table.guestChairs, table.memberChair].map((s, i, all) => (
                  <group key={i} position={s.pos} rotation-y={s.facing}>
                    <Chair member={i === all.length - 1} hi={hi} />
                  </group>
                ))}
                {p && piece && (
                  <group position={p.pos} rotation-y={piece.facing}>
                    {r.kind === 'wing' && rug && <Rug w={p.w + 1.1} d={p.d + 2.3} color={rug[0]} border={rug[1]} />}
                    <LinearPendant length={p.w - 0.5} on={night} light={light} hi={hi} />
                  </group>
                )}
                {screen && (r.kind === 'wing' || r.kind === 'meeting') &&
                  [-1, 1].map((k) => (
                    <group key={k} position={[screen.pos[0] + ux * k * (roomW! / 2 - 0.5) + dirOf(screen.facing)[0] * 0.32, 0, screen.pos[2] + uz * k * (roomW! / 2 - 0.5) + dirOf(screen.facing)[1] * 0.32]}>
                      <Plant scale={1.25} />
                    </group>
                  ))}
                {screen && r.kind === 'studio' && (
                  <group position={[screen.pos[0], 0, screen.pos[2]]} rotation-y={screen.facing}>
                    <StudioSet w={roomW!} />
                  </group>
                )}
              </group>
            )
          })}
          {hall.map((f, i) => {
            const { pos, w, d } = placed(f.rect, f.facing)
            if (f.kind === 'coffee-table')
              return (
                <group key={i} position={pos}>
                  <Rug w={w + 1.6} d={d + 2.7} color="#d8c7a8" border="#a88a66" />
                  <DomePendant r={0.24} on={night} light={light} hi={hi} />
                </group>
              )
            if (f.kind === 'kitchen' || f.kind === 'reception')
              return (
                <group key={i} position={pos} rotation-y={f.facing}>
                  {(f.kind === 'kitchen' ? [-0.9, 0, 0.9] : [0]).map((x) => (
                    <group key={x} position-x={x}>
                      <DomePendant r={0.18} y={2.1} on={night} light={light && x === 0} hi={hi} />
                    </group>
                  ))}
                </group>
              )
            return null
          })}
          <group position={[layout.frontDoor[0], 0, layout.frontDoor[2] - 0.75]}>
            <Rug w={1.8} d={1.1} color="#4a3a2e" border="#3a2a1e" />
          </group>
        </Batched>

        {layout.rooms.map((r) => (
          <group key={r.id}>
            {r.screen && (r.kind === 'wing' || r.kind === 'meeting') && (
              <WallMount layout={layout} reducedMotion={reducedMotion} walking={walking} at={r.screen.pos}>
                <group position={at(r.screen, 0.004)} rotation-y={r.screen.facing}>
                  <WallScreen lines={screenLines(r, snapshot, meetings)} width={SCREEN_W} night={night} />
                </group>
              </WallMount>
            )}
            {r.memberView && onDoorClick && <DoorHit room={r} onDoorClick={onDoorClick} />}
          </group>
        ))}
        <WallMount layout={layout} reducedMotion={reducedMotion} walking={walking} at={layout.board.pos}>
          <group position={at(layout.board, 0.16)} rotation-y={layout.board.facing}>
            <BusinessCardBoard card={snapshot.card} tier={snapshot.tier} />
          </group>
        </WallMount>
        {night && !hi && <hemisphereLight args={['#ffd9a8', '#3a2a1e', 0.7]} />}
      </group>
    </Shadows.Provider>
  )
}
