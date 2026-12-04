import type { CubicleId } from '@shared/bots'
import type { BotId } from '@shared/protocol'

export type Vec3 = [number, number, number]

/** Office floor: x from -12 (left) to 12 (right), z from -8 (back wall) to 8 (front edge, where the door is). */
export const FLOOR = { minX: -12, maxX: 12, minZ: -8, maxZ: 8 }

export interface CubicleRect {
  center: Vec3
  size: [number, number] // x width, z depth
  labelMn: string
  opening: { side: 'front'; width: number }
}

export const CUBICLES: Record<CubicleId, CubicleRect> = {
  strategy: { center: [-8, 0, -4.8], size: [6.5, 4.6], labelMn: 'СТРАТЕГИ', opening: { side: 'front', width: 2 } },
  market: { center: [-1, 0, -4.8], size: [6.5, 4.6], labelMn: 'ЗАХ ЗЭЭЛ', opening: { side: 'front', width: 2 } },
  ads: { center: [7.25, 0, -4.8], size: [8.5, 4.6], labelMn: 'ЗАР', opening: { side: 'front', width: 2 } },
}

/** Where each bot works. Bots face +z (toward the camera) with the desk in front of them. */
export const DESKS: Record<BotId, { pos: Vec3; facing: number }> = {
  lead: { pos: [-9.5, 0, -5.4], facing: 0 },
  coach: { pos: [-6.5, 0, -5.4], facing: 0 },
  researcher: { pos: [-2.5, 0, -5.4], facing: 0 },
  offer: { pos: [0.5, 0, -5.4], facing: 0 },
  creative: { pos: [4.6, 0, -5.4], facing: 0 },
  media: { pos: [7.25, 0, -5.4], facing: 0 },
  analyst: { pos: [9.9, 0, -5.4], facing: 0 },
}

export const DOOR: Vec3 = [0, 0, 7.6]
/** Just outside the door: where bots that haven't arrived yet wait. */
export const OUTSIDE: Vec3 = [0, 0, 10]

export const WAITING_ROOM = { center: [-8.25, 0, 5.25] as Vec3, size: [6.5, 4.5] as [number, number] }
export const STUDIO = { center: [8.25, 0, 5.25] as Vec3, size: [6.5, 4.5] as [number, number] }

export const BENCH_SEATS: Vec3[] = [-11, -10.1, -9.2, -8.3, -7.4, -6.5, -5.6].map((x) => [x, 0, 5.2])

/** The target customer's walk through the open middle of the office. */
export const CUSTOMER_LOOP: Vec3[] = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2
  return [Math.cos(a) * 6.5, 0, 0.6 + Math.sin(a) * 1.3]
})

export function insideRect(p: Vec3, r: { center: Vec3; size: [number, number] }): boolean {
  return Math.abs(p[0] - r.center[0]) <= r.size[0] / 2 && Math.abs(p[2] - r.center[2]) <= r.size[1] / 2
}
