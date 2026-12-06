import { CameraControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Spherical } from 'three'
import type { Layout, Rect, RoomPlan, Seat, Vec3 } from './building/layout'

const TARGET_Y = 0.4
const DIR = { y: 0.616, z: 0.788 } // ~38° down, looking at the office from the open front
const FILM = { y: 1.0, dir: { y: 0.47, z: 0.883 }, fill: 0.8 } // ~28° down, the building's depth filling most of the 9:16 frame
const DEG = Math.PI / 180
// Seat view: the camera aims at a point this close ahead, so a drag turns the head instead of orbiting the room.
const SEAT = { reach: 0.1, yaw: 40 * DEG, pitch: 15 * DEG, turn: -0.3 }
const SEAT_VIEW = { back: 1.2, up: 0.85 } // the seat camera: this far behind the member chair (toward the door) and above its eye height
const OVERVIEW_LIMITS = { minDistance: 4, maxDistance: 60, minPolarAngle: 0, maxPolarAngle: 1.32, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity, truckSpeed: 2, azimuthRotateSpeed: 1, polarRotateSpeed: 1 }

/**
 * How far back the overview camera sits so the whole building fits the free part of the screen.
 * aspect = free width / window height; heightShare = free height / window height.
 */
export function overviewDistance(bounds: Rect, aspect: number, vfovDeg: number, heightShare = 1): number {
  const t = Math.tan((vfovDeg * Math.PI) / 360)
  return Math.max((bounds.maxX - bounds.minX) / 2 / (t * aspect), (bounds.maxZ - bounds.minZ) / 2 / (t * heightShare) / 0.95)
}

export type CameraMode = { kind: 'overview' } | { kind: 'focus'; spot: Seat } | { kind: 'seat'; room: RoomPlan } | { kind: 'film' }

/** Where the camera sits and what it looks at, per mode. view: the free area's aspect and height share (as overviewDistance), and the lens. */
export function cameraTarget(mode: CameraMode, layout: Layout, view: { aspect: number; fov: number; heightShare: number }): { pos: Vec3; target: Vec3 } {
  const b = layout.bounds
  const [cx, cz] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]
  if (mode.kind === 'seat' && mode.room.memberView) {
    // over the member's shoulder rather than at seated eye height (spec §8): the gathered team and the screen both stay in view
    const { pos: p, target } = mode.room.memberView
    const k = SEAT_VIEW.back / Math.hypot(target[0] - p[0], target[2] - p[2])
    return { pos: [p[0] - (target[0] - p[0]) * k, p[1] + SEAT_VIEW.up, p[2] - (target[2] - p[2]) * k], target }
  }
  if (mode.kind === 'focus') {
    const [x, , z] = mode.spot.pos
    return { pos: [x, 4.4, z + 7.2], target: [x, 1.3, z + 0.4] }
  }
  if (mode.kind === 'film') {
    // the 9:16 strip shows the middle column (entrance, hall, back wing); the drift swings to the side wings
    const d = ((b.maxZ - b.minZ) / 2 / Math.tan((view.fov * DEG) / 2)) * FILM.fill
    return { pos: [cx, FILM.y + FILM.dir.y * d, cz + FILM.dir.z * d], target: [cx, FILM.y, cz] }
  }
  const d = overviewDistance(b, view.aspect, view.fov, view.heightShare)
  return { pos: [cx, TARGET_Y + DIR.y * d, cz + DIR.z * d], target: [cx, TARGET_Y, cz] }
}

/** Screen space covered by panels, in CSS pixels. The office is framed into what's left. */
export interface Insets {
  left: number
  right: number
  top: number
  bottom: number
}
export const NO_INSETS: Insets = { left: 0, right: 0, top: 0, bottom: 0 }

export interface CameraRigProps {
  layout: Layout
  /** The focused bot's spot. */
  focus?: Seat
  /** The room whose member chair the camera sits in (seat view). */
  seat?: RoomPlan
  filmMode: boolean
  locked: boolean
  reducedMotion: boolean
  insets?: Insets
}

export function CameraRig({ layout, focus, seat, filmMode, locked, reducedMotion, insets = NO_INSETS }: CameraRigProps) {
  const ref = useRef<CameraControls>(null)
  const size = useThree((s) => s.size)
  const fov = useThree((s) => ('fov' in s.camera ? (s.camera.fov as number) : 40))
  const camera = useThree((s) => s.camera)
  const inset = filmMode ? NO_INSETS : insets
  const freeW = Math.max(200, size.width - inset.left - inset.right)
  const freeH = Math.max(200, size.height - inset.top - inset.bottom)

  // Shift the lens so the middle of the free area (not of the window) is the view's centre.
  useEffect(() => {
    if (!('setViewOffset' in camera)) return
    const cam = camera as import('three').PerspectiveCamera
    const dx = inset.left + freeW / 2 - size.width / 2
    const dy = inset.top + freeH / 2 - size.height / 2
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) cam.clearViewOffset()
    else cam.setViewOffset(size.width, size.height, -dx, -dy, size.width, size.height)
    cam.updateProjectionMatrix()
    return () => {
      cam.clearViewOffset()
      cam.updateProjectionMatrix()
    }
  }, [camera, size.width, size.height, inset.left, inset.top, freeW, freeH])

  const mode: CameraMode = filmMode ? { kind: 'film' } : seat?.memberView ? { kind: 'seat', room: seat } : focus ? { kind: 'focus', spot: focus } : { kind: 'overview' }
  const goal = cameraTarget(mode, layout, { aspect: freeW / size.height, fov, heightShare: freeH / size.height })
  const seated = mode.kind === 'seat'
  // plain numbers, so a new placement or layout object with the same spot doesn't restart the glide
  const key = [...goal.pos, ...goal.target].join()
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const { pos, target } = goal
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
  }, [key, seated, reducedMotion]) // eslint-disable-line react-hooks/exhaustive-deps -- `key` holds every number of `goal`

  // Film mode: a slow side-to-side drift, made for 9:16 recording.
  useFrame((state) => {
    if (filmMode && ref.current && !reducedMotion) void ref.current.rotateTo(Math.sin(state.clock.elapsedTime * 0.15) * 0.55, ref.current.polarAngle, false)
  })

  return <CameraControls ref={ref} enabled={!locked && !filmMode} smoothTime={0.35} />
}
