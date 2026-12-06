import { OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useMemo } from 'react'
import * as THREE from 'three'
import type { BotState, Snapshot, Task } from '@shared/protocol'
import { MAX_BOTS, teamKey } from '@shared/bots'
import { Building } from '@/scene/building/Building'
import { buildLayout, type Rect } from '@/scene/building/layout'
import type { Meeting } from '@/scene/motion/placement'
import { LIGHT } from '@/scene/OfficeScene'
import { RoomEnv } from '@/scene/RoomEnv'
import { emptySnapshot } from '@/state/reducer'

const EXTRA_TEAMS = ['Контент', 'Борлуулалт']
const EXTRA_NAMES = ['Бичээч', 'Монтажч', 'Дизайнер', 'Борлуулагч', 'Хариулагч', 'Тоологч']
const TITLES = ['Шинэ hook бичих', 'Зарын төсөв шалгах', 'Avatar судалгаа', 'Offer хуудас засах', 'Видео скрипт', 'ROAS тайлан']

/** The 7 built-in bots plus made-up ones in two extra teams; two of every three are working. */
function fakeOffice(n: number): { snapshot: Snapshot; meetings: Meeting[] } {
  const s = emptySnapshot()
  const now = Date.now()
  const extra = Array.from({ length: n - s.bots.length }, (_, i): BotState => ({ id: `x-${i + 1}`, name: `${EXTRA_NAMES[i % 6]} ${Math.floor(i / 6) + 1}`, team: EXTRA_TEAMS[i % 2], builtIn: false, status: 'idle', updatedAt: now, arrived: true, reported: true }))
  const bots = [...s.bots, ...extra].map((b, i): BotState => (i % 3 === 2 ? { ...b, arrived: true, status: 'idle' } : { ...b, arrived: true, status: 'working', taskId: `t-${b.id}`, updatedAt: now }))
  const tasks = bots.flatMap((b, i): Task[] => (b.taskId ? [{ id: b.taskId, bot: b.id, title: TITLES[i % TITLES.length], status: 'active', step: `${(i % 4) + 1}/4`, startedAt: now, updatedAt: now }] : []))
  tasks.push({ id: 'm-1', bot: 'researcher', title: 'Шинэ offer-ийн angle', status: 'active', startedAt: now, updatedAt: now, with: ['creative'] })
  const card = { sell: 'Арьсан цүнх', channel: 'FB/IG хуудас', country: 'Монгол', revenueUsd: 4200, goal: 'Сард 30 захиалга', customer: '25-35 насны ээжүүд' }
  return { snapshot: { ...s, bots, tasks, card, onboarding: 'done' }, meetings: [{ key: 'm-1', roomId: 'meeting', botIds: ['researcher', 'creative'], kind: 'with' }] }
}

/** How far back a camera looking along `dir` (unit, from the target) must sit to see every corner of the building. */
function fitDistance(b: Rect, cx: number, cz: number, aspect: number, dir: [number, number, number]) {
  const cam = new THREE.PerspectiveCamera(40, aspect, 0.5, 400)
  const corners = [b.minX, b.maxX].flatMap((x) => [b.minZ, b.maxZ].flatMap((z) => [0, 2.8].map((y) => new THREE.Vector3(x, y, z))))
  const fits = (d: number) => {
    cam.position.set(cx + dir[0] * d, 0.4 + dir[1] * d, cz + dir[2] * d)
    cam.lookAt(cx, 0.4, cz)
    cam.updateMatrixWorld()
    return corners.every((p) => {
      const q = p.clone().project(cam)
      return Math.abs(q.x) < 0.96 && Math.abs(q.y) < 0.94
    })
  }
  let d = 10
  while (!fits(d) && d < 300) d *= 1.03
  return d
}

// Dev-only: the generated building alone, for visual checks. Open /?building&bots=7|12|24&time=day|night&q=low&az=0..359&tilt=10..80
export function BuildingPreview() {
  const params = new URLSearchParams(location.search)
  const n = Math.min(MAX_BOTS, Math.max(7, Number(params.get('bots')) || 7))
  const night = params.get('time') === 'night'
  const quality = params.get('q') === 'low' ? 'low' : 'high'
  const L = LIGHT[night ? 'night' : 'day']
  const { snapshot, meetings } = useMemo(() => fakeOffice(n), [n])
  const layout = useMemo(() => {
    const teams = new Map<string, { key: string; name: string; botIds: string[] }>()
    for (const b of snapshot.bots) {
      const key = teamKey(b.team)
      if (!teams.has(key)) teams.set(key, { key, name: b.team, botIds: [] })
      teams.get(key)!.botIds.push(b.id)
    }
    return buildLayout([...teams.values()])
  }, [snapshot])
  const b = layout.bounds
  const [cx, cz] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]
  // default: about 38° above the front, like the office overview; &az=180 looks from the back, &tilt=15 from low down
  const az = (Number(params.get('az')) || 0) * (Math.PI / 180)
  const tilt = (Number(params.get('tilt')) || 38) * (Math.PI / 180)
  const dir: [number, number, number] = [Math.sin(az) * Math.cos(tilt), Math.sin(tilt), Math.cos(az) * Math.cos(tilt)]
  const d = fitDistance(b, cx, cz, innerWidth / innerHeight, dir)
  const sun = Math.hypot(...L.sunPos)
  const reach = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 3
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Canvas shadows camera={{ position: [cx + dir[0] * d, 0.4 + dir[1] * d, cz + dir[2] * d], fov: 40, near: 0.5, far: 260 }} dpr={quality === 'high' ? [1, 2] : [1, 1.5]} gl={{ antialias: quality === 'low' }} onCreated={({ gl }) => Object.assign(window, { __gl: gl })}>
        <color attach="background" args={[L.bg]} />
        <RoomEnv intensity={L.env} />
        <hemisphereLight args={[L.hemiSky, L.hemiGround, L.hemiI]} />
        <directionalLight position={L.sunPos.map((v) => (v / sun) * 50) as [number, number, number]} intensity={L.sunI} color={L.sun} castShadow shadow-mapSize={quality === 'high' ? [4096, 4096] : [1024, 1024]} shadow-normalBias={0.03} shadow-bias={-0.0004}>
          <orthographicCamera attach="shadow-camera" args={[-reach, reach, reach, -reach, 1, 120]} />
        </directionalLight>
        <Building layout={layout} snapshot={snapshot} meetings={meetings} night={night} quality={quality} reducedMotion={false} onDoorClick={(id) => console.info('door', id)} />
        <OrbitControls makeDefault target={[cx, 0.4, cz]} maxPolarAngle={1.4} />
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
    </div>
  )
}
