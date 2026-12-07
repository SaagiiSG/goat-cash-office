import { teamKey } from '@shared/bots'
import type { Snapshot, Task } from '@shared/protocol'
import type { Layout, RoomPlan, Seat, TablePlan } from '@/scene/building/layout'
import { displayStatus } from '@/state/derive'

/**
 * Where every bot goes (spec §7, §8, §13). Pure: same input, same output; ties follow the snapshot's bot order.
 * §7's waiting-on-the-bench and idle-in-the-lounge are replaced by the desks rule: every arrived bot sits at its own desk
 * unless a meeting, a handoff or the gathering claims it (grokbotoffice/docs/2026-12-06-desks-design.md).
 */
export interface Meeting { key: string; roomId: string; botIds: string[]; kind: 'handoff' | 'with' }
export interface PlaceContext { now: number; handoffs: { key: string; from: string; to: string }[]; seatedRoomId: string | null }
export interface Placement { spot: Record<string, Seat & { seated: boolean }>; meetings: Meeting[] }

const MEETING_ROOM = 'meeting'
const HANDOFF_FRESH_MS = 60_000

const BENCH_VISIT = 0.8 // the giver stands this far in front of a waiting receiver's bench seat
// Beside a seat at a desk: half a desk pitch to the side and a step back, clear of both desks and of the seated helmets.
const DESK_VISIT = { side: 0.9, back: 0.4 }

/**
 * Where a giver stands to hand its envelope to a waiting receiver sitting at `seat`, facing it: at a desk, beside the
 * receiver on its free hand's side (the desk fills the space in front); on a bench, in front of it.
 */
export function visitSpot(seat: Seat, atDesk: boolean): Seat {
  const { pos, facing } = seat
  if (!atDesk) return { pos: [pos[0] + Math.sin(facing) * BENCH_VISIT, 0, pos[2] + Math.cos(facing) * BENCH_VISIT], facing: facing + Math.PI }
  const { side, back } = DESK_VISIT
  const [x, z] = [pos[0] - Math.cos(facing) * side - Math.sin(facing) * back, pos[2] + Math.sin(facing) * side - Math.cos(facing) * back]
  return { pos: [x, 0, z], facing: Math.atan2(pos[0] - x, pos[2] - z) }
}

/**
 * Handoffs that finished since the office opened, keyed by the finished task's id: the first call only remembers what is
 * already done (old handoffs aren't replayed), and one older than a minute is ignored.
 */
export function freshHandoffs(seen: Set<string> | null, tasks: Task[], now: number): { seen: Set<string>; fresh: PlaceContext['handoffs'] } {
  const done = tasks.filter((t) => t.status === 'done' && t.handoffTo)
  if (!seen) return { seen: new Set(done.map((t) => t.id)), fresh: [] }
  const fresh = done.filter((t) => !seen.has(t.id) && now - t.updatedAt < HANDOFF_FRESH_MS)
  return { seen: new Set([...seen, ...fresh.map((t) => t.id)]), fresh: fresh.map((t) => ({ key: t.id, from: t.bot, to: t.handoffTo! })) }
}

const SCREEN_LINE = 0.3 // gathered bots leave the chairs this close to the member's line to the screen until last among the facing ones
/**
 * Where the gathered team sits (§8): the chairs across the table, facing the member, nearest the middle first so everyone stays
 * in view, but off the member's line to the screen; then the chair on that line; then the ones beside the member, backs to the
 * camera. Ties keep the table's order.
 */
function gatherOrder(t: TablePlan): Seat[] {
  const mc = t.memberChair
  const sideways = (s: Seat) => Math.abs((s.pos[0] - mc.pos[0]) * Math.cos(mc.facing) - (s.pos[2] - mc.pos[2]) * Math.sin(mc.facing))
  const rank = (s: Seat) => (Math.cos(s.facing - mc.facing) >= 0 ? 2 : sideways(s) < SCREEN_LINE ? 1 : 0)
  return [...t.chairs, ...t.guestChairs].sort((a, b) => rank(a) - rank(b) || sideways(a) - sideways(b))
}

export function placeBots(snapshot: Snapshot, layout: Layout, ctx: PlaceContext): Placement {
  const bots = snapshot.bots
  const byId = new Map(bots.map((b) => [b.id, b]))
  const status = new Map(bots.map((b) => [b.id, displayStatus(b, ctx.now)]))
  const roomOf = (id: string) => layout.roomOfTeam[teamKey(byId.get(id)!.team)]
  const roomPlan = (id: string): RoomPlan | undefined => layout.rooms.find((r) => r.id === id)
  const chairIndex = new Map<string, number>() // a bot's own chair: its place among its wing's bots
  const wingCount = new Map<string, number>()
  for (const b of bots) {
    const w = layout.roomOfTeam[teamKey(b.team)]
    const i = wingCount.get(w) ?? 0
    chairIndex.set(b.id, i)
    wingCount.set(w, i + 1)
  }

  const spot: Placement['spot'] = {}
  const meetings: Meeting[] = []
  const claimed = new Set<string>()

  // 1. Not arrived, 2. waiting (at its own desk; the bench only if it has none): fixed before any meeting can claim them.
  let bench = 0
  for (const b of bots) {
    if (!b.arrived) {
      spot[b.id] = { pos: layout.outside, facing: Math.PI, seated: false }
      claimed.add(b.id)
    } else if (status.get(b.id) === 'waiting') {
      const own = layout.desks[b.id]
      spot[b.id] = { ...(own ?? layout.bench[Math.min(bench++, layout.bench.length - 1)]), seated: true }
      claimed.add(b.id)
    }
  }
  const free = (id: string) => byId.has(id) && !claimed.has(id)

  // Table seats taken so far: no two bots ever share one.
  const used = new Set<Seat>()
  const isFree = (seat: Seat | undefined): seat is Seat => !!seat && !used.has(seat)
  const take = (seat: Seat, seated: boolean) => (used.add(seat), { ...seat, seated })
  const ownChair = (id: string, roomId: string, t: TablePlan) => (roomOf(id) === roomId ? t.chairs[chairIndex.get(id)!] : undefined)
  // One bot at a table: its own chair in its own wing, else the first free chair (meeting room) or guest chair, else standing.
  const sit = (id: string, roomId: string, t: TablePlan) => {
    const seat = [ownChair(id, roomId, t), ...(roomId === MEETING_ROOM ? t.chairs : []), ...t.guestChairs].find(isFree)
    if (seat) return take(seat, true)
    return take(t.standing.find(isFree) ?? t.standing[t.standing.length - 1], false) // overflow shares the last spot; can't happen at the caps
  }
  // A handoff sits across the table so the envelope crosses it (§7): the giver in its own chair (any chair in the meeting
  // room), the receiver in the free seat facing it: its own chair, then a guest chair, then any chair, nearest first.
  const handoffSeats = (from: string, to: string, roomId: string, t: TablePlan) => {
    const all = [...t.chairs, ...t.guestChairs]
    const givers = roomId === MEETING_ROOM ? all : [ownChair(from, roomId, t), ...t.guestChairs]
    const rank = (r: Seat) => (r === ownChair(to, roomId, t) ? 0 : t.guestChairs.includes(r) ? 1 : 2)
    let best: { g: Seat; r: Seat; cost: number } | undefined
    for (const [gi, g] of givers.entries()) {
      if (!isFree(g)) continue
      for (const r of all) {
        if (r === g || !isFree(r) || Math.cos(g.facing - r.facing) > -0.99) continue
        const cost = (roomId === MEETING_ROOM ? 0 : gi) * 1e4 + rank(r) * 1e3 + Math.hypot(g.pos[0] - r.pos[0], g.pos[2] - r.pos[2])
        if (!best || cost < best.cost) best = { g, r, cost }
      }
    }
    return best && [take(best.g, true), take(best.r, true)]
  }
  const takenRooms = new Set<string>()
  const meet = (key: string, kind: Meeting['kind'], owner: string, ids: string[]) => {
    const wing = roomOf(owner)
    const oneTeam = ids.every((id) => roomOf(id) === wing)
    const meetingTable = roomPlan(MEETING_ROOM)?.table
    let roomId: string
    if (oneTeam) roomId = wing
    else if (meetingTable && !takenRooms.has(MEETING_ROOM) && ids.length <= meetingTable.chairs.length) roomId = MEETING_ROOM
    else roomId = wing
    takenRooms.add(roomId)
    const table = roomPlan(roomId)?.table
    if (!table) return
    const seats = kind === 'handoff' ? handoffSeats(ids[0], ids[1], roomId, table) : undefined
    ids.forEach((id, i) => {
      spot[id] = seats?.[i] ?? sit(id, roomId, table)
      claimed.add(id)
    })
    meetings.push({ key, roomId, botIds: ids, kind })
  }

  // 3. Handoffs seen live: both bots must be here and not waiting.
  for (const h of ctx.handoffs) {
    if (h.from !== h.to && free(h.from) && free(h.to)) meet(h.key, 'handoff', h.from, [h.from, h.to])
  }
  // 4. Working-with: newest active task first; a bot sits in the newest task that lists it. Only while the owner still works
  // on that task: bots often forget `done`, and idle, error or a newer task leaves the old one active.
  const tasks = snapshot.tasks.filter((t) => t.status === 'active' && t.with?.length).map((t, i) => ({ t, i }))
  tasks.sort((a, b) => b.t.updatedAt - a.t.updatedAt || a.i - b.i)
  for (const { t } of tasks) {
    if (!free(t.bot) || status.get(t.bot) !== 'working' || byId.get(t.bot)!.taskId !== t.id) continue
    const ids = [t.bot, ...new Set((t.with ?? []).filter((id) => id !== t.bot && free(id)))]
    if (ids.length >= 2) meet(t.id, 'with', t.bot, ids)
  }

  // 5-7. The rest: gather (the next free chair in gather order), else its own desk; the lounge only for a bot with no desk.
  const gatherRoom = ctx.seatedRoomId && roomPlan(ctx.seatedRoomId)?.kind === 'wing' ? roomPlan(ctx.seatedRoomId) : undefined
  const gatherSeats = gatherRoom?.table ? gatherOrder(gatherRoom.table) : []
  let lounge = 0
  for (const b of bots) {
    if (claimed.has(b.id)) continue
    const s = status.get(b.id)
    const chair = gatherSeats.find(isFree)
    if (s === 'idle' && gatherRoom && roomOf(b.id) === gatherRoom.id && chair) spot[b.id] = take(chair, true)
    else if (layout.desks[b.id]) spot[b.id] = { ...layout.desks[b.id], seated: true }
    else spot[b.id] = { ...layout.lounge[Math.min(lounge++, layout.lounge.length - 1)], seated: true }
  }
  return { spot, meetings }
}
