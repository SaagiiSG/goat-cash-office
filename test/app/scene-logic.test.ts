import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BotState, Task } from '@shared/protocol'
import { layoutKey } from '@/scene/building/useLayout'
import { freshHandoffs } from '@/scene/motion/placement'
import { FADE_MS, useFadedLayout } from '@/scene/useFadedLayout'

const NOW = 1_000_000
const done = (id: string, bot: string, to: string, updatedAt = NOW): Task => ({ id, bot, title: id, status: 'done', startedAt: updatedAt - 1000, updatedAt, handoffTo: to })

describe('freshHandoffs', () => {
  it('ignores handoffs already finished when the office opens', () => {
    const first = freshHandoffs(null, [done('t1', 'a', 'b')], NOW)
    expect(first.fresh).toEqual([])
    expect(freshHandoffs(first.seen, [done('t1', 'a', 'b')], NOW + 100).fresh).toEqual([])
  })

  it('reports a handoff that finished after load, once, keyed by the task id', () => {
    const first = freshHandoffs(null, [], NOW)
    const tasks = [done('t2', 'researcher', 'creative', NOW + 500), { ...done('t3', 'a', 'b', NOW + 500), handoffTo: undefined }]
    const next = freshHandoffs(first.seen, tasks, NOW + 600)
    expect(next.fresh).toEqual([{ key: 't2', from: 'researcher', to: 'creative' }])
    expect(freshHandoffs(next.seen, tasks, NOW + 700).fresh).toEqual([])
  })

  it('ignores handoffs older than 60 s and tasks that are not done', () => {
    const first = freshHandoffs(null, [], NOW)
    const tasks = [done('old', 'a', 'b', NOW - 61_000), { ...done('live', 'a', 'b'), status: 'active' as const }]
    expect(freshHandoffs(first.seen, tasks, NOW).fresh).toEqual([])
  })
})

describe('layoutKey', () => {
  const bot = (id: string, team: string, over: Partial<BotState> = {}): BotState => ({ id, name: id, team, builtIn: false, status: 'idle', updatedAt: NOW, arrived: true, ...over })
  const bots = [bot('a1', 'Алфа'), bot('b1', 'Бета')]

  it('changes when a bot changes team, joins or leaves', () => {
    expect(layoutKey(bots)).not.toBe(layoutKey([bots[0], { ...bots[1], team: 'Алфа' }]))
    expect(layoutKey(bots)).not.toBe(layoutKey([...bots, bot('c1', 'Бета')]))
    expect(layoutKey(bots)).not.toBe(layoutKey([bots[0]]))
  })

  it('stays the same when only status, task or arrival changes', () => {
    const busy = bots.map((b) => ({ ...b, status: 'working' as const, taskId: 't', updatedAt: NOW + 5, arrived: false }))
    expect(layoutKey(busy)).toBe(layoutKey(bots))
  })
})

describe('useFadedLayout', () => {
  afterEach(() => vi.useRealTimers())
  const A = { id: 'a' }
  const B = { id: 'b' }

  it('covers the scene, swaps the layout, then uncovers it', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(({ next, reduced }) => useFadedLayout(next, reduced), { initialProps: { next: A, reduced: false } })
    expect(result.current).toEqual({ layout: A, fading: false })
    rerender({ next: B, reduced: false })
    expect(result.current).toEqual({ layout: A, fading: true })
    act(() => void vi.advanceTimersByTime(FADE_MS))
    expect(result.current).toEqual({ layout: B, fading: false })
  })

  it('cuts with reduced motion, and a fade cut short by reduced motion does not stay covered', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(({ next, reduced }) => useFadedLayout(next, reduced), { initialProps: { next: A, reduced: true } })
    rerender({ next: B, reduced: true })
    expect(result.current).toEqual({ layout: B, fading: false })
    rerender({ next: A, reduced: false })
    expect(result.current.fading).toBe(true)
    rerender({ next: A, reduced: true }) // reduced motion switches on mid-fade
    expect(result.current).toEqual({ layout: A, fading: false })
    act(() => void vi.advanceTimersByTime(FADE_MS * 4))
    expect(result.current).toEqual({ layout: A, fading: false })
  })
})
