import { DEFAULT_TEAM, teamKey } from '@shared/bots'
import { mn } from '@/i18n/mn'

/**
 * The atrium-and-wings building (spec §6, §13), built from the teams. Pure and deterministic.
 * Metres; y is up; the floor is y = 0; the front door is on the +z side (N = −z, S = +z, W = −x, E = +x).
 * Facing is a rotation about y: 0 looks toward +z.
 */
export type Vec3 = [number, number, number]
export type Slot = 'N' | 'W' | 'E' | 'SW' | 'SE' | 'NW' | 'NE' | 'S'
export type RoomKind = 'hall' | 'entrance' | 'wing' | 'meeting' | 'studio'
export interface Rect { minX: number; maxX: number; minZ: number; maxZ: number }
export interface Seat { pos: Vec3; facing: number } // facing = rotation about y
export interface WallSeg { a: [number, number]; b: [number, number]; kind: 'outer' | 'glass'; windows: boolean; door?: { center: [number, number]; width: number } }
export interface TablePlan { rect: Rect; chairs: Seat[]; guestChairs: Seat[]; memberChair: Seat; standing: Seat[] }
export interface RoomPlan { id: string; kind: RoomKind; slot: Slot | 'center'; rect: Rect; label: string; teamKeys: string[]; door: Seat; walls: WallSeg[]; table?: TablePlan; screen?: Seat; memberView?: { pos: Vec3; target: Vec3 } }
export type FurnitureKind = 'desk' | 'team-table' | 'meeting-table' | 'sofa' | 'coffee-table' | 'kitchen' | 'bench' | 'reception' | 'plant'
/**
 * A placed piece. `rect` is its footprint and a walking obstacle; for 'sofa' and 'bench' it is only the backrest, so the
 * seats in front of it (`lounge`, `bench`) stay free. `facing` (like Seat) is the way its user looks: a desk's bot, a
 * table's member chair, the sitters, whoever works the kitchen counter or the reception desk; 0 for coffee tables and plants.
 */
export interface FurniturePiece { kind: FurnitureKind; rect: Rect; roomId: string; facing: number }
export interface Layout { rooms: RoomPlan[]; desks: Record<string, Seat>; lounge: Seat[]; bench: Seat[]; outside: Vec3; frontDoor: Vec3; customerLoop: Vec3[]; furniture: FurniturePiece[]; board: Seat; bounds: Rect; roomOfTeam: Record<string, string> }

type TeamIn = { key: string; name: string; botIds: string[] }
type Piece = Omit<FurniturePiece, 'roomId'>

// Dimensions. Passages bots walk through stay at least 1.2 m clear.
// A bot sits with its back to the window wall, its desk `ahead` in front (as the old Desk), so it faces the room.
// Corner wings (SW, SE) keep shorter desk rows and grow deeper instead, so the building stays inside 40 × 40 m.
const DESK = { w: 1.4, d: 0.7, ahead: 0.85, pitch: 1.8, perRow: 6, cornerPerRow: 5, firstRow: 1.2, rowPitch: 2.4, endGap: 1.4 }
// Far chairs face the member across the table; near chairs sit beside the member; guests stand past the ends.
const TABLE = { d: 1.1, chairGap: 0.45, pitch: 0.8, minHalf: 1.0, aisle: 1.6, standOut: 0.9, standStep: 0.7, sideGap: 1.4 }
const GUESTS = 2
const MEETING_CHAIRS = 8
const HALL_AISLE = 1.6 // near chairs to the hall wall, where the door is
const MIN_ROOM_W = 7
const OV = 2.4 // corner rooms run this far along the hall's edge, enough for their door (spec §13)
const DOOR_W = 1.2
const FRONT_DOOR_W = 1.6
const EYE = 1.15 // seated eye height
const SCREEN = { y: 2.1, inset: 0.1 } // high enough that its text clears seated helmets from the seat camera, under the 2.8 m wall cap
// Sofa backs sit 1.2 m from the coffee table (back[0] − table depth / 2): the walking strip to the middle seats.
const LOUNGE = { sofa: 3, pitch: 0.7, seatOff: 1.1, back: [1.55, 1.75], table: [1.4, 0.7], w: 2.3, gap: 1.3 }
const LOUNGE_D = 2 * LOUNGE.back[1] // one group, back to back
const HALL = { perim: 1.6, open: 4.0, counter: [0.8, 3.0], plant: 0.6 }
// The business card board hangs on the hall's west wall, below the W wing; the hall keeps this much solid wall there for it.
const BOARD = { y: 1.7, bay: 2.9 }
const BENCH = { perSide: 4, pitch: 0.7, firstRow: 1.6, rowPitch: 1.9, walkway: 1.0, gap: 0.6, wallGap: 0.6, back: [0.55, 0.35] }
const RECEPTION = { w: 2.4, d: 0.7, frontAisle: 1.6 }
const EPS = 1e-6

const box = (x0: number, x1: number, z0: number, z1: number): Rect => ({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1) })

/** A room's own axes: origin mid-way along its window (screen) wall, v pointing into the room toward the hall, u along that wall. */
interface Frame { o: [number, number]; v: [number, number] }

function frameOf(r: Rect, v: [number, number]): Frame {
  const cx = (r.minX + r.maxX) / 2
  const cz = (r.minZ + r.maxZ) / 2
  const o: [number, number] = v[1] === 1 ? [cx, r.minZ] : v[1] === -1 ? [cx, r.maxZ] : v[0] === 1 ? [r.minX, cz] : [r.maxX, cz]
  return { o, v }
}
const uOf = ({ v }: Frame): [number, number] => [v[1], -v[0]]
function at(f: Frame, u: number, v: number, y = 0): Vec3 {
  const [ux, uz] = uOf(f)
  return [f.o[0] + u * ux + v * f.v[0], y, f.o[1] + u * uz + v * f.v[1]]
}
/** A seat at (u, v) facing the local direction (du, dv). */
function seatAt(f: Frame, u: number, v: number, du: number, dv: number, y = 0): Seat {
  const [ux, uz] = uOf(f)
  return { pos: at(f, u, v, y), facing: Math.atan2(du * ux + dv * f.v[0], du * uz + dv * f.v[1]) }
}
function rectAt(f: Frame, u0: number, u1: number, v0: number, v1: number): Rect {
  const a = at(f, u0, v0)
  const b = at(f, u1, v1)
  return box(a[0], b[0], a[2], b[2])
}

/** Chair offsets along a table: the far side, then the near side beside the member (who sits at 0). */
function tableSides(chairs: number) {
  const far = Math.ceil(chairs / 2)
  const near = chairs - far
  const farU = Array.from({ length: far }, (_, i) => (i - (far - 1) / 2) * TABLE.pitch)
  const nearU = Array.from({ length: near }, (_, k) => (k % 2 ? -1 : 1) * Math.ceil((k + 1) / 2) * TABLE.pitch)
  const half = Math.max(TABLE.minHalf, (far * TABLE.pitch) / 2, (Math.ceil(near / 2) + 0.5) * TABLE.pitch)
  return { farU, nearU, half }
}

/** Size of a wing (desks in rows along the window wall, then the team table) or of the meeting room (table only). */
function teamRoomShape(kind: 'wing' | 'meeting', bots: number, maxPerRow = DESK.perRow) {
  const wing = kind === 'wing'
  const rows = wing ? Math.ceil(bots / maxPerRow) : 0
  const perRow = rows ? Math.ceil(bots / rows) : 0
  const deskFront = rows ? DESK.firstRow + (rows - 1) * DESK.rowPitch + DESK.ahead + DESK.d / 2 : 0 // front edge of the last desk row
  const guests = wing ? GUESTS : 0
  const table = tableSides(wing ? bots + guests : MEETING_CHAIRS)
  const vFar = deskFront + TABLE.aisle
  const vNear = vFar + 2 * TABLE.chairGap + TABLE.d
  const deskRowW = perRow ? (perRow - 1) * DESK.pitch + DESK.w + 2 * DESK.endGap : 0
  const w = Math.max(MIN_ROOM_W, deskRowW, 2 * (table.half + (wing ? TABLE.standOut : 0) + TABLE.sideGap))
  return { wing, perRow, guests, table, vFar, vNear, w, d: vNear + HALL_AISLE }
}
type TeamRoomShape = ReturnType<typeof teamRoomShape>

function furnishTeamRoom(f: Frame, s: TeamRoomShape, botIds: string[]) {
  const furniture: Piece[] = []
  const desks = botIds.map((id, i): [string, Seat] => {
    const row = Math.floor(i / s.perRow)
    const inRow = Math.min(s.perRow, botIds.length - row * s.perRow)
    const u = ((i % s.perRow) - (inRow - 1) / 2) * DESK.pitch
    const v = DESK.firstRow + row * DESK.rowPitch
    const seat = seatAt(f, u, v, 0, 1)
    furniture.push({ kind: 'desk', rect: rectAt(f, u - DESK.w / 2, u + DESK.w / 2, v + DESK.ahead - DESK.d / 2, v + DESK.ahead + DESK.d / 2), facing: seat.facing })
    return [id, seat]
  })
  const { farU, nearU, half } = s.table
  const tableV = s.vFar + TABLE.chairGap
  const rect = rectAt(f, -half, half, tableV, tableV + TABLE.d)
  const memberChair = seatAt(f, 0, s.vNear, 0, -1)
  furniture.push({ kind: s.wing ? 'team-table' : 'meeting-table', rect, facing: memberChair.facing })
  // chairs[i] is botIds[i]'s chair; guests take the last ones
  const seats = [...farU.map((u) => seatAt(f, u, s.vFar, 0, 1)), ...nearU.map((u) => seatAt(f, u, s.vNear, 0, -1))]
  const mid = tableV + TABLE.d / 2
  const standing = s.wing ? [-1, 1].flatMap((side) => [-1, 0, 1].map((k) => seatAt(f, side * (half + TABLE.standOut), mid + k * TABLE.standStep, -side, 0))) : []
  const table: TablePlan = { rect, chairs: seats.slice(0, seats.length - s.guests), guestChairs: seats.slice(seats.length - s.guests), memberChair, standing }
  const screen = seatAt(f, 0, SCREEN.inset, 0, 1, SCREEN.y)
  return { desks, furniture, table, screen, memberView: { pos: at(f, 0, s.vNear, EYE), target: at(f, 0, SCREEN.inset, SCREEN.y) } }
}

/** The hall: lounge groups (two sofas across a coffee table) on the west, the kitchen counter east, open floor between. */
function loungeGrid(n: number) {
  const groups = Math.max(1, Math.ceil(n / (2 * LOUNGE.sofa)))
  const rows = groups > 2 ? 2 : 1
  const cols = Math.ceil(groups / rows)
  return { groups, rows, w: cols * LOUNGE.w + (cols - 1) * LOUNGE.gap, d: rows * LOUNGE_D + (rows - 1) * LOUNGE.gap }
}
function hallNeed(n: number) {
  const g = loungeGrid(n)
  const [counterD, counterL] = HALL.counter
  return { w: 2 * HALL.perim + g.w + LOUNGE.gap + HALL.open + LOUNGE.gap + counterD, d: 2 * HALL.perim + Math.max(g.d, counterL + 2 * (HALL.plant + 0.6)) }
}
function furnishHall(hall: Rect, n: number) {
  const g = loungeGrid(n)
  const p = HALL.perim // a walkway this wide runs inside every hall wall, past every door
  const inner = box(hall.minX + p, hall.maxX - p, hall.minZ + p, hall.maxZ - p)
  const cz = (inner.minZ + inner.maxZ) / 2
  const lounge: Seat[] = []
  const furniture: Piece[] = []
  for (let i = 0; i < g.groups; i++) {
    const gx = inner.minX + LOUNGE.w / 2 + Math.floor(i / g.rows) * (LOUNGE.w + LOUNGE.gap)
    const gz = cz + ((i % g.rows) - (g.rows - 1) / 2) * (LOUNGE_D + LOUNGE.gap)
    const [tw, td] = LOUNGE.table
    furniture.push({ kind: 'coffee-table', rect: box(gx - tw / 2, gx + tw / 2, gz - td / 2, gz + td / 2), facing: 0 })
    for (const side of [-1, 1]) {
      const facing = side < 0 ? 0 : Math.PI // both sofas face the coffee table
      for (let k = 0; k < LOUNGE.sofa; k++) lounge.push({ pos: [gx + (k - (LOUNGE.sofa - 1) / 2) * LOUNGE.pitch, 0, gz + side * LOUNGE.seatOff], facing })
      furniture.push({ kind: 'sofa', rect: box(gx - LOUNGE.w / 2, gx + LOUNGE.w / 2, gz + side * LOUNGE.back[0], gz + side * LOUNGE.back[1]), facing })
    }
  }
  const [counterD, counterL] = HALL.counter
  const pl = HALL.plant
  furniture.push(
    { kind: 'kitchen', rect: box(inner.maxX - counterD, inner.maxX, cz - counterL / 2, cz + counterL / 2), facing: Math.PI / 2 }, // worked from the open floor, looking east
    { kind: 'plant', rect: box(inner.maxX - pl, inner.maxX, inner.minZ, inner.minZ + pl), facing: 0 },
    { kind: 'plant', rect: box(inner.maxX - pl, inner.maxX, inner.maxZ - pl, inner.maxZ), facing: 0 },
  )
  const open = { minX: inner.minX + g.w + LOUNGE.gap, maxX: inner.maxX - counterD - LOUNGE.gap }
  const rx = (open.maxX - open.minX) / 2
  const rz = (inner.maxZ - inner.minZ) / 2
  const customerLoop = Array.from({ length: 16 }, (_, i): Vec3 => [open.minX + rx + Math.cos((i / 16) * Math.PI * 2) * rx, 0, cz + Math.sin((i / 16) * Math.PI * 2) * rz])
  return { lounge, furniture, customerLoop }
}

/** The entrance: a walkway from the front door to the hall door, bench rows either side, the reception desk at the front. */
function entranceShape(n: number) {
  const rows = Math.ceil(Math.max(4, n) / (2 * BENCH.perSide))
  const reception = BENCH.firstRow + rows * BENCH.rowPitch
  return { rows, reception, w: 2 * (BENCH.walkway + BENCH.gap + BENCH.perSide * BENCH.pitch + BENCH.wallGap), d: reception + RECEPTION.d / 2 + RECEPTION.frontAisle }
}
function furnishEntrance(r: Rect, s: ReturnType<typeof entranceShape>) {
  const bench: Seat[] = []
  const furniture: Piece[] = []
  const x0 = BENCH.walkway + BENCH.gap
  for (let row = 0; row < s.rows; row++) {
    const z = r.minZ + BENCH.firstRow + row * BENCH.rowPitch
    for (const side of [-1, 1]) {
      for (let k = 0; k < BENCH.perSide; k++) bench.push({ pos: [side * (x0 + (k + 0.5) * BENCH.pitch), 0, z], facing: 0 })
      furniture.push({ kind: 'bench', rect: box(side * x0, side * (x0 + BENCH.perSide * BENCH.pitch), z - BENCH.back[0], z - BENCH.back[1]), facing: 0 })
    }
  }
  const z = r.minZ + s.reception
  furniture.push(
    { kind: 'reception', rect: box(x0, x0 + RECEPTION.w, z - RECEPTION.d / 2, z + RECEPTION.d / 2), facing: 0 }, // worked from the hall side, looking at the front door
    { kind: 'plant', rect: box(-x0 - HALL.plant, -x0, z - HALL.plant / 2, z + HALL.plant / 2), facing: 0 },
  )
  return { bench, furniture }
}

type Door = NonNullable<WallSeg['door']>

/** Splits each edge of room i where neighbours start and stop: a hall side is glass (the room owns it), another room gets one solid wall, nothing outside is an outer wall with windows. Room 0 is the hall. */
function wallsOf(rects: Rect[], doors: Door[][], i: number): WallSeg[] {
  const r = rects[i]
  const edges = [
    { flat: true, at: r.minZ, lo: r.minX, hi: r.maxX, touch: (o: Rect) => o.maxZ },
    { flat: true, at: r.maxZ, lo: r.minX, hi: r.maxX, touch: (o: Rect) => o.minZ },
    { flat: false, at: r.minX, lo: r.minZ, hi: r.maxZ, touch: (o: Rect) => o.maxX },
    { flat: false, at: r.maxX, lo: r.minZ, hi: r.maxZ, touch: (o: Rect) => o.minX },
  ]
  const walls: WallSeg[] = []
  for (const e of edges) {
    const nbrs = rects
      .map((o, j) => ({ j, lo: Math.max(e.lo, e.flat ? o.minX : o.minZ), hi: Math.min(e.hi, e.flat ? o.maxX : o.maxZ) }))
      .filter((n) => n.j !== i && Math.abs(e.touch(rects[n.j]) - e.at) < EPS && n.hi - n.lo > EPS)
    const cuts = [e.lo, e.hi, ...nbrs.flatMap((n) => [n.lo, n.hi])].sort((a, b) => a - b)
    for (let k = 0; k + 1 < cuts.length; k++) {
      const [s, t] = [cuts[k], cuts[k + 1]]
      if (t - s < EPS) continue
      const n = nbrs.find((n) => n.lo <= (s + t) / 2 && (s + t) / 2 <= n.hi)
      if (n && (i === 0 || (n.j !== 0 && n.j < i))) continue // owned by the room on the other side
      const door = doors[i].find((d) => {
        const [along, across] = e.flat ? d.center : [d.center[1], d.center[0]]
        return Math.abs(across - e.at) < EPS && along > s && along < t
      })
      const a: [number, number] = e.flat ? [s, e.at] : [e.at, s]
      const b: [number, number] = e.flat ? [t, e.at] : [e.at, t]
      walls.push({ a, b, kind: n?.j === 0 ? 'glass' : 'outer', windows: !n, ...(door ? { door } : {}) })
    }
  }
  return walls
}

/** Where each slot sits around the hall h, which way its window wall faces (v points from it toward the hall), and its door on the hall. */
const SLOTS: Record<Slot, { v: [number, number]; place: (h: Rect, w: number, d: number) => Rect; door: (h: Rect, r: Rect) => [number, number] }> = {
  N: { v: [0, 1], place: (h, w, d) => box(-w / 2, w / 2, h.minZ - d, h.minZ), door: (h) => [0, h.minZ] },
  NW: { v: [0, 1], place: (h, w, d) => box(h.minX + OV - w, h.minX + OV, h.minZ - d, h.minZ), door: (h) => [h.minX + OV / 2, h.minZ] },
  NE: { v: [0, 1], place: (h, w, d) => box(h.maxX - OV, h.maxX - OV + w, h.minZ - d, h.minZ), door: (h) => [h.maxX - OV / 2, h.minZ] },
  W: { v: [1, 0], place: (h, w, d) => box(h.minX - d, h.minX, h.minZ, h.minZ + w), door: (h, r) => [h.minX, (r.minZ + r.maxZ) / 2] },
  E: { v: [-1, 0], place: (h, w, d) => box(h.maxX, h.maxX + d, h.minZ, h.minZ + w), door: (h, r) => [h.maxX, (r.minZ + r.maxZ) / 2] },
  SW: { v: [0, -1], place: (h, w, d) => box(h.minX + OV - w, h.minX + OV, h.maxZ, h.maxZ + d), door: (h) => [h.minX + OV / 2, h.maxZ] },
  SE: { v: [0, -1], place: (h, w, d) => box(h.maxX - OV, h.maxX - OV + w, h.maxZ, h.maxZ + d), door: (h) => [h.maxX - OV / 2, h.maxZ] },
  S: { v: [0, -1], place: (h, w, d) => box(-w / 2, w / 2, h.maxZ, h.maxZ + d), door: (h) => [0, h.maxZ] },
}
const FILL: Slot[] = ['N', 'W', 'E', 'SW', 'SE'] // team wings, in order; as many as MAX_WINGS

function assignWings(teams: TeamIn[]) {
  const wing = (slot: Slot, label: string, ts: TeamIn[], key = ts[0].key) => ({ slot, id: `wing:${key}`, label, teams: ts })
  if (teams.length <= FILL.length) return teams.map((t, i) => wing(FILL[i], t.name, [t]))
  // More teams than wings: the last wing is "Бусад", the default team's own wing, and holds every team from the 5th on.
  const other = teamKey(DEFAULT_TEAM)
  const own = teams.filter((t) => t.key !== other).slice(0, FILL.length - 1)
  const rest = teams.filter((t) => !own.includes(t))
  return [...own.map((t, i) => wing(FILL[i], t.name, [t])), wing(FILL[FILL.length - 1], DEFAULT_TEAM, rest, other)]
}

export function buildLayout(teams: TeamIn[]): Layout {
  const n = teams.reduce((sum, t) => sum + t.botIds.length, 0)
  const wings = assignWings(teams).map((w) => {
    const botIds = w.teams.flatMap((t) => t.botIds)
    const corner = w.slot === 'SW' || w.slot === 'SE'
    return { ...w, botIds, shape: teamRoomShape('wing', botIds.length, corner ? DESK.cornerPerRow : DESK.perRow) }
  })
  const wingAt = (slot: Slot) => wings.find((w) => w.slot === slot)
  const meeting = teamRoomShape('meeting', 0)
  const entrance = entranceShape(n)
  const need = hallNeed(n)
  // The hall is wide enough for the back and front rows to meet it, and deep enough for both side wings plus the board's bay.
  const westW = wingAt('W')?.shape.w ?? 0
  const hw = Math.max(need.w, 2 * OV + Math.max(wingAt('N')?.shape.w ?? 0, entrance.w))
  const hd = Math.max(need.d, westW ? westW + BOARD.bay : 0, wingAt('E')?.shape.w ?? 0)
  const hall = box(-hw / 2, hw / 2, -hd / 2, hd / 2)

  const roomAt = (id: string, kind: RoomKind, slot: Slot, label: string, teamKeys: string[], w: number, d: number) => {
    const s = SLOTS[slot]
    const rect = s.place(hall, w, d)
    const [dx, dz] = s.door(hall, rect)
    const plan: RoomPlan = { id, kind, slot, rect, label, teamKeys, door: { pos: [dx, 0, dz], facing: Math.atan2(-s.v[0], -s.v[1]) }, walls: [] }
    return { plan, frame: frameOf(rect, s.v) }
  }

  const hallStuff = furnishHall(hall, n)
  const front = roomAt('entrance', 'entrance', 'S', mn.building.entrance, [], entrance.w, entrance.d)
  const entranceStuff = furnishEntrance(front.plan.rect, entrance)
  const studio = roomAt('studio', 'studio', 'NE', mn.building.studio, [], meeting.w, meeting.d)
  studio.plan.screen = seatAt(studio.frame, 0, SCREEN.inset, 0, 1, SCREEN.y)
  const rooms: RoomPlan[] = [
    { id: 'hall', kind: 'hall', slot: 'center', rect: hall, label: mn.building.hall, teamKeys: [], door: { pos: [0, 0, hall.maxZ], facing: Math.PI }, walls: [] },
    front.plan,
    studio.plan,
  ]
  const desks: [string, Seat][] = []
  const inRoom = (roomId: string, pieces: Piece[]) => pieces.map((p): FurniturePiece => ({ ...p, roomId }))
  const furniture = [...inRoom('hall', hallStuff.furniture), ...inRoom('entrance', entranceStuff.furniture)]
  const teamRooms = [
    { ...roomAt('meeting', 'meeting', 'NW', mn.building.meeting, [], meeting.w, meeting.d), shape: meeting, botIds: [] as string[] },
    ...wings.map((w) => ({ ...roomAt(w.id, 'wing', w.slot, w.label, w.teams.map((t) => t.key), w.shape.w, w.shape.d), shape: w.shape, botIds: w.botIds })),
  ]
  for (const { plan, frame, shape, botIds } of teamRooms) {
    const f = furnishTeamRoom(frame, shape, botIds)
    rooms.push({ ...plan, table: f.table, screen: f.screen, memberView: f.memberView })
    desks.push(...f.desks)
    furniture.push(...inRoom(plan.id, f.furniture))
  }

  const frontDoor: Vec3 = [0, 0, front.plan.rect.maxZ]
  const rects = rooms.map((r) => r.rect)
  const doors = rooms.map((r): Door[] => (r.kind === 'hall' ? [] : [{ center: [r.door.pos[0], r.door.pos[2]], width: DOOR_W }]))
  doors[rooms.indexOf(front.plan)].push({ center: [frontDoor[0], frontDoor[2]], width: FRONT_DOOR_W })
  rooms.forEach((r, i) => (r.walls = wallsOf(rects, doors, i)))

  return {
    rooms,
    desks: Object.fromEntries(desks),
    lounge: hallStuff.lounge,
    bench: entranceStuff.bench,
    outside: [0, 0, frontDoor[2] + 2.5],
    frontDoor,
    customerLoop: hallStuff.customerLoop,
    furniture,
    // mid-way along the solid west wall below the W wing, facing into the hall
    board: { pos: [hall.minX, BOARD.y, (hall.minZ + westW + hall.maxZ) / 2], facing: Math.PI / 2 },
    bounds: box(Math.min(...rects.map((r) => r.minX)), Math.max(...rects.map((r) => r.maxX)), Math.min(...rects.map((r) => r.minZ)), Math.max(...rects.map((r) => r.maxZ))),
    roomOfTeam: Object.fromEntries(wings.flatMap((w) => w.teams.map((t) => [t.key, w.id]))),
  }
}
