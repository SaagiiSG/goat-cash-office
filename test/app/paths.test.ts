import { describe, expect, it } from 'vitest'
import type { BotState } from '@shared/protocol'
import { BENCH_SEATS, DESKS, DOOR, OUTSIDE, type Vec3 } from '@/scene/layout'
import { WALLS, planPath, segmentHitsRect, targetFor } from '@/scene/motion/paths'

const crossesAWall = (path: Vec3[]) =>
  path.slice(1).some((p, i) => WALLS.some((w) => segmentHitsRect(path[i], p, w)))

const near = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]) < 1e-6

describe('planPath', () => {
  it('walks from the door to the Media buyer desk without crossing a wall', () => {
    const path = planPath(DOOR, DESKS.media.pos)
    expect(near(path[0], DOOR)).toBe(true)
    expect(near(path.at(-1)!, DESKS.media.pos)).toBe(true)
    expect(crossesAWall(path)).toBe(false)
  })

  it('walks from the waiting room bench to the Lead desk without crossing a wall', () => {
    const path = planPath(BENCH_SEATS[0], DESKS.lead.pos)
    expect(crossesAWall(path)).toBe(false)
    expect(near(path.at(-1)!, DESKS.lead.pos)).toBe(true)
  })

  it('walks between two cubicles without crossing a wall', () => {
    expect(crossesAWall(planPath(DESKS.researcher.pos, DESKS.analyst.pos))).toBe(false)
  })

  it('returns a straight two-point path when nothing is in the way', () => {
    expect(planPath([0, 0, 1], [2, 0, 1])).toHaveLength(2)
  })
})

describe('targetFor', () => {
  const bot = (over: Partial<BotState>): BotState => ({ id: 'offer', status: 'idle', updatedAt: 0, arrived: true, ...over })

  it('sends a waiting bot to its bench seat', () => {
    expect(targetFor(bot({ status: 'waiting' }), 'waiting', 2)).toEqual(BENCH_SEATS[2])
  })

  it('keeps a bot with an error at its desk', () => {
    expect(targetFor(bot({ status: 'error' }), 'error', 0)).toEqual(DESKS.offer.pos)
  })

  it('keeps a bot that has not arrived outside the door', () => {
    expect(targetFor(bot({ arrived: false }), 'idle', 0)).toEqual(OUTSIDE)
  })
})

describe('customerLook', () => {
  it('reads the figure from the member’s words', async () => {
    const { customerLook } = await import('@/scene/customerLook')
    expect(customerLook('25-35 насны ээжүүд')).toBe('woman')
    expect(customerLook('Залуу эрэгтэйчүүд')).toBe('man')
    expect(customerLook('Оюутнууд')).toBe('neutral')
    expect(customerLook(undefined)).toBe('neutral')
  })
})

describe('overviewDistance', () => {
  it('backs the camera off on narrow screens so the whole office fits', async () => {
    const { overviewDistance } = await import('@/scene/CameraRig')
    expect(overviewDistance(1.6, 40)).toBeLessThan(overviewDistance(1.0, 40))
    expect(overviewDistance(1.6, 40)).toBeGreaterThan(18)
  })
})
