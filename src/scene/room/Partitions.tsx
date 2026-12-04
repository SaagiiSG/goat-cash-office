import type { Vec3 } from '../layout'

const FELT = '#c9bfb0'
const CAP = '#8a5a33'
const H = 1.05
const T = 0.08

function Wall({ from, to }: { from: [number, number]; to: [number, number] }) {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1])
  if (len < 0.05) return null
  const cx = (from[0] + to[0]) / 2
  const cz = (from[1] + to[1]) / 2
  const rot = -Math.atan2(to[1] - from[1], to[0] - from[0])
  return (
    <group position={[cx, 0, cz]} rotation-y={rot}>
      <mesh position={[0, H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[len, H, T]} />
        <meshStandardMaterial color={FELT} roughness={0.95} />
      </mesh>
      <mesh position={[0, H + 0.02, 0]} castShadow>
        <boxGeometry args={[len + 0.02, 0.04, T + 0.04]} />
        <meshStandardMaterial color={CAP} roughness={0.5} />
      </mesh>
    </group>
  )
}

/** Low cubicle walls on all four sides, with a gap in the front wall facing the open floor. */
export function Partitions({ center, size, opening, frontOpen = false }: { center: Vec3; size: [number, number]; opening?: number; frontOpen?: boolean }) {
  const [cx, , cz] = center
  const x0 = cx - size[0] / 2
  const x1 = cx + size[0] / 2
  const z0 = cz - size[1] / 2
  const z1 = cz + size[1] / 2
  const gap = (opening ?? 2) / 2
  return (
    <group>
      <Wall from={[x0, z0]} to={[x1, z0]} />
      <Wall from={[x0, z0]} to={[x0, z1]} />
      <Wall from={[x1, z0]} to={[x1, z1]} />
      {!frontOpen && (
        <>
          <Wall from={[x0, z1]} to={[cx - gap, z1]} />
          <Wall from={[cx + gap, z1]} to={[x1, z1]} />
        </>
      )}
    </group>
  )
}
