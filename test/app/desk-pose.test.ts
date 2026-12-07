import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { buildLayout } from '@/scene/building/layout'
import type { DisplayStatus } from '@/scene/bot/HelmetBot'
import { deskPose, type DeskPose } from '@/scene/bot/pose'
import { cameraTarget, OVERVIEW_LIMITS } from '@/scene/CameraRig'
import { TAG_Y } from '@/scene/motion/BotActor'
import { declutter, placedBox, rankOf, TAG_H, tagWidth, type TagBox } from '@/ui/ar/screenPositions'

/** Where an arm's hand points from the shoulder, as a unit vector in the body's frame (y up, z toward the desk), as HelmetBot sets the arm. */
const hand = (p: DeskPose, i: 0 | 1) => new THREE.Vector3(0, -1, 0).applyEuler(new THREE.Euler(p.arms[i], 0, (i ? 1 : -1) * p.spread[i]))
const TIMES = [0, 0.1, 0.27, 0.6, 1.3, 7.9]
const ALL: DisplayStatus[] = ['working', 'idle', 'waiting', 'error', 'stale']

describe('deskPose', () => {
  it('waiting raises the free (left) hand: it points within about 40° of straight up all through the wave, and the prop hand hangs down', () => {
    for (const t of TIMES) {
      const p = deskPose('waiting', t, false)
      expect(hand(p, 0).y, `t ${t}`).toBeGreaterThan(0.75)
      expect(hand(p, 1).y, `t ${t}`).toBeLessThan(-0.75)
    }
  })

  it('idle leans back into the chair, more than 0.15 rad (about 9°)', () => {
    for (const t of TIMES) expect(deskPose('idle', t, false).lean).toBeLessThan(-0.15)
  })

  it('working leans toward the desk with both hands ahead on the keys, and the hands move', () => {
    for (const t of TIMES) {
      const p = deskPose('working', t, false)
      expect(p.lean).toBeGreaterThan(0.05)
      expect(hand(p, 0).z).toBeGreaterThan(0.75)
      expect(hand(p, 1).z).toBeGreaterThan(0.75)
    }
    expect(deskPose('working', 0, false).arms).not.toEqual(deskPose('working', 0.1, false).arms)
  })

  it('error and stale keep today’s arms: the prop hand held up ahead, the body upright', () => {
    for (const s of ['error', 'stale'] as const) expect(deskPose(s, 0, true)).toEqual({ lean: 0, arms: [0, -0.75], spread: [0.35, 0.35] })
  })

  it('holds a still pose with reduced motion, and working, idle and waiting still differ', () => {
    for (const s of ALL) expect(deskPose(s, 0.37, true), s).toEqual(deskPose(s, 5.2, true))
    const [work, idle, wait] = (['working', 'idle', 'waiting'] as const).map((s) => deskPose(s, 1, true))
    expect(work).not.toEqual(idle)
    expect(idle).not.toEqual(wait)
    expect(wait).not.toEqual(work)
  })
})

describe('a waiting bot from far', () => {
  // 24 bots: the seven built-in, the simulated sales bot and 16 more in teams of three, as /?office&bots=24, so several wings.
  const team = (name: string, n: number) => ({ key: name.toLowerCase(), name, botIds: Array.from({ length: n }, (_, i) => `${name.toLowerCase()}-${i}`) })
  const layout = buildLayout([team('Стратеги', 2), team('Зах зээл', 2), team('Зар', 3), team('Борлуулалт', 1), ...[3, 3, 3, 3, 3, 1].map((n, i) => team(`Баг ${i + 1}`, n))])
  const name = 'Зар байршуулагч' // the longest built-in name
  const V = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2])

  it.each([
    ['desktop', 1440, 900],
    ['phone', 390, 844],
  ])('on a %s at the widest distance the camera allows, the waiting bot in the farthest wing keeps its whole pill however crowded', (_, w, h) => {
    expect(Object.keys(layout.desks)).toHaveLength(24)
    // the overview's way of looking, backed off as far as the member can zoom out
    const { pos, target } = cameraTarget({ kind: 'overview' }, layout, { aspect: w / h, fov: 40, heightShare: 1 })
    const cam = new THREE.PerspectiveCamera(40, w / h, 0.5, 200)
    cam.position.copy(V(target).addScaledVector(V(pos).sub(V(target)).normalize(), OVERVIEW_LIMITS.maxDistance))
    cam.lookAt(V(target))
    cam.updateMatrixWorld()
    // every bot's tag anchor at its desk, projected as ScreenProjector does
    const points = Object.entries(layout.desks).map(([id, d]) => {
      const a = new THREE.Vector3(d.pos[0], TAG_Y.seated, d.pos[2])
      const depth = a.distanceTo(cam.position)
      const v = a.project(cam)
      return { id, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, depth, on: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 }
    })
    const seen = points.filter((p) => p.on && p.x - tagWidth(name, true) / 2 >= 0 && p.x + tagWidth(name, true) / 2 <= w)
    const far = seen.reduce((a, b) => (b.depth > a.depth ? b : a))
    const tags: TagBox[] = points.filter((p) => p.on).map((p, i) => {
      const s: DisplayStatus = p === far ? 'waiting' : i % 2 ? 'idle' : 'working'
      return { id: p.id, x: p.x, y: p.y, depth: p.depth, rank: rankOf(s, false), w: tagWidth(name, s === 'waiting') }
    })
    const place = declutter(tags)[far.id]
    const box = placedBox(tags.find((t) => t.id === far.id)!, place)
    expect(place).toBeGreaterThanOrEqual(0) // the whole pill, never shrunk to its dot
    expect(box.b - box.t).toBeGreaterThanOrEqual(TAG_H) // 24 px tall at any zoom
    expect(box.r - box.l).toBeCloseTo(tagWidth(name, true)) // the name and "хүлээж байна" both show
    expect(box.t).toBeGreaterThanOrEqual(0)
  })
})
