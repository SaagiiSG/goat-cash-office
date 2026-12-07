import { statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { BotState, LiveEvent, Snapshot, Task } from '@shared/protocol'
import { applyEvent, emptySnapshot } from '@/state/reducer'
import { counts, displayStatus, teamsOf } from '@/state/derive'
import { shiftEvent, simulateDay } from '@/state/simulate'
import { buildLayout } from '@/scene/building/layout'
import { placeBots } from '@/scene/motion/placement'

const bot = (over: Partial<BotState>): BotState => ({ id: 'lead', name: 'Удирдагч', team: 'Стратеги', builtIn: true, status: 'idle', updatedAt: 0, arrived: true, reported: true, ...over })
const task = (over: Partial<Task>): Task => ({ id: 't-1', bot: 'researcher', title: 'x', status: 'active', startedAt: 0, updatedAt: 0, ...over })

describe('applyEvent', () => {
  it('leaves the snapshot as it is for an event type it does not know (a newer office), so an open tab never blanks', () => {
    const s = emptySnapshot()
    expect(applyEvent(s, { type: 'from-a-newer-office' } as unknown as LiveEvent)).toBe(s)
  })

  it('upserts a task by id instead of duplicating it', () => {
    let s: Snapshot = emptySnapshot()
    s = applyEvent(s, { type: 'task', task: task({ status: 'active' }) })
    s = applyEvent(s, { type: 'task', task: task({ status: 'done', result: 'ok', updatedAt: 5 }) })
    expect(s.tasks).toHaveLength(1)
    expect(s.tasks[0]).toMatchObject({ status: 'done', result: 'ok' })
  })

  it('keeps only the newest 200 feed items', () => {
    let s = emptySnapshot()
    for (let i = 1; i <= 250; i++) s = applyEvent(s, { type: 'feed', item: { id: i, at: i, bot: 'media', kind: 'step', text: String(i) } })
    expect(s.feed).toHaveLength(200)
    expect(s.feed[0].id).toBe(51)
    expect(s.feed.at(-1)?.id).toBe(250)
  })

  it('drops a bot on bot-removed', () => {
    const s = applyEvent(emptySnapshot(), { type: 'bot-removed', id: 'coach' })
    expect(s.bots.map((b) => b.id)).not.toContain('coach')
    expect(s.bots).toHaveLength(6)
  })

  it('stores the connect click time', () => {
    expect(applyEvent(emptySnapshot(), { type: 'connect', startedAt: 42 }).connectStartedAt).toBe(42)
  })

  it('replaces everything on a snapshot event', () => {
    const next = { ...emptySnapshot(), tier: 'T3' as const }
    expect(applyEvent(emptySnapshot(), { type: 'snapshot', snapshot: next })).toBe(next)
  })
})

describe('displayStatus', () => {
  it('turns a working bot stale after 10 minutes without a report', () => {
    const b = bot({ status: 'working', updatedAt: 0 })
    expect(displayStatus(b, 599_999)).toBe('working')
    expect(displayStatus(b, 600_001)).toBe('stale')
  })

  it('never marks a waiting bot stale', () => {
    expect(displayStatus(bot({ status: 'waiting', updatedAt: 0 }), 10_000_000)).toBe('waiting')
  })
})

describe('counts', () => {
  it('counts working, waiting and idle bots, with stale counted as working', () => {
    const s: Snapshot = {
      ...emptySnapshot(),
      bots: [
        bot({ id: 'lead', status: 'working', updatedAt: 1000 }),
        bot({ id: 'coach', status: 'working', updatedAt: 0 }),
        bot({ id: 'offer', status: 'waiting' }),
        bot({ id: 'media', status: 'idle' }),
        bot({ id: 'analyst', status: 'error' }),
      ],
    }
    expect(counts(s, 700_000)).toEqual({ working: 2, waiting: 1, idle: 1 })
  })
})

describe('simulateDay', () => {
  it('is deterministic for a seed', () => {
    expect(simulateDay(1)).toEqual(simulateDay(1))
  })

  it('covers waiting, error, a handoff and a finished result', () => {
    const tasks = simulateDay(1).flatMap((s) => (s.event.type === 'task' ? [s.event.task] : []))
    expect(tasks.some((t) => t.status === 'waiting' && t.question)).toBe(true)
    expect(tasks.some((t) => t.status === 'error')).toBe(true)
    expect(tasks.some((t) => t.handoffTo)).toBe(true)
    expect(tasks.some((t) => t.status === 'done' && t.result)).toBe(true)
  })

  it('plays in time order', () => {
    const times = simulateDay(7).map((s) => s.atMs)
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })
})

describe('teamsOf', () => {
  it('groups spellings of one team, built-in teams first, then new teams in snapshot order', () => {
    const bots = [
      bot({ id: 'sales', name: 'Борлуулагч', team: 'Борлуулалт', builtIn: false }),
      bot({ id: 'creative', team: 'Зар' }),
      bot({ id: 'lead', team: 'Стратеги' }),
      bot({ id: 'copy', team: 'зар ', builtIn: false }),
      bot({ id: 'seo', team: 'SEO', builtIn: false }),
    ]
    const teams = teamsOf(bots)
    expect(teams.map((t) => t.name)).toEqual(['Стратеги', 'Зар', 'Борлуулалт', 'SEO'])
    expect(teams[1].bots.map((b) => b.id)).toEqual(['creative', 'copy'])
    expect(teams[1].key).toBe('зар')
  })
})

describe('simulateDay with a non-GOAT bot', () => {
  const events = simulateDay(1).map((s) => s.event)
  it('adds the sales bot in its own team', () => {
    const sales = events.flatMap((e) => (e.type === 'bot' && e.bot.id === 'sales' ? [e.bot] : []))
    expect(sales.length).toBeGreaterThan(0)
    expect(sales[0]).toMatchObject({ name: 'Борлуулагч', team: 'Борлуулалт', builtIn: false })
  })
  it('holds a working-with meeting for at least 6 seconds (spec §10)', () => {
    // the office as the simulation leaves it at t, placed as the scene places it, with every handoff so far still on stage
    const placedAt = (seed: number, t: number) => {
      let s = emptySnapshot()
      for (const step of simulateDay(seed)) if (step.atMs <= t) s = applyEvent(s, step.event)
      const layout = buildLayout(teamsOf(s.bots).map((x) => ({ key: x.key, name: x.name, botIds: x.bots.map((b) => b.id) })))
      const handoffs = s.tasks.filter((x) => x.status === 'done' && x.handoffTo).map((x) => ({ key: x.id, from: x.bot, to: x.handoffTo! }))
      return placeBots(s, layout, { now: t, handoffs, seatedRoomId: null })
    }
    for (const seed of [0, 1, 3, 5, 999]) {
      const end = simulateDay(seed).at(-1)!.atMs
      let met = 0
      for (let t = 0; t <= end; t += 250) if (placedAt(seed, t).meetings.some((m) => m.kind === 'with')) met += 250
      expect(met, `seed ${seed}`).toBeGreaterThanOrEqual(6000)
    }
  })
  it('has a start with teammates, a handoff between teams and bots going idle', () => {
    const tasks = events.flatMap((e) => (e.type === 'task' ? [e.task] : []))
    const bots = events.flatMap((e) => (e.type === 'bot' ? [e.bot] : []))
    expect(tasks.some((t) => t.with?.length)).toBe(true)
    expect(tasks.some((t) => t.handoffTo && bots.find((b) => b.id === t.bot)?.team !== bots.find((b) => b.id === t.handoffTo)?.team)).toBe(true)
    expect(bots.some((b) => b.status === 'idle')).toBe(true)
  })
})

describe('customer profiles', () => {
  it('starts empty and a customers event replaces the list', () => {
    expect(emptySnapshot().customers).toEqual([])
    const c = { id: 'a', name: 'Ээж', by: 'researcher' as const, updatedAt: 1 }
    expect(applyEvent(emptySnapshot(), { type: 'customers', customers: [c] }).customers).toEqual([c])
  })

  it('customers.sh is executable like the other report scripts', () => {
    expect(statSync('bot-kit/skills/goat-office-report/customers.sh').mode & 0o111).not.toBe(0)
  })

  it('the simulated day shows demo profiles, one main', () => {
    const e = simulateDay(1).map((s) => s.event).find((x) => x.type === 'customers')
    expect(e?.type === 'customers' && e.customers.filter((c) => c.main)).toHaveLength(1)
  })

  it('dates the simulated profiles when the day starts, so the panel says "just now", not 1970', () => {
    const e = simulateDay(1).map((s) => s.event).find((x) => x.type === 'customers')!
    const shifted = shiftEvent(e, 5_000)
    expect(shifted.type === 'customers' && shifted.customers.map((c) => c.updatedAt)).toEqual(e.type === 'customers' && e.customers.map((c) => c.updatedAt + 5_000))
  })
})
