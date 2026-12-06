import type { Vec3, WallSeg } from './layout'

export const WALL_H = 2.8
export const CUT_H = 0.6

/** Which side of the wall's line a point is on (> 0 left of a→b, < 0 right, 0 on it). */
const side = (w: WallSeg, x: number, z: number) => (w.b[0] - w.a[0]) * (z - w.a[1]) - (w.b[1] - w.a[1]) * (x - w.a[0])

/** Dollhouse cutaway: a wall drops to knee height when the camera is on the far side of it from its room's inside. */
export function cutHeight(wall: WallSeg, camera: Vec3, roomCenter: Vec3): number {
  return side(wall, camera[0], camera[2]) * side(wall, roomCenter[0], roomCenter[2]) < 0 ? CUT_H : WALL_H
}
