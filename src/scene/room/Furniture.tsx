import { useMemo } from 'react'
import * as THREE from 'three'
import { textTexture } from './signs'

const WOOD = '#7a4e2c'
const DARK = '#2a2b30'

/** A desk the bot sits at, monitor facing the bot, its chair under the bot. Origin = the bot's spot. `light: false` keeps the lamp's glow but drops its point light. */
export function Desk({ lampOn, light = true }: { lampOn: boolean; light?: boolean }) {
  return (
    <group>
      <group position={[0, 0, 0.85]}>
        <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.5, 0.06, 0.72]} />
          <meshStandardMaterial color={WOOD} roughness={0.55} />
        </mesh>
        {[-0.68, 0.68].map((x) => (
          <mesh key={x} position={[x, 0.36, 0]} castShadow>
            <boxGeometry args={[0.05, 0.72, 0.66]} />
            <meshStandardMaterial color={DARK} roughness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 0.42, -0.3]} castShadow>
          <boxGeometry args={[1.32, 0.5, 0.03]} />
          <meshStandardMaterial color={WOOD} roughness={0.6} />
        </mesh>
        {/* laptop off to the side so the bot's face stays visible from the camera */}
        <group position={[0.42, 0.77, 0.05]} rotation-y={Math.PI - 0.5}>
          <mesh position={[0, 0.012, 0]} castShadow>
            <boxGeometry args={[0.46, 0.022, 0.32]} />
            <meshStandardMaterial color="#9aa0a8" metalness={0.7} roughness={0.35} />
          </mesh>
          <group position={[0, 0.022, -0.16]} rotation-x={-1.85}>
            <mesh position={[0, 0, -0.155]} castShadow>
              <boxGeometry args={[0.46, 0.014, 0.31]} />
              <meshStandardMaterial color="#9aa0a8" metalness={0.7} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0.0075, -0.155]} rotation-x={-Math.PI / 2}>
              <planeGeometry args={[0.42, 0.27]} />
              <meshStandardMaterial color="#0d1422" emissive="#3a7bd5" emissiveIntensity={0.8} />
            </mesh>
          </group>
        </group>
        {/* mug + notebook */}
        <mesh position={[-0.35, 0.82, 0.12]} castShadow>
          <cylinderGeometry args={[0.05, 0.045, 0.11, 20]} />
          <meshStandardMaterial color="#efe2c8" roughness={0.5} />
        </mesh>
        <mesh position={[-0.22, 0.775, -0.12]} rotation-y={0.2} castShadow>
          <boxGeometry args={[0.24, 0.015, 0.32]} />
          <meshStandardMaterial color="#c8323c" roughness={0.7} />
        </mesh>
        {/* desk lamp */}
        <group position={[-0.62, 0.77, -0.15]}>
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.07, 0.08, 0.03, 20]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
          <mesh position={[0, 0.22, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 0.4, 8]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
          <mesh position={[-0.06, 0.42, 0]} rotation-z={0.6}>
            <coneGeometry args={[0.08, 0.12, 20, 1, true]} />
            <meshStandardMaterial color="#d9a73e" metalness={0.8} roughness={0.3} side={THREE.DoubleSide} emissive={lampOn ? '#ffcf86' : '#000000'} emissiveIntensity={lampOn ? 1.2 : 0} />
          </mesh>
          {lampOn && light && <pointLight position={[-0.1, 0.35, 0]} intensity={2.2} distance={3.2} decay={2} color="#ffcf86" />}
        </group>
      </group>
      {/* chair under the bot: a seated bot sits on it (HelmetBot's sitting pose sets it back about this much) */}
      <group position={[0, 0, -0.12]}>
        <mesh position={[0, 0.48, 0]} castShadow>
          <boxGeometry args={[0.62, 0.08, 0.58]} />
          <meshStandardMaterial color={DARK} roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.95, -0.27]} castShadow>
          <boxGeometry args={[0.6, 0.85, 0.07]} />
          <meshStandardMaterial color={DARK} roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.24, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 0.44, 8]} />
          <meshStandardMaterial color="#5b5e64" metalness={0.6} />
        </mesh>
      </group>
    </group>
  )
}

export function Plant({ scale = 1 }: { scale?: number }) {
  const leaves = useMemo(
    () =>
      Array.from({ length: 9 }, (_, i) => {
        const a = (i / 9) * Math.PI * 2
        return { a, tilt: 0.5 + (i % 3) * 0.15, h: 0.55 + (i % 4) * 0.12 }
      }),
    [],
  )
  return (
    <group scale={scale}>
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.22, 0.17, 0.44, 24]} />
        <meshStandardMaterial color="#efe6d8" roughness={0.6} />
      </mesh>
      {leaves.map((l, i) => (
        <mesh key={i} position={[Math.cos(l.a) * 0.12, 0.44 + l.h / 2, Math.sin(l.a) * 0.12]} rotation={[Math.sin(l.a) * l.tilt, 0, -Math.cos(l.a) * l.tilt]} castShadow>
          <sphereGeometry args={[0.13, 12, 8]} />
          <meshStandardMaterial color={i % 2 ? '#3f7d4a' : '#4f9a5c'} roughness={0.7} />
        </mesh>
      ))}
    </group>
  )
}

/** A flat sign with Mongolian text, rendered offline to a canvas texture. */
export function Sign({ lines, width, height, bg, fg, emissive = 0 }: { lines: string[]; width: number; height: number; bg: string; fg: string; emissive?: number }) {
  const tex = useMemo(() => textTexture(lines, Math.round(width * 256), Math.round(height * 256), { bg, fg }), [lines.join('|'), width, height, bg, fg]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <mesh>
      <planeGeometry args={[width, height]} />
      <meshStandardMaterial map={tex} transparent emissiveMap={tex} emissive="#ffffff" emissiveIntensity={emissive} roughness={0.8} />
    </mesh>
  )
}
