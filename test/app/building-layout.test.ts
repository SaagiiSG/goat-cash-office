import { describe, expect, it } from 'vitest'
import { buildLayout, type Layout, type Rect, type RoomPlan, type Seat } from '@/scene/building/layout'

type TeamIn = { key: string; name: string; botIds: string[] }
const team = (name: string, botIds: string[]): TeamIn => ({ key: name.trim().toLowerCase(), name, botIds })
/** Teams from bot counts: team i is "Баг i+1" with bots t<i>-<j>. */
const teams = (counts: number[]): TeamIn[] => counts.map((n, i) => team(`Баг ${i + 1}`, Array.from({ length: n }, (_, j) => `t${i}-${j}`)))
const GOAT = [team('Стратеги', ['lead', 'coach']), team('Зах зээл', ['researcher', 'offer']), team('Зар', ['creative', 'media', 'analyst'])]

const CASES: [string, TeamIn[]][] = [
  ['GOAT default', GOAT],
  ['12 bots / 5 teams', teams([2, 2, 3, 3, 2])],
  ['6 teams', teams([2, 2, 2, 2, 1, 1])],
  ['24 bots / 5 teams', teams([5, 5, 5, 5, 4])],
  ['24 bots / 1 team', teams([24])],
]

const EPS = 1e-6
const round = (x: number) => Math.round(x * 1e6) / 1e6
const wings = (l: Layout) => l.rooms.filter((r) => r.kind === 'wing')
const hallOf = (l: Layout) => l.rooms.find((r) => r.kind === 'hall')!
const roomOf = (l: Layout, key: string) => l.rooms.find((r) => r.id === l.roomOfTeam[key])!
const inRect = (x: number, z: number, r: Rect, margin = 0) => x >= r.minX + margin - EPS && x <= r.maxX - margin + EPS && z >= r.minZ + margin - EPS && z <= r.maxZ - margin + EPS
const strictlyIn = (x: number, z: number, r: Rect) => x > r.minX + EPS && x < r.maxX - EPS && z > r.minZ + EPS && z < r.maxZ - EPS
const overlap = (a: Rect, b: Rect) => Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > EPS && Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > EPS
const botsIn = (input: TeamIn[], room: RoomPlan) => input.filter((t) => room.teamKeys.includes(t.key)).flatMap((t) => t.botIds)

/** The edge two touching rects share, or null. */
function sharedEdge(a: Rect, b: Rect): { a: [number, number]; b: [number, number] } | null {
  const x0 = Math.max(a.minX, b.minX)
  const x1 = Math.min(a.maxX, b.maxX)
  const z0 = Math.max(a.minZ, b.minZ)
  const z1 = Math.min(a.maxZ, b.maxZ)
  if (Math.abs(z1 - z0) < EPS && x1 - x0 > EPS) return { a: [x0, z0], b: [x1, z0] }
  if (Math.abs(x1 - x0) < EPS && z1 - z0 > EPS) return { a: [x0, z0], b: [x0, z1] }
  return null
}

/** Does a door of this width, centred at c, fit on segment s? */
function doorOnSegment(c: [number, number], width: number, s: { a: [number, number]; b: [number, number] }): boolean {
  const h = width / 2
  if (Math.abs(s.a[1] - s.b[1]) < EPS) return Math.abs(c[1] - s.a[1]) < EPS && c[0] - h >= Math.min(s.a[0], s.b[0]) - EPS && c[0] + h <= Math.max(s.a[0], s.b[0]) + EPS
  return Math.abs(c[0] - s.a[0]) < EPS && c[1] - h >= Math.min(s.a[1], s.b[1]) - EPS && c[1] + h <= Math.max(s.a[1], s.b[1]) + EPS
}

const allSeats = (l: Layout): Seat[] => [
  ...Object.values(l.desks),
  ...l.rooms.flatMap((r) => (r.table ? [...r.table.chairs, ...r.table.guestChairs, r.table.memberChair, ...r.table.standing] : [])),
  ...l.lounge,
  ...l.bench,
]

describe('buildLayout', () => {
  it('GOAT default: wings at N, W, E; meeting room NW, studio NE, entrance S; nothing at SW or SE', () => {
    const l = buildLayout(GOAT)
    expect(wings(l).map((w) => w.slot)).toEqual(['N', 'W', 'E'])
    expect(wings(l).map((w) => w.label)).toEqual(['Стратеги', 'Зах зээл', 'Зар'])
    const slotsOf = (kind: RoomPlan['kind']) => l.rooms.filter((r) => r.kind === kind).map((r) => r.slot)
    expect(slotsOf('hall')).toEqual(['center'])
    expect(slotsOf('meeting')).toEqual(['NW'])
    expect(slotsOf('studio')).toEqual(['NE'])
    expect(slotsOf('entrance')).toEqual(['S'])
    expect(l.rooms.some((r) => r.slot === 'SW' || r.slot === 'SE')).toBe(false)

    const meeting = l.rooms.find((r) => r.kind === 'meeting')!
    expect(meeting.label).toBe('Хурлын өрөө')
    expect(meeting.table!.chairs).toHaveLength(8)
    expect(meeting.table!.memberChair).toBeDefined()
    expect(l.rooms.find((r) => r.kind === 'studio')!.label).toBe('Claude Studio · Тун удахгүй')

    for (const t of GOAT) {
      const room = roomOf(l, t.key)
      expect(room.kind, t.name).toBe('wing')
      expect(room.teamKeys).toEqual([t.key])
      for (const id of t.botIds) expect(inRect(l.desks[id].pos[0], l.desks[id].pos[2], room.rect), id).toBe(true)
    }
    expect(l.lounge.length).toBeGreaterThanOrEqual(7)
    expect(l.bench.length).toBeGreaterThanOrEqual(7)
  })

  it.each(CASES)('%s: every room shares an edge with the hall and its one hall door sits on that edge', (_, input) => {
    const l = buildLayout(input)
    const hall = hallOf(l)
    for (const room of l.rooms.filter((r) => r.kind !== 'hall')) {
      const edge = sharedEdge(room.rect, hall.rect)
      expect(edge, room.id).not.toBeNull()
      const hallDoors = room.walls.filter((w) => w.door && w.kind === 'glass')
      expect(hallDoors, room.id).toHaveLength(1)
      const door = hallDoors[0].door!
      expect(door.center[0]).toBeCloseTo(room.door.pos[0])
      expect(door.center[1]).toBeCloseTo(room.door.pos[2])
      expect(doorOnSegment(door.center, door.width, edge!), room.id).toBe(true)
      expect(room.walls.filter((w) => w.door).length, room.id).toBe(room.kind === 'entrance' ? 2 : 1)
    }
    // the front door is in the entrance's outer wall, and `outside` is beyond it
    const entrance = l.rooms.find((r) => r.kind === 'entrance')!
    const front = entrance.walls.find((w) => w.door && w.kind === 'outer')!
    expect(front.door!.center[0]).toBeCloseTo(l.frontDoor[0])
    expect(front.door!.center[1]).toBeCloseTo(l.frontDoor[2])
    expect(doorOnSegment(front.door!.center, front.door!.width, front)).toBe(true)
    for (const r of l.rooms) expect(inRect(l.outside[0], l.outside[2], r.rect), r.id).toBe(false)
  })

  it.each(CASES)('%s: rooms never overlap; furniture sits inside one room, clear of its walls and of other furniture', (_, input) => {
    const l = buildLayout(input)
    for (let i = 0; i < l.rooms.length; i++)
      for (let j = i + 1; j < l.rooms.length; j++) expect(overlap(l.rooms[i].rect, l.rooms[j].rect), `${l.rooms[i].id} × ${l.rooms[j].id}`).toBe(false)
    for (const { rect: f, kind, roomId } of l.furniture) {
      const homes = l.rooms.filter((r) => inRect(f.minX, f.minZ, r.rect, 0.3) && inRect(f.maxX, f.maxZ, r.rect, 0.3))
      expect(homes.map((r) => r.id), `${kind} ${JSON.stringify(f)}`).toEqual([roomId])
    }
    for (let i = 0; i < l.furniture.length; i++)
      for (let j = i + 1; j < l.furniture.length; j++) expect(overlap(l.furniture[i].rect, l.furniture[j].rect), `${i} × ${j}`).toBe(false)
    // the customer walks the open floor of the hall
    expect(l.customerLoop.length).toBeGreaterThan(3)
    for (const p of l.customerLoop) {
      expect(inRect(p[0], p[2], hallOf(l).rect, 0.6)).toBe(true)
      for (const f of l.furniture) expect(strictlyIn(p[0], p[2], f.rect)).toBe(false)
    }
    for (const r of l.rooms) expect(inRect(r.rect.minX, r.rect.minZ, l.bounds) && inRect(r.rect.maxX, r.rect.maxZ, l.bounds), r.id).toBe(true)
  })

  it('six teams: five wings, and the SE wing "Бусад" holds teams 5 and 6', () => {
    const six = teams([2, 2, 2, 2, 1, 1])
    const l = buildLayout(six)
    expect(wings(l).map((w) => w.slot)).toEqual(['N', 'W', 'E', 'SW', 'SE'])
    const se = wings(l).find((w) => w.slot === 'SE')!
    expect(se.label).toBe('Бусад')
    expect(se.teamKeys).toEqual([six[4].key, six[5].key])
    expect(l.roomOfTeam[six[4].key]).toBe(se.id)
    expect(l.roomOfTeam[six[5].key]).toBe(se.id)
    for (const id of botsIn(six, se)) expect(inRect(l.desks[id].pos[0], l.desks[id].pos[2], se.rect), id).toBe(true)
    expect(se.table!.chairs).toHaveLength(2)
  })

  it('the default team "Бусад" and the overflow wing are the same wing', () => {
    const input = [team('A', ['a1']), team('B', ['b1']), team('C', ['c1']), team('Бусад', ['x1']), team('D', ['d1']), team('E', ['e1'])]
    const l = buildLayout(input)
    expect(wings(l).filter((w) => w.label === 'Бусад')).toHaveLength(1)
    expect(roomOf(l, 'бусад').slot).toBe('SE')
    expect(l.roomOfTeam['e']).toBe(l.roomOfTeam['бусад'])
    expect(roomOf(l, 'd').slot).toBe('SW')
  })

  it.each([
    ['24 bots / 5 teams', teams([5, 5, 5, 5, 4])],
    ['24 bots / 1 team', teams([24])],
  ])('%s: each wing has a chair per bot, two guest chairs and a member chair; lounge and bench seat everyone', (_, input) => {
    const l = buildLayout(input)
    expect(Object.keys(l.desks)).toHaveLength(24)
    for (const w of wings(l)) {
      expect(w.table!.chairs, w.id).toHaveLength(botsIn(input, w).length)
      expect(w.table!.guestChairs, w.id).toHaveLength(2)
      expect(w.table!.memberChair, w.id).toBeDefined()
    }
    expect(l.lounge.length).toBeGreaterThanOrEqual(24)
    expect(l.bench.length).toBeGreaterThanOrEqual(24)
  })

  it('fits 40 × 40 m for every split of up to 24 bots into 1–5 teams', () => {
    // Room width isn't monotonic in bot count (desks split into rows), so check every split, not a few picked ones.
    function* splits(n: number, k: number): Generator<number[]> {
      if (k === 1) yield [n]
      else for (let a = 1; a <= n - k + 1; a++) for (const rest of splits(n - a, k - 1)) yield [a, ...rest]
    }
    const tooBig: string[] = []
    let count = 0
    for (let k = 1; k <= 5; k++)
      for (let n = k; n <= 24; n++)
        for (const counts of splits(n, k)) {
          const { bounds: b } = buildLayout(teams(counts))
          count++
          if (b.maxX - b.minX > 40 + EPS || b.maxZ - b.minZ > 40 + EPS) tooBig.push(`${counts}: ${(b.maxX - b.minX).toFixed(2)} × ${(b.maxZ - b.minZ).toFixed(2)}`)
        }
    expect(count).toBe(55454)
    expect(tooBig).toEqual([])
    expect(buildLayout(teams([1])).bench.length).toBeGreaterThanOrEqual(4)
  }, 30_000) // 55,454 layouts: ~3 s alone, past the 5 s default when both test projects run in parallel

  it.each(CASES)('%s: every furniture piece has a kind and a room; the card board hangs on a solid hall wall, facing in', (_, input) => {
    const l = buildLayout(input)
    const kinds = ['desk', 'team-table', 'meeting-table', 'sofa', 'coffee-table', 'kitchen', 'bench', 'reception', 'plant']
    const roomIds = new Set(l.rooms.map((r) => r.id))
    for (const p of l.furniture) {
      expect(kinds, JSON.stringify(p)).toContain(p.kind)
      expect(roomIds.has(p.roomId), p.roomId).toBe(true)
      expect(Number.isFinite(p.facing)).toBe(true)
    }
    expect(l.furniture.filter((p) => p.kind === 'desk')).toHaveLength(Object.keys(l.desks).length)
    expect(l.furniture.filter((p) => p.kind === 'team-table')).toHaveLength(wings(l).length)
    // the 2.3 m board fits on one of the hall's own (solid, outer) wall segments
    const hall = hallOf(l)
    const [bx, , bz] = l.board.pos
    const wall = hall.walls.find((w) => w.kind === 'outer' && doorOnSegment([bx, bz], 2.3, w))
    expect(wall, 'board on a solid hall wall').toBeDefined()
    expect(l.board.pos[1]).toBeGreaterThan(1)
    const ahead = [bx + Math.sin(l.board.facing), bz + Math.cos(l.board.facing)]
    expect(strictlyIn(ahead[0], ahead[1], hall.rect), 'board faces into the hall').toBe(true)
  })

  it.each(CASES)('%s: a 1.2 m walking strip runs between every sofa back and its coffee table', (_, input) => {
    const l = buildLayout(input)
    const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.minX - b.maxX, b.minX - a.maxX), Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ))
    const tables = l.furniture.filter((p) => p.kind === 'coffee-table')
    for (const sofa of l.furniture.filter((p) => p.kind === 'sofa')) expect(Math.min(...tables.map((t) => gap(sofa.rect, t.rect)))).toBeGreaterThanOrEqual(1.2 - EPS)
  })

  it.each(CASES)('%s: all seats are at least 0.6 m apart and none sits inside furniture', (_, input) => {
    const l = buildLayout(input)
    const seats = allSeats(l)
    for (let i = 0; i < seats.length; i++) {
      const [x, , z] = seats[i].pos
      for (let j = i + 1; j < seats.length; j++) expect(Math.hypot(x - seats[j].pos[0], z - seats[j].pos[2]), `${i} × ${j}`).toBeGreaterThanOrEqual(0.6 - EPS)
      for (const f of l.furniture) expect(strictlyIn(x, z, f.rect), `seat ${i}`).toBe(false)
    }
  })

  it.each(CASES)('%s: from the member chair the view crosses the table to the screen, with the team desks ahead', (_, input) => {
    const l = buildLayout(input)
    for (const room of l.rooms.filter((r) => r.table)) {
      const { memberChair: mc, rect: table } = room.table!
      const mv = room.memberView!
      const screen = room.screen!
      expect(mv.pos[0]).toBeCloseTo(mc.pos[0])
      expect(mv.pos[2]).toBeCloseTo(mc.pos[2])
      expect(mv.pos[1]).toBeCloseTo(1.15, 1)
      expect(mv.target).toEqual(screen.pos)
      // hung high so its text clears seated helmets from the seat camera; a 2.2 m 16:9 screen (+ bezel) stays under the 2.8 m wall cap
      expect(screen.pos[1]).toBeGreaterThanOrEqual(2.0)
      expect(screen.pos[1] + (2.2 * 9) / 16 / 2 + 0.03).toBeLessThan(2.8)
      const dx = screen.pos[0] - mc.pos[0]
      const dz = screen.pos[2] - mc.pos[2]
      const turn = Math.abs(Math.atan2(Math.sin(mc.facing - Math.atan2(dx, dz)), Math.cos(mc.facing - Math.atan2(dx, dz))))
      expect(turn, `${room.id} member faces the screen`).toBeLessThan(0.01)
      const crosses = Array.from({ length: 50 }, (_, i) => i / 49).some((t) => inRect(mc.pos[0] + dx * t, mc.pos[2] + dz * t, table))
      expect(crosses, `${room.id} view crosses the table`).toBe(true)
      for (const id of botsIn(input, room)) {
        const ex = l.desks[id].pos[0] - mc.pos[0]
        const ez = l.desks[id].pos[2] - mc.pos[2]
        const cos = (ex * dx + ez * dz) / (Math.hypot(ex, ez) * Math.hypot(dx, dz))
        expect(cos, `${id} in view from ${room.id}`).toBeGreaterThan(Math.cos((60 * Math.PI) / 180))
      }
    }
  })

  it('is deterministic', () => {
    expect(buildLayout(teams([3, 2, 4, 1, 2]))).toEqual(buildLayout(teams([3, 2, 4, 1, 2])))
  })

  it('moving one bot to another team keeps the other wings the same size with the same desk placement', () => {
    const before = teams([3, 4, 2, 1, 2])
    const after = structuredClone(before)
    const moved = after[0].botIds.pop()!
    after[1].botIds.push(moved) // the W wing grows longer, so the hall deepens
    const a = buildLayout(before)
    const b = buildLayout(after)
    const size = (r: Rect) => [round(r.maxX - r.minX), round(r.maxZ - r.minZ)]
    expect(size(hallOf(b).rect)).not.toEqual(size(hallOf(a).rect))
    const offset = (s: Seat, r: Rect) => [round(s.pos[0] - r.minX), round(s.pos[2] - r.minZ), round(s.facing)]
    for (const t of before.slice(2)) {
      const ra = roomOf(a, t.key)
      const rb = roomOf(b, t.key)
      expect(rb.slot).toBe(ra.slot)
      expect(size(rb.rect), t.name).toEqual(size(ra.rect))
      for (const id of t.botIds) expect(offset(b.desks[id], rb.rect), id).toEqual(offset(a.desks[id], ra.rect))
    }
    const r1 = roomOf(b, after[1].key)
    expect(inRect(b.desks[moved].pos[0], b.desks[moved].pos[2], r1.rect)).toBe(true)
  })
})
