import { Html, OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { BUILT_IN } from '@shared/bots'
import { HelmetBot, type DisplayStatus } from '@/scene/bot/HelmetBot'
import { RoomEnv } from '@/scene/RoomEnv'

// Dev-only: every bot with its prop, in a different status. Open /?gallery.
const STATUS: DisplayStatus[] = ['working', 'idle', 'working', 'waiting', 'working', 'stale', 'error']

export function BotGallery() {
  const quality = new URLSearchParams(location.search).get('q') === 'low' ? 'low' : 'high'
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'linear-gradient(#f1e6d4, #b6956c)' }}>
      <Canvas shadows camera={{ position: [0, 2.2, 9], fov: 32 }} dpr={[1, 2]}>
        <RoomEnv />
        <directionalLight position={[2.5, 4, 3]} intensity={2.2} color="#ffd7a3" castShadow shadow-mapSize={[2048, 2048]} shadow-normalBias={0.02}>
          <orthographicCamera attach="shadow-camera" args={[-6, 6, 3, -3, 0.5, 20]} />
        </directionalLight>
        <directionalLight position={[-2.5, 2.5, -3]} intensity={1.8} color="#fff0d6" />
        <hemisphereLight args={['#fff3e0', '#6b4a2e', 0.5]} />
        {BUILT_IN.map((b, i) => (
          <group key={b.id} position={[(i - 3) * 1.35, 0, 0]}>
            <HelmetBot status={STATUS[i]} prop={b.prop} quality={quality} walking={b.id === 'researcher'} carrying={b.id === 'researcher'} />
            <Html position={[0, -0.25, 0]} center style={{ font: '600 12px system-ui', color: '#2b2118', whiteSpace: 'nowrap' }}>
              {b.nameMn} · {STATUS[i]}
            </Html>
          </group>
        ))}
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <circleGeometry args={[7, 64]} />
          <meshStandardMaterial color="#9a6a42" roughness={0.6} />
        </mesh>
        <OrbitControls target={[0, 1.1, 0]} />
        <EffectComposer>
          <Bloom mipmapBlur luminanceThreshold={1.6} intensity={0.35} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      </Canvas>
    </div>
  )
}
