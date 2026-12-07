import type { Layout, Rect, Seat, Vec3 } from '../building/layout'
import { createPlanner } from './paths'

/** What a customer avatar does in the hall: walks the loop, sits on a hall sofa, or stands looking at a phone. */
export type CustomerAction = 'walk' | 'sit' | 'phone'
export interface CustomerSpot extends Seat {
  action: CustomerAction
}

// A still avatar keeps clear of every door, the member's chairs and the walker's loop. It keeps PATH_CLEAR from the bots'
// lanes where the hall has room; a hall with many wings is all lanes, so there the quietest spots are taken.
const PATH_CLEAR = 1.0
const BODY = 0.75 // a bot (0.37 m) and a customer (0.375 m) just touch
const DOOR_CLEAR = 1.8
const MEMBER_CLEAR = 1.0
const LOOP_CLEAR = 0.8
const FURNITURE_CLEAR = 0.5 // a standing one from every piece
const WALL_CLEAR = 0.8 // ... and from the hall's walls
const BOARD_CLEAR = 2.5 // the business card board stays in view
const APART = 1.3 // two still avatars
const SPREAD = 4 // further than this from everyone already there, the spot nearest the middle wins
const GRID = 0.5
const BOT_ROOMS = new Set(['entrance', 'wing', 'meeting']) // where bots walk; the studio has no seats yet

const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2])
function segDist(p: Vec3, a: Vec3, b: Vec3) {
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]]
  const len2 = dx * dx + dz * dz
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / len2)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[2] - a[2] - t * dz)
}
const near = (r: Rect, p: Vec3, d: number) => p[0] > r.minX - d && p[0] < r.maxX + d && p[2] > r.minZ - d && p[2] < r.maxZ + d

type Candidate = Seat & { lane: number }
// 0: clear of the lanes, 1: just clear, then above 2 the closer to a lane the worse
const tier = (c: Candidate) => (c.lane >= PATH_CLEAR ? 0 : c.lane >= BODY ? 1 : 3 - c.lane)

/**
 * The bots' lanes through the hall: the planner's walk between every pair of doors they use, and in from outside to every
 * desk. (Real desk-to-desk walks drift from these by up to ~1.2 m: the planner's grid breaks ties its own way.)
 */
function lanes(layout: Layout): [Vec3, Vec3][] {
  const planner = createPlanner(layout)
  const doors = layout.rooms.filter((r) => BOT_ROOMS.has(r.kind)).map((r) => r.door.pos)
  const walks = [...doors.flatMap((a) => doors.flatMap((b) => (a === b ? [] : [planner.planPath(a, b)]))), ...Object.values(layout.desks).map((d) => planner.planPath(layout.outside, d.pos))]
  return walks.flatMap((w) => w.slice(1).map((q, i): [Vec3, Vec3] => [w[i], q]))
}

/** The hall's sofa seats and standing spots, best first: clear of the lanes, then nearest the middle (sofas facing the camera first). */
function candidates(layout: Layout) {
  const hall = layout.rooms.find((r) => r.kind === 'hall')!.rect
  const segs = lanes(layout)
  const doors = layout.rooms.filter((r) => r.kind !== 'hall').map((r) => r.door.pos)
  const members = layout.rooms.flatMap((r) => (r.table ? [r.table.memberChair.pos] : []))
  const loop = layout.customerLoop.map((p, i, all): [Vec3, Vec3] => [p, all[(i + 1) % all.length]])
  const ok = (p: Vec3) => doors.every((d) => flat(p, d) >= DOOR_CLEAR) && members.every((m) => flat(p, m) >= MEMBER_CLEAR) && loop.every(([a, b]) => segDist(p, a, b) >= LOOP_CLEAR)
  const candidate = (s: Seat): Candidate => ({ ...s, lane: Math.min(...segs.map(([a, b]) => segDist(s.pos, a, b))) })
  const [cx, cz] = [(hall.minX + hall.maxX) / 2, (hall.minZ + hall.maxZ) / 2]
  const fromMiddle = (s: Seat) => Math.hypot(s.pos[0] - cx, s.pos[2] - cz)
  const best = (prefer: (a: Candidate, b: Candidate) => number) => (a: Candidate, b: Candidate) => tier(a) - tier(b) || (tier(a) < 2 ? prefer(a, b) : 0)
  // the overview looks from +z: sitters facing it first
  const seats = layout.lounge.filter((s) => ok(s.pos)).map(candidate).sort(best((a, b) => Math.cos(b.facing) - Math.cos(a.facing) || fromMiddle(a) - fromMiddle(b)))
  const standing: Candidate[] = []
  for (let i = 0; hall.minX + WALL_CLEAR + i * GRID <= hall.maxX - WALL_CLEAR; i++)
    for (let k = 0; hall.minZ + WALL_CLEAR + k * GRID <= hall.maxZ - WALL_CLEAR; k++) {
      const p: Vec3 = [hall.minX + WALL_CLEAR + i * GRID, 0, hall.minZ + WALL_CLEAR + k * GRID]
      if (layout.furniture.some((f) => near(f.rect, p, FURNITURE_CLEAR)) || flat(p, layout.board.pos) < BOARD_CLEAR || !ok(p)) continue
      standing.push(candidate({ pos: p, facing: Math.atan2(cx - p[0], 4) })) // toward the camera, turned a little to the middle
    }
  standing.sort(best((a, b) => fromMiddle(a) - fromMiddle(b)))
  return { seats, standing }
}

const cache = new WeakMap<Layout, ReturnType<typeof candidates>>()

/**
 * Where `count` customer avatars are in the hall. Pure and deterministic; a new one never moves the earlier ones. The first,
 * when it is the main customer, walks the customer loop (with reduced motion it holds a still spot instead); the rest, and
 * every one when there is no main, take turns: a hall sofa seat, then a standing spot with a phone, each clear of every
 * door, member chair and the loop, apart from each other, and off the bots' lanes as far as the hall allows.
 */
export function customerSpots(layout: Layout, count: number, { main, reducedMotion }: { main: boolean; reducedMotion: boolean }): CustomerSpot[] {
  if (count <= 0) return []
  const c = cache.get(layout) ?? candidates(layout)
  cache.set(layout, c)
  const spots: CustomerSpot[] = main && !reducedMotion ? [{ pos: layout.customerLoop[0], facing: 0, action: 'walk' }] : []
  const loop = layout.customerLoop
  const loopMiddle: Vec3 = [loop.reduce((x, p) => x + p[0], 0) / loop.length, 0, loop.reduce((z, p) => z + p[2], 0) / loop.length]
  // the walker counts as standing in the middle of its loop
  const taken = () => spots.map((o) => (o.action === 'walk' ? loopMiddle : o.pos))
  const spread = (s: Seat) => Math.min(SPREAD, ...taken().map((p) => flat(p, s.pos)))
  /** The list's best free spot: the clearest tier; in a clear tier the one furthest from the others, ties by the list's order. */
  const bestOf = (list: Candidate[]) => {
    const open = list.filter((s) => spots.every((o) => o.action === 'walk' || flat(o.pos, s.pos) >= APART))
    if (!open.length || tier(open[0]) >= 2) return open[0]
    return open.filter((s) => tier(s) === tier(open[0])).reduce((a, b) => (spread(b) > spread(a) + 1e-9 ? b : a))
  }
  while (spots.length < count) {
    const [mine, other] = (spots.length % 2 ? [c.seats, c.standing] : [c.standing, c.seats]).map(bestOf)
    // take turns, unless the other kind has a spot clearer of the lanes
    const pick = mine && (!other || tier(mine) <= tier(other)) ? mine : other
    // shortcut: a hall with no free spot left leaves that customer out of the scene; every layout in the tests fits 6
    if (!pick) break
    spots.push({ pos: pick.pos, facing: pick.facing, action: c.seats.includes(pick) ? 'sit' : 'phone' })
  }
  return spots
}
