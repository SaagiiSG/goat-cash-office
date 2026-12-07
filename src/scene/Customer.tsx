import { Billboard, Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import type { HallCustomer } from '@/state/derive'
import type { Layout, Vec3 } from './building/layout'
import { customerStyle } from './customerLook'
import type { CustomerSpot } from './motion/customerSpots'
import { createPlanner } from './motion/paths'
import { Sign } from './room/Furniture'

const SPEED = 0.9
const SCALE = 1.25
const LIFT = 0.43 / SCALE // seated on a hall sofa: the cushion's top, in the figure's own units
const SKIN = '#f2c29b'
const DOWN = new THREE.Vector3(0, -1, 0)

/** An arm from the shoulder to the hand, in the figure's units: a sleeve turned from hanging down to that direction, and a hand. */
function Arm({ from, to, color, glow }: { from: Vec3; to: Vec3; color: string; glow: number }) {
  const { mid, quat } = useMemo(() => {
    const a = new THREE.Vector3(...from)
    const d = new THREE.Vector3(...to).sub(a)
    return { mid: a.addScaledVector(d, 0.5).toArray() as Vec3, quat: new THREE.Quaternion().setFromUnitVectors(DOWN, d.normalize()) }
  }, [from, to])
  return (
    <>
      <mesh position={mid} quaternion={quat} castShadow>
        <capsuleGeometry args={[0.065, 0.16, 6, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} roughness={0.6} />
      </mesh>
      <mesh position={to}>
        <sphereGeometry args={[0.07, 12, 10]} />
        <meshStandardMaterial color={SKIN} roughness={0.6} />
      </mesh>
    </>
  )
}

const ARMS: Record<'down' | 'phone', [Vec3, Vec3][]> = {
  down: [-1, 1].map((s): [Vec3, Vec3] => [[s * 0.29, 0.7, 0], [s * 0.36, 0.42, 0.02]]),
  phone: [-1, 1].map((s): [Vec3, Vec3] => [[s * 0.27, 0.7, 0.02], [s * 0.1, 0.58, 0.33]]),
}

export interface CustomerProps {
  customer: HallCustomer
  /** Its place in the hall's list: picks its colours. */
  index: number
  spot: CustomerSpot
  layout: Layout
  reducedMotion: boolean
  /** Its panel is open. */
  selected: boolean
  onSelect: (id: string) => void
  /** The DOM layer the tap target and the name render into. */
  tagLayer: RefObject<HTMLElement>
}

/**
 * A customer in the hall, in the bots' chibi style (design 2026-12-07): the main one walks the hall's loop under its sign,
 * the others sit on a sofa or stand with a phone. A tap (on the figure, or on its 44 px target) opens its panel; the
 * pointer on it, or its panel open, rings its feet and shows its name.
 */
export function Customer({ customer, index, spot, layout, reducedMotion, selected, onSelect, tagLayer }: CustomerProps) {
  const style = customerStyle(`${customer.name} ${customer.who ?? ''}`, index)
  const group = useRef<THREE.Group>(null)
  const figure = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const ring = useRef<THREE.Mesh>(null)
  const [hover, setHover] = useState(false)
  const walking = spot.action === 'walk'
  const seated = spot.action === 'sit'
  const lift = seated ? LIFT : 0
  const loop = layout.customerLoop
  const route = useRef<Vec3[]>([])
  const loopIndex = useRef(0)
  const pos = useRef(new THREE.Vector3(...(walking ? layout.frontDoor : spot.pos)))
  const [sx, , sz] = spot.pos
  // the walker comes in at the front door (or from wherever it stood) and goes round the loop; the others keep to their spot
  useEffect(() => {
    loopIndex.current = 0
    if (!walking) {
      pos.current.set(sx, 0, sz)
      route.current = []
      return
    }
    route.current = createPlanner(layout).planPath([pos.current.x, 0, pos.current.z], loop[0]).slice(1)
  }, [layout, loop, walking, sx, sz])

  useFrame((state, dt) => {
    const g = group.current
    if (!g) return
    const t = state.clock.elapsedTime + index * 1.7 // out of step with each other
    if (walking) {
      if (!route.current.length) {
        loopIndex.current = (loopIndex.current + 1) % loop.length
        route.current = [loop[loopIndex.current]]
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
      g.position.set(pos.current.x, Math.abs(Math.sin(t * 6)) * 0.04, pos.current.z)
      g.rotation.z = Math.sin(t * 6) * 0.05
    } else {
      g.position.set(sx, 0, sz)
      g.rotation.set(0, spot.facing, 0)
    }
    // still ones breathe, sway a little and glance at their phone; reduced motion holds them still
    const f = figure.current
    if (f) f.rotation.z = reducedMotion || walking ? 0 : Math.sin(t * 0.8) * 0.025
    if (head.current) head.current.rotation.x = spot.action === 'phone' ? 0.3 + (reducedMotion ? 0 : Math.sin(t * 1.3) * 0.05) : 0
    if (ring.current) ring.current.scale.setScalar(selected && !reducedMotion ? 1 + Math.sin(state.clock.elapsedTime * 3) * 0.06 : 1)
  })

  const lit = selected || hover
  // the clothes light up too: a sitter's floor ring hides under the sofa
  const glow = selected ? 0.7 : hover ? 0.35 : 0
  const select = () => onSelect(customer.id)
  return (
    <group ref={group}>
      {lit && (
        <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.02}>
          <ringGeometry args={[0.5, 0.64, 40]} />
          <meshBasicMaterial color={selected ? '#ffffff' : style.body} transparent opacity={selected ? 0.95 : 0.6} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
      <group
        ref={figure}
        scale={SCALE}
        position-y={lift * SCALE}
        onClick={(e) => {
          e.stopPropagation()
          select()
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHover(true)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          setHover(false)
          document.body.style.cursor = ''
        }}
      >
        <mesh position={[0, 0.5, 0]} castShadow>
          <capsuleGeometry args={[0.3, 0.42, 8, 16]} />
          <meshStandardMaterial color={style.body} emissive={style.body} emissiveIntensity={glow} roughness={0.6} />
        </mesh>
        {[-0.13, 0.13].map((x) =>
          seated ? (
            <group key={x}>
              <mesh position={[x, 0.1, 0.24]} rotation-x={Math.PI / 2} castShadow>
                <capsuleGeometry args={[0.08, 0.12, 6, 12]} />
                <meshStandardMaterial color="#2a2b30" />
              </mesh>
              <mesh position={[x, -0.1, 0.36]} castShadow>
                <capsuleGeometry args={[0.07, 0.1, 6, 12]} />
                <meshStandardMaterial color="#2a2b30" />
              </mesh>
            </group>
          ) : (
            <mesh key={x} position={[x, 0.1, 0.02]} castShadow>
              <capsuleGeometry args={[0.08, 0.06, 6, 12]} />
              <meshStandardMaterial color="#2a2b30" />
            </mesh>
          ),
        )}
        {ARMS[spot.action === 'phone' ? 'phone' : 'down'].map(([from, to], i) => (
          <Arm key={i} from={from} to={to} color={style.body} glow={glow} />
        ))}
        {spot.action === 'phone' && (
          // the screen tilted up between the hands, so it glows toward the camera above as well as the face
          <group position={[0, 0.6, 0.36]} rotation-x={-1.9}>
            <mesh castShadow>
              <boxGeometry args={[0.17, 0.27, 0.03]} />
              <meshStandardMaterial color="#1d1f24" roughness={0.4} />
            </mesh>
            <mesh position-z={0.016}>
              <planeGeometry args={[0.15, 0.24]} />
              <meshStandardMaterial color="#9fd3ff" emissive="#9fd3ff" emissiveIntensity={1.2} toneMapped={false} />
            </mesh>
          </group>
        )}
        <group ref={head} position={[0, 1.22, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.3, 32, 24]} />
            <meshStandardMaterial color={SKIN} roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.08, -0.03]} castShadow>
            <sphereGeometry args={[0.315, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color={style.hairColor} roughness={0.8} />
          </mesh>
          {style.hair === 'bun' && (
            <mesh position={[0, 0.2, -0.27]} castShadow>
              <sphereGeometry args={[0.13, 20, 16]} />
              <meshStandardMaterial color={style.hairColor} roughness={0.8} />
            </mesh>
          )}
          {style.hair === 'long' && (
            <mesh position={[0, -0.14, -0.12]} scale={[1, 1.15, 0.7]} castShadow>
              <sphereGeometry args={[0.3, 24, 16]} />
              <meshStandardMaterial color={style.hairColor} roughness={0.8} />
            </mesh>
          )}
          {[-0.1, 0.1].map((x) => (
            <mesh key={x} position={[x, -0.02, 0.27]}>
              <sphereGeometry args={[0.035, 12, 8]} />
              <meshStandardMaterial color="#2a2118" />
            </mesh>
          ))}
          {style.glasses &&
            [-0.1, 0.1].map((x) => (
              <mesh key={x} position={[x, -0.02, 0.29]}>
                <torusGeometry args={[0.065, 0.013, 8, 20]} />
                <meshStandardMaterial color="#1f1a17" />
              </mesh>
            ))}
        </group>
      </group>
      {customer.main && (
        <Billboard position={[0, (1.95 + lift) * SCALE, 0]}>
          <Sign lines={[mn.customerTag]} width={1.5} height={0.3} bg="#d9467a" fg="#ffffff" emissive={0.2} />
        </Billboard>
      )}
      {/* a tap target at least 44 px on any screen, over the body; under every bot tag */}
      <Html position={[0, (0.75 + lift) * SCALE, 0]} portal={tagLayer} zIndexRange={[999, 11]}>
        <button
          type="button"
          aria-label={customer.name}
          aria-pressed={selected}
          onClick={select}
          onPointerEnter={() => setHover(true)}
          onPointerLeave={() => setHover(false)}
          className="pointer-events-auto absolute top-0 left-0 size-11 -translate-1/2 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        />
      </Html>
      {lit && (
        <Html position={[0, ((customer.main ? 2.2 : 1.7) + lift) * SCALE, 0]} portal={tagLayer} zIndexRange={[999, 11]} style={{ pointerEvents: 'none' }}>
          <div className="dark absolute bottom-0 left-0 -translate-x-1/2">
            <p className={cn('glass max-w-48 truncate rounded-full px-2.5 py-1 text-xs leading-4 font-medium whitespace-nowrap', selected && '[--glass-border:var(--glass-text)]')}>{customer.name}</p>
          </div>
        </Html>
      )}
    </group>
  )
}
