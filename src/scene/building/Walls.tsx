import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Quality } from '../bot/materials'
import { CUT_H, WALL_H, sightPoints, wallHeight } from './cutaway'
import type { Layout, Rect, Vec3, WallSeg } from './layout'

const T = { outer: 0.2, glass: 0.07 }
const WIN = { sill: 0.8, head: 2.5, margin: 0.55, pane: 1.4 } // ribbon windows, a mullion about every 1.4 m
const DOOR_HEAD = { glass: 2.1, outer: 2.25 }
const MULLION = 0.045
const TUCK = 0.01 // a frame piece reaches this far into the wall it abuts, so their faces never share a plane and z-fight
const MOUNT_CLEAR = 1.55 // half the window-free stretch kept behind a wall screen or the card board

type Mat = 'wall' | 'trim' | 'frame' | 'glass' | 'pane' | 'frost'
const MATS: Mat[] = ['wall', 'trim', 'frame', 'glass', 'pane', 'frost']
export interface Box { s0: number; s1: number; y0: number; y1: number; t: number; m: Mat }

export const centerOf = (r: Rect): Vec3 => [(r.minX + r.maxX) / 2, 0, (r.minZ + r.maxZ) / 2]
const lengthOf = (w: WallSeg) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
/** Distance of p along the wall from a, and how far off its line p is. */
function along(w: WallSeg, x: number, z: number) {
  const L = lengthOf(w)
  const [dx, dz] = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L]
  return { s: (x - w.a[0]) * dx + (z - w.a[1]) * dz, off: Math.abs((x - w.a[0]) * dz - (z - w.a[1]) * dx) }
}

/** The wall a point hangs on (a screen, the card board), with its owner room's centre for the cutaway. */
function wallAt(layout: Layout, p: Vec3): { wall: WallSeg; center: Vec3 } | undefined {
  for (const r of layout.rooms)
    for (const wall of r.walls) {
      const { s, off } = along(wall, p[0], p[2])
      if (off < 0.25 && s > 0 && s < lengthOf(wall)) return { wall, center: centerOf(r.rect) }
    }
}

/** Free stretches of [s0, s1] once the mount zones are taken out; each becomes one ribbon window. */
function windowsIn(s0: number, s1: number, avoid: [number, number][]): [number, number][] {
  let free: [number, number][] = [[s0, s1]]
  for (const [a, b] of avoid) free = free.flatMap(([x, y]): [number, number][] => [[x, Math.min(y, a)], [Math.max(x, b), y]])
  return free.filter(([x, y]) => y - x >= 1)
}

/** Every box of one wall in its own frame: s along a→b, y up, centred on the wall's line. */
export function wallBoxes(w: WallSeg, avoid: [number, number][], hi: boolean): Box[] {
  const L = lengthOf(w)
  const out: Box[] = []
  const box = (s0: number, s1: number, y0: number, y1: number, t: number, m: Mat) => s1 - s0 > 1e-3 && y1 - y0 > 1e-3 && out.push({ s0, s1, y0, y1, t, m })
  const dc = w.door && along(w, ...w.door.center).s
  const door = w.door && dc !== undefined ? [dc - w.door.width / 2, dc + w.door.width / 2] : undefined
  const glass = w.kind === 'glass'
  const ext = glass ? 0 : T.outer / 2 // solid walls run on into the corner they meet
  const spans: [number, number][] = door ? [[-ext, door[0]], [door[1], L + ext]] : [[-ext, L + ext]]
  const posts = (s0: number, s1: number, y0: number, y1: number, step: number, t: number) => {
    const n = Math.max(1, Math.round((s1 - s0) / step))
    for (let i = 0; i <= n; i++) box(s0 + ((s1 - s0) * i) / n - MULLION / 2, s0 + ((s1 - s0) * i) / n + MULLION / 2, y0, y1, t, 'frame')
  }
  if (glass) {
    for (const [s0, s1] of spans) {
      box(s0, s1, 0, 0.07, T.glass, 'frame')
      box(s0, s1, 0.07, WALL_H, 0.012, 'glass')
      if (hi) box(s0, s1, 1.0, 1.08, 0.016, 'frost') // the frosted band real glass walls carry at eye level
      posts(s0, s1, 0, WALL_H, 1.2, T.glass)
    }
    if (door) {
      box(door[0], door[1], DOOR_HEAD.glass, DOOR_HEAD.glass + 0.07, 0.1, 'frame')
      box(door[0], door[1], DOOR_HEAD.glass + 0.07, WALL_H, 0.012, 'glass')
      for (const s of door) box(s - 0.04, s + 0.04, 0, WALL_H, 0.1, 'frame')
    }
    return out
  }
  const t = T.outer
  for (const [s0, s1] of spans) {
    box(s0, s1, 0, 0.1, t + 0.02, 'trim')
    let x = s0
    for (const [a, b] of w.windows ? windowsIn(s0 + WIN.margin, s1 - WIN.margin, avoid) : []) {
      box(x, a, 0.1, WALL_H, t, 'wall')
      box(a, b, 0.1, WIN.sill - TUCK, t, 'wall')
      box(a, b, WIN.head, WALL_H, t, 'wall')
      box(a, b, WIN.sill, WIN.head, 0.02, 'pane')
      box(a - 0.03, b + 0.03, WIN.sill - 0.035, WIN.sill, t + 0.08, 'frame')
      box(a, b, WIN.head - 0.04, WIN.head, 0.08, 'frame')
      posts(a, b, WIN.sill, WIN.head, WIN.pane, 0.08)
      x = b
    }
    box(x, s1, 0.1, WALL_H, t, 'wall')
  }
  if (door) {
    box(door[0], door[1], DOOR_HEAD.outer, WALL_H, t, 'wall')
    box(door[0] - 0.08, door[1] + 0.08, DOOR_HEAD.outer - TUCK, DOOR_HEAD.outer + 0.08, t + 0.05, 'frame')
    box(door[0] - 0.08, door[0] + TUCK, 0, DOOR_HEAD.outer, t + 0.05, 'frame')
    box(door[1] - TUCK, door[1] + 0.08, 0, DOOR_HEAD.outer, t + 0.05, 'frame')
  }
  return out
}

/** The cap stands this far above the wall top, so its top never shares a plane with the wall's and z-fights. */
export const CAP_LIFT = 0.012

/** The brown cap boxes: one per stretch of wall (relative to the wall top, y = 0), plus one over a door in wall-space heights. */
export function capBoxes(gaps: [number, number][], door: [number, number] | undefined, t: number, m: Mat) {
  return {
    cap: gaps.map(([s0, s1]): Box => ({ s0, s1, y0: -0.04, y1: CAP_LIFT, t, m })),
    doorCap: door && ({ s0: door[0], s1: door[1], y0: WALL_H - 0.04, y1: WALL_H + CAP_LIFT, t, m } as Box),
  }
}

function merge(boxes: Box[], place?: (g: THREE.BufferGeometry) => void, y0 = 0): Partial<Record<Mat, THREE.BufferGeometry>> {
  const by: Partial<Record<Mat, THREE.BufferGeometry[]>> = {}
  for (const b of boxes) {
    const g = new THREE.BoxGeometry(b.s1 - b.s0, b.y1 - b.y0, b.t).translate((b.s0 + b.s1) / 2, (b.y0 + b.y1) / 2 - y0, 0)
    place?.(g)
    ;(by[b.m] ??= []).push(g)
  }
  return Object.fromEntries(
    Object.entries(by).map(([m, gs]) => {
      const merged = mergeGeometries(gs)
      gs.forEach((g) => g.dispose())
      return [m, merged]
    }),
  )
}

function useWallMaterials(night: boolean): Record<Mat, THREE.Material> {
  const mats = useMemo(
    () => ({
      wall: new THREE.MeshStandardMaterial({ color: '#efe6d8', roughness: 0.92 }),
      trim: new THREE.MeshStandardMaterial({ color: '#3b2a1f', roughness: 0.6 }),
      frame: new THREE.MeshStandardMaterial({ color: '#2b2622', roughness: 0.4, metalness: 0.55 }),
      glass: new THREE.MeshStandardMaterial({ color: '#dceef2', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6 }),
      pane: new THREE.MeshStandardMaterial({ color: night ? '#0f1830' : '#a9c8dc', emissive: night ? '#1a2a55' : '#e4f0fa', emissiveIntensity: night ? 0.45 : 0.1, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.6, transparent: true, opacity: night ? 0.88 : 0.42, depthWrite: false }),
      frost: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, transparent: true, opacity: 0.5, depthWrite: false }),
    }),
    [night],
  )
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats])
  return mats
}

/** Eases a wall's height toward its target; snaps on the first frame (h is NaN) and with reduced motion. */
const approach = (h: number, target: number, dt: number, snap: boolean) => (snap || Number.isNaN(h) ? target : h + (target - h) * Math.min(1, dt * 9))

/**
 * Every wall of the building. The parts below knee height never move and are merged into a few meshes; each wall's
 * upper part is its own group that sinks per frame (no React render) when the camera looks at the room through it.
 */
export function Walls({ layout, night, quality, reducedMotion, walking = false }: { layout: Layout; night: boolean; quality: Quality; reducedMotion: boolean; walking?: boolean }) {
  const hi = quality === 'high'
  const mats = useWallMaterials(night)
  const built = useMemo(() => {
    const anchors: Vec3[] = [layout.board.pos, ...layout.rooms.flatMap((r) => (r.screen && (r.kind === 'wing' || r.kind === 'meeting') ? [r.screen.pos] : []))]
    const base: Box[][] = []
    const walls = layout.rooms.flatMap((r) =>
      r.walls.map((w) => {
        const avoid = anchors.flatMap((p): [number, number][] => {
          const { s, off } = along(w, p[0], p[2])
          return off < 0.25 ? [[s - MOUNT_CLEAR, s + MOUNT_CLEAR]] : []
        })
        const boxes = wallBoxes(w, avoid, hi)
        base.push(boxes.filter((b) => b.y0 < CUT_H).map((b) => ({ ...b, y1: Math.min(b.y1, CUT_H) })))
        const upper = boxes.filter((b) => b.y1 > CUT_H).map((b) => ({ ...b, y0: Math.max(b.y0, CUT_H) }))
        const t = w.kind === 'glass' ? T.glass + 0.012 : T.outer + 0.03
        const L = lengthOf(w)
        const dc = w.door ? along(w, ...w.door.center).s : 0
        const ext = w.kind === 'glass' ? 0 : T.outer / 2
        const gaps = w.door ? [[-ext, dc - w.door.width / 2], [dc + w.door.width / 2, L + ext]] : [[-ext, L + ext]]
        const capMat: Mat = w.kind === 'glass' ? 'frame' : 'trim'
        // the cap rides the top of the wall; over a door it belongs to the upper part, so a cut wall leaves the doorway open
        const { cap, doorCap } = capBoxes(gaps as [number, number][], w.door && [dc - w.door.width / 2, dc + w.door.width / 2], t, capMat)
        if (doorCap) upper.push(doorCap)
        return {
          wall: w,
          center: centerOf(r.rect),
          angle: Math.atan2(-(w.b[1] - w.a[1]), w.b[0] - w.a[0]),
          upper: merge(upper, undefined, CUT_H),
          cap: merge(cap)[capMat]!,
          capMat,
        }
      }),
    )
    // the lower parts never move: every wall's, placed in world space, merged into one mesh per material
    const world: Partial<Record<Mat, THREE.BufferGeometry>> = {}
    for (const m of MATS) {
      const gs = walls.flatMap((w, i) => merge(base[i].filter((b) => b.m === m), (g) => g.rotateY(w.angle).translate(w.wall.a[0], 0, w.wall.a[1]))[m] ?? [])
      if (!gs.length) continue
      world[m] = mergeGeometries(gs)
      gs.forEach((g) => g.dispose())
    }
    return { walls, world, points: sightPoints(layout) }
  }, [layout, hi])
  useEffect(
    () => () => {
      Object.values(built.world).forEach((g) => g.dispose())
      built.walls.forEach((w) => [w.cap, ...Object.values(w.upper)].forEach((g) => g.dispose()))
    },
    [built],
  )

  const refs = useRef<{ upper: THREE.Group | null; cap: THREE.Mesh | null; h: number }[]>([])
  // a rebuilt building starts fresh: its walls take their height on the first frame
  useLayoutEffect(() => refs.current.forEach((r) => r && (r.h = NaN)), [built])
  useFrame(({ camera }, dt) => {
    const cam: Vec3 = [camera.position.x, camera.position.y, camera.position.z]
    built.walls.forEach((w, i) => {
      const r = refs.current[i]
      if (!r?.upper || !r.cap) return
      r.h = approach(r.h, wallHeight(w.wall, cam, w.center, built.points, walking), dt, reducedMotion)
      r.upper.visible = r.h > CUT_H + 0.01
      r.upper.scale.y = Math.max(1e-3, (r.h - CUT_H) / (WALL_H - CUT_H))
      r.cap.position.y = r.h
    })
  })

  return (
    <group>
      {(Object.entries(built.world) as [Mat, THREE.BufferGeometry][]).map(([m, g]) => (
        <mesh key={m} geometry={g} material={mats[m]} castShadow={hi && m === 'wall'} receiveShadow />
      ))}
      {built.walls.map((w, i) => (
        <group key={i} position={[w.wall.a[0], 0, w.wall.a[1]]} rotation-y={w.angle}>
          <group
            ref={(g) => {
              refs.current[i] = { ...(refs.current[i] ?? { h: NaN, cap: null }), upper: g }
            }}
            position-y={CUT_H}
          >
            {(Object.entries(w.upper) as [Mat, THREE.BufferGeometry][]).map(([m, g]) => (
              <mesh key={m} geometry={g} material={mats[m]} castShadow={hi && m === 'wall'} receiveShadow={m === 'wall'} />
            ))}
          </group>
          <mesh
            ref={(c) => {
              refs.current[i] = { ...(refs.current[i] ?? { h: NaN, upper: null }), cap: c }
            }}
            geometry={w.cap}
            material={mats[w.capMat]}
            position-y={WALL_H}
          />
        </group>
      ))}
    </group>
  )
}

/** Something hung on a wall (a screen, the card board): hidden while that wall is cut down. */
export function WallMount({ layout, at, reducedMotion, walking = false, children }: { layout: Layout; at: Vec3; reducedMotion: boolean; walking?: boolean; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null)
  const host = useMemo(() => wallAt(layout, at), [layout, at])
  const points = useMemo(() => sightPoints(layout), [layout])
  const h = useRef(NaN)
  useLayoutEffect(() => void (h.current = NaN), [host])
  useFrame(({ camera }, dt) => {
    if (!host || !ref.current) return
    h.current = approach(h.current, wallHeight(host.wall, [camera.position.x, camera.position.y, camera.position.z], host.center, points, walking), dt, reducedMotion)
    ref.current.visible = h.current > WALL_H - 0.3
  })
  return <group ref={ref}>{children}</group>
}
