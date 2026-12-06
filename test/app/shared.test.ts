import { describe, expect, it } from 'vitest'
import { arrivedBots } from '@shared/onboarding'
import { ACCENTS, BUILT_IN, DEFAULT_TEAM, accentFor, botInfo, isValidBotId, teamKey } from '@shared/bots'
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

describe('BUILT_IN', () => {
  it('has the 7 GOAT bots in order with their teams', () => {
    expect(BUILT_IN.map((b) => b.id)).toEqual(['lead', 'coach', 'researcher', 'offer', 'creative', 'media', 'analyst'])
    expect(Object.fromEntries(BUILT_IN.map((b) => [b.id, b.team]))).toEqual({
      lead: 'Стратеги', coach: 'Стратеги',
      researcher: 'Зах зээл', offer: 'Зах зээл',
      creative: 'Зар', media: 'Зар', analyst: 'Зар',
    })
    expect(BUILT_IN.every((b) => b.builtIn)).toBe(true)
  })
})

describe('isValidBotId', () => {
  it.each(['lead', 'sales-2', 'a'.repeat(32)])('accepts %s', (id) => expect(isValidBotId(id)).toBe(true))
  it.each(['Team', '2x', '../x', 'a'.repeat(33), 'team', 'customer', 'constructor', 7])('rejects %s', (id) => expect(isValidBotId(id)).toBe(false))
})

describe('botInfo', () => {
  it('describes an unknown bot by its id, in the default team', () => {
    expect(botInfo('sales')).toMatchObject({ nameMn: 'sales', team: DEFAULT_TEAM, icon: 'bot', builtIn: false })
    expect(botInfo('sales').prop).toBeUndefined()
  })

  it('lets the stored state override a built-in default', () => {
    expect(botInfo('lead').nameMn).toBe('Удирдагч')
    expect(botInfo('lead', { name: 'Ахлах', team: 'Стратеги' }).nameMn).toBe('Ахлах')
  })
})

describe('accentFor', () => {
  it('is deterministic and comes from the palette', () => {
    expect(accentFor('sales')).toBe(accentFor('sales'))
    expect(ACCENTS).toContain(accentFor('sales'))
    expect(ACCENTS).toHaveLength(8)
  })
})

describe('teamKey', () => {
  it('trims and lowercases', () => expect(teamKey('  Зар ')).toBe('зар'))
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
