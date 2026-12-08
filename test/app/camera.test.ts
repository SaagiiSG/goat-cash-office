import { CameraControlsImpl } from '@react-three/drei'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { aimControls, OVERVIEW_LIMITS } from '@/scene/aimControls'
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

  // The free area (window minus panels) for a 1440×900 desktop and a 390×844 phone with the bottom sheet up, as CameraRig gets them.
  const views = {
    desktop: { aspect: 736 / 900, fov: 40, heightShare: 736 / 900 },
    phone: { aspect: 390 / 844, fov: 40, heightShare: (844 - 64 - 464) / 844 },
  }
  type V3 = [number, number, number]
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const unit = (a: V3): V3 => a.map((x) => x / Math.hypot(...a)) as V3
  /** Where p lands for a camera at pos looking at target, in tangent units from the free area's centre (the lens is shifted there). */
  const project = ({ pos, target }: { pos: V3; target: V3 }, p: V3) => {
    const f = unit(sub(target, pos))
    const r = unit(cross(f, [0, 1, 0]))
    const v = sub(p, pos)
    return { x: dot(v, r) / dot(v, f), y: dot(v, cross(r, f)) / dot(v, f), ahead: dot(v, f) }
  }
  /** The middle of the table's far edge (the side toward the screen), at table-top height. */
  const farEdge = (room: (typeof layout.rooms)[number]): V3 => {
    const mc = room.table!.memberChair.pos
    const s = room.screen!.pos
    const [dx, dz] = unit([s[0] - mc[0], 0, s[2] - mc[2]]).filter((_, i) => i !== 1)
    const r = room.table!.rect
    const t = Math.max(...[[r.minX, r.minZ], [r.maxX, r.maxZ], [r.minX, r.maxZ], [r.maxX, r.minZ]].map(([x, z]) => (x - mc[0]) * dx + (z - mc[2]) * dz))
    return [mc[0] + dx * t, 0.75, mc[2] + dz * t]
  }
  const big = buildLayout([team('A', 6), team('B', 6), team('C', 4), team('D', 4), team('E', 4)])

  for (const [name, v] of Object.entries(views)) {
    it(`seat view on ${name}: the whole screen and the table's far edge sit inside the free area, the screen above`, () => {
      const t = Math.tan((v.fov * Math.PI) / 360)
      for (const l of [layout, big]) {
        for (const room of l.rooms.filter((r) => r.memberView)) {
          const cam = cameraTarget({ kind: 'seat', room }, l, v)
          const s = room.screen!.pos
          for (const p of [s, [s[0], s[1] + 0.65, s[2]] as V3, farEdge(room)]) { // centre, top edge (bezel included), far edge
            const q = project(cam, p)
            expect(q.ahead, room.id).toBeGreaterThan(0)
            expect(Math.abs(q.x), `${room.id} x`).toBeLessThanOrEqual(v.aspect * t)
            expect(Math.abs(q.y), `${room.id} y`).toBeLessThanOrEqual(v.heightShare * t)
          }
          expect(project(cam, room.screen!.pos).y, room.id).toBeGreaterThan(project(cam, farEdge(room)).y)
          expect(cam.pos[1], room.id).toBeGreaterThan(room.memberView!.pos[1]) // above the seated helmets
          expect(cam.target[1], room.id).toBeLessThan(room.memberView!.target[1]) // aims below the screen centre
        }
      }
    })
  }

  it('on desktop the seat camera stays close behind the member chair, straight back from the screen', () => {
    for (const room of layout.rooms.filter((r) => r.memberView)) {
      const { pos } = cameraTarget({ kind: 'seat', room }, layout, views.desktop)
      const mv = room.memberView!
      const back = [pos[0] - mv.pos[0], pos[2] - mv.pos[2]]
      const ahead = [mv.target[0] - mv.pos[0], mv.target[2] - mv.pos[2]]
      expect(Math.hypot(...back), room.id).toBeGreaterThanOrEqual(1.2)
      expect(Math.hypot(...back), room.id).toBeLessThanOrEqual(2) // at most a step past the room's glass wall (1.6 m of aisle behind the chair)
      expect((back[0] * ahead[0] + back[1] * ahead[1]) / (Math.hypot(...back) * Math.hypot(...ahead)), room.id).toBeCloseTo(-1)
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

describe('leaving walk mode', () => {
  CameraControlsImpl.install({ THREE })
  const layout = buildLayout([team('Стратеги', 2), team('Зах зээл', 2), team('Зар', 3)])
  const goal = cameraTarget({ kind: 'overview' }, layout, view)
  // where the walker stood (eye height, in the hall) and looked: turned left and a little down
  const eye = { pos: [1, 1.5, 3] as [number, number, number], yaw: 0.8, pitch: -0.2 }
  const looked = new THREE.Vector3(-Math.sin(eye.yaw) * Math.cos(eye.pitch), Math.sin(eye.pitch), -Math.cos(eye.yaw) * Math.cos(eye.pitch))
  /** What CameraRig mounts when walking ends: fresh orbit controls over the camera the walker left (they assume it looks at the origin). */
  const handBack = () => {
    const cam = new THREE.PerspectiveCamera(40, 1.6, 0.1, 200)
    cam.position.set(...eye.pos)
    cam.rotation.set(eye.pitch, eye.yaw, 0, 'YXZ')
    return { cam, c: new CameraControlsImpl(cam) }
  }
  const V = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2])

  it('glides out from exactly where the walker stood and looked, then settles on the overview', () => {
    const { cam, c } = handBack()
    aimControls(c, goal, { seated: false, reducedMotion: false, from: eye })
    c.update(1 / 60)
    expect(cam.getWorldDirection(new THREE.Vector3()).dot(looked)).toBeGreaterThan(0.99) // no snap on the first frame
    expect(cam.position.distanceTo(V(eye.pos))).toBeLessThan(0.5)
    for (let i = 0; i < 600; i++) c.update(1 / 60)
    expect(cam.position.distanceTo(V(goal.pos))).toBeLessThan(0.05)
    expect(c.getTarget(new THREE.Vector3()).distanceTo(V(goal.target))).toBeLessThan(0.05)
  })

  it('lands on the overview at once with reduced motion, with its limits back, and zoom and orbit work again', () => {
    const { cam, c } = handBack()
    aimControls(c, goal, { seated: false, reducedMotion: true, from: eye })
    c.update(0)
    expect(cam.position.distanceTo(V(goal.pos))).toBeLessThan(1e-6)
    expect(c).toMatchObject(OVERVIEW_LIMITS)
    const d = c.distance
    void c.dolly(5, false) // zoom in
    c.update(0)
    expect(c.distance).toBeCloseTo(d - 5)
    const az = c.azimuthAngle
    void c.rotate(0.5, 0, false) // orbit
    c.update(0)
    expect(c.azimuthAngle).toBeCloseTo(az + 0.5)
  })
})
