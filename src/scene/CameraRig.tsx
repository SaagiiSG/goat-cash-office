import { CameraControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { BotId } from '@shared/protocol'
import { DESKS } from './layout'

const TARGET = { x: 0, y: 0.4, z: -0.6 }
const DIR = { y: 0.515, z: 0.857 } // ~31° down, looking at the office from the open front
const HALF_W = 13
const HALF_D = 8

/** How far back the overview camera sits so the whole office fits this screen shape. */
export function overviewDistance(aspect: number, vfovDeg: number): number {
  const t = Math.tan((vfovDeg * Math.PI) / 360)
  return Math.max(HALF_W / (t * aspect), HALF_D / t / 0.95)
}

export interface CameraRigProps {
  focus?: BotId
  filmMode: boolean
  locked: boolean
  reducedMotion: boolean
}

export function CameraRig({ focus, filmMode, locked, reducedMotion }: CameraRigProps) {
  const ref = useRef<CameraControls>(null)
  const size = useThree((s) => s.size)
  const fov = useThree((s) => ('fov' in s.camera ? (s.camera.fov as number) : 40))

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
      const d = overviewDistance(size.width / Math.max(1, size.height), fov)
      void c.setLookAt(TARGET.x, TARGET.y + DIR.y * d, TARGET.z + DIR.z * d, TARGET.x, TARGET.y, TARGET.z, animate)
    }
  }, [focus, filmMode, size.width, size.height, fov, reducedMotion])

  // Film mode: a slow side-to-side drift, made for 9:16 recording.
  useFrame((state) => {
    if (filmMode && ref.current && !reducedMotion) void ref.current.rotateTo(Math.sin(state.clock.elapsedTime * 0.15) * 0.55, ref.current.polarAngle, false)
  })

  return <CameraControls ref={ref} enabled={!locked && !filmMode} smoothTime={0.35} minDistance={4} maxDistance={60} maxPolarAngle={1.32} />
}
