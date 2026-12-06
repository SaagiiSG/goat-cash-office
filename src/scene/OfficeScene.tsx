import { Canvas } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BotId, Snapshot } from '@shared/protocol'
import { displayStatus } from '@/state/derive'
import { CameraRig, type Insets } from './CameraRig'
import { Customer } from './Customer'
import { BotActor, type Handoff } from './motion/BotActor'
import type { Quality } from './bot/materials'
import { RoomEnv } from './RoomEnv'
import { Room } from './room/Room'
import { DESKS } from './layout'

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
  timeOfDay: TimeOfDay
  quality: Quality
  focus?: BotId
  filmMode: boolean
  locked: boolean
  reducedMotion: boolean
  insets?: Insets
  onBotClick: (id: BotId) => void
}

const HANDOFF_FRESH_MS = 60_000

/** Handoffs that finished since the office opened (old ones are not replayed). */
function useHandoffs(snapshot: Snapshot) {
  const seen = useRef<Set<string> | null>(null)
  const [active, setActive] = useState<Partial<Record<BotId, Handoff>>>({})
  useEffect(() => {
    const done = snapshot.tasks.filter((t) => t.status === 'done' && t.handoffTo && Object.hasOwn(DESKS, t.handoffTo) && Object.hasOwn(DESKS, t.bot))
    if (!seen.current) {
      seen.current = new Set(done.map((t) => t.id))
      return
    }
    const fresh = done.filter((t) => !seen.current!.has(t.id) && Date.now() - t.updatedAt < HANDOFF_FRESH_MS)
    if (!fresh.length) return
    for (const t of fresh) seen.current.add(t.id)
    setActive((a) => ({ ...a, ...Object.fromEntries(fresh.map((t) => [t.bot, { to: t.handoffTo!, key: t.id }])) }))
  }, [snapshot.tasks])
  const finish = useCallback((id: BotId) => setActive((a) => ({ ...a, [id]: undefined })), [])
  return { active, finish }
}

export function OfficeScene({ snapshot, timeOfDay, quality, focus, filmMode, locked, reducedMotion, insets, onBotClick }: OfficeSceneProps) {
  const time = resolveTime(timeOfDay)
  const L = LIGHT[time]
  const now = Date.now()
  const { active, finish } = useHandoffs(snapshot)
  const seats = useMemo(() => {
    const waiting = snapshot.bots.filter((b) => Object.hasOwn(DESKS, b.id) && displayStatus(b, now) === 'waiting')
    return Object.fromEntries(waiting.map((b, i) => [b.id, i])) as Partial<Record<BotId, number>>
  }, [snapshot.bots, now])
  return (
    <Canvas shadows camera={{ position: [0, 12.5, 19.5], fov: 40, near: 0.5, far: 140 }} dpr={quality === 'high' ? [1, 2] : [1, 1.5]} gl={{ antialias: quality === 'low' }}>
      <color attach="background" args={[L.bg]} />
      <RoomEnv intensity={L.env} />
      <hemisphereLight args={[L.hemiSky, L.hemiGround, L.hemiI]} />
      <directionalLight position={L.sunPos} intensity={L.sunI} color={L.sun} castShadow shadow-mapSize={quality === 'high' ? [4096, 4096] : [1024, 1024]} shadow-normalBias={0.03} shadow-bias={-0.0004}>
        <orthographicCamera attach="shadow-camera" args={[-16, 16, 12, -12, 1, 60]} />
      </directionalLight>
      <Room card={snapshot.card} tier={snapshot.tier} night={time === 'night'} />
      {/* Only the 7 desks of the fixed layout exist until the layout engine (Task 3) seats every bot. */}
      {snapshot.bots.filter((b) => Object.hasOwn(DESKS, b.id)).map((b) => (
        <BotActor
          key={b.id}
          bot={b}
          display={displayStatus(b, now)}
          seatIndex={seats[b.id] ?? 0}
          quality={quality}
          reducedMotion={reducedMotion}
          handoff={active[b.id]}
          onHandoffDone={finish}
          onClick={onBotClick}
        />
      ))}
      {snapshot.card.customer && <Customer card={snapshot.card} reducedMotion={reducedMotion} />}
      <CameraRig focus={focus} filmMode={filmMode} locked={locked} reducedMotion={reducedMotion} insets={insets} />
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
  )
}
