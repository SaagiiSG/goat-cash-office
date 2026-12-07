import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { BotProp } from '@shared/bots'
import type { BotStatus } from '@shared/protocol'
import { buildBot } from './build'
import { furUniforms } from './fur'
import type { Quality } from './materials'
import { deskPose } from './pose'

export type DisplayStatus = BotStatus | 'stale'

export interface HelmetBotProps {
  status: DisplayStatus
  prop?: BotProp
  /** A non-GOAT bot's accent colour (spec §5). */
  accent?: string
  quality?: Quality
  lookAt?: THREE.Vector3
  walking?: boolean
  carrying?: boolean
  /** Sitting on a chair, sofa or bench: body at seat height, legs forward. */
  seated?: boolean
  /** Seated at its own desk: the pose shows the status (deskPose). */
  atDesk?: boolean
  /** Hold a still pose: no bob, sway, pulse or blink. */
  reducedMotion?: boolean
  position?: [number, number, number]
  rotationY?: number
  onClick?: (e: ThreeEvent<MouseEvent>) => void
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void
}

const EYE: Record<DisplayStatus, string> = { working: '#ffd25e', idle: '#ffd25e', waiting: '#ff9d1c', error: '#ff3030', stale: '#9aa3ad' }
const MARKER: Partial<Record<DisplayStatus, string>> = { waiting: '#ffa31a', error: '#ff2b2b', stale: '#b8c0c9' }
const tmp = new THREE.Vector3()
/** How big the office draws a bot: about 1.45 m to the helmet's top, so it fits real-size desks, chairs and sofas. */
export const BOT_SCALE = 0.85
const SEAT_H = 0.48 // metres: the chairs', sofas' and benches' seat height
// In the bot's own units: the shell's bottom (y 0.08) rests on the seat, set back 12 cm onto the cushion.
const SIT = { lift: SEAT_H / BOT_SCALE - 0.08, back: 0.12 / BOT_SCALE }

export function HelmetBot({ status, prop, accent, quality = 'high', lookAt, walking = false, carrying = false, seated = false, atDesk = false, reducedMotion = false, position, rotationY = 0, onClick, onPointerOver, onPointerOut }: HelmetBotProps) {
  const parts = useMemo(() => buildBot(prop, quality, accent), [prop, quality, accent])
  useEffect(() => () => parts.dispose(), [parts])
  const phase = useMemo(() => Math.random() * 10, [])
  const blink = useRef({ next: 1 + Math.random() * 3, at: -1 })

  useEffect(() => {
    parts.eyeMat.emissive.set(EYE[status])
    const mk = MARKER[status]
    if (mk) parts.markerMat.emissive.set(mk)
    for (const [kind, group] of Object.entries(parts.markers)) group.visible = kind === status
  }, [parts, status])

  useEffect(() => {
    parts.envelope.visible = carrying
    parts.prop.visible = !carrying
  }, [parts, carrying])

  useEffect(() => {
    parts.root.position.set(0, seated ? SIT.lift : 0, seated ? -SIT.back : 0)
    parts.legs.forEach((leg, i) => {
      leg.rotation.x = seated ? Math.PI / 2 : 0
      leg.position.set((i ? 1 : -1) * 0.17, seated ? 0.1 : 0.125, seated ? 0.22 : 0.02)
    })
  }, [parts, seated])

  useFrame((state) => {
    const t = reducedMotion ? 0 : state.clock.elapsedTime + phase
    if (!reducedMotion) furUniforms.uTime.value = state.clock.elapsedTime
    const { root, upper, head, arms, feather, eyes, eyeMat } = parts

    upper.position.y = Math.sin(t * 2) * 0.012 + (walking ? Math.abs(Math.sin(t * 8)) * 0.03 : 0)
    root.rotation.z = walking ? Math.sin(t * 8) * 0.06 : 0

    let yaw = Math.sin(t * 0.6) * (status === 'idle' ? 0.32 : 0.18)
    if (lookAt) {
      head.parent!.getWorldPosition(tmp)
      const local = head.parent!.worldToLocal(lookAt.clone())
      yaw = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -0.9, 0.9)
    }
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, yaw + (status === 'error' ? Math.sin(t * 38) * 0.04 : 0), 0.15)
    head.rotation.z = status === 'waiting' ? 0.16 + Math.sin(t * 1.2) * 0.03 : Math.sin(t * 0.9) * 0.05
    head.rotation.x = Math.sin(t * 0.8) * 0.04

    // At its own desk the pose shows the status; walking, meetings and handoffs keep the arms below.
    const desk = atDesk && !carrying ? deskPose(status, t, reducedMotion) : undefined
    upper.rotation.x = desk?.lean ?? 0
    arms.forEach((arm, i) => (arm.rotation.z = (i ? 1 : -1) * (desk?.spread[i] ?? 0.35)))
    if (desk) {
      arms[0].rotation.x = desk.arms[0]
      arms[1].rotation.x = desk.arms[1]
    } else if (carrying) {
      arms[0].rotation.x = -1.1
      arms[1].rotation.x = -1.1
    } else {
      const swing = walking ? Math.sin(t * 8) * 0.5 : Math.sin(t * 2) * 0.15
      arms[0].rotation.x = swing
      // The prop hand stays raised so the job reads from across the office.
      arms[1].rotation.x = walking ? -swing : -0.75 - swing * 0.4
    }
    feather.rotation.z = Math.sin(t * 1.6 - 0.6) * 0.07
    feather.rotation.x = Math.sin(t * 1.1) * 0.04

    eyeMat.emissiveIntensity =
      status === 'waiting' ? 4 + 2.5 * Math.sin(t * 4) : status === 'error' ? (Math.sin(t * 23) > -0.2 ? 7 : 1.5) : status === 'idle' ? 1.2 : status === 'stale' ? 1.5 : 6
    const b = blink.current
    if (t > b.next) {
      b.at = t
      b.next = t + 2.2 + Math.random() * 3
    }
    const k = Math.max(0, 1 - Math.abs(t - b.at - 0.07) / 0.07)
    for (const e of eyes) e.scale.y = 1 - 0.9 * k

    for (const mk of Object.values(parts.markers)) {
      if (!mk.visible) continue
      mk.position.y = 2.45 + Math.sin(t * 3) * 0.04
      mk.rotation.y = Math.sin(t * 2) * 0.5
    }
  })

  return (
    <group position={position} rotation-y={rotationY} onClick={onClick} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
      <primitive object={parts.root} />
    </group>
  )
}
