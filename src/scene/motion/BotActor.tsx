import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { botInfo } from '@shared/bots'
import type { BotId, BotState } from '@shared/protocol'
import { mn } from '@/i18n/mn'
import { BOT_SCALE, HelmetBot, type DisplayStatus } from '../bot/HelmetBot'
import type { Quality } from '../bot/materials'
import type { Seat, Vec3 } from '../building/layout'
import type { Planner } from './paths'

export const SPEED = 2.2 // metres per second

export interface BotActorProps {
  bot: BotState
  display: DisplayStatus
  /** Where placement puts the bot now; it walks there through the building's doors. */
  spot: Seat & { seated: boolean }
  planner: Planner
  quality: Quality
  reducedMotion: boolean
  carrying?: boolean
  lookAt?: THREE.Vector3
  onClick: (id: BotId) => void
}

/** `from` turned toward `to` by the share k, the short way round. */
const turn = (from: number, to: number, k: number) => from + (((((to - from + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI) * k

export function BotActor({ bot, display, spot, planner, quality, reducedMotion, carrying = false, lookAt, onClick }: BotActorProps) {
  const group = useRef<THREE.Group>(null)
  const pos = useRef(new THREE.Vector3(...spot.pos))
  const path = useRef<Vec3[]>([])
  const placed = useRef(false) // facing snaps on the first frame, then turns
  const [walking, setWalking] = useState(false)
  const [hover, setHover] = useState(false)
  const [x, , z] = spot.pos

  useEffect(() => {
    if (reducedMotion) {
      pos.current.set(x, 0, z)
      path.current = []
      setWalking(false)
      return
    }
    if (Math.hypot(pos.current.x - x, pos.current.z - z) < 1e-3) return
    path.current = planner.planPath([pos.current.x, 0, pos.current.z], [x, 0, z]).slice(1)
    setWalking(path.current.length > 0)
  }, [x, z, planner, reducedMotion])

  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
    const next = path.current[0]
    if (next) {
      const dir = new THREE.Vector3(next[0] - pos.current.x, 0, next[2] - pos.current.z)
      const dist = dir.length()
      const step = Math.min(dist, SPEED * Math.min(dt, 0.25))
      if (dist > 1e-4) {
        pos.current.addScaledVector(dir.normalize(), step)
        g.rotation.y = turn(g.rotation.y, Math.atan2(dir.x, dir.z), 0.2)
      }
      if (dist - step < 1e-3) path.current.shift()
      if (!path.current.length) setWalking(false)
    } else {
      g.rotation.y = reducedMotion || !placed.current ? spot.facing : turn(g.rotation.y, spot.facing, 0.12)
    }
    placed.current = true
    g.position.copy(pos.current)
    // Bots that haven't walked in yet stay out of sight beyond the door.
    g.visible = bot.arrived || walking
  })

  const info = useMemo(() => botInfo(bot.id, bot), [bot])
  return (
    <group ref={group}>
      <group scale={BOT_SCALE}>
        <HelmetBot
          status={display}
          prop={info.prop}
          quality={quality}
          walking={walking}
          carrying={carrying}
          seated={spot.seated && !walking}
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
