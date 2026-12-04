import { useMemo } from 'react'
import * as THREE from 'three'
import type { Card, Tier } from '@shared/protocol'
import { CUBICLES, DESKS, FLOOR, STUDIO, WAITING_ROOM, BENCH_SEATS } from '../layout'
import { BusinessCardBoard } from './BusinessCardBoard'
import { Desk, Plant, Sign } from './Furniture'
import { Partitions } from './Partitions'
import { woodTexture } from './signs'

const WALL = '#efe6d8'
const WALL_H = 3.4
// Muted team colors on the floor of each cubicle.
const ZONE = { strategy: '#d9c08a', market: '#9fc0b8', ads: '#d8a896' }
const W = FLOOR.maxX - FLOOR.minX
const D = FLOOR.maxZ - FLOOR.minZ

function Windows({ night }: { night: boolean }) {
  return (
    <group position={[FLOOR.maxX - 0.06, 0, 0]} rotation-y={-Math.PI / 2}>
      {[-5.5, -1.5, 2.5].map((z) => (
        <group key={z} position={[z, 1.85, 0]}>
          <mesh>
            <planeGeometry args={[3, 2]} />
            <meshStandardMaterial color={night ? '#0f1830' : '#cfe6ff'} emissive={night ? '#1a2a55' : '#fff6e0'} emissiveIntensity={night ? 0.5 : 1.1} />
          </mesh>
          {[[0, 1.02, 3.1, 0.06], [0, -1.02, 3.1, 0.06], [-1.52, 0, 0.06, 2.1], [1.52, 0, 0.06, 2.1], [0, 0, 0.04, 2]].map(([x, y, w, h], i) => (
            <mesh key={i} position={[x, y, 0.02]}>
              <boxGeometry args={[w, h, 0.06]} />
              <meshStandardMaterial color="#5b4636" roughness={0.6} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

export function Room({ card, tier, night }: { card: Card; tier: Tier; night: boolean }) {
  const floorTex = useMemo(() => woodTexture('#b98552', [W / 6, D / 6]), [])
  const lampsOn = night
  return (
    <group>
      {/* floor */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial map={floorTex} roughness={0.55} />
      </mesh>
      {/* floor edge so the cutaway reads as a diorama */}
      <mesh position={[0, -0.17, 0]}>
        <boxGeometry args={[W + 0.3, 0.3, D + 0.3]} />
        <meshStandardMaterial color="#5b3b22" roughness={0.7} />
      </mesh>
      {/* walls: back, left, right (front stays open for the camera) */}
      <mesh position={[0, WALL_H / 2, FLOOR.minZ - 0.1]} receiveShadow>
        <boxGeometry args={[W + 0.4, WALL_H, 0.2]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>
      <mesh position={[FLOOR.minX - 0.1, WALL_H / 2, 0]} receiveShadow>
        <boxGeometry args={[0.2, WALL_H, D]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>
      <mesh position={[FLOOR.maxX + 0.1, WALL_H / 2, 0]} receiveShadow>
        <boxGeometry args={[0.2, WALL_H, D]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.08, FLOOR.minZ + 0.02]}>
        <boxGeometry args={[W, 0.16, 0.04]} />
        <meshStandardMaterial color="#8a5a33" />
      </mesh>
      <Windows night={night} />

      {/* the three team cubicles */}
      {Object.entries(CUBICLES).map(([id, c]) => (
        <group key={id}>
          <Partitions center={c.center} size={c.size} frontOpen />
          <mesh rotation-x={-Math.PI / 2} position={[c.center[0], 0.014, c.center[2]]} receiveShadow>
            <planeGeometry args={[c.size[0] - 0.3, c.size[1] - 0.3]} />
            <meshStandardMaterial color={ZONE[id as keyof typeof ZONE]} roughness={1} />
          </mesh>
          <group position={[c.center[0], 2.35, -7.82]}>
            <Sign lines={[c.labelMn]} width={2.4} height={0.55} bg="#2b2118" fg="#fbf7ef" emissive={night ? 0.4 : 0} />
          </group>
        </group>
      ))}
      {Object.entries(DESKS).map(([id, d]) => (
        <group key={id} position={d.pos} rotation-y={d.facing}>
          <Desk lampOn={lampsOn} />
        </group>
      ))}
      <group position={[-8, 1.7, -7.86]}>
        <BusinessCardBoard card={card} tier={tier} />
      </group>

      {/* waiting room */}
      <Partitions center={WAITING_ROOM.center} size={WAITING_ROOM.size} frontOpen />
      <group position={[WAITING_ROOM.center[0], 0, BENCH_SEATS[0][2] - 0.35]}>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[6.4, 0.08, 0.55]} />
          <meshStandardMaterial color="#a8713a" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.75, -0.26]} castShadow>
          <boxGeometry args={[6.4, 0.6, 0.06]} />
          <meshStandardMaterial color="#a8713a" roughness={0.5} />
        </mesh>
        {[-3, 0, 3].map((x) => (
          <mesh key={x} position={[x, 0.2, 0]} castShadow>
            <boxGeometry args={[0.08, 0.4, 0.45]} />
            <meshStandardMaterial color="#2a2b30" />
          </mesh>
        ))}
      </group>
      <group position={[WAITING_ROOM.center[0], 1.45, WAITING_ROOM.center[2] - WAITING_ROOM.size[1] / 2 + 0.06]}>
        <Sign lines={['Таныг хүлээж байна']} width={3} height={0.5} bg="#c9822b" fg="#ffffff" emissive={night ? 0.5 : 0.1} />
      </group>
      <group position={[-11.4, 0, 3.4]}>
        <Plant scale={1.4} />
      </group>

      {/* Claude Studio, Drop 2 teaser */}
      <Partitions center={STUDIO.center} size={STUDIO.size} frontOpen />
      <group position={[STUDIO.center[0] + 0.6, 0, STUDIO.center[2] - 1.2]}>
        <mesh position={[0, 1.25, 0]} castShadow>
          <boxGeometry args={[2.6, 1.5, 0.08]} />
          <meshStandardMaterial color="#1f1a16" roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.27, 0.045]}>
          <planeGeometry args={[2.4, 1.3]} />
          <meshStandardMaterial color="#0d1422" emissive="#1e3550" emissiveIntensity={0.7} />
        </mesh>
        <mesh position={[0, 0.5, 0]}>
          <boxGeometry args={[0.1, 1, 0.1]} />
          <meshStandardMaterial color="#2a2b30" />
        </mesh>
      </group>
      <group position={[STUDIO.center[0] - 2, 0, STUDIO.center[2] + 0.4]}>
        {[0, 2.1, 4.2].map((a) => (
          <mesh key={a} position={[Math.sin(a) * 0.25, 0.6, Math.cos(a) * 0.25]} rotation={[Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4]} castShadow>
            <cylinderGeometry args={[0.02, 0.02, 1.25, 8]} />
            <meshStandardMaterial color="#2a2b30" />
          </mesh>
        ))}
        <mesh position={[0, 1.3, 0]} castShadow>
          <boxGeometry args={[0.32, 0.2, 0.18]} />
          <meshStandardMaterial color="#2a2b30" />
        </mesh>
        <mesh position={[0, 1.3, 0.13]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.07, 0.08, 0.1, 20]} />
          <meshStandardMaterial color="#3c3f44" />
        </mesh>
        <mesh position={[0, 1.75, -0.1]}>
          <torusGeometry args={[0.32, 0.03, 12, 48]} />
          <meshStandardMaterial color="#ffffff" emissive="#fff4e0" emissiveIntensity={1.5} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <group position={[STUDIO.center[0], 1.45, STUDIO.center[2] - STUDIO.size[1] / 2 + 0.06]}>
        <Sign lines={['CLAUDE STUDIO · Тун удахгүй']} width={3.6} height={0.5} bg="#2b2118" fg="#fbf7ef" emissive={night ? 0.4 : 0} />
      </group>

      {/* door frame + mat at the front edge */}
      <group position={[0, 0, FLOOR.maxZ - 0.3]}>
        {[-0.75, 0.75].map((x) => (
          <mesh key={x} position={[x, 1.2, 0]} castShadow>
            <boxGeometry args={[0.14, 2.4, 0.18]} />
            <meshStandardMaterial color="#5b3b22" />
          </mesh>
        ))}
        <mesh position={[0, 2.43, 0]} castShadow>
          <boxGeometry args={[1.64, 0.14, 0.18]} />
          <meshStandardMaterial color="#5b3b22" />
        </mesh>
        <mesh position={[0, 0.01, -0.6]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[1.4, 0.8]} />
          <meshStandardMaterial color="#3a2a1e" roughness={1} />
        </mesh>
      </group>

      {/* plants for warmth */}
      {[[-11.3, -7.3], [-4.4, -7.3], [2.6, -7.3], [11.4, -7.3], [11.4, 2.6], [-3.6, 6.8], [3.6, 6.8]].map(([x, z]) => (
        <group key={`${x},${z}`} position={[x, 0, z]}>
          <Plant />
        </group>
      ))}
      {/* rug in the open middle where the customer walks */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.012, 0.6]} receiveShadow>
        <planeGeometry args={[14, 3.4]} />
        <meshStandardMaterial color="#d8c7a8" roughness={1} />
      </mesh>
    </group>
  )
}
