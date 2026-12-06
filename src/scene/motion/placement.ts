import { teamKey } from '@shared/bots'
import type { Snapshot, Task } from '@shared/protocol'
import type { Layout, RoomPlan, Seat, TablePlan } from '@/scene/building/layout'
import { displayStatus } from '@/state/derive'

/** Where every bot goes (spec §7, §8, §13). Pure: same input, same output; ties follow the snapshot's bot order. */
export interface Meeting { key: string; roomId: string; botIds: string[]; kind: 'handoff' | 'with' }
export interface PlaceContext { now: number; handoffs: { key: string; from: string; to: string }[]; seatedRoomId: string | null }
export interface Placement { spot: Record<string, Seat & { seated: boolean }>; meetings: Meeting[] }

const MEETING_ROOM = 'meeting'
const HANDOFF_FRESH_MS = 60_000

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

  // 1. Not arrived, 2. waiting: fixed before any meeting can claim them.
  let bench = 0
  for (const b of bots) {
    if (!b.arrived) {
      spot[b.id] = { pos: layout.outside, facing: Math.PI, seated: false }
      claimed.add(b.id)
    } else if (status.get(b.id) === 'waiting') {
      spot[b.id] = { ...layout.bench[Math.min(bench++, layout.bench.length - 1)], seated: true }
      claimed.add(b.id)
    }
  }
  const free = (id: string) => byId.has(id) && !claimed.has(id)

  // Seats of one table: own chairs by wing index, guests by guest chair then standing.
  const guestsUsed = new Map<string, number>()
  const sit = (id: string, roomId: string, ownWing: boolean, roomTable: TablePlan) => {
    const own = ownWing ? roomTable.chairs[chairIndex.get(id)!] : undefined
    if (own) return { ...own, seated: true }
    const g = guestsUsed.get(roomId) ?? 0
    guestsUsed.set(roomId, g + 1)
    const guests = roomTable.guestChairs
    if (g < guests.length) return { ...guests[g], seated: true }
    const stand = roomTable.standing
    return { ...stand[Math.min(g - guests.length, stand.length - 1)], seated: false }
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
    ids.forEach((id, i) => {
      spot[id] = roomId === MEETING_ROOM ? { ...table.chairs[i], seated: true } : sit(id, roomId, roomOf(id) === roomId, table)
      claimed.add(id)
    })
    meetings.push({ key, roomId, botIds: ids, kind })
  }

  // 3. Handoffs seen live: both bots must be here and not waiting.
  for (const h of ctx.handoffs) {
    if (h.from !== h.to && free(h.from) && free(h.to)) meet(h.key, 'handoff', h.from, [h.from, h.to])
  }
  // 4. Working-with: newest active task first; a bot sits in the newest task that lists it.
  const tasks = snapshot.tasks.filter((t) => t.status === 'active' && t.with?.length).map((t, i) => ({ t, i }))
  tasks.sort((a, b) => b.t.updatedAt - a.t.updatedAt || a.i - b.i)
  for (const { t } of tasks) {
    if (!free(t.bot) || status.get(t.bot) === 'stale') continue
    const ids = [t.bot, ...new Set((t.with ?? []).filter((id) => id !== t.bot && free(id)))]
    if (ids.length >= 2) meet(t.id, 'with', t.bot, ids)
  }

  // 5-7. The rest: gather, desk, lounge.
  const gatherRoom = ctx.seatedRoomId && roomPlan(ctx.seatedRoomId)?.kind === 'wing' ? roomPlan(ctx.seatedRoomId) : undefined
  let lounge = 0
  for (const b of bots) {
    if (claimed.has(b.id)) continue
    const s = status.get(b.id)
    const chair = gatherRoom?.table?.chairs[chairIndex.get(b.id)!]
    if (s === 'idle' && gatherRoom && roomOf(b.id) === gatherRoom.id && chair) spot[b.id] = { ...chair, seated: true }
    else if (s !== 'idle' && layout.desks[b.id]) spot[b.id] = { ...layout.desks[b.id], seated: true }
    else spot[b.id] = { ...layout.lounge[Math.min(lounge++, layout.lounge.length - 1)], seated: true }
  }
  return { spot, meetings }
}
