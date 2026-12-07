import { describe, expect, it } from 'vitest'
import { buildLayout, type Layout, type Vec3 } from '@/scene/building/layout'
import { customerStyle } from '@/scene/customerLook'
import { customerSpots, type CustomerSpot } from '@/scene/motion/customerSpots'
import { createPlanner } from '@/scene/motion/paths'
import { MAX_CUSTOMERS } from '@/state/derive'

type TeamIn = { key: string; name: string; botIds: string[] }
const team = (name: string, botIds: string[]): TeamIn => ({ key: name.toLowerCase(), name, botIds })
const teams = (counts: number[]): TeamIn[] => counts.map((n, i) => team(`Баг ${i + 1}`, Array.from({ length: n }, (_, j) => `t${i}-${j}`)))
const GOAT = [team('Стратеги', ['lead', 'coach']), team('Зах зээл', ['researcher', 'offer']), team('Зар', ['creative', 'media', 'analyst'])]
// The last number: how close a still avatar may come to a lane. A hall with five wings is lanes from wall to wall (measured),
// so there they take the quietest spots; with up to three wings every one is clear.
const CASES: [string, TeamIn[], number][] = [
  ['GOAT default', GOAT, 1.0],
  ['one bot', teams([1]), 0.75],
  ['two teams of 3', teams([3, 3]), 0.75],
  ['12 bots / 5 teams', teams([2, 2, 3, 3, 2]), 0.6],
  ['24 bots / 6 teams', teams([4, 4, 4, 4, 4, 4]), 0.6],
]

const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2])
function segDist(p: Vec3, a: Vec3, b: Vec3) {
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]]
  const len2 = dx * dx + dz * dz
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / len2)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[2] - a[2] - t * dz)
}

/** The bots' lanes through the hall: between every pair of doors they use (entrance, wings, meeting room), and in from outside to every desk. */
function botPaths(l: Layout): Vec3[][] {
  const planner = createPlanner(l)
  const doors = l.rooms.filter((r) => r.kind === 'entrance' || r.kind === 'wing' || r.kind === 'meeting').map((r) => r.door.pos)
  return [...doors.flatMap((a) => doors.filter((b) => b !== a).map((b) => planner.planPath(a, b))), ...Object.values(l.desks).map((d) => planner.planPath(l.outside, d.pos))]
}

const DOOR = 1.5
const MEMBER = 1.0

describe.each(CASES)('customerSpots on %s', (_name, input, laneClear) => {
  const layout = buildLayout(input)
  const hall = layout.rooms.find((r) => r.kind === 'hall')!.rect
  const segments = botPaths(layout).flatMap((p) => p.slice(1).map((q, i): [Vec3, Vec3] => [p[i], q]))
  const doors = layout.rooms.filter((r) => r.kind !== 'hall').map((r) => r.door.pos)
  const members = layout.rooms.flatMap((r) => (r.table ? [r.table.memberChair.pos] : []))
  const isLounge = (s: CustomerSpot) => layout.lounge.some((l) => flat(l.pos, s.pos) < 1e-6)

  const expectClear = (spots: CustomerSpot[]) => {
    for (const s of spots) {
      const at = `${s.action} at ${s.pos[0].toFixed(2)},${s.pos[2].toFixed(2)}`
      expect(s.pos[0] > hall.minX && s.pos[0] < hall.maxX && s.pos[2] > hall.minZ && s.pos[2] < hall.maxZ, `${at} in the hall`).toBe(true)
      const near = Math.min(...segments.map(([a, b]) => segDist(s.pos, a, b)))
      expect(near, `${at} off the bots' lanes`).toBeGreaterThanOrEqual(laneClear)
      for (const d of doors) expect(flat(s.pos, d), `${at} off the door at ${d[0]},${d[2]}`).toBeGreaterThanOrEqual(DOOR)
      for (const m of members) expect(flat(s.pos, m), `${at} off the member's seat`).toBeGreaterThanOrEqual(MEMBER)
      if (s.action === 'sit') expect(isLounge(s), `${at} on a hall sofa seat`).toBe(true)
      else for (const f of layout.furniture) {
        const r = f.rect
        expect(s.pos[0] < r.minX - 0.3 || s.pos[0] > r.maxX + 0.3 || s.pos[2] < r.minZ - 0.3 || s.pos[2] > r.maxZ + 0.3, `${at} clear of the ${f.kind}`).toBe(true)
      }
    }
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) expect(flat(spots[i].pos, spots[j].pos), `${i} and ${j} apart`).toBeGreaterThanOrEqual(1.2)
  }

  it('places all 6: the main walks the loop, every other one holds a still spot off the lanes, doors and member seats', () => {
    const spots = customerSpots(layout, MAX_CUSTOMERS, { main: true, reducedMotion: false })
    expect(spots).toHaveLength(MAX_CUSTOMERS)
    expect(spots[0].action).toBe('walk')
    expect(spots[0].pos).toEqual(layout.customerLoop[0])
    expect(spots.slice(1).map((s) => s.action)).not.toContain('walk')
    expectClear(spots.slice(1))
  })

  it('with reduced motion nobody walks: all six are still, and clear', () => {
    const spots = customerSpots(layout, 6, { main: true, reducedMotion: true })
    expect(spots).toHaveLength(6)
    expect(spots.map((s) => s.action)).not.toContain('walk')
    expectClear(spots)
  })

  it('with no main customer nobody walks: the other kinds sit or stand, clear', () => {
    const spots = customerSpots(layout, 3, { main: false, reducedMotion: false })
    expect(spots).toHaveLength(3)
    expect(spots.map((s) => s.action)).not.toContain('walk')
    expectClear(spots)
  })

  it('a new profile never moves the ones already there', () => {
    for (const main of [true, false])
      for (const reducedMotion of [false, true]) expect(customerSpots(layout, 3, { main, reducedMotion })).toEqual(customerSpots(layout, 6, { main, reducedMotion }).slice(0, 3))
  })
})

describe('customerSpots', () => {
  it('in the GOAT office some sit on a hall sofa and some stand with a phone', () => {
    const actions = customerSpots(buildLayout(GOAT), 6, { main: true, reducedMotion: false }).map((s) => s.action)
    expect(actions).toContain('sit')
    expect(actions).toContain('phone')
  })
  it('places nobody for no profiles', () => {
    expect(customerSpots(buildLayout(GOAT), 0, { main: true, reducedMotion: false })).toEqual([])
  })
})

describe('customerStyle', () => {
  it('gives six profiles six body colours, and reads the figure from their words', () => {
    const styles = Array.from({ length: 6 }, (_, i) => customerStyle('Оюутан', i))
    expect(new Set(styles.map((s) => s.body)).size).toBe(6)
    expect(customerStyle('Ажилтай залуу ээж', 0).figure).toBe('woman')
    expect(customerStyle('Залуу эрэгтэй', 1).figure).toBe('man')
    expect(customerStyle(undefined, 2).figure).toBe('neutral')
  })
  it('keeps two women apart by their hair', () => {
    expect(customerStyle('ээж', 0).hair).not.toBe(customerStyle('ээж', 1).hair)
  })
})
