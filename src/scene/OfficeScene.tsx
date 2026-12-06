import { Canvas } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useEffect, useRef, useState } from 'react'
import type { BotId, Snapshot } from '@shared/protocol'
import { displayStatus } from '@/state/derive'
import type { Quality } from './bot/materials'
import { Building } from './building/Building'
import type { Layout, Vec3 } from './building/layout'
import { CameraRig, type Insets } from './CameraRig'
import { Customer } from './Customer'
import { BotActor, SPEED } from './motion/BotActor'
import { createPlanner } from './motion/paths'
import { freshHandoffs, placeBots, type PlaceContext } from './motion/placement'
import { RoomEnv } from './RoomEnv'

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
  locked: boolean
  reducedMotion: boolean
  insets?: Insets
  onBotClick: (id: BotId) => void
}

const HANDOFF_SIT_MS = 6000 // seated at the table: the giver holds the envelope the first half, the receiver the second
const BENCH_VISIT = 0.8 // the giver stands this far in front of a waiting receiver's bench seat
const FADE_MS = 150 // each half of the fade when the building is rebuilt

type Handoff = PlaceContext['handoffs'][number]
/** A handoff on stage, with the wall-clock times the envelope changes hands and the bots go back. */
interface Staged extends Handoff {
  pass: number
  end: number
}

const pathLength = (path: Vec3[]) => path.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - path[i - 1][0], p[2] - path[i - 1][2]) : 0), 0)
const noop = () => {}

/**
 * Where every bot goes (placeBots), plus the bench case of §7 placement leaves out: when the receiver waits on the bench,
 * the giver carries the envelope over and stands in front of it. `staged` holds the handoffs that show.
 */
function stage(snapshot: Snapshot, layout: Layout, now: number, handoffs: Handoff[]) {
  const p = placeBots(snapshot, layout, { now, handoffs, seatedRoomId: null })
  const staged = new Set(p.meetings.filter((m) => m.kind === 'handoff').map((m) => m.key))
  for (const h of handoffs) {
    if (staged.has(h.key)) continue
    const [from, to] = [h.from, h.to].map((id) => snapshot.bots.find((b) => b.id === id))
    if (!from?.arrived || !to?.arrived || from === to || displayStatus(to, now) !== 'waiting' || displayStatus(from, now) === 'waiting') continue
    const { pos, facing } = p.spot[to.id]
    p.spot[from.id] = { pos: [pos[0] + Math.sin(facing) * BENCH_VISIT, 0, pos[2] + Math.cos(facing) * BENCH_VISIT], facing: facing + Math.PI, seated: false }
    staged.add(h.key)
  }
  return { ...p, staged }
}

/** The building on screen: a new layout fades in through the sky colour (~300 ms in all), or cuts in with reduced motion. */
function useFadedLayout(next: Layout, reducedMotion: boolean) {
  const [shown, setShown] = useState(next)
  const [fading, setFading] = useState(false)
  useEffect(() => {
    if (next === shown) return
    if (reducedMotion) return setShown(next)
    setFading(true)
    const t = window.setTimeout(() => {
      setShown(next)
      setFading(false)
    }, FADE_MS)
    return () => window.clearTimeout(t)
  }, [next, shown, reducedMotion])
  return { layout: shown, fading }
}

export function OfficeScene({ snapshot, layout: nextLayout, timeOfDay, quality, focus, filmMode, locked, reducedMotion, insets, onBotClick }: OfficeSceneProps) {
  const time = resolveTime(timeOfDay)
  const L = LIGHT[time]
  const { layout, fading } = useFadedLayout(nextLayout, reducedMotion)
  const planner = createPlanner(layout)
  const now = Date.now()
  const [handoffs, setHandoffs] = useState<Staged[]>([])
  const live = handoffs.filter((h) => h.end > now)
  const placement = stage(snapshot, layout, now, live)
  const carrying = new Set(live.filter((h) => placement.staged.has(h.key)).map((h) => (now < h.pass ? h.from : h.to)))

  // Handoffs seen live go on stage; the clock starts once both bots have had time to walk to their seats.
  const seen = useRef<Set<string> | null>(null)
  useEffect(() => {
    const t = Date.now()
    const r = freshHandoffs(seen.current, snapshot.tasks, t)
    seen.current = r.seen
    if (!r.fresh.length) return
    const active = handoffs.filter((h) => h.end > t)
    const p = stage(snapshot, layout, t, [...active, ...r.fresh])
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
        <Building layout={layout} snapshot={snapshot} meetings={placement.meetings} night={time === 'night'} quality={quality} reducedMotion={reducedMotion} onDoorClick={noop} />
        {snapshot.bots.map((bot) => (
          <BotActor
            key={bot.id}
            bot={bot}
            display={displayStatus(bot, now)}
            spot={placement.spot[bot.id]}
            planner={planner}
            quality={quality}
            reducedMotion={reducedMotion}
            carrying={carrying.has(bot.id)}
            onClick={onBotClick}
          />
        ))}
        {snapshot.card.customer && <Customer card={snapshot.card} layout={layout} reducedMotion={reducedMotion} />}
        <CameraRig bounds={b} focus={focus ? placement.spot[focus] : undefined} filmMode={filmMode} locked={locked} reducedMotion={reducedMotion} insets={insets} />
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
      <div aria-hidden style={{ position: 'absolute', inset: 0, background: L.bg, opacity: fading ? 1 : 0, transition: `opacity ${FADE_MS}ms ease`, pointerEvents: 'none' }} />
    </div>
  )
}
