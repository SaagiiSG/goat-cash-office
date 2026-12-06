import { describe, expect, it } from 'vitest'
import { createPlanner, segmentHitsRect } from '@/scene/motion/paths'
import { buildLayout, type Layout, type Rect as BRect, type Seat, type Vec3, type WallSeg } from '@/scene/building/layout'

const near = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]) < 1e-6

describe('customerLook', () => {
  it('reads the figure from the member’s words', async () => {
    const { customerLook } = await import('@/scene/customerLook')
    expect(customerLook('25-35 насны ээжүүд')).toBe('woman')
    expect(customerLook('Залуу эрэгтэйчүүд')).toBe('man')
    expect(customerLook('Оюутнууд')).toBe('neutral')
    expect(customerLook(undefined)).toBe('neutral')
  })
})

describe('overviewDistance', () => {
  const goat = { minX: -15.85, maxX: 15.85, minZ: -12.55, maxZ: 10.4 }
  it('backs the camera off on narrow screens so the whole office fits', async () => {
    const { overviewDistance } = await import('@/scene/CameraRig')
    expect(overviewDistance(goat, 1.6, 40)).toBeLessThan(overviewDistance(goat, 1.0, 40))
    expect(overviewDistance(goat, 1.6, 40)).toBeGreaterThan(18)
  })
  it('backs off further for a bigger building', async () => {
    const { overviewDistance } = await import('@/scene/CameraRig')
    const big = { minX: -19, maxX: 19, minZ: -18, maxZ: 18 }
    expect(overviewDistance(big, 1.6, 40)).toBeGreaterThan(overviewDistance(goat, 1.6, 40))
  })
})

type TeamIn = { key: string; name: string; botIds: string[] }
const team = (name: string, botIds: string[]): TeamIn => ({ key: name.toLowerCase(), name, botIds })
const teams = (counts: number[]): TeamIn[] => counts.map((n, i) => team(`Баг ${i + 1}`, Array.from({ length: n }, (_, j) => `t${i}-${j}`)))
const GOAT = [team('Стратеги', ['lead', 'coach']), team('Зах зээл', ['researcher', 'offer']), team('Зар', ['creative', 'media', 'analyst'])]
const CASES: [string, TeamIn[]][] = [
  ['GOAT default', GOAT],
  ['12 bots / 5 teams', teams([2, 2, 3, 3, 2])],
  ['24 bots / 6 teams', teams([4, 4, 4, 4, 4, 4])],
]

/** Solid pieces of a wall: the segment minus its door gap, as hairline rects. */
function solids(w: WallSeg): BRect[] {
  const h = 0.01
  const horiz = Math.abs(w.a[1] - w.b[1]) < 1e-6
  const [lo, hi] = horiz ? [Math.min(w.a[0], w.b[0]), Math.max(w.a[0], w.b[0])] : [Math.min(w.a[1], w.b[1]), Math.max(w.a[1], w.b[1])]
  const spans: [number, number][] = w.door
    ? (() => {
        const c = horiz ? w.door.center[0] : w.door.center[1]
        return [[lo, c - w.door.width / 2], [c + w.door.width / 2, hi]]
      })()
    : [[lo, hi]]
  return spans
    .filter(([a, b]) => b - a > 1e-6)
    .map(([a, b]) => (horiz ? { minX: a, maxX: b, minZ: w.a[1] - h, maxZ: w.a[1] + h } : { minX: w.a[0] - h, maxX: w.a[0] + h, minZ: a, maxZ: b }))
}
const shrink = (r: BRect, d: number): BRect => ({ minX: r.minX + d, maxX: r.maxX - d, minZ: r.minZ + d, maxZ: r.maxZ - d })

function targets(l: Layout): Vec3[] {
  return [
    ...Object.values(l.desks),
    ...l.rooms.flatMap((r) => (r.table ? [...r.table.chairs, ...r.table.guestChairs, r.table.memberChair] : [])),
    ...l.lounge,
    ...l.bench,
  ].map((s) => s.pos)
}

describe.each(CASES)('createPlanner on %s', (_name, input) => {
  const layout = buildLayout(input)
  const planner = createPlanner(layout)
  const walls = layout.rooms.flatMap((r) => r.walls).flatMap(solids)
  const furniture = layout.furniture.map((f) => shrink(f.rect, 0.05))
  const goals = targets(layout)
  const walk = (from: Vec3, to: Vec3) => {
    const path = planner.planPath(from, to)
    expect(near(path[0], from)).toBe(true)
    expect(near(path.at(-1)!, to)).toBe(true)
    for (let i = 1; i < path.length; i++) {
      const bad = [...walls, ...furniture].some((r) => segmentHitsRect(path[i - 1], path[i], r))
      if (bad) throw new Error(`path ${from.join(',')} → ${to.join(',')} crosses an obstacle between ${path[i - 1]} and ${path[i]}`)
    }
  }
  const desks = Object.values(layout.desks)
  const meeting = layout.rooms.find((r) => r.kind === 'meeting')!.table!

  it('walks from outside to every seat through doors, around furniture', () => {
    expect(goals.length).toBeGreaterThan(0)
    for (const to of goals) walk(layout.outside, to)
  })

  it('walks seat to seat: a desk to its bench seat, a lounge seat and the meeting table, and back', () => {
    desks.forEach((d, i) => {
      const pairs: [Seat, Seat][] = [
        [d, layout.bench[i % layout.bench.length]],
        [d, layout.lounge[i % layout.lounge.length]],
        [d, meeting.chairs[i % meeting.chairs.length]],
      ]
      for (const [a, b] of pairs) {
        walk(a.pos, b.pos)
        walk(b.pos, a.pos)
      }
    })
  })

  it('reaches every standing spot around the team tables from a desk', () => {
    const standing = layout.rooms.flatMap((r) => r.table?.standing ?? [])
    expect(standing.length).toBeGreaterThan(0)
    for (const s of standing) walk(desks[0].pos, s.pos)
  })

  it('returns exactly [from, to] on a clear straight line', () => {
    const a: Vec3 = [layout.outside[0], 0, layout.outside[2]]
    const b: Vec3 = [a[0] + 0.5, 0, a[2]]
    expect(planner.planPath(a, b)).toEqual([a, b])
  })

  it('caches the planner per layout object', () => {
    expect(createPlanner(layout)).toBe(planner)
  })
})
