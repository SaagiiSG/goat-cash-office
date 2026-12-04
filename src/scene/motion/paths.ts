import type { BotState, BotStatus } from '@shared/protocol'
import { BENCH_SEATS, CUBICLES, DESKS, OUTSIDE, STUDIO, WAITING_ROOM, type Vec3 } from '../layout'

export interface Rect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const T = 0.06 // half wall thickness

function roomWalls(center: Vec3, size: [number, number]): Rect[] {
  const x0 = center[0] - size[0] / 2
  const x1 = center[0] + size[0] / 2
  const z0 = center[2] - size[1] / 2
  const z1 = center[2] + size[1] / 2
  // back + both sides; every room is open toward the front (+z)
  return [
    { minX: x0, maxX: x1, minZ: z0 - T, maxZ: z0 + T },
    { minX: x0 - T, maxX: x0 + T, minZ: z0, maxZ: z1 },
    { minX: x1 - T, maxX: x1 + T, minZ: z0, maxZ: z1 },
  ]
}

/** Every partition wall in the office. */
export const WALLS: Rect[] = [
  ...Object.values(CUBICLES).flatMap((c) => roomWalls(c.center, c.size)),
  ...roomWalls(WAITING_ROOM.center, WAITING_ROOM.size),
  ...roomWalls(STUDIO.center, STUDIO.size),
]

/** Desk tops sit 0.85 in front of where each bot stands. */
const DESK_RECTS: Rect[] = Object.values(DESKS).map(({ pos }) => ({ minX: pos[0] - 0.75, maxX: pos[0] + 0.75, minZ: pos[2] + 0.49, maxZ: pos[2] + 1.21 }))

const grow = (r: Rect, d: number): Rect => ({ minX: r.minX - d, maxX: r.maxX + d, minZ: r.minZ - d, maxZ: r.maxZ + d })
// Grid planning keeps a wide berth; line-of-sight smoothing is a little more lenient.
const PLAN_OBSTACLES = [...WALLS.map((w) => grow(w, 0.4)), ...DESK_RECTS.map((d) => grow(d, 0.3))]
const SIGHT_OBSTACLES = [...WALLS.map((w) => grow(w, 0.3)), ...DESK_RECTS.map((d) => grow(d, 0.15))]

/** Does segment a→b touch rect r? (Liang–Barsky on the floor plane.) */
export function segmentHitsRect(a: Vec3, b: Vec3, r: Rect): boolean {
  let t0 = 0
  let t1 = 1
  const dx = b[0] - a[0]
  const dz = b[2] - a[2]
  const edges: [number, number][] = [
    [-dx, a[0] - r.minX],
    [dx, r.maxX - a[0]],
    [-dz, a[2] - r.minZ],
    [dz, r.maxZ - a[2]],
  ]
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false
    } else {
      const t = q / p
      if (p < 0) t0 = Math.max(t0, t)
      else t1 = Math.min(t1, t)
      if (t0 > t1) return false
    }
  }
  return true
}

const clear = (a: Vec3, b: Vec3) => !SIGHT_OBSTACLES.some((r) => segmentHitsRect(a, b, r))

const G = { minX: -12.6, minZ: -8.2, maxX: 12.6, maxZ: 10.6, step: 0.2 }
const COLS = Math.round((G.maxX - G.minX) / G.step) + 1
const ROWS = Math.round((G.maxZ - G.minZ) / G.step) + 1
const cellX = (i: number) => G.minX + (i % COLS) * G.step
const cellZ = (i: number) => G.minZ + Math.floor(i / COLS) * G.step
const toCell = (p: Vec3) =>
  Math.min(ROWS - 1, Math.max(0, Math.round((p[2] - G.minZ) / G.step))) * COLS + Math.min(COLS - 1, Math.max(0, Math.round((p[0] - G.minX) / G.step)))

let blocked: Uint8Array | null = null
function blockedGrid(): Uint8Array {
  if (blocked) return blocked
  blocked = new Uint8Array(COLS * ROWS)
  for (let i = 0; i < blocked.length; i++) {
    const x = cellX(i)
    const z = cellZ(i)
    blocked[i] = PLAN_OBSTACLES.some((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) ? 1 : 0
  }
  return blocked
}

function astar(start: number, goal: number): number[] | null {
  const grid = blockedGrid()
  const free = (i: number) => i === start || i === goal || !grid[i]
  const g = new Float32Array(COLS * ROWS).fill(Infinity)
  const from = new Int32Array(COLS * ROWS).fill(-1)
  const gx = goal % COLS
  const gz = Math.floor(goal / COLS)
  const h = (i: number) => {
    const dx = Math.abs((i % COLS) - gx)
    const dz = Math.abs(Math.floor(i / COLS) - gz)
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)
  }
  // binary min-heap of [f, cell]
  const heap: [number, number][] = []
  const push = (f: number, i: number) => {
    heap.push([f, i])
    let k = heap.length - 1
    while (k > 0) {
      const p = (k - 1) >> 1
      if (heap[p][0] <= heap[k][0]) break
      ;[heap[p], heap[k]] = [heap[k], heap[p]]
      k = p
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let k = 0
      for (;;) {
        const l = 2 * k + 1
        const r = l + 1
        let m = k
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === k) break
        ;[heap[m], heap[k]] = [heap[k], heap[m]]
        k = m
      }
    }
    return top
  }
  g[start] = 0
  push(h(start), start)
  while (heap.length) {
    const [, cur] = pop()
    if (cur === goal) {
      const out: number[] = []
      for (let c = goal; c !== -1; c = from[c]) out.push(c)
      return out.reverse()
    }
    const cx = cur % COLS
    const cz = Math.floor(cur / COLS)
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue
        const nx = cx + dx
        const nz = cz + dz
        if (nx < 0 || nz < 0 || nx >= COLS || nz >= ROWS) continue
        const n = nz * COLS + nx
        if (!free(n)) continue
        // no corner cutting past a blocked cell
        if (dx && dz && (!free(cz * COLS + nx) || !free(nz * COLS + cx))) continue
        const cost = g[cur] + (dx && dz ? Math.SQRT2 : 1)
        if (cost < g[n]) {
          g[n] = cost
          from[n] = cur
          push(cost + h(n), n)
        }
      }
  }
  return null
}

/** Waypoints from one spot to another that walk around cubicle walls and desks. */
export function planPath(from: Vec3, to: Vec3): Vec3[] {
  if (clear(from, to)) return [from, to]
  const cells = astar(toCell(from), toCell(to))
  if (!cells) return [from, to] // shortcut: no route found, walk straight; can't happen with the fixed layout
  const pts: Vec3[] = [from, ...cells.slice(1, -1).map((c) => [cellX(c), 0, cellZ(c)] as Vec3), to]
  // string pulling: keep only the points needed for clear straight lines
  const out: Vec3[] = [pts[0]]
  let i = 0
  while (i < pts.length - 1) {
    let j = pts.length - 1
    while (j > i + 1 && !clear(pts[i], pts[j])) j--
    out.push(pts[j])
    i = j
  }
  return out
}

/** Where a bot should be right now. */
export function targetFor(bot: BotState, display: BotStatus | 'stale', seatIndex: number): Vec3 {
  if (!bot.arrived) return OUTSIDE
  if (display === 'waiting') return BENCH_SEATS[seatIndex % BENCH_SEATS.length]
  return DESKS[bot.id].pos
}
