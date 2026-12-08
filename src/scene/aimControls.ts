import type { CameraControls } from '@react-three/drei'
import { Spherical } from 'three'
import type { Vec3 } from './building/layout'
import type { WalkEye } from './walkControls'

const DEG = Math.PI / 180
// Seat view: the camera aims at a point this close ahead, so a drag turns the head instead of orbiting the room.
const SEAT = { reach: 0.1, yaw: 40 * DEG, pitch: 15 * DEG, turn: -0.3 }
export const OVERVIEW_LIMITS = { minDistance: 4, maxDistance: 60, minPolarAngle: 0, maxPolarAngle: 1.32, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity, truckSpeed: 2, azimuthRotateSpeed: 1, polarRotateSpeed: 1 }
const HAND_BACK = 5 // m ahead of the walker's eye: where the orbit target starts when walking ends

/**
 * Points the orbit controls at a mode's goal, gliding unless reduced motion, with that mode's limits.
 * from: the eye walking just ended at; fresh controls assume the camera looks at the origin, so the glide starts from it instead.
 */
export function aimControls(c: CameraControls, { pos, target }: { pos: Vec3; target: Vec3 }, { seated, reducedMotion, from }: { seated: boolean; reducedMotion: boolean; from?: WalkEye }) {
  if (from) {
    const [x, y, z] = from.pos
    const flat = Math.cos(from.pitch) * HAND_BACK
    void c.setLookAt(x, y, z, x - Math.sin(from.yaw) * flat, y + Math.sin(from.pitch) * HAND_BACK, z - Math.cos(from.yaw) * flat, false)
  }
  const len = Math.hypot(target[0] - pos[0], target[1] - pos[1], target[2] - pos[2])
  const aim = seated ? target.map((v, i) => pos[i] + ((v - pos[i]) / len) * SEAT.reach) : target
  Object.assign(c, seated ? { minDistance: SEAT.reach, maxDistance: SEAT.reach, truckSpeed: 0, azimuthRotateSpeed: SEAT.turn, polarRotateSpeed: SEAT.turn } : OVERVIEW_LIMITS)
  void c.setLookAt(pos[0], pos[1], pos[2], aim[0], aim[1], aim[2], !reducedMotion)
  c.normalizeRotations() // turn the short way, however far the member spun the overview
  if (seated) {
    // a drag only turns the head this far from the screen; setLookAt itself isn't clamped, so the glide in is free
    const s = c.getSpherical(new Spherical())
    Object.assign(c, { minAzimuthAngle: s.theta - SEAT.yaw, maxAzimuthAngle: s.theta + SEAT.yaw, minPolarAngle: s.phi - SEAT.pitch, maxPolarAngle: s.phi + SEAT.pitch })
  }
}
