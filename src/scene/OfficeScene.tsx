import { Html } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { teamKey } from '@shared/bots'
import type { BotId, Snapshot } from '@shared/protocol'
import { displayStatus, hallCustomers } from '@/state/derive'
import { RoomLabel } from '@/ui/ar/RoomLabel'
import { declutter, LABEL_H, labelWidth, placedBox, rankOf, SCREEN_HZ, screenPositions, tagWidth, type Box, type ScreenPoint, type TagBox } from '@/ui/ar/screenPositions'
import type { Quality } from './bot/materials'
import { Building } from './building/Building'
import { WALL_H } from './building/cutaway'
import type { Layout, Seat, Vec3 } from './building/layout'
import { CameraRig, type Insets } from './CameraRig'
import { centerOf } from './building/Walls'
import { Customer } from './Customer'
import { BotActor, SPEED } from './motion/BotActor'
import { customerSpots } from './motion/customerSpots'
import { createPlanner } from './motion/paths'
import { freshHandoffs, placeBots, visitSpot, type PlaceContext } from './motion/placement'
import { RoomEnv } from './RoomEnv'
import { FADE_MS, useFadedLayout } from './useFadedLayout'

export type TimeOfDay = 'now' | 'day' | 'evening' | 'night'
type Resolved = Exclude<TimeOfDay, 'now'>

export function resolveTime(t: TimeOfDay, hour = new Date().getHours()): Resolved {
  if (t !== 'now') return t
  return hour >= 6 && hour < 17 ? 'day' : hour >= 17 && hour < 20 ? 'evening' : 'night'
}

export const LIGHT: Record<Resolved, { bg: string; sun: string; sunI: number; sunPos: [number, number, number]; hemiSky: string; hemiGround: string; hemiI: number; env: number }> = {
  day: { bg: '#e9dcc8', sun: '#ffe2b8', sunI: 2.4, sunPos: [14, 16, 6], hemiSky: '#fff3e0', hemiGround: '#6b4a2e', hemiI: 0.6, env: 0.45 },
  evening: { bg: '#d9a27a', sun: '#ffb070', sunI: 1.9, sunPos: [18, 7, 4], hemiSky: '#ffd2a8', hemiGround: '#4a2e1e', hemiI: 0.4, env: 0.32 },
  night: { bg: '#141a26', sun: '#8fa8ff', sunI: 0.35, sunPos: [10, 14, 8], hemiSky: '#3a4a6b', hemiGround: '#1a1410', hemiI: 0.25, env: 0.12 },
}

export interface OfficeSceneProps {
  snapshot: Snapshot
  /** The building for the snapshot's bots (`useLayout`); a new one fades in. */
  layout: Layout
  timeOfDay: TimeOfDay
  quality: Quality
  focus?: BotId
  filmMode: boolean
  /** First person: the member walks the office at eye height. */
  walking?: boolean
  locked: boolean
  reducedMotion: boolean
  insets?: Insets
  /** The room the member sits in (seat view), or null for the overseer view. Its idle team gathers at the table. */
  seatRoomId: string | null
  onBotClick: (id: BotId) => void
  /** Without it the doors take no taps. */
  onDoorClick?: (roomId: string) => void
  /** The customer whose panel is open. */
  customer?: string
  onSelectCustomer: (id: string) => void
}

const HANDOFF_SIT_MS = 6000 // seated at the table: the giver holds the envelope the first half, the receiver the second

type Handoff = PlaceContext['handoffs'][number]
/** A handoff on stage, with the wall-clock times the envelope changes hands and the bots go back. */
interface Staged extends Handoff {
  pass: number
  end: number
}

const atOwnDesk = (spot: Seat, desk: Seat | undefined) => !!desk && spot.pos[0] === desk.pos[0] && spot.pos[2] === desk.pos[2]
const pathLength = (path: Vec3[]) => path.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - path[i - 1][0], p[2] - path[i - 1][2]) : 0), 0)

/**
 * Where every bot goes (placeBots), plus the handoff placement leaves out: when the receiver is waiting (at its own desk),
 * the giver carries the envelope over and stands beside it (visitSpot). `staged` holds the handoffs that show.
 */
function stage(snapshot: Snapshot, layout: Layout, now: number, handoffs: Handoff[], seatedRoomId: string | null) {
  const p = placeBots(snapshot, layout, { now, handoffs, seatedRoomId })
  const staged = new Set(p.meetings.filter((m) => m.kind === 'handoff').map((m) => m.key))
  for (const h of handoffs) {
    if (staged.has(h.key)) continue
    const [from, to] = [h.from, h.to].map((id) => snapshot.bots.find((b) => b.id === id))
    if (!from?.arrived || !to?.arrived || from === to || displayStatus(to, now) !== 'waiting' || displayStatus(from, now) === 'waiting') continue
    p.spot[from.id] = { ...visitSpot(p.spot[to.id], atOwnDesk(p.spot[to.id], layout.desks[to.id])), seated: false }
    staged.add(h.key)
  }
  return { ...p, staged }
}

type TagInfo = Pick<TagBox, 'rank' | 'w'>
/** A room label's anchor (its bottom centre) and the text it shows. */
type LabelInfo = { id: string; pos: Vec3; name: string; count?: number }

/**
 * Projects every visible bot's tag anchor to the screen, SCREEN_HZ times a second, and writes it with the declutter result.
 * Room labels are projected too, as fixed boxes the tags keep clear of.
 */
function ScreenProjector({ anchors, tags, labels }: { anchors: Map<BotId, THREE.Object3D>; tags: Record<BotId, TagInfo>; labels: LabelInfo[] }) {
  const since = useRef(1 / SCREEN_HZ) // the first frame writes
  const v = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => () => screenPositions.write(new Map(), {}), [])
  useFrame(({ camera, size }, dt) => {
    since.current += dt
    if (since.current < 1 / SCREEN_HZ) return
    since.current %= 1 / SCREEN_HZ // keep the remainder: resetting to 0 drifts a 60 fps loop down to 20 writes a second
    // v (a world position) on the screen
    const project = () => {
      v.project(camera)
      // behind the camera the projection mirrors; flip it so an edge pointer still points toward the bot
      const behind = v.z > 1
      const [nx, ny] = behind ? [-v.x, -v.y] : [v.x, v.y]
      return { x: size.left + ((nx + 1) / 2) * size.width, y: size.top + ((1 - ny) / 2) * size.height, onScreen: !behind && Math.abs(nx) <= 1 && Math.abs(ny) <= 1 }
    }
    const points = new Map<BotId, ScreenPoint>()
    const boxes: TagBox[] = []
    for (const [id, a] of anchors) {
      if (!a.parent?.visible || !tags[id]) continue
      const depth = a.getWorldPosition(v).distanceTo(camera.position) // drei orders tags by this distance too: nearer on top
      const p = { ...project(), depth }
      points.set(id, p)
      if (p.onScreen) boxes.push({ id, x: p.x, y: p.y, depth: p.depth, ...tags[id] })
    }
    const phone = size.width < 768 // RoomLabel's max-md sizes
    const fixed = labels.flatMap((l): Box[] => {
      v.set(...l.pos)
      const p = project()
      const w = labelWidth(l.count === undefined ? l.name : `${l.name} · ${l.count}`, phone)
      return p.onScreen ? [{ l: p.x - w / 2, r: p.x + w / 2, t: p.y - LABEL_H, b: p.y }] : []
    })
    const span = { l: size.left, r: size.left + size.width }
    const places = declutter(boxes, fixed, span)
    // how far each tag slid in from a side to stay on screen (whole px, so a tag re-renders only when it moves a pixel)
    const shifts: Record<string, number> = {}
    for (const t of boxes) {
      const b = placedBox(t, places[t.id], span)
      const dx = Math.round((b.l + b.r) / 2 - t.x)
      if (dx) shifts[t.id] = dx
    }
    screenPositions.write(points, places, shifts)
  })
  return null
}

const LABELLED = new Set(['wing', 'meeting', 'studio'])

export function OfficeScene({ snapshot, layout: nextLayout, timeOfDay, quality, focus, filmMode, walking, locked, reducedMotion, insets, seatRoomId, onBotClick, onDoorClick, customer, onSelectCustomer }: OfficeSceneProps) {
  const time = resolveTime(timeOfDay)
  const L = LIGHT[time]
  const { layout, fading } = useFadedLayout(nextLayout, reducedMotion)
  const planner = createPlanner(layout)
  const now = Date.now()
  const [handoffs, setHandoffs] = useState<Staged[]>([])
  const live = handoffs.filter((h) => h.end > now)
  const placement = stage(snapshot, layout, now, live, seatRoomId)
  const anchors = useMemo(() => new Map<BotId, THREE.Object3D>(), [])
  const customers = hallCustomers(snapshot)
  const customerAt = customerSpots(layout, customers.length, { main: !!customers[0]?.main, reducedMotion })
  // Tags and room labels render here: a fixed target, since drei Html remounts (and can lose its content) when its default target changes
  const overlay = useRef<HTMLDivElement>(null!)
  const tags = Object.fromEntries(
    snapshot.bots.map((b): [BotId, TagInfo] => {
      const d = displayStatus(b, now)
      return [b.id, { rank: rankOf(d, b.id === focus), w: tagWidth(b.name, d === 'waiting') }]
    }),
  )
  const carrying = new Set(live.filter((h) => placement.staged.has(h.key)).map((h) => (now < h.pass ? h.from : h.to)))
  const labels = layout.rooms.filter((r) => LABELLED.has(r.kind)).map((r): LabelInfo => {
    // between the room's centre and its outer wall: away from the hall's crowd, clear of the side panels
    const [cx, , cz] = centerOf(r.rect)
    const count = r.kind === 'wing' ? snapshot.bots.filter((b) => r.teamKeys.includes(teamKey(b.team))).length : undefined
    return { id: r.id, pos: [cx + 0.4 * (cx - r.door.pos[0]), WALL_H + 0.3, cz + 0.4 * (cz - r.door.pos[2])], name: r.label, count }
  })

  // Handoffs seen live go on stage; the clock starts once both bots have had time to walk to their seats.
  const seen = useRef<Set<string> | null>(null)
  useEffect(() => {
    const t = Date.now()
    const r = freshHandoffs(seen.current, snapshot.tasks, t)
    seen.current = r.seen
    if (!r.fresh.length) return
    const active = handoffs.filter((h) => h.end > t)
    const p = stage(snapshot, layout, t, [...active, ...r.fresh], seatRoomId)
    const added = r.fresh
      .filter((h) => p.staged.has(h.key))
      .map((h): Staged => {
        // shortcut: timed from each bot's current spot, not where a mid-walk bot really is; a late bot sits for less
        const walk = reducedMotion ? 0 : (Math.max(...[h.from, h.to].map((id) => pathLength(planner.planPath(placement.spot[id].pos, p.spot[id].pos)))) / SPEED) * 1000
        return { ...h, pass: t + walk + HANDOFF_SIT_MS / 2, end: t + walk + HANDOFF_SIT_MS }
      })
    if (added.length) setHandoffs([...active, ...added])
  }, [snapshot.tasks]) // eslint-disable-line react-hooks/exhaustive-deps -- once per task change; the closure is this render's
  // Re-render when an envelope changes hands, and drop handoffs that are over.
  useEffect(() => {
    const t = Date.now()
    const next = Math.min(...handoffs.flatMap((h) => [h.pass, h.end]).filter((x) => x > t))
    if (next === Infinity) return
    const id = window.setTimeout(() => setHandoffs((hs) => hs.filter((h) => h.end > Date.now())), next - t + 16)
    return () => window.clearTimeout(id)
  }, [handoffs])

  const b = layout.bounds
  const sun = Math.hypot(...L.sunPos)
  const reach = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 3
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Canvas shadows camera={{ position: [0, 12.5, 19.5], fov: 40, near: 0.5, far: 200 }} dpr={quality === 'high' ? [1, 2] : [1, 1.5]} gl={{ antialias: quality === 'low' }}>
        <color attach="background" args={[L.bg]} />
        <RoomEnv intensity={L.env} />
        <hemisphereLight args={[L.hemiSky, L.hemiGround, L.hemiI]} />
        <directionalLight position={L.sunPos.map((v) => (v / sun) * 50) as Vec3} intensity={L.sunI} color={L.sun} castShadow shadow-mapSize={quality === 'high' ? [4096, 4096] : [1024, 1024]} shadow-normalBias={0.03} shadow-bias={-0.0004}>
          <orthographicCamera attach="shadow-camera" args={[-reach, reach, reach, -reach, 1, 120]} />
        </directionalLight>
        <Building layout={layout} snapshot={snapshot} meetings={placement.meetings} night={time === 'night'} quality={quality} reducedMotion={reducedMotion} walking={walking} onDoorClick={onDoorClick} />
        {snapshot.bots.map((bot) => (
          <BotActor
            key={bot.id}
            bot={bot}
            display={displayStatus(bot, now)}
            spot={placement.spot[bot.id]}
            atDesk={atOwnDesk(placement.spot[bot.id], layout.desks[bot.id])}
            planner={planner}
            quality={quality}
            reducedMotion={reducedMotion}
            carrying={carrying.has(bot.id)}
            selected={focus === bot.id}
            anchors={anchors}
            tagLayer={overlay}
            onClick={onBotClick}
          />
        ))}
        <ScreenProjector anchors={anchors} tags={tags} labels={labels} />
        {labels.map((l) => (
          <Html key={l.id} position={l.pos} portal={overlay} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <RoomLabel name={l.name} count={l.count} />
          </Html>
        ))}
        {customers.map(
          (c, i) =>
            customerAt[i] && <Customer key={c.id} customer={c} index={i} spot={customerAt[i]} layout={layout} reducedMotion={reducedMotion} selected={c.id === customer} onSelect={onSelectCustomer} tagLayer={overlay} />,
        )}
        <CameraRig
          layout={layout}
          focus={focus ? placement.spot[focus] : undefined}
          seat={seatRoomId ? layout.rooms.find((r) => r.id === seatRoomId) : undefined}
          filmMode={filmMode}
          walking={walking}
          locked={locked}
          reducedMotion={reducedMotion}
          insets={insets}
        />
        {quality === 'high' ? (
          <EffectComposer>
            <Bloom mipmapBlur luminanceThreshold={1.6} intensity={0.35} />
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          </EffectComposer>
        ) : (
          <EffectComposer multisampling={0}>
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          </EffectComposer>
        )}
      </Canvas>
      <div ref={overlay} style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }} />
      <div aria-hidden style={{ position: 'absolute', inset: 0, background: L.bg, opacity: fading ? 1 : 0, transition: `opacity ${FADE_MS}ms ease`, pointerEvents: 'none' }} />
    </div>
  )
}
