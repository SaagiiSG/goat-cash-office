import { describe, expect, it } from 'vitest'
import { buildLayout, type Rect } from '@/scene/building/layout'
import { cameraTarget, overviewDistance } from '@/scene/CameraRig'

const rect = (w: number, d: number): Rect => ({ minX: -w / 2, maxX: w / 2, minZ: -d / 2, maxZ: d / 2 })
const t = Math.tan((40 * Math.PI) / 360) // fov 40
const team = (name: string, n: number) => ({ key: name.toLowerCase(), name, botIds: Array.from({ length: n }, (_, i) => `${name.toLowerCase()}-${i}`) })
const view = { aspect: 1.6, fov: 40, heightShare: 1 }

describe('overviewDistance', () => {
  it('backs away as the building grows', () => {
    expect(overviewDistance(rect(30, 30), 1.6, 40)).toBeGreaterThan(overviewDistance(rect(20, 20), 1.6, 40))
  })

  it('fits a wide building by its width and a deep one by its depth', () => {
    const wide = overviewDistance(rect(40, 10), 1.6, 40)
    expect(wide * t * 1.6).toBeGreaterThanOrEqual(20 - 1e-9) // half the width fits the half-width of the view
    const deep = overviewDistance(rect(10, 40), 1.6, 40, 0.8)
    expect(deep * t * 0.8).toBeGreaterThanOrEqual(20 - 1e-9) // half the depth fits the free height
    expect(deep).toBeGreaterThan(overviewDistance(rect(10, 40), 1.6, 40, 1)) // less free height: further back
  })
})

describe('cameraTarget', () => {
  const layout = buildLayout([team('Стратеги', 2), team('Зах зээл', 2), team('Зар', 3)])

  it('sits just behind and above the room’s member chair, aimed at its wall screen, still inside the room', () => {
    for (const room of layout.rooms.filter((r) => r.memberView)) {
      const mv = room.memberView!
      const { pos, target } = cameraTarget({ kind: 'seat', room }, layout, view)
      expect(target).toEqual(mv.target)
      expect(pos[1] - mv.pos[1]).toBeCloseTo(0.85)
      const [bx, bz] = [pos[0] - mv.pos[0], pos[2] - mv.pos[2]]
      const [sx, sz] = [mv.target[0] - mv.pos[0], mv.target[2] - mv.pos[2]]
      expect(Math.hypot(bx, bz)).toBeCloseTo(1.2)
      expect((bx * sx + bz * sz) / (Math.hypot(bx, bz) * Math.hypot(sx, sz))).toBeCloseTo(-1) // straight back from the screen
      const r = room.rect
      expect(pos[0] > r.minX && pos[0] < r.maxX && pos[2] > r.minZ && pos[2] < r.maxZ, room.id).toBe(true)
    }
  })

  it('frames the whole building from the front in the overview', () => {
    const b = layout.bounds
    const { pos, target } = cameraTarget({ kind: 'overview' }, layout, view)
    expect([target[0], target[2]]).toEqual([(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2])
    expect(Math.hypot(pos[0] - target[0], pos[1] - target[1], pos[2] - target[2])).toBeCloseTo(overviewDistance(b, view.aspect, view.fov, view.heightShare), 1)
    expect(pos[2]).toBeGreaterThan(b.maxZ)
  })

  it('films the building’s middle from the front, lower than the overview, whatever its size', () => {
    for (const l of [layout, buildLayout([team('A', 6), team('B', 6), team('C', 4), team('D', 4), team('E', 4)])]) {
      const b = l.bounds
      const film = cameraTarget({ kind: 'film' }, l, view)
      const over = cameraTarget({ kind: 'overview' }, l, view)
      expect([film.target[0], film.target[2]]).toEqual([(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2])
      expect(film.pos[2]).toBeGreaterThan(b.maxZ)
      const tilt = (c: typeof film) => (c.pos[1] - c.target[1]) / Math.hypot(c.pos[2] - c.target[2], c.pos[0] - c.target[0])
      expect(tilt(film)).toBeLessThan(tilt(over))
    }
  })
})
