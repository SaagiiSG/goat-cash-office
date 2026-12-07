import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { accentFor, botInfo } from '@shared/bots'
import type { BotId, BotState } from '@shared/protocol'
import { BotTag } from '@/ui/ar/BotTag'
import { rankOf } from '@/ui/ar/screenPositions'
import { BOT_SCALE, HelmetBot, type DisplayStatus } from '../bot/HelmetBot'
import type { Quality } from '../bot/materials'
import type { Seat, Vec3 } from '../building/layout'
import type { Planner } from './paths'

export const SPEED = 2.2 // metres per second
// The tag's bottom centre, just over the helmet (lower while seated); the scene projects this point for overlays.
export const TAG_Y = { standing: 2.2, seated: 1.85 }

export interface BotActorProps {
  bot: BotState
  display: DisplayStatus
  /** Where placement puts the bot now; it walks there through the building's doors. */
  spot: Seat & { seated: boolean }
  /** The spot is this bot's own desk: seated there, its pose shows its status. */
  atDesk?: boolean
  planner: Planner
  quality: Quality
  reducedMotion: boolean
  carrying?: boolean
  lookAt?: THREE.Vector3
  /** This bot's panel is open. */
  selected?: boolean
  /** Where the scene finds each bot's tag anchor to project it. */
  anchors?: Map<BotId, THREE.Object3D>
  /** The DOM layer the tag renders into. */
  tagLayer?: RefObject<HTMLElement>
  onClick: (id: BotId) => void
}

/** `from` turned toward `to` by the share k, the short way round. */
const turn = (from: number, to: number, k: number) => from + (((((to - from + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI) * k

export function BotActor({ bot, display, spot, atDesk = false, planner, quality, reducedMotion, carrying = false, lookAt, selected, anchors, tagLayer, onClick }: BotActorProps) {
  const group = useRef<THREE.Group>(null)
  const anchor = useRef<THREE.Group>(null)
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

  useEffect(() => {
    if (!anchors || !anchor.current) return
    anchors.set(bot.id, anchor.current)
    return () => void anchors.delete(bot.id)
  }, [anchors, bot.id])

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
  // one z band per declutter rank, nearest on top within it: a tag paints over the tags it pushed aside, and their stems
  const band = 4 - rankOf(display, !!selected)
  return (
    <group ref={group}>
      <group scale={BOT_SCALE}>
        <HelmetBot
          status={display}
          prop={info.prop}
          accent={info.builtIn ? undefined : accentFor(bot.id)}
          quality={quality}
          walking={walking}
          carrying={carrying}
          seated={spot.seated && !walking}
          atDesk={atDesk && spot.seated && !walking}
          reducedMotion={reducedMotion}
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
      </group>
      <group ref={anchor} position-y={spot.seated && !walking ? TAG_Y.seated : TAG_Y.standing}>
        {(bot.arrived || walking) && (
          <Html portal={tagLayer} zIndexRange={[(band + 1) * 3_000_000, band * 3_000_000 + 1000]} style={{ pointerEvents: 'none' }}>
            <BotTag id={bot.id} name={info.nameMn} status={display} lastText={bot.lastText} selected={selected} hover={hover} onClick={() => onClick(bot.id)} />
          </Html>
        )}
      </group>
    </group>
  )
}
