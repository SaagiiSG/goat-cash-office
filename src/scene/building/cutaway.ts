import type { Layout, Vec3, WallSeg } from './layout'

export const WALL_H = 2.8
export const CUT_H = 0.6

/** Which side of the wall's line a point is on (> 0 left of a→b, < 0 right, 0 on it). */
const side = (w: WallSeg, x: number, z: number) => (w.b[0] - w.a[0]) * (z - w.a[1]) - (w.b[1] - w.a[1]) * (x - w.a[0])

/** Dollhouse cutaway: a wall drops to knee height when the camera is on the far side of it from its room's inside. */
export function cutHeight(wall: WallSeg, camera: Vec3, roomCenter: Vec3): number {
  return side(wall, camera[0], camera[2]) * side(wall, roomCenter[0], roomCenter[2]) < 0 ? CUT_H : WALL_H
}

/** True when the sight line from the camera to p crosses the wall on plan and is still below the wall's top there. */
export function hides(wall: WallSeg, camera: Vec3, p: Vec3): boolean {
  const [dx, dz] = [p[0] - camera[0], p[2] - camera[2]]
  const [ex, ez] = [wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]]
  const den = dx * ez - dz * ex
  if (Math.abs(den) < 1e-9) return false // parallel to the wall
  const [ax, az] = [wall.a[0] - camera[0], wall.a[1] - camera[2]]
  const t = (ax * ez - az * ex) / den // along camera → p
  const u = (ax * dz - az * dx) / den // along a → b
  return t > 0 && t < 1 && u >= 0 && u <= 1 && camera[1] + (p[1] - camera[1]) * t < WALL_H
}

/** What must stay in view through the walls, on the floor: every seat outside the hall (desks, tables, bench), each table's corners, each room's middle. */
export function sightPoints(layout: Layout): Vec3[] {
  const seats = [...Object.values(layout.desks), ...layout.bench, ...layout.rooms.flatMap((r) => (r.table ? [...r.table.chairs, ...r.table.guestChairs, r.table.memberChair] : []))]
  const tables = layout.rooms.flatMap((r) => (r.table ? [r.table.rect] : []))
  const rooms = layout.rooms.filter((r) => r.kind !== 'hall').map((r) => r.rect)
  return [
    ...seats.map((s): Vec3 => [s.pos[0], 0, s.pos[2]]),
    ...tables.flatMap((t): Vec3[] => [[t.minX, 0, t.minZ], [t.maxX, 0, t.minZ], [t.minX, 0, t.maxZ], [t.maxX, 0, t.maxZ]]),
    ...rooms.map((r): Vec3 => [(r.minX + r.maxX) / 2, 0, (r.minZ + r.maxZ) / 2]),
  ]
}

/**
 * A wall's height this frame: cut for its own room (`cutHeight`), and cut when it hides any sight point of another room.
 * Whole while walking: the cut is for looking down from above; at eye height it would open walls onto the empty outside.
 */
export function wallHeight(wall: WallSeg, camera: Vec3, roomCenter: Vec3, points: Vec3[], walking = false): number {
  if (walking) return WALL_H
  return cutHeight(wall, camera, roomCenter) === CUT_H || points.some((p) => hides(wall, camera, p)) ? CUT_H : WALL_H
}
