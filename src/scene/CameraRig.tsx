import { CameraControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { BotId } from '@shared/protocol'
import { DESKS } from './layout'

const TARGET = { x: 0, y: 0.4, z: -0.2 }
const DIR = { y: 0.616, z: 0.788 } // ~38° down, looking at the office from the open front
// The cubicles span about ±11.5; the outer walls may tuck under panel edges.
const HALF_W = 11.6
const HALF_D = 7.2

/**
 * How far back the overview camera sits so the whole office fits the free part of the screen.
 * aspect = free width / window height; heightShare = free height / window height.
 */
export function overviewDistance(aspect: number, vfovDeg: number, heightShare = 1): number {
  const t = Math.tan((vfovDeg * Math.PI) / 360)
  return Math.max(HALF_W / (t * aspect), HALF_D / (t * heightShare) / 0.95)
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
  focus?: BotId
  filmMode: boolean
  locked: boolean
  reducedMotion: boolean
  insets?: Insets
}

export function CameraRig({ focus, filmMode, locked, reducedMotion, insets = NO_INSETS }: CameraRigProps) {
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

  useEffect(() => {
    const c = ref.current
    if (!c) return
    const animate = !reducedMotion
    if (filmMode) {
      void c.setLookAt(0, 6.8, 10.5, 0, 1.0, -2.8, animate)
    } else if (focus) {
      const [x, , z] = DESKS[focus].pos
      void c.setLookAt(x, 4.4, z + 7.2, x, 1.3, z + 0.4, animate)
    } else {
      const d = overviewDistance(freeW / size.height, fov, freeH / size.height)
      void c.setLookAt(TARGET.x, TARGET.y + DIR.y * d, TARGET.z + DIR.z * d, TARGET.x, TARGET.y, TARGET.z, animate)
    }
  }, [focus, filmMode, size.width, size.height, fov, reducedMotion, freeW, freeH])

  // Film mode: a slow side-to-side drift, made for 9:16 recording.
  useFrame((state) => {
    if (filmMode && ref.current && !reducedMotion) void ref.current.rotateTo(Math.sin(state.clock.elapsedTime * 0.15) * 0.55, ref.current.polarAngle, false)
  })

  return <CameraControls ref={ref} enabled={!locked && !filmMode} smoothTime={0.35} minDistance={4} maxDistance={60} maxPolarAngle={1.32} />
}
