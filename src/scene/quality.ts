import type { Quality } from './bot/materials'

export interface QualityPick {
  level: Quality
  dpr: [number, number]
  bloom: boolean
  furShells: 48 | 12
}

/** Phones and weak CPUs get a lighter office so bots still walk smoothly. */
export function pickQuality(input: { width: number; dpr: number; cores?: number; reducedMotion: boolean }): QualityPick {
  const low = input.width < 768 || (input.cores !== undefined && input.cores <= 4)
  return low ? { level: 'low', dpr: [1, 1.5], bloom: false, furShells: 12 } : { level: 'high', dpr: [1, 2], bloom: true, furShells: 48 }
}
