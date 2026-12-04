import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { botInfo } from '@shared/bots'
import type { BotId, BotState } from '@shared/protocol'
import { mn } from '@/i18n/mn'
import { HelmetBot, type DisplayStatus } from '../bot/HelmetBot'
import type { Quality } from '../bot/materials'
import { DESKS, OUTSIDE, type Vec3 } from '../layout'
import { planPath, targetFor } from './paths'

export const BOT_SCALE = 1.3
const SPEED = 2.2 // world units per second
const HANDOFF_PAUSE_S = 1.6

export interface Handoff {
  to: BotId
  key: string
}

export interface BotActorProps {
  bot: BotState
  display: DisplayStatus
  seatIndex: number
  quality: Quality
  reducedMotion: boolean
  handoff?: Handoff
  lookAt?: THREE.Vector3
  onHandoffDone: (id: BotId) => void
  onClick: (id: BotId) => void
}

const handoffSpot = (to: BotId): Vec3 => {
  const [x, , z] = DESKS[to].pos
  return [x + 0.9, 0, z + 1.75]
}

export function BotActor({ bot, display, seatIndex, quality, reducedMotion, handoff, lookAt, onHandoffDone, onClick }: BotActorProps) {
  const group = useRef<THREE.Group>(null)
  const start = targetFor(bot, display, seatIndex)
  const pos = useRef(new THREE.Vector3(...start))
  const path = useRef<Vec3[]>([])
  const [walking, setWalking] = useState(false)
  const [hover, setHover] = useState(false)
  const [phase, setPhase] = useState<'none' | 'go' | 'wait' | 'back'>('none')
  const waitUntil = useRef(0)

  useEffect(() => {
    if (handoff && phase === 'none') setPhase(reducedMotion ? 'none' : 'go')
    if (handoff && reducedMotion) onHandoffDone(bot.id)
  }, [handoff, phase, reducedMotion, onHandoffDone, bot.id])

  const target: Vec3 = phase === 'go' || phase === 'wait' ? handoffSpot(handoff!.to) : targetFor(bot, display, seatIndex)
  const key = target.join(',')

  useEffect(() => {
    const goal = key.split(',').map(Number) as Vec3
    if (reducedMotion) {
      pos.current.set(...goal)
      path.current = []
      return
    }
    path.current = planPath([pos.current.x, 0, pos.current.z], goal).slice(1)
    if (path.current.length) setWalking(true)
  }, [key, reducedMotion])

  useFrame((state, dt) => {
    const g = group.current
    if (!g) return
    const next = path.current[0]
    if (next) {
      const dir = new THREE.Vector3(next[0] - pos.current.x, 0, next[2] - pos.current.z)
      const dist = dir.length()
      const step = Math.min(dist, SPEED * Math.min(dt, 0.25))
      if (dist > 1e-4) {
        pos.current.addScaledVector(dir.normalize(), step)
        g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, Math.atan2(dir.x, dir.z), 0.2)
      }
      if (dist - step < 1e-3) path.current.shift()
      if (!path.current.length) {
        setWalking(false)
        if (phase === 'go') {
          waitUntil.current = state.clock.elapsedTime + HANDOFF_PAUSE_S
          setPhase('wait')
        } else if (phase === 'back') {
          setPhase('none')
          onHandoffDone(bot.id)
        }
      }
    } else {
      g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, phase === 'wait' ? Math.PI : 0, 0.12)
      if (phase === 'wait' && state.clock.elapsedTime > waitUntil.current) setPhase('back')
    }
    g.position.copy(pos.current)
    // Bots that haven't walked in yet stay out of sight beyond the door.
    g.visible = bot.arrived || walking || pos.current.distanceTo(new THREE.Vector3(...OUTSIDE)) > 0.5
  })

  const info = useMemo(() => botInfo(bot.id), [bot.id])
  return (
    <group ref={group}>
      <group scale={BOT_SCALE}>
        <HelmetBot
          status={display}
          prop={info.prop}
          quality={quality}
          walking={walking}
          carrying={phase === 'go' || phase === 'wait'}
          lookAt={lookAt}
          onClick={(e) => {
            e.stopPropagation()
            onClick(bot.id)
          }}
          onPointerOver={(e) => {
            e.stopPropagation()
            setHover(true)
            document.body.style.cursor = 'pointer'
          }}
          onPointerOut={() => {
            setHover(false)
            document.body.style.cursor = ''
          }}
        />
        {hover && (
          <Html position={[0, 2.75, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
            <div className="bot-tag">
              <strong>{info.nameMn}</strong>
              <span>{mn.status[display]}</span>
            </div>
          </Html>
        )}
      </group>
    </group>
  )
}
