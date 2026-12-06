import type { Layout, Rect, Vec3, WallSeg } from '../building/layout'

const grow = (r: Rect, d: number): Rect => ({ minX: r.minX - d, maxX: r.maxX + d, minZ: r.minZ - d, maxZ: r.maxZ + d })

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

function astar(grid: Uint8Array, COLS: number, ROWS: number, start: number, goal: number, extraFree?: Set<number>): number[] | null {
  const free = (i: number) => i === start || i === goal || !grid[i] || (extraFree?.has(i) ?? false)
  const g = new Float64Array(COLS * ROWS).fill(Infinity)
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

const STEP = 0.2 // grid cell size, metres
const WALL_HALF = 0.06 // half wall thickness
const PLAN_MARGIN = 0.25 // grid planning keeps this berth from walls and furniture
const SIGHT_WALL = 0.1 // string pulling is more lenient: walls
const SIGHT_FURNITURE = 0.08 // ... and furniture
const END_FREE = 0.6 // cells this close to a path end are open unless inside the raw obstacle (seats sit beside furniture)

/** A wall as solid rects: the segment minus its door gap. */
function wallRects(w: WallSeg): Rect[] {
  const horiz = Math.abs(w.a[1] - w.b[1]) < 1e-6
  const lo = horiz ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1])
  const hi = horiz ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1])
  const c = horiz ? w.a[1] : w.a[0]
  const dc = w.door ? (horiz ? w.door.center[0] : w.door.center[1]) : 0
  const spans: [number, number][] = w.door ? [[lo, dc - w.door.width / 2], [dc + w.door.width / 2, hi]] : [[lo, hi]]
  return spans
    .filter(([a, b]) => b - a > 1e-6)
    .map(([a, b]) => (horiz ? { minX: a, maxX: b, minZ: c - WALL_HALF, maxZ: c + WALL_HALF } : { minX: c - WALL_HALF, maxX: c + WALL_HALF, minZ: a, maxZ: b }))
}

const inRect = (x: number, z: number, r: Rect) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ

export interface Planner {
  planPath(from: Vec3, to: Vec3): Vec3[]
}

const planners = new WeakMap<Layout, Planner>()

/** A path planner for one generated layout: walls block except at their doors, furniture blocks. Cached per layout object. */
export function createPlanner(layout: Layout): Planner {
  const cached = planners.get(layout)
  if (cached) return cached

  const walls = layout.rooms.flatMap((r) => r.walls).flatMap(wallRects)
  const furniture = layout.furniture.map((f) => f.rect)
  const planObstacles = [...walls, ...furniture].map((r) => grow(r, PLAN_MARGIN))
  const sightObstacles = [...walls.map((r) => grow(r, SIGHT_WALL)), ...furniture.map((r) => grow(r, SIGHT_FURNITURE))]
  const hard = [...walls, ...furniture].map((r) => grow(r, 0.05))

  const b = layout.bounds
  const minX = Math.min(b.minX, layout.outside[0], layout.frontDoor[0]) - 1
  const maxX = Math.max(b.maxX, layout.outside[0], layout.frontDoor[0]) + 1
  const minZ = Math.min(b.minZ, layout.outside[2], layout.frontDoor[2]) - 1
  const maxZ = Math.max(b.maxZ, layout.outside[2], layout.frontDoor[2]) + 1
  const cols = Math.round((maxX - minX) / STEP) + 1
  const rows = Math.round((maxZ - minZ) / STEP) + 1
  const cellX = (i: number) => minX + (i % cols) * STEP
  const cellZ = (i: number) => minZ + Math.floor(i / cols) * STEP
  const toCell = (p: Vec3) =>
    Math.min(rows - 1, Math.max(0, Math.round((p[2] - minZ) / STEP))) * cols + Math.min(cols - 1, Math.max(0, Math.round((p[0] - minX) / STEP)))

  const grid = new Uint8Array(cols * rows)
  for (let i = 0; i < grid.length; i++) {
    const x = cellX(i)
    const z = cellZ(i)
    grid[i] = planObstacles.some((r) => inRect(x, z, r)) ? 1 : 0
  }

  const clear = (a: Vec3, c: Vec3) => {
    const x0 = Math.min(a[0], c[0])
    const x1 = Math.max(a[0], c[0])
    const z0 = Math.min(a[2], c[2])
    const z1 = Math.max(a[2], c[2])
    return !sightObstacles.some((r) => r.maxX >= x0 && r.minX <= x1 && r.maxZ >= z0 && r.minZ <= z1 && segmentHitsRect(a, c, r))
  }

  /** Cells within END_FREE of a path end, except those inside a real obstacle. */
  const openAround = (p: Vec3, into: Set<number>) => {
    const reach = Math.ceil(END_FREE / STEP)
    const c = toCell(p)
    const cx = c % cols
    const cz = Math.floor(c / cols)
    for (let dz = -reach; dz <= reach; dz++)
      for (let dx = -reach; dx <= reach; dx++) {
        const nx = cx + dx
        const nz = cz + dz
        if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue
        const n = nz * cols + nx
        if (!hard.some((r) => inRect(cellX(n), cellZ(n), r))) into.add(n)
      }
  }

  const planner: Planner = {
    planPath(from, to) {
      if (clear(from, to)) return [from, to]
      const open = new Set<number>()
      openAround(from, open)
      openAround(to, open)
      const cells = astar(grid, cols, rows, toCell(from), toCell(to), open)
      if (!cells) return [from, to]
      const pts: Vec3[] = [from, ...cells.slice(1, -1).map((c) => [cellX(c), 0, cellZ(c)] as Vec3), to]
      const out: Vec3[] = [pts[0]]
      let i = 0
      while (i < pts.length - 1) {
        let j = i + 1
        while (j < pts.length - 1 && clear(pts[i], pts[j + 1])) j++
        out.push(pts[j])
        i = j
      }
      return out
    },
  }
  planners.set(layout, planner)
  return planner
}
