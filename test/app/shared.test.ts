import { describe, expect, it } from 'vitest'
import { arrivedBots } from '@shared/onboarding'
import { BOTS, isBotId } from '@shared/bots'
import { tierFromRevenue } from '@shared/tier'

describe('tierFromRevenue', () => {
  it('uses goat-hq revenue bands', () => {
    expect(tierFromRevenue(undefined)).toBe('T1')
    expect(tierFromRevenue(9_999)).toBe('T1')
    expect(tierFromRevenue(10_000)).toBe('T2')
    expect(tierFromRevenue(99_999)).toBe('T2')
    expect(tierFromRevenue(100_000)).toBe('T3')
  })
})

describe('BOTS', () => {
  it('has the 7 fixed bots in their cubicles', () => {
    expect(BOTS.map((b) => b.id)).toEqual(['lead', 'coach', 'researcher', 'offer', 'creative', 'media', 'analyst'])
    const cubicle = Object.fromEntries(BOTS.map((b) => [b.id, b.cubicle]))
    expect(cubicle).toEqual({
      lead: 'strategy', coach: 'strategy',
      researcher: 'market', offer: 'market',
      creative: 'ads', media: 'ads', analyst: 'ads',
    })
  })

  it('recognises only real bot ids', () => {
    expect(isBotId('lead')).toBe(true)
    expect(isBotId('customer')).toBe(false)
    expect(isBotId(7)).toBe(false)
  })
})

describe('arrivedBots', () => {
  it('starts with only the Lead', () => {
    expect(arrivedBots({})).toEqual(['lead'])
  })

  it('brings in a bot once all its step fields are filled, and 0 counts as filled', () => {
    const arrived = arrivedBots({ sell: 'x', channel: 'y', country: 'z', revenueUsd: 0 })
    expect(arrived).toContain('researcher')
    expect(arrived).toContain('offer')
    expect(arrived).not.toContain('media')
  })
})
