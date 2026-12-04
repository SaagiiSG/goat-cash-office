import { Billboard } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Card } from '@shared/protocol'
import { mn } from '@/i18n/mn'
import { customerLook } from './customerLook'
import { CUSTOMER_LOOP, DOOR, type Vec3 } from './layout'
import { planPath } from './motion/paths'
import { Sign } from './room/Furniture'

const SPEED = 0.9

/** The target customer: a person in the bots' chibi style, wandering the open middle of the office. */
export function Customer({ card, reducedMotion }: { card: Card; reducedMotion: boolean }) {
  const look = customerLook(card.customer)
  const group = useRef<THREE.Group>(null)
  const route = useRef<Vec3[]>([...planPath(DOOR, CUSTOMER_LOOP[0]).slice(1)])
  const loopIndex = useRef(0)
  const pos = useRef(new THREE.Vector3(...(reducedMotion ? CUSTOMER_LOOP[0] : DOOR)))
  const colors = useMemo(
    () => (look === 'woman' ? { body: '#c25b78', hair: '#3a2a22' } : look === 'man' ? { body: '#3f6e8c', hair: '#2a2420' } : { body: '#6a8f6a', hair: '#4a3a2e' }),
    [look],
  )

  useFrame((state, dt) => {
    const g = group.current
    if (!g) return
    if (!reducedMotion) {
      if (!route.current.length) {
        loopIndex.current = (loopIndex.current + 1) % CUSTOMER_LOOP.length
        route.current = [CUSTOMER_LOOP[loopIndex.current]]
      }
      const next = route.current[0]
      const dir = new THREE.Vector3(next[0] - pos.current.x, 0, next[2] - pos.current.z)
      const dist = dir.length()
      const step = Math.min(dist, SPEED * Math.min(dt, 0.25))
      if (dist > 1e-4) {
        pos.current.addScaledVector(dir.normalize(), step)
        g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, Math.atan2(dir.x, dir.z), 0.1)
      }
      if (dist - step < 1e-3) route.current.shift()
    }
    const t = state.clock.elapsedTime
    g.position.set(pos.current.x, reducedMotion ? 0 : Math.abs(Math.sin(t * 6)) * 0.04, pos.current.z)
    g.rotation.z = reducedMotion ? 0 : Math.sin(t * 6) * 0.05
  })

  return (
    <group ref={group} scale={1.25}>
      <mesh position={[0, 0.5, 0]} castShadow>
        <capsuleGeometry args={[0.3, 0.42, 8, 16]} />
        <meshStandardMaterial color={colors.body} roughness={0.6} />
      </mesh>
      {[-0.13, 0.13].map((x) => (
        <mesh key={x} position={[x, 0.1, 0.02]} castShadow>
          <capsuleGeometry args={[0.08, 0.06, 6, 12]} />
          <meshStandardMaterial color="#2a2b30" />
        </mesh>
      ))}
      <mesh position={[0, 1.22, 0]} castShadow>
        <sphereGeometry args={[0.3, 32, 24]} />
        <meshStandardMaterial color="#f2c29b" roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.3, -0.03]} castShadow>
        <sphereGeometry args={[0.315, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
        <meshStandardMaterial color={colors.hair} roughness={0.8} />
      </mesh>
      {look === 'woman' && (
        <mesh position={[0, 1.42, -0.27]} castShadow>
          <sphereGeometry args={[0.13, 20, 16]} />
          <meshStandardMaterial color={colors.hair} roughness={0.8} />
        </mesh>
      )}
      {[-0.1, 0.1].map((x) => (
        <mesh key={x} position={[x, 1.2, 0.27]}>
          <sphereGeometry args={[0.035, 12, 8]} />
          <meshStandardMaterial color="#2a2118" />
        </mesh>
      ))}
      <Billboard position={[0, 1.95, 0]}>
        <Sign lines={[mn.customerTag]} width={1.5} height={0.3} bg="#d9467a" fg="#ffffff" emissive={0.2} />
      </Billboard>
    </group>
  )
}
