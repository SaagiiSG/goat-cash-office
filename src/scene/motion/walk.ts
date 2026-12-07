import type { Layout, Rect, Vec3 } from '@/scene/building/layout'

/** First-person walking, pure. Yaw 0 looks toward -z (the three.js camera default); a positive yaw turns left. */
export const WALK_SPEED = 1.6 // m/s
export const FAST_FACTOR = 2
export const WALK_RADIUS = 0.3
const DEAD_ZONE = 0.15

type Wall = { a: Vec3; b: Vec3 }
export interface WalkObstacles { walls: Wall[]; rects: Rect[]; bounds: Rect }

/** Wall segments with each door's gap cut out, the furniture footprints, and the building outline. */
export function walkObstacles(layout: Layout): WalkObstacles {
  const walls: Wall[] = []
  for (const r of layout.rooms)
    for (const w of r.walls) {
      const flat = w.a[1] === w.b[1] // runs along x
      const k = flat ? 0 : 1
      const put = (s: number, t: number) => {
        if (t - s > 1e-6) walls.push(flat ? { a: [s, 0, w.a[1]], b: [t, 0, w.a[1]] } : { a: [w.a[0], 0, s], b: [w.a[0], 0, t] })
      }
      const [lo, hi] = [Math.min(w.a[k], w.b[k]), Math.max(w.a[k], w.b[k])]
      if (!w.door) put(lo, hi)
      else {
        const c = w.door.center[k]
        put(lo, c - w.door.width / 2)
        put(c + w.door.width / 2, hi)
      }
    }
  return { walls, rects: layout.furniture.map((f) => f.rect), bounds: layout.bounds }
}

/** Pushes a circle at (x, z) out of the closest point of an obstacle; returns the new position, or null when clear. */
function pushOut(x: number, z: number, cx: number, cz: number, radius: number): [number, number] | null {
  const d = Math.hypot(x - cx, z - cz)
  if (d >= radius || d === 0) return null
  return [cx + ((x - cx) / d) * radius, cz + ((z - cz) / d) * radius]
}

function resolve(p: [number, number], o: WalkObstacles, radius: number): [number, number] {
  let [x, z] = p
  for (let pass = 0; pass < 3; pass++) {
    for (const { a, b } of o.walls) {
      const [dx, dz] = [b[0] - a[0], b[2] - a[2]]
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)))
      ;[x, z] = pushOut(x, z, a[0] + t * dx, a[2] + t * dz, radius) ?? [x, z]
    }
    for (const r of o.rects) {
      const [cx, cz] = [Math.max(r.minX, Math.min(x, r.maxX)), Math.max(r.minZ, Math.min(z, r.maxZ))]
      if (cx === x && cz === z) {
        // centre is inside the rect (only when it started there): leave by the nearest side
        const out = [x - r.minX, r.maxX - x, z - r.minZ, r.maxZ - z]
        const m = out.indexOf(Math.min(...out))
        if (m === 0) x = r.minX - radius
        else if (m === 1) x = r.maxX + radius
        else if (m === 2) z = r.minZ - radius
        else z = r.maxZ + radius
      } else [x, z] = pushOut(x, z, cx, cz, radius) ?? [x, z]
    }
  }
  const b = o.bounds // safety net for the outside edge; the walls do the real work
  return [Math.max(b.minX + radius, Math.min(x, b.maxX - radius)), Math.max(b.minZ + radius, Math.min(z, b.maxZ - radius))]
}

/** Moves by `move` (m/s, world XZ) for `dt` s, keeping `radius` clear of walls and furniture and sliding along what it meets. */
export function walkStep(pos: Vec3, move: { x: number; z: number }, dt: number, o: WalkObstacles, opts: { radius?: number } = {}): Vec3 {
  const radius = opts.radius ?? WALK_RADIUS
  const [mx, mz] = [move.x * dt, move.z * dt]
  const n = Math.max(1, Math.ceil(Math.hypot(mx, mz) / (radius / 2))) // no sub-step longer than radius/2, so no tunnelling
  let p: [number, number] = [pos[0], pos[2]]
  for (let i = 0; i < n; i++) p = resolve([p[0] + mx / n, p[1] + mz / n], o, radius)
  return [p[0], pos[1], p[1]]
}

type Keys = { fwd: boolean; back: boolean; left: boolean; right: boolean; fast: boolean }

/** Keys or a joystick vector (x right, y forward, both -1..1) to a world velocity for the given yaw. */
export function moveFromInput(input: Keys | { x: number; y: number }, yaw: number): { x: number; z: number } {
  let [right, fwd] = 'fwd' in input ? [Number(input.right) - Number(input.left), Number(input.fwd) - Number(input.back)] : [input.x, input.y]
  const len = Math.hypot(right, fwd)
  if (len > 1) [right, fwd] = [right / len, fwd / len]
  const speed = WALK_SPEED * ('fast' in input && input.fast ? FAST_FACTOR : 1)
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
  return { x: (right * c - fwd * s) * speed, z: (-right * s - fwd * c) * speed }
}

/** Just inside the front door, looking into the hall, clear of the furniture. */
export function walkStart(layout: Layout): { pos: Vec3; yaw: number } {
  const o = walkObstacles(layout)
  const [fx, , fz] = layout.frontDoor
  const clear = (x: number, z: number) => o.rects.every((r) => Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ)) >= WALK_RADIUS + 0.2)
  for (let back = 1; back <= 3; back += 0.25)
    for (const dx of [0, 0.5, -0.5, 1, -1]) if (clear(fx + dx, fz - back)) return { pos: [fx + dx, 0, fz - back], yaw: 0 }
  return { pos: [fx, 0, fz - 1], yaw: 0 }
}

/** Screen drag (dx right, dy down, px) to a vector in the unit disc, y forward, with a small dead zone. */
export function joystickVector(dx: number, dy: number, radius: number): { x: number; y: number } {
  if (radius <= 0) return { x: 0, y: 0 }
  let [x, y] = [dx / radius, -dy / radius]
  const len = Math.hypot(x, y)
  if (len < DEAD_ZONE) return { x: 0, y: 0 }
  if (len > 1) [x, y] = [x / len, y / len]
  return { x, y }
}
