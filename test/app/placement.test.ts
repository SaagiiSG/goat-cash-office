import { describe, expect, it } from 'vitest'
import type { BotState, Snapshot, Task } from '@shared/protocol'
import { teamKey } from '@shared/bots'
import { buildLayout, type Layout, type Seat } from '@/scene/building/layout'
import { placeBots, visitSpot, type PlaceContext } from '@/scene/motion/placement'
import { createPlanner, segmentHitsRect } from '@/scene/motion/paths'

const NOW = 1_000_000
const bot = (id: string, team: string, over: Partial<BotState> = {}): BotState => ({ id, name: id, team, builtIn: false, status: 'idle', updatedAt: NOW, arrived: true, ...over })
const task = (id: string, owner: string, over: Partial<Task> = {}): Task => ({ id, bot: owner, title: id, status: 'active', startedAt: NOW, updatedAt: NOW, ...over })
const snap = (bots: BotState[], tasks: Task[] = []): Snapshot => ({ version: 't', bots, tasks, messages: [], feed: [], card: {}, tier: 'free', onboarding: 'done' }) as unknown as Snapshot
const layoutOf = (bots: BotState[]): Layout => {
  const m = new Map<string, { key: string; name: string; botIds: string[] }>()
  for (const b of bots) {
    const key = teamKey(b.team)
    const t = m.get(key) ?? { key, name: b.team, botIds: [] }
    t.botIds.push(b.id)
    m.set(key, t)
  }
  return buildLayout([...m.values()])
}
const ctx = (over: Partial<PlaceContext> = {}): PlaceContext => ({ now: NOW, handoffs: [], seatedRoomId: null, ...over })
const same = (a: Seat, b: Seat) => a.pos[0] === b.pos[0] && a.pos[2] === b.pos[2]
const room = (l: Layout, id: string) => l.rooms.find((r) => r.id === id)!
const isAt = (s: Seat, seats: Seat[]) => seats.some((c) => same(c, s))

const A = [bot('a1', 'Алфа'), bot('a2', 'Алфа'), bot('a3', 'Алфа')]
const B = [bot('b1', 'Бета'), bot('b2', 'Бета')]

describe('placeBots priority', () => {
  it('not arrived is outside, even when waiting or in a meeting', () => {
    const bots = [bot('a1', 'Алфа', { arrived: false, status: 'waiting' }), bot('a2', 'Алфа')]
    const l = layoutOf(bots)
    const p = placeBots(snap(bots), l, ctx())
    expect(p.spot.a1.pos).toEqual(l.outside)
    expect(p.spot.a1.seated).toBe(false)
  })
  it('waiting sits at its own desk', () => {
    const bots = A.map((b) => ({ ...b, status: 'waiting' as const }))
    const l = layoutOf(bots)
    const p = placeBots(snap(bots), l, ctx())
    for (const b of bots) {
      expect(p.spot[b.id].pos).toEqual(l.desks[b.id].pos)
      expect(p.spot[b.id].seated).toBe(true)
      expect(isAt(p.spot[b.id], l.bench)).toBe(false)
    }
  })
  it('a state change keeps the same chair', () => {
    const l = layoutOf([bot('a1', 'Алфа')])
    const at = (status: BotState['status']) => placeBots(snap([bot('a1', 'Алфа', { status })]), l, ctx()).spot.a1
    const first = at('idle')
    for (const s of ['working', 'waiting', 'error'] as const) {
      expect(at(s).pos).toEqual(first.pos)
      expect(at(s).facing).toEqual(first.facing)
    }
  })
  it('working, error, stale and idle all sit at their own desk', () => {
    const bots = [bot('a1', 'Алфа', { status: 'working' }), bot('a2', 'Алфа', { status: 'error' }), bot('a3', 'Алфа', { status: 'working', updatedAt: NOW - 700_000 }), bot('a4', 'Алфа')]
    const l = layoutOf(bots)
    const p = placeBots(snap(bots), l, ctx())
    for (const id of ['a1', 'a2', 'a3', 'a4']) expect(p.spot[id].pos).toEqual(l.desks[id].pos)
    for (const b of bots) expect(isAt(p.spot[b.id], l.lounge)).toBe(false)
  })
  it('a bot whose team changed sits in its new wing', () => {
    const bots = [bot('a1', 'Алфа', { status: 'working' }), bot('a2', 'Алфа'), bot('b1', 'Бета')]
    const moved = bots.map((b) => (b.id === 'a1' ? { ...b, team: 'Бета' } : b))
    const l = layoutOf(moved)
    const p = placeBots(snap(moved), l, ctx())
    expect(p.spot.a1.pos).toEqual(l.desks.a1.pos)
    const w = room(l, l.roomOfTeam[teamKey('Бета')])
    const mt = placeBots(snap(moved.map((b) => (b.id === 'a1' ? { ...b, status: 'idle' as const } : b)), []), l, ctx({ seatedRoomId: w.id }))
    expect(isAt(mt.spot.a1, w.table!.chairs)).toBe(true)
  })
})

describe('meetings', () => {
  it('waiting beats with, and the task keeps its with', () => {
    const bots = [bot('a1', 'Алфа', { status: 'waiting' }), bot('a2', 'Алфа', { status: 'working' })]
    const l = layoutOf(bots)
    const p = placeBots(snap(bots, [task('t1', 'a1', { status: 'waiting', with: ['a2'] })]), l, ctx())
    expect(p.meetings).toEqual([])
    expect(p.spot.a1.pos).toEqual(l.desks.a1.pos)
  })
  it('a waiting bot listed in a teammate\'s with stays at its desk, and no meeting forms', () => {
    const bots = [bot('a1', 'Алфа', { status: 'waiting' }), bot('a2', 'Алфа', { status: 'working', taskId: 't1' })]
    const l = layoutOf(bots)
    const p = placeBots(snap(bots, [task('t1', 'a2', { with: ['a1'] })]), l, ctx())
    expect(p.meetings).toEqual([])
    expect(p.spot.a1.pos).toEqual(l.desks.a1.pos)
  })
  it('two bots that each report the same task id (scoped for the second) still meet', () => {
    const bots = [...A, ...B]
    const l = layoutOf(bots)
    const working = bots.map((b) => (b.id === 'a1' ? { ...b, status: 'working' as const, taskId: 'shared' } : b.id === 'b1' ? { ...b, status: 'working' as const, taskId: 'b1:shared' } : b))
    const p = placeBots(snap(working, [task('shared', 'a1', { with: ['b1'] }), task('b1:shared', 'b1', { with: ['a1'] })]), l, ctx())
    expect(p.meetings).toHaveLength(1)
    expect(p.meetings[0]).toMatchObject({ kind: 'with', botIds: expect.arrayContaining(['a1', 'b1']) })
  })
  it('handoff beats with', () => {
    const bots = [...A.map((b) => ({ ...b, status: 'working' as const, taskId: 't1' })), ...B]
    const l = layoutOf(bots)
    const p = placeBots(snap(bots, [task('t1', 'a1', { with: ['a2', 'b1'] })]), l, ctx({ handoffs: [{ key: 'h', from: 'a1', to: 'a2' }] }))
    expect(p.meetings.map((m) => [m.key, m.kind, m.botIds])).toEqual([['h', 'handoff', ['a1', 'a2']]])
  })
  it('handoff skips a receiver that has not arrived or is waiting', () => {
    const bots = [bot('a1', 'Алфа'), bot('a2', 'Алфа', { arrived: false }), bot('a3', 'Алфа', { status: 'waiting' })]
    const l = layoutOf(bots)
    const p = placeBots(snap(bots), l, ctx({ handoffs: [{ key: 'h', from: 'a1', to: 'a2' }, { key: 'g', from: 'a1', to: 'a3' }, { key: 'u', from: 'a1', to: 'zz' }] }))
    expect(p.meetings).toEqual([])
  })
  it('same-team meeting sits at the wing table', () => {
    const bots = A.map((b) => ({ ...b, status: 'working' as const, taskId: 't1' }))
    const l = layoutOf(bots)
    const p = placeBots(snap(bots, [task('t1', 'a1', { with: ['a2', 'a3'] })]), l, ctx())
    const w = room(l, l.roomOfTeam[teamKey('Алфа')])
    expect(p.meetings).toEqual([{ key: 't1', roomId: w.id, botIds: ['a1', 'a2', 'a3'], kind: 'with' }])
    for (const id of ['a1', 'a2', 'a3']) expect(isAt(p.spot[id], w.table!.chairs)).toBe(true)
  })
  it('cross-team meeting uses the meeting room', () => {
    const bots = [...A, ...B].map((b) => ({ ...b, status: 'working' as const, taskId: 't1' }))
    const l = layoutOf(bots)
    const p = placeBots(snap(bots, [task('t1', 'a1', { with: ['b1'] })]), l, ctx())
    expect(p.meetings[0].roomId).toBe('meeting')
    for (const id of ['a1', 'b1']) expect(isAt(p.spot[id], room(l, 'meeting').table!.chairs)).toBe(true)
  })
  it('a second cross-team meeting goes to the owner table, extra guests standing', () => {
    const bots = [bot('a1', 'Алфа', { status: 'working', taskId: 't1' }), bot('a2', 'Алфа'), bot('b1', 'Бета'), bot('b2', 'Бета'), bot('c1', 'Гама', { status: 'working', taskId: 't2' }), bot('c2', 'Гама'), bot('c3', 'Гама'), bot('c4', 'Гама')]
    const l = layoutOf(bots)
    const tasks = [task('t1', 'a1', { with: ['b1'], updatedAt: NOW }), task('t2', 'c1', { with: ['a2', 'b2', 'c2', 'c3'], updatedAt: NOW - 5 })]
    const p = placeBots(snap(bots, tasks), l, ctx())
    expect(p.meetings.map((m) => m.roomId)).toEqual(['meeting', l.roomOfTeam[teamKey('Гама')]])
    const t = room(l, l.roomOfTeam[teamKey('Гама')]).table!
    expect(isAt(p.spot.c1, t.chairs)).toBe(true)
    expect(isAt(p.spot.a2, t.guestChairs)).toBe(true)
    expect(isAt(p.spot.b2, t.guestChairs)).toBe(true)
    expect(isAt(p.spot.c2, t.chairs)).toBe(true)
    expect(p.spot.c3.seated).toBe(true)
  })
  it('guests beyond the guest chairs stand', () => {
    const bots = [bot('a1', 'Алфа', { status: 'working', taskId: 't1' }), bot('b1', 'Бета'), bot('b2', 'Бета'), bot('c1', 'Гама', { status: 'working', taskId: 't2' }), bot('c2', 'Гама'), bot('d1', 'Дельта'), bot('d2', 'Дельта'), bot('d3', 'Дельта')]
    const l = layoutOf(bots)
    const tasks = [task('t1', 'a1', { with: ['b1'], updatedAt: NOW }), task('t2', 'c1', { with: ['b2', 'd1', 'd2', 'd3'], updatedAt: NOW - 5 })]
    const p = placeBots(snap(bots, tasks), l, ctx())
    const t = room(l, l.roomOfTeam[teamKey('Гама')]).table!
    const standing = ['b2', 'd1', 'd2', 'd3'].filter((id) => isAt(p.spot[id], t.standing))
    expect(standing.length).toBe(2)
    expect(standing.every((id) => !p.spot[id].seated)).toBe(true)
  })
  it('two active with tasks: the newest wins the shared bot', () => {
    const bots = [...A, ...B].map((b) => ({ ...b, status: 'working' as const, taskId: b.id === 'a1' ? 'old' : 'new' }))
    const l = layoutOf(bots)
    const tasks = [task('old', 'a1', { with: ['b1'], updatedAt: NOW - 10 }), task('new', 'b2', { with: ['b1', 'a3'], updatedAt: NOW })]
    const p = placeBots(snap(bots, tasks), l, ctx())
    expect(p.meetings.find((m) => m.botIds.includes('b1'))!.key).toBe('new')
    expect(p.meetings.filter((m) => m.botIds.includes('b1')).length).toBe(1)
    expect(p.spot.a1.pos).toEqual(l.desks.a1.pos)
  })
  it('unknown, not-arrived and waiting bots in with are skipped; a lone owner just works', () => {
    const bots = [bot('a1', 'Алфа', { status: 'working', taskId: 't1' }), bot('a2', 'Алфа', { arrived: false }), bot('a3', 'Алфа', { status: 'waiting' })]
    const l = layoutOf(bots)
    const p = placeBots(snap(bots, [task('t1', 'a1', { with: ['a2', 'zz', 'a3', 'a1'] })]), l, ctx())
    expect(p.meetings).toEqual([])
    expect(p.spot.a1.pos).toEqual(l.desks.a1.pos)
  })
  it('stale, done and error tasks hold no meeting', () => {
    const bots = A.map((b) => ({ ...b, status: 'working' as const, taskId: 't1' }))
    const l = layoutOf(bots)
    const stale = bots.map((b) => (b.id === 'a1' ? { ...b, updatedAt: NOW - 700_000 } : b))
    expect(placeBots(snap(stale, [task('t1', 'a1', { with: ['a2'] })]), l, ctx()).meetings).toEqual([])
    expect(placeBots(snap(bots, [task('t1', 'a1', { status: 'done', with: ['a2'] }), task('t2', 'a1', { status: 'error', with: ['a2'] })]), l, ctx()).meetings).toEqual([])
  })
  it('an active with task whose owner went idle, errored or moved to another task holds no meeting', () => {
    // a bot that forgets `done` leaves its task active; only its own status and task id say it stopped
    const l = layoutOf(A)
    const tasks = [task('t1', 'a1', { with: ['a2'] })]
    const owner = (over: Partial<BotState>) => A.map((b) => (b.id === 'a1' ? { ...b, ...over } : b))
    expect(placeBots(snap(owner({ status: 'working', taskId: 't1' }), tasks), l, ctx()).meetings).toHaveLength(1)
    for (const over of [{ status: 'idle', taskId: 't1' }, { status: 'error', taskId: 't1' }, { status: 'working', taskId: 't9' }] as const) {
      const p = placeBots(snap(owner(over), tasks), l, ctx())
      expect(p.meetings, JSON.stringify(over)).toEqual([])
      expect(isAt(p.spot.a2, room(l, l.roomOfTeam[teamKey('Алфа')]).table!.chairs), JSON.stringify(over)).toBe(false) // nor is the partner
    }
  })
})

describe('handoff seating', () => {
  const across = (l: Layout, roomId: string, a: Seat, b: Seat) => {
    const r = room(l, roomId).table!.rect
    const [mx, mz] = [(a.pos[0] + b.pos[0]) / 2, (a.pos[2] + b.pos[2]) / 2]
    expect(Math.cos(a.facing - b.facing)).toBeCloseTo(-1, 6) // they face each other
    expect(mx > r.minX && mx < r.maxX && mz > r.minZ && mz < r.maxZ).toBe(true) // the table is between them
  }
  it('a cross-team handoff sits across the meeting-room table', () => {
    const bots = [...A, ...B].map((b) => ({ ...b, status: 'working' as const }))
    const l = layoutOf(bots)
    const p = placeBots(snap(bots), l, ctx({ handoffs: [{ key: 'h', from: 'a1', to: 'b1' }] }))
    expect(p.meetings[0].roomId).toBe('meeting')
    across(l, 'meeting', p.spot.a1, p.spot.b1)
  })
  it('a same-team handoff sits across its wing table', () => {
    const bots = [bot('a1', 'Алфа'), bot('a2', 'Алфа', { status: 'working' })]
    const l = layoutOf(bots)
    const p = placeBots(snap(bots), l, ctx({ handoffs: [{ key: 'h', from: 'a1', to: 'a2' }] }))
    const w = l.roomOfTeam[teamKey('Алфа')]
    expect(p.meetings[0].roomId).toBe(w)
    across(l, w, p.spot.a1, p.spot.a2)
  })
  it('across from a near-side giver it borrows a colleague\'s chair, and that colleague gathers elsewhere', () => {
    // 6 in a wing: own chairs 0-3 are on the far side, 4-5 on the near side with the guest chairs
    const bots = Array.from({ length: 6 }, (_, i) => bot(`a${i}`, 'Алфа'))
    const l = layoutOf(bots)
    const w = l.roomOfTeam[teamKey('Алфа')]
    const p = placeBots(snap(bots), l, ctx({ handoffs: [{ key: 'h', from: 'a4', to: 'a5' }], seatedRoomId: w }))
    across(l, w, p.spot.a4, p.spot.a5)
    expect(isAt(p.spot.a5, room(l, w).table!.chairs.slice(0, 4))).toBe(true) // a far-side colleague's own chair
    const keys = Object.values(p.spot).map((s) => `${s.pos[0].toFixed(3)},${s.pos[2].toFixed(3)}`)
    expect(new Set(keys).size).toBe(6)
  })
})

describe('the team gathers', () => {
  it('only idle bots of the seated wing move to the table', () => {
    const bots = [bot('a1', 'Алфа'), bot('a2', 'Алфа', { status: 'working' }), bot('b1', 'Бета'), bot('a3', 'Алфа', { arrived: false })]
    const l = layoutOf(bots)
    const w = room(l, l.roomOfTeam[teamKey('Алфа')])
    const p = placeBots(snap(bots), l, ctx({ seatedRoomId: w.id }))
    expect(isAt(p.spot.a1, w.table!.chairs)).toBe(true)
    expect(p.spot.a2.pos).toEqual(l.desks.a2.pos)
    expect(p.spot.b1.pos).toEqual(l.desks.b1.pos)
    expect(p.spot.a3.pos).toEqual(l.outside)
  })
  // Chairs across the table face the member; `sideways` is the distance from the member's line to the screen.
  const facingMember = (t: NonNullable<ReturnType<typeof room>['table']>) => (s: Seat) => Math.cos(s.facing - t.memberChair.facing) < 0
  const sidewaysOf = (t: NonNullable<ReturnType<typeof room>['table']>) => (s: Seat) =>
    Math.abs((s.pos[0] - t.memberChair.pos[0]) * Math.cos(t.memberChair.facing) - (s.pos[2] - t.memberChair.pos[2]) * Math.sin(t.memberChair.facing))
  it('gathers across the table facing the member, leaving the chair opposite the member free', () => {
    const bots = [bot('a1', 'Алфа'), bot('a2', 'Алфа'), bot('a3', 'Алфа', { status: 'working' })]
    const l = layoutOf(bots)
    const w = room(l, l.roomOfTeam[teamKey('Алфа')])
    const t = w.table!
    const opposite = [...t.chairs, ...t.guestChairs].find((c) => facingMember(t)(c) && sidewaysOf(t)(c) < 0.01)
    expect(opposite).toBeDefined() // 3 bots + 2 guests: the far side has a middle chair
    const p = placeBots(snap(bots), l, ctx({ seatedRoomId: w.id }))
    for (const id of ['a1', 'a2']) {
      expect(isAt(p.spot[id], [...t.chairs, ...t.guestChairs])).toBe(true)
      expect(same(p.spot[id], opposite!), id).toBe(false)
      expect(facingMember(t)(p.spot[id]), id).toBe(true)
    }
    expect(same(p.spot.a1, p.spot.a2)).toBe(false)
  })
  it('in a big team the gathered take the facing chairs nearest the middle, so they stay in view', () => {
    const team6 = (idle: number) => Array.from({ length: 6 }, (_, i) => bot(`a${i}`, 'Алфа', { status: i < idle ? 'idle' : 'working' }))
    for (const idle of [2, 4]) {
      const bots = team6(idle)
      const l = layoutOf(bots)
      const w = room(l, l.roomOfTeam[teamKey('Алфа')])
      const t = w.table!
      const facing = [...t.chairs, ...t.guestChairs].filter(facingMember(t)).map(sidewaysOf(t)).sort((a, b) => a - b)
      expect(facing.length).toBe(4) // 6 bots + 2 guests: four chairs across the table
      const p = placeBots(snap(bots), l, ctx({ seatedRoomId: w.id }))
      const gathered = bots.slice(0, idle).map((b) => p.spot[b.id])
      for (const s of gathered) expect(facingMember(t)(s), `${idle} idle`).toBe(true) // no backs to the member while a facing chair is free
      expect(gathered.map(sidewaysOf(t)).sort((a, b) => a - b)).toEqual(facing.slice(0, idle).map((x) => expect.closeTo(x, 6)))
      expect(new Set(gathered.map((s) => s.pos.join())).size).toBe(idle)
    }
  })
  it('gathering still pulls idle bots of the seated wing, never waiting ones', () => {
    const bots = [bot('a1', 'Алфа'), bot('a2', 'Алфа', { status: 'waiting' })]
    const l = layoutOf(bots)
    const w = room(l, l.roomOfTeam[teamKey('Алфа')])
    const p = placeBots(snap(bots), l, ctx({ seatedRoomId: w.id }))
    expect(isAt(p.spot.a1, [...w.table!.chairs, ...w.table!.guestChairs])).toBe(true)
    expect(p.spot.a2.pos).toEqual(l.desks.a2.pos)
  })
  it('seated in the meeting room gathers nobody', () => {
    const l = layoutOf(A)
    const p = placeBots(snap(A), l, ctx({ seatedRoomId: 'meeting' }))
    A.forEach((b) => expect(p.spot[b.id].pos).toEqual(l.desks[b.id].pos))
  })
})

describe('crowding', () => {
  const crowd = (status: BotState['status']) => Array.from({ length: 24 }, (_, i) => bot(`x${i}`, i < 12 ? 'Алфа' : 'Бета', { status }))
  const distinct = (p: ReturnType<typeof placeBots>) => new Set(Object.values(p.spot).map((s) => `${s.pos[0].toFixed(3)},${s.pos[2].toFixed(3)}`)).size
  it('24 idle bots all get their own spot', () => {
    const bots = crowd('idle')
    const p = placeBots(snap(bots), layoutOf(bots), ctx())
    expect(distinct(p)).toBe(24)
  })
  it('24 waiting bots all get their own spot', () => {
    const bots = crowd('waiting')
    const p = placeBots(snap(bots), layoutOf(bots), ctx())
    expect(distinct(p)).toBe(24)
  })
  it('24 idle bots in one team gather at distinct chairs', () => {
    const bots = Array.from({ length: 24 }, (_, i) => bot(`x${i}`, 'Алфа'))
    const l = layoutOf(bots)
    const p = placeBots(snap(bots), l, ctx({ seatedRoomId: l.roomOfTeam[teamKey('Алфа')] }))
    expect(distinct(p)).toBe(24)
  })
  it('is deterministic', () => {
    const bots = crowd('idle')
    const l = layoutOf(bots)
    expect(placeBots(snap(bots), l, ctx())).toEqual(placeBots(snap(bots), l, ctx()))
  })
})

describe('a handoff to a waiting bot', () => {
  // four wings with different facings; the 8-bot team has two desk rows
  const bots = [...['Алфа', 'Алфа', 'Алфа', 'Алфа', 'Алфа', 'Алфа', 'Алфа', 'Алфа'], 'Бета', 'Бета', 'Бета', 'Гамма', 'Гамма', 'Дельта'].map((t, i) => bot(`b${i}`, t, { status: 'waiting' }))
  const l = layoutOf(bots)
  const desks = l.furniture.filter((f) => f.kind === 'desk').map((f) => f.rect)
  const BODY = 0.37 // a standing bot's radius, metres (the shell's 0.435 at BOT_SCALE 0.85)
  const HELMET = 0.47 // the helmet's fur ring, the widest part: two helmets this far apart from each other's centre just touch
  const planner = createPlanner(l)

  it('the giver stands clear of every desk and of every seated helmet, faces the waiting bot, and walks there from the wing door without crossing furniture', () => {
    for (const b of bots) {
      const seat = placeBots(snap(bots), l, ctx()).spot[b.id]
      expect(same(seat, l.desks[b.id]), b.id).toBe(true) // waiting at its own desk
      const v = visitSpot(seat, true)
      const [x, , z] = v.pos
      for (const r of desks) expect(x > r.maxX + BODY || x < r.minX - BODY || z > r.maxZ + BODY || z < r.minZ - BODY, `${b.id} clear of desk`).toBe(true)
      for (const d of Object.values(l.desks)) expect(Math.hypot(x - d.pos[0], z - d.pos[2]), `${b.id} helmets apart`).toBeGreaterThanOrEqual(2 * HELMET)
      const toBot = Math.atan2(seat.pos[0] - x, seat.pos[2] - z)
      expect(Math.cos(v.facing - toBot), `${b.id} faces the bot`).toBeCloseTo(1)
      const door = l.rooms.find((r) => r.kind === 'wing' && r.teamKeys.includes(teamKey(b.team)))!.door.pos
      const path = planner.planPath(door, v.pos)
      for (let i = 1; i < path.length; i++) for (const f of l.furniture) expect(segmentHitsRect(path[i - 1], path[i], f.rect), `${b.id} path`).toBe(false)
    }
  })
})
