import { describe, expect, it } from 'vitest'
import { BUILT_IN as BOTS } from '@shared/bots'
import { BENCH_SEATS, CUBICLES, CUSTOMER_LOOP, DESKS, DOOR, insideRect } from '@/scene/layout'

const CUBICLE_OF: Record<string, keyof typeof CUBICLES> = { Стратеги: 'strategy', 'Зах зээл': 'market', Зар: 'ads' }
const cubicleRects = Object.values(CUBICLES)

describe('office layout', () => {
  it('gives every bot a desk inside its own cubicle', () => {
    for (const b of BOTS) {
      const desk = DESKS[b.id]
      expect(desk, b.id).toBeDefined()
      expect(insideRect(desk.pos, CUBICLES[CUBICLE_OF[b.team]]), b.id).toBe(true)
    }
  })

  it('keeps desks at least 1.2 units apart', () => {
    const ps = BOTS.map((b) => DESKS[b.id].pos)
    for (let i = 0; i < ps.length; i++)
      for (let j = i + 1; j < ps.length; j++) expect(Math.hypot(ps[i][0] - ps[j][0], ps[i][2] - ps[j][2])).toBeGreaterThanOrEqual(1.2)
  })

  it('has a bench seat for every bot', () => {
    expect(BENCH_SEATS.length).toBeGreaterThanOrEqual(7)
  })

  it('keeps the door, the bench and the customer path out of every cubicle', () => {
    for (const p of [DOOR, ...BENCH_SEATS, ...CUSTOMER_LOOP]) for (const c of cubicleRects) expect(insideRect(p, c)).toBe(false)
  })

  it('gives every cubicle an opening on its front side', () => {
    for (const c of cubicleRects) expect(c.opening.width).toBeGreaterThanOrEqual(1.5)
  })
})
