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
export interface Layout { rooms: RoomPlan[]; desks: Record<string, Seat>; lounge: Seat[]; bench: Seat[]; outside: Vec3; frontDoor: Vec3; customerLoop: Vec3[]; furniture: Rect[]; bounds: Rect; roomOfTeam: Record<string, string> }

type TeamIn = { key: string; name: string; botIds: string[] }

// Dimensions. Passages bots walk through stay at least 1.2 m clear.
// A bot sits with its back to the window wall, its desk `ahead` in front (as the old Desk), so it faces the room.
const DESK = { w: 1.4, d: 0.7, ahead: 0.85, pitch: 2.0, perRow: 6, firstRow: 1.2, rowPitch: 2.4, endGap: 1.4 }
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
const SCREEN = { y: 1.8, inset: 0.1 }
const LOUNGE = { sofa: 3, pitch: 0.7, seatOff: 1.0, back: [1.35, 1.55], table: [1.4, 0.7], w: 2.3, d: 3.1, gap: 1.3 }
const HALL = { perim: 1.6, open: 4.0, counter: [0.8, 3.0], plant: 0.6 }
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
function teamRoomShape(kind: 'wing' | 'meeting', bots: number) {
  const wing = kind === 'wing'
  const rows = wing ? Math.ceil(bots / DESK.perRow) : 0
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
  const furniture: Rect[] = []
  const desks = botIds.map((id, i): [string, Seat] => {
    const row = Math.floor(i / s.perRow)
    const inRow = Math.min(s.perRow, botIds.length - row * s.perRow)
    const u = ((i % s.perRow) - (inRow - 1) / 2) * DESK.pitch
    const v = DESK.firstRow + row * DESK.rowPitch
    furniture.push(rectAt(f, u - DESK.w / 2, u + DESK.w / 2, v + DESK.ahead - DESK.d / 2, v + DESK.ahead + DESK.d / 2))
    return [id, seatAt(f, u, v, 0, 1)]
  })
  const { farU, nearU, half } = s.table
  const tableV = s.vFar + TABLE.chairGap
  const rect = rectAt(f, -half, half, tableV, tableV + TABLE.d)
  furniture.push(rect)
  // chairs[i] is botIds[i]'s chair; guests take the last ones
  const seats = [...farU.map((u) => seatAt(f, u, s.vFar, 0, 1)), ...nearU.map((u) => seatAt(f, u, s.vNear, 0, -1))]
  const mid = tableV + TABLE.d / 2
  const standing = s.wing ? [-1, 1].flatMap((side) => [-1, 0, 1].map((k) => seatAt(f, side * (half + TABLE.standOut), mid + k * TABLE.standStep, -side, 0))) : []
  const table: TablePlan = { rect, chairs: seats.slice(0, seats.length - s.guests), guestChairs: seats.slice(seats.length - s.guests), memberChair: seatAt(f, 0, s.vNear, 0, -1), standing }
  const screen = seatAt(f, 0, SCREEN.inset, 0, 1, SCREEN.y)
  return { desks, furniture, table, screen, memberView: { pos: at(f, 0, s.vNear, EYE), target: at(f, 0, SCREEN.inset, SCREEN.y) } }
}

/** The hall: lounge groups (two sofas across a coffee table) on the west, the kitchen counter east, open floor between. */
function loungeGrid(n: number) {
  const groups = Math.max(1, Math.ceil(n / (2 * LOUNGE.sofa)))
  const rows = groups > 2 ? 2 : 1
  const cols = Math.ceil(groups / rows)
  return { groups, rows, w: cols * LOUNGE.w + (cols - 1) * LOUNGE.gap, d: rows * LOUNGE.d + (rows - 1) * LOUNGE.gap }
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
  const furniture: Rect[] = []
  for (let i = 0; i < g.groups; i++) {
    const gx = inner.minX + LOUNGE.w / 2 + Math.floor(i / g.rows) * (LOUNGE.w + LOUNGE.gap)
    const gz = cz + ((i % g.rows) - (g.rows - 1) / 2) * (LOUNGE.d + LOUNGE.gap)
    const [tw, td] = LOUNGE.table
    furniture.push(box(gx - tw / 2, gx + tw / 2, gz - td / 2, gz + td / 2))
    for (const side of [-1, 1]) {
      for (let k = 0; k < LOUNGE.sofa; k++) lounge.push({ pos: [gx + (k - (LOUNGE.sofa - 1) / 2) * LOUNGE.pitch, 0, gz + side * LOUNGE.seatOff], facing: side < 0 ? 0 : Math.PI })
      furniture.push(box(gx - LOUNGE.w / 2, gx + LOUNGE.w / 2, gz + side * LOUNGE.back[0], gz + side * LOUNGE.back[1])) // sofa back; the seat stays free to sit on
    }
  }
  const [counterD, counterL] = HALL.counter
  const pl = HALL.plant
  furniture.push(box(inner.maxX - counterD, inner.maxX, cz - counterL / 2, cz + counterL / 2), box(inner.maxX - pl, inner.maxX, inner.minZ, inner.minZ + pl), box(inner.maxX - pl, inner.maxX, inner.maxZ - pl, inner.maxZ))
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
  const furniture: Rect[] = []
  const x0 = BENCH.walkway + BENCH.gap
  for (let row = 0; row < s.rows; row++) {
    const z = r.minZ + BENCH.firstRow + row * BENCH.rowPitch
    for (const side of [-1, 1]) {
      for (let k = 0; k < BENCH.perSide; k++) bench.push({ pos: [side * (x0 + (k + 0.5) * BENCH.pitch), 0, z], facing: 0 })
      furniture.push(box(side * x0, side * (x0 + BENCH.perSide * BENCH.pitch), z - BENCH.back[0], z - BENCH.back[1])) // bench back
    }
  }
  const z = r.minZ + s.reception
  furniture.push(box(x0, x0 + RECEPTION.w, z - RECEPTION.d / 2, z + RECEPTION.d / 2), box(-x0 - HALL.plant, -x0, z - HALL.plant / 2, z + HALL.plant / 2))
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
    return { ...w, botIds, shape: teamRoomShape('wing', botIds.length) }
  })
  const wingAt = (slot: Slot) => wings.find((w) => w.slot === slot)
  const meeting = teamRoomShape('meeting', 0)
  const entrance = entranceShape(n)
  const need = hallNeed(n)
  // The hall is wide enough for the back and front rows to meet it, and deep enough for both side wings.
  const hw = Math.max(need.w, 2 * OV + Math.max(wingAt('N')?.shape.w ?? 0, entrance.w))
  const hd = Math.max(need.d, wingAt('W')?.shape.w ?? 0, wingAt('E')?.shape.w ?? 0)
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
  const furniture = [...hallStuff.furniture, ...entranceStuff.furniture]
  const teamRooms = [
    { ...roomAt('meeting', 'meeting', 'NW', mn.building.meeting, [], meeting.w, meeting.d), shape: meeting, botIds: [] as string[] },
    ...wings.map((w) => ({ ...roomAt(w.id, 'wing', w.slot, w.label, w.teams.map((t) => t.key), w.shape.w, w.shape.d), shape: w.shape, botIds: w.botIds })),
  ]
  for (const { plan, frame, shape, botIds } of teamRooms) {
    const f = furnishTeamRoom(frame, shape, botIds)
    rooms.push({ ...plan, table: f.table, screen: f.screen, memberView: f.memberView })
    desks.push(...f.desks)
    furniture.push(...f.furniture)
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
    bounds: box(Math.min(...rects.map((r) => r.minX)), Math.max(...rects.map((r) => r.maxX)), Math.min(...rects.map((r) => r.minZ)), Math.max(...rects.map((r) => r.maxZ))),
    roomOfTeam: Object.fromEntries(wings.flatMap((w) => w.teams.map((t) => [t.key, w.id]))),
  }
}
