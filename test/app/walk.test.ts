import { describe, expect, it } from 'vitest'
import { buildLayout, type Layout, type Rect, type Vec3 } from '@/scene/building/layout'
import { customerSpots } from '@/scene/motion/customerSpots'
import { joystickVector, moveFromInput, walkObstacles, walkStart, walkStep, WALK_SPEED } from '@/scene/motion/walk'

type TeamIn = { key: string; name: string; botIds: string[] }
const team = (name: string, botIds: string[]): TeamIn => ({ key: name.toLowerCase(), name, botIds })
const teams = (counts: number[]): TeamIn[] => counts.map((n, i) => team(`Баг ${i + 1}`, Array.from({ length: n }, (_, j) => `t${i}-${j}`)))
const GOAT = [team('Стратеги', ['lead', 'coach']), team('Зах зээл', ['researcher', 'offer']), team('Зар', ['creative', 'media', 'analyst'])]
const CASES: [string, TeamIn[]][] = [
  ['GOAT default', GOAT],
  ['12 bots / 5 teams', teams([2, 2, 3, 3, 2])],
  ['24 bots / 5 teams', teams([5, 5, 5, 5, 4])],
  ['6 teams', teams([2, 2, 2, 2, 1, 1])],
]

const R = 0.3
const segDist = (p: Vec3, a: [number, number], b: [number, number]) => {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]]
  const len2 = dx * dx + dz * dz
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[1]) * dz) / len2)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[2] - a[1] - t * dz)
}
const rectDist = (p: Vec3, r: Rect) => Math.hypot(Math.max(r.minX - p[0], 0, p[0] - r.maxX), Math.max(r.minZ - p[2], 0, p[2] - r.maxZ))
const clearance = (l: Layout, p: Vec3) => {
  const o = walkObstacles(l)
  return Math.min(...o.walls.map((w) => segDist(p, [w.a[0], w.a[2]], [w.b[0], w.b[2]])), ...o.rects.map((r) => rectDist(p, r)))
}
/** Walk with a constant velocity at 60 fps for `secs`. */
const walk = (l: Layout, from: Vec3, v: { x: number; z: number }, secs: number): Vec3 => {
  const o = walkObstacles(l)
  let p = from
  for (let i = 0; i < secs * 60; i++) p = walkStep(p, v, 1 / 60, o)
  return p
}

describe.each(CASES)('walk on %s', (_name, input) => {
  const l = buildLayout(input)
  const o = walkObstacles(l)

  it('walkStart is clear of everything and faces into the hall', () => {
    const s = walkStart(l)
    expect(clearance(l, s.pos)).toBeGreaterThanOrEqual(R)
    expect(s.pos[2]).toBeLessThan(l.frontDoor[2])
    expect(s.pos[2]).toBeGreaterThan(l.frontDoor[2] - 3)
    expect(s.yaw).toBe(0)
  })

  it('walkStart keeps 1.5 m from every still customer, sitting or standing, with or without a main one or reduced motion', () => {
    const s = walkStart(l).pos
    for (const main of [true, false])
      for (const reducedMotion of [true, false])
        for (const c of customerSpots(l, 6, { main, reducedMotion }).filter((c) => c.action !== 'walk'))
          expect(Math.hypot(c.pos[0] - s[0], c.pos[2] - s[2]), JSON.stringify(c)).toBeGreaterThanOrEqual(1.5)
  })

  it('the outer wall stops a straight walk R short', () => {
    const s = walkStart(l).pos
    const p = walk(l, s, { x: 0, z: 1.6 }, 4)
    expect(clearance(l, p)).toBeGreaterThanOrEqual(R - 1e-6)
    const q = walk(l, [l.bounds.minX + 1, 0, s[2]] as Vec3, { x: -1.6, z: 0 }, 3)
    expect(clearance(l, q)).toBeGreaterThanOrEqual(R - 1e-6)
    expect(q[0]).toBeGreaterThan(l.bounds.minX)
  })

  it('a huge single step never tunnels through a wall', () => {
    for (const w of o.walls) {
      const mid: Vec3 = [(w.a[0] + w.b[0]) / 2, 0, (w.a[2] + w.b[2]) / 2]
      const flatZ = Math.abs(w.a[2] - w.b[2]) < 1e-6
      const door = l.rooms.some((r) => r.walls.some((x) => x.door && Math.hypot(x.door.center[0] - mid[0], x.door.center[1] - mid[2]) < 1.5))
      if (door || Math.hypot(w.a[0] - w.b[0], w.a[2] - w.b[2]) < 1) continue
      const n = flatZ ? [0, 1] : [1, 0] // wall normal
      const inB = (q: Vec3) => q[0] > l.bounds.minX && q[0] < l.bounds.maxX && q[2] > l.bounds.minZ && q[2] < l.bounds.maxZ
      const sign = inB([mid[0] - n[0] * 0.6, 0, mid[2] - n[1] * 0.6]) ? 1 : -1 // start on the side that is inside the building
      const side: Vec3 = [mid[0] - sign * n[0] * 0.6, 0, mid[2] - sign * n[1] * 0.6]
      if (clearance(l, side) < R) continue // start spot blocked by furniture; another wall covers it
      const p = walkStep(side, { x: sign * n[0] * 10, z: sign * n[1] * 10 }, 1, o)
      expect(clearance(l, p)).toBeGreaterThanOrEqual(R - 1e-6)
      expect(sign * ((p[0] - mid[0]) * n[0] + (p[2] - mid[2]) * n[1])).toBeLessThan(0) // still on its own side
    }
  })

  /** Which way a room lies from its hall door, as a unit axis vector, and the door's width. */
  const doorOf = (room: (typeof l.rooms)[number]) => {
    const d = room.door.pos
    const dir = room.rect.minX < d[0] - 1e-6 && room.rect.maxX > d[0] + 1e-6 ? [0, d[2] < (room.rect.minZ + room.rect.maxZ) / 2 ? 1 : -1] : [d[0] < (room.rect.minX + room.rect.maxX) / 2 ? 1 : -1, 0]
    const wall = room.walls.find((w) => w.door && Math.hypot(w.door.center[0] - d[0], w.door.center[1] - d[2]) < 1e-6)!
    return { d, dir, lat: [-dir[1], dir[0]], width: wall.door!.width }
  }
  const doorRooms = l.rooms.filter((r) => r.kind !== 'hall')

  it('walks through every door from the hall into the room and back out (entrance included)', () => {
    for (const room of doorRooms) {
      const { d, dir } = doorOf(room)
      const from: Vec3 = [d[0] - dir[0] * 1.2, 0, d[2] - dir[1] * 1.2]
      const inside = walk(l, from, { x: dir[0] * 1.6, z: dir[1] * 1.6 }, 1.5)
      expect((inside[0] - d[0]) * dir[0] + (inside[2] - d[2]) * dir[1], room.id).toBeGreaterThan(0.5)
      const back = walk(l, inside, { x: -dir[0] * 1.6, z: -dir[1] * 1.6 }, 2.5)
      expect(clearance(l, back)).toBeGreaterThanOrEqual(R - 1e-6)
    }
  })

  it('from walkStart, steering through the entrance door lands in the hall', () => {
    const ent = l.rooms.find((r) => r.kind === 'entrance')!
    const { d, dir } = doorOf(ent)
    const target: Vec3 = [d[0] - dir[0] * 1.5, 0, d[2] - dir[1] * 1.5] // 1.5 m into the hall
    let p = walkStart(l).pos
    for (let i = 0; i < 60 * 8; i++) {
      const [dx, dz] = [target[0] - p[0], target[2] - p[2]]
      const dist = Math.hypot(dx, dz)
      if (dist < 0.2) break
      p = walkStep(p, { x: (dx / dist) * 1.6, z: (dz / dist) * 1.6 }, 1 / 60, o)
    }
    expect(Math.hypot(target[0] - p[0], target[2] - p[2])).toBeLessThan(0.5)
    expect(clearance(l, p)).toBeGreaterThanOrEqual(R - 1e-6)
  })

  it.each([1, -1])('a 30 degree slide into a door jamb (side %i) neither passes the wall nor traps', (side) => {
    for (const room of doorRooms) {
      const { d, dir, lat, width } = doorOf(room)
      const c = d[0] * lat[0] + d[2] * lat[1]
      const jamb = c + (width / 2) * side // the jamb end the path is aimed at
      const t = Math.tan(Math.PI / 6)
      const along = (q: Vec3, v: number[]) => q[0] * v[0] + q[2] * v[1]
      const n0 = along([d[0], 0, d[2]], dir) // wall position along the walking direction
      const startInto = n0 - 1.2
      // aim: the straight line from here reaches the wall exactly at the jamb; side * lateral velocity moves toward +lat*side
      const startLat = jamb - 1.2 * t * side
      const from: Vec3 = [dir[0] * startInto + lat[0] * startLat, 0, dir[1] * startInto + lat[1] * startLat]
      if (clearance(l, from) < R) continue // furniture on the approach; the other doors cover it
      const v = { x: (dir[0] + lat[0] * t * side) * 1.6 * Math.cos(Math.PI / 6), z: (dir[1] + lat[1] * t * side) * 1.6 * Math.cos(Math.PI / 6) }
      let p = from
      for (let i = 0; i < 60 * 3; i++) {
        p = walkStep(p, v, 1 / 60, o)
        const gap = Math.abs(along(p, lat) - c) < width / 2 - 1e-6
        if (!gap) expect(along(p, dir), room.id).toBeLessThan(n0 + 1e-6) // never through solid wall
        expect(clearance(l, p), room.id).toBeGreaterThanOrEqual(R - 1e-6)
      }
      const back = walk(l, p, { x: -dir[0] * 1.6, z: -dir[1] * 1.6 }, 2)
      expect(along(p, dir) - along(back, dir), room.id).toBeGreaterThan(0.5) // walks back out
    }
  })
})

describe('walkStep on a plain wall', () => {
  const l = buildLayout(GOAT)
  const o = walkObstacles(l)
  const wall = o.walls.find((w) => Math.abs(w.a[2] - w.b[2]) < 1e-6 && Math.abs(w.a[0] - w.b[0]) > 3)!
  const z = wall.a[2]
  const x = (wall.a[0] + wall.b[0]) / 2

  it('stops exactly R short head-on', () => {
    let p: Vec3 = [x, 0, z - 2]
    for (let i = 0; i < 200; i++) p = walkStep(p, { x: 0, z: 1.6 }, 1 / 60, o)
    expect(p[2]).toBeCloseTo(z - R, 2)
  })

  it('slides along it when walking in at 20 degrees', () => {
    let p: Vec3 = [x, 0, z - 2]
    const a = (20 * Math.PI) / 180
    for (let i = 0; i < 120; i++) p = walkStep(p, { x: Math.sin(a) * 1.6, z: Math.cos(a) * 1.6 }, 1 / 60, o)
    expect(p[2]).toBeGreaterThan(z - R - 0.02)
    expect(p[2]).toBeLessThan(z - R + 0.02)
    expect(p[0] - x).toBeGreaterThan(0.9) // stopping dead on contact would leave ~0.62; real sliding ~1.09
  })
})

describe('corner', () => {
  it('walking diagonally into a room corner never traps', () => {
    const l = buildLayout(GOAT)
    const o = walkObstacles(l)
    const b = l.bounds
    let p: Vec3 = [b.minX + 2, 0, b.maxZ - 2]
    for (let i = 0; i < 240; i++) p = walkStep(p, { x: -1.6, z: 1.6 }, 1 / 60, o)
    const stuck = p
    for (let i = 0; i < 60; i++) p = walkStep(p, { x: 1.6, z: -1.6 }, 1 / 60, o)
    expect(Math.hypot(p[0] - stuck[0], p[2] - stuck[2])).toBeGreaterThan(0.5)
  })
})

describe('moveFromInput', () => {
  const none = { fwd: false, back: false, left: false, right: false, fast: false }
  const len = (v: { x: number; z: number }) => Math.hypot(v.x, v.z)
  it('W goes where the yaw looks', () => {
    const v = moveFromInput({ ...none, fwd: true }, 0)
    expect(v.x).toBeCloseTo(0)
    expect(v.z).toBeCloseTo(-WALK_SPEED)
    const w = moveFromInput({ ...none, fwd: true }, Math.PI / 2) // turned left: looks toward -x
    expect(w.x).toBeCloseTo(-WALK_SPEED)
    expect(w.z).toBeCloseTo(0)
  })
  it('A and D strafe', () => {
    expect(moveFromInput({ ...none, right: true }, 0).x).toBeCloseTo(WALK_SPEED)
    expect(moveFromInput({ ...none, left: true }, 0).x).toBeCloseTo(-WALK_SPEED)
  })
  it('fast doubles; diagonal is not faster; opposite keys cancel', () => {
    expect(len(moveFromInput({ ...none, fwd: true, fast: true }, 1))).toBeCloseTo(WALK_SPEED * 2)
    expect(len(moveFromInput({ ...none, fwd: true, right: true }, 0.7))).toBeCloseTo(WALK_SPEED)
    expect(len(moveFromInput({ ...none, fwd: true, back: true }, 0))).toBe(0)
  })
  it('a joystick vector is forward at y = 1', () => {
    const v = moveFromInput({ x: 0, y: 1 }, 0)
    expect(v.z).toBeCloseTo(-WALK_SPEED)
  })
})

describe('joystickVector', () => {
  it('clamps to the unit disc, forward is up the screen', () => {
    const v = joystickVector(300, 0, 50)
    expect(v.x).toBeCloseTo(1)
    expect(joystickVector(0, -100, 50).y).toBeCloseTo(1)
    expect(Math.hypot(joystickVector(100, 100, 50).x, joystickVector(100, 100, 50).y)).toBeCloseTo(1)
  })
  it('has a dead zone', () => {
    expect(joystickVector(2, 2, 50)).toEqual({ x: 0, y: 0 })
    expect(joystickVector(0, 0, 0)).toEqual({ x: 0, y: 0 })
  })
})
