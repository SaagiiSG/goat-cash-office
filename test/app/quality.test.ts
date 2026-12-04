import { describe, expect, it } from 'vitest'
import { pickQuality } from '@/scene/quality'

describe('pickQuality', () => {
  it('goes light on phones: fewer fur layers, no bloom, capped pixel ratio', () => {
    expect(pickQuality({ width: 390, dpr: 3, reducedMotion: false })).toEqual({ level: 'low', dpr: [1, 1.5], bloom: false, furShells: 12 })
  })

  it('goes light on weak CPUs even with a wide screen', () => {
    expect(pickQuality({ width: 1440, dpr: 2, cores: 4, reducedMotion: false }).level).toBe('low')
  })

  it('goes full quality on a desktop', () => {
    expect(pickQuality({ width: 1440, dpr: 2, cores: 8, reducedMotion: false })).toEqual({ level: 'high', dpr: [1, 2], bloom: true, furShells: 48 })
  })
})
