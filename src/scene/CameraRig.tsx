import { CameraControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { Rect, Seat } from './building/layout'

const TARGET_Y = 0.4
const DIR = { y: 0.616, z: 0.788 } // ~38° down, looking at the office from the open front

/**
 * How far back the overview camera sits so the whole building fits the free part of the screen.
 * aspect = free width / window height; heightShare = free height / window height.
 */
export function overviewDistance(bounds: Rect, aspect: number, vfovDeg: number, heightShare = 1): number {
  const t = Math.tan((vfovDeg * Math.PI) / 360)
  return Math.max((bounds.maxX - bounds.minX) / 2 / (t * aspect), (bounds.maxZ - bounds.minZ) / 2 / (t * heightShare) / 0.95)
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
  bounds: Rect
  /** The focused bot's spot. */
  focus?: Seat
  filmMode: boolean
  locked: boolean
  reducedMotion: boolean
  insets?: Insets
}

export function CameraRig({ bounds, focus, filmMode, locked, reducedMotion, insets = NO_INSETS }: CameraRigProps) {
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

  // plain numbers, so a new placement object with the same spot doesn't restart the glide
  const [fx, fz] = focus ? [focus.pos[0], focus.pos[2]] : [undefined, undefined]
  const { minX, maxX, minZ, maxZ } = bounds
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const animate = !reducedMotion
    if (filmMode) {
      void c.setLookAt(0, 6.8, 10.5, 0, 1.0, -2.8, animate)
    } else if (fx !== undefined && fz !== undefined) {
      void c.setLookAt(fx, 4.4, fz + 7.2, fx, 1.3, fz + 0.4, animate)
    } else {
      const box = { minX, maxX, minZ, maxZ }
      const [cx, cz] = [(minX + maxX) / 2, (minZ + maxZ) / 2]
      const d = overviewDistance(box, freeW / size.height, fov, freeH / size.height)
      void c.setLookAt(cx, TARGET_Y + DIR.y * d, cz + DIR.z * d, cx, TARGET_Y, cz, animate)
    }
  }, [fx, fz, minX, maxX, minZ, maxZ, filmMode, size.width, size.height, fov, reducedMotion, freeW, freeH])

  // Film mode: a slow side-to-side drift, made for 9:16 recording.
  useFrame((state) => {
    if (filmMode && ref.current && !reducedMotion) void ref.current.rotateTo(Math.sin(state.clock.elapsedTime * 0.15) * 0.55, ref.current.polarAngle, false)
  })

  return <CameraControls ref={ref} enabled={!locked && !filmMode} smoothTime={0.35} minDistance={4} maxDistance={60} maxPolarAngle={1.32} />
}
