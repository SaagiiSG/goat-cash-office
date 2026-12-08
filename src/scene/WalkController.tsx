import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Layout, Vec3 } from './building/layout'
import { moveFromInput, walkObstacles, walkStart, walkStep } from './motion/walk'
import { bob, EYE, joystick, useLookDrag, useWalkKeys, type WalkEye } from './walkControls'

const DEG = Math.PI / 180
const ENTER_S = 1 // the glide down to the eye at the door; instant with reduced motion
const EASE = { look: 18, pace: 10 } // per s: how fast the view and the pace catch up, so neither starts or stops with a jolt
const NEAR = 0.1 // m: the orbit camera's 0.5 m near plane would cut through a wall the walker stands next to

/** dev-only: /?ui&walk=x,z[,yaw,pitch] (degrees) starts walking there, for screenshots. */
function devStart(): WalkEye | undefined {
  if (!import.meta.env.DEV) return
  const n = new URLSearchParams(location.search).get('walk')?.split(',').map(Number) ?? []
  if (n.length < 2 || n.some((v) => !Number.isFinite(v))) return
  return { pos: [n[0], 0, n[1]], yaw: (n[2] ?? 0) * DEG, pitch: (n[3] ?? 0) * DEG }
}

/**
 * First person: holds the camera while walking (CameraRig unmounts the orbit controls). Keys and the joystick move through
 * walkStep, a drag looks, and the eye bobs unless reduced motion. On the way out it hands its eye to `onLeave`.
 */
export function WalkController({ layout, reducedMotion, onLeave }: { layout: Layout; reducedMotion: boolean; onLeave: (eye: WalkEye) => void }) {
  const get = useThree((s) => s.get)
  const el = useThree((s) => (s.events.connected as HTMLElement | undefined) ?? s.gl.domElement)
  const obstacles = useMemo(() => walkObstacles(layout), [layout])
  const [start] = useState(() => devStart() ?? { ...walkStart(layout), pitch: 0 })
  const look = useRef({ yaw: start.yaw, pitch: start.pitch })
  const me = useRef({ pos: start.pos as Vec3, yaw: start.yaw, pitch: start.pitch, vx: 0, vz: 0, walked: 0, glide: reducedMotion ? 1 : 0 })
  const keys = useWalkKeys()
  useLookDrag(el, look)
  // scratch objects for the per-frame pose: from = where the glide in started
  const t = useMemo(() => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), euler: new THREE.Euler(0, 0, 0, 'YXZ'), fromPos: new THREE.Vector3(), fromQuat: new THREE.Quaternion() }), [])

  useEffect(() => {
    const { camera } = get()
    const m = me.current
    const near = camera.near
    camera.near = NEAR
    camera.updateProjectionMatrix()
    return () => {
      camera.near = near
      camera.updateProjectionMatrix()
      onLeave({ pos: [camera.position.x, camera.position.y, camera.position.z], yaw: m.yaw, pitch: m.pitch })
    }
  }, [get, onLeave])

  // before every other frame callback (priority 0), so the tags project from this frame's eye
  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.1) // a long frame (a background tab) doesn't fling the walker
    const m = me.current
    const l = look.current
    const k = keys.current
    m.yaw += (l.yaw - m.yaw) * (1 - Math.exp(-EASE.look * dt))
    m.pitch += (l.pitch - m.pitch) * (1 - Math.exp(-EASE.look * dt))
    const want = moveFromInput(k.fwd || k.back || k.left || k.right ? k : joystick, m.yaw)
    const a = 1 - Math.exp(-EASE.pace * dt)
    m.vx += (want.x - m.vx) * a
    m.vz += (want.z - m.vz) * a
    const speed = Math.hypot(m.vx, m.vz)
    if (speed > 1e-3) {
      const p = walkStep(m.pos, { x: m.vx, z: m.vz }, dt, obstacles)
      m.walked += Math.hypot(p[0] - m.pos[0], p[2] - m.pos[2])
      m.pos = p
    }
    t.pos.set(m.pos[0], EYE + bob(m.walked, speed, reducedMotion), m.pos[2])
    t.quat.setFromEuler(t.euler.set(m.pitch, m.yaw, 0))
    if (m.glide >= 1) {
      camera.position.copy(t.pos)
      camera.quaternion.copy(t.quat)
      return
    }
    if (m.glide === 0) {
      t.fromPos.copy(camera.position)
      t.fromQuat.copy(camera.quaternion)
    }
    m.glide = Math.min(1, m.glide + dt / ENTER_S)
    const e = m.glide * m.glide * (3 - 2 * m.glide)
    camera.position.lerpVectors(t.fromPos, t.pos, e)
    camera.quaternion.slerpQuaternions(t.fromQuat, t.quat, e)
  }, -1)

  return null
}
