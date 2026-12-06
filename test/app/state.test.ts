import { describe, expect, it } from 'vitest'
import type { BotState, Snapshot, Task } from '@shared/protocol'
import { applyEvent, emptySnapshot } from '@/state/reducer'
import { counts, displayStatus } from '@/state/derive'
import { simulateDay } from '@/state/simulate'

const bot = (over: Partial<BotState>): BotState => ({ id: 'lead', name: 'Удирдагч', team: 'Стратеги', builtIn: true, status: 'idle', updatedAt: 0, arrived: true, ...over })
const task = (over: Partial<Task>): Task => ({ id: 't-1', bot: 'researcher', title: 'x', status: 'active', startedAt: 0, updatedAt: 0, ...over })

describe('applyEvent', () => {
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
