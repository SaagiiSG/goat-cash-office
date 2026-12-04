import { OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useMemo } from 'react'
import { botInfo } from '@shared/bots'
import type { BotId, Snapshot } from '@shared/protocol'
import { displayStatus } from '@/state/derive'
import { HelmetBot } from './bot/HelmetBot'
import type { Quality } from './bot/materials'
import { DESKS } from './layout'
import { RoomEnv } from './RoomEnv'
import { Room } from './room/Room'

/** Bots are chibi characters: a bit larger than the human-scale desks so their faces clear them. */
export const BOT_SCALE = 1.3

export type TimeOfDay = 'now' | 'day' | 'evening' | 'night'
type Resolved = Exclude<TimeOfDay, 'now'>

export function resolveTime(t: TimeOfDay, hour = new Date().getHours()): Resolved {
  if (t !== 'now') return t
  return hour >= 6 && hour < 17 ? 'day' : hour >= 17 && hour < 20 ? 'evening' : 'night'
}

const LIGHT: Record<Resolved, { bg: string; sun: string; sunI: number; sunPos: [number, number, number]; hemiSky: string; hemiGround: string; hemiI: number; env: number }> = {
  day: { bg: '#e9dcc8', sun: '#ffe2b8', sunI: 2.4, sunPos: [14, 16, 6], hemiSky: '#fff3e0', hemiGround: '#6b4a2e', hemiI: 0.6, env: 0.45 },
  evening: { bg: '#d9a27a', sun: '#ffb070', sunI: 1.9, sunPos: [18, 7, 4], hemiSky: '#ffd2a8', hemiGround: '#4a2e1e', hemiI: 0.4, env: 0.32 },
  night: { bg: '#141a26', sun: '#8fa8ff', sunI: 0.35, sunPos: [10, 14, 8], hemiSky: '#3a4a6b', hemiGround: '#1a1410', hemiI: 0.25, env: 0.12 },
}

export interface OfficeSceneProps {
  snapshot: Snapshot
  timeOfDay: TimeOfDay
  quality: Quality
  onBotClick: (id: BotId) => void
}

export function OfficeScene({ snapshot, timeOfDay, quality, onBotClick }: OfficeSceneProps) {
  const time = resolveTime(timeOfDay)
  const L = LIGHT[time]
  const now = Date.now()
  const bots = useMemo(() => snapshot.bots.filter((b) => b.arrived), [snapshot.bots])
  return (
    <Canvas shadows camera={{ position: [0, 12.5, 19.5], fov: 40, near: 0.5, far: 120 }} dpr={quality === 'high' ? [1, 2] : [1, 1.5]} gl={{ antialias: quality === 'low' }}>
      <color attach="background" args={[L.bg]} />
      <RoomEnv intensity={L.env} />
      <hemisphereLight args={[L.hemiSky, L.hemiGround, L.hemiI]} />
      <directionalLight position={L.sunPos} intensity={L.sunI} color={L.sun} castShadow shadow-mapSize={quality === 'high' ? [4096, 4096] : [1024, 1024]} shadow-normalBias={0.03} shadow-bias={-0.0004}>
        <orthographicCamera attach="shadow-camera" args={[-16, 16, 12, -12, 1, 60]} />
      </directionalLight>
      <Room card={snapshot.card} tier={snapshot.tier} night={time === 'night'} />
      {bots.map((b) => {
        const desk = DESKS[b.id]
        return (
          <group key={b.id} scale={BOT_SCALE}>
          <HelmetBot
            status={displayStatus(b, now)}
            prop={botInfo(b.id).prop}
            quality={quality}
            position={[desk.pos[0] / BOT_SCALE, 0, desk.pos[2] / BOT_SCALE]}
            rotationY={desk.facing}
            onClick={(e) => {
              e.stopPropagation()
              onBotClick(b.id)
            }}
            onPointerOver={() => (document.body.style.cursor = 'pointer')}
            onPointerOut={() => (document.body.style.cursor = '')}
          />
          </group>
        )
      })}
      <OrbitControls target={[0, 0.4, -0.6]} maxPolarAngle={1.25} minDistance={6} maxDistance={34} enablePan={false} />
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
