import { createContext, useContext, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Vec3 } from './layout'

/** Shared materials: one per look, so hundreds of pieces don't each carry their own. */
const cache = new Map<string, THREE.MeshStandardMaterial>()
function mat(color: string, roughness = 0.6, metalness = 0, emissive?: string, emissiveIntensity = 0): THREE.MeshStandardMaterial {
  const k = `${color}|${roughness}|${metalness}|${emissive}|${emissiveIntensity}`
  let m = cache.get(k)
  if (!m) cache.set(k, (m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...(emissive ? { emissive, emissiveIntensity } : {}) })))
  return m
}
const M = {
  oak: mat('#cfae7e', 0.5),
  walnut: mat('#5b3a26', 0.45),
  steel: mat('#2a2b30', 0.45, 0.6),
  chrome: mat('#b9bcc2', 0.25, 0.9),
  stone: mat('#f1ede6', 0.25),
  cream: mat('#ece4d6', 0.55),
  oatmeal: mat('#cdbd9f', 0.9),
  cognac: mat('#9a5a32', 0.55),
  screen: mat('#0d1422', 0.3),
  brass: mat('#a88450', 0.35, 0.7),
}
const SOFA = [mat('#4b6455', 0.95), mat('#a8583a', 0.95)] // deep green, rust
const CUSHION = [mat('#58715f', 0.95), mat('#b8684a', 0.95)]

/** Small furniture casts shadows only on the high tier (the shadow pass costs a draw call per mesh). */
export const Shadows = createContext(true)

function B({ p, s, m, r = 0 }: { p: Vec3; s: Vec3; m: THREE.Material; r?: number }) {
  const sh = useContext(Shadows)
  return (
    <mesh position={p} rotation-y={r} material={m} castShadow={sh} receiveShadow>
      <boxGeometry args={s} />
    </mesh>
  )
}
function C({ p, r, h, m, seg = 20 }: { p: Vec3; r: number | [number, number]; h: number; m: THREE.Material; seg?: number }) {
  const sh = useContext(Shadows)
  const [top, bottom] = typeof r === 'number' ? [r, r] : r
  return (
    <mesh position={p} material={m} castShadow={sh} receiveShadow>
      <cylinderGeometry args={[top, bottom, h, seg]} />
    </mesh>
  )
}

/** A chair at a table. Origin = where the sitter is, looking +z at the table. The member's chair is cognac leather. */
export function Chair({ member = false, hi }: { member?: boolean; hi: boolean }) {
  const seat = member ? M.cognac : M.oatmeal
  return (
    <group>
      <B p={[0, 0.46, -0.04]} s={[0.48, 0.07, 0.46]} m={seat} />
      <B p={[0, 0.78, -0.26]} s={[0.46, 0.46, 0.05]} m={seat} />
      {hi && [-0.2, 0.2].flatMap((x) => [-0.24, 0.16].map((z) => <B key={`${x}${z}`} p={[x, 0.21, z]} s={[0.03, 0.42, 0.03]} m={M.steel} />))}
    </group>
  )
}

/** Team table: white oak on black trestles, a few things on top. w along local x. */
export function TeamTable({ w, d, hi }: { w: number; d: number; hi: boolean }) {
  return (
    <group>
      <B p={[0, 0.725, 0]} s={[w, 0.05, d]} m={M.oak} />
      {[-1, 1].map((k) => (
        <B key={k} p={[k * (w / 2 - 0.2), 0.35, 0]} s={[0.06, 0.7, d - 0.2]} m={M.steel} />
      ))}
      {hi && (
        <>
          <C p={[0, 0.84, 0]} r={[0.05, 0.07]} h={0.18} m={mat('#e9e1d2', 0.4)} />
          <B p={[-w / 4, 0.76, 0.1]} s={[0.3, 0.02, 0.22]} m={mat('#c8323c', 0.7)} r={0.3} />
          <B p={[w / 4, 0.76, -0.12]} s={[0.24, 0.02, 0.32]} m={M.cream} r={-0.2} />
        </>
      )}
    </group>
  )
}

/** Meeting table: a walnut boat-shaped top on two pedestals, a conference puck and a carafe. */
export function MeetingTable({ w, d, hi }: { w: number; d: number; hi: boolean }) {
  return (
    <group>
      <B p={[0, 0.725, 0]} s={[w - d, 0.05, d]} m={M.walnut} />
      {[-1, 1].map((k) => (
        <group key={k}>
          <C p={[(k * (w - d)) / 2, 0.725, 0]} r={d / 2} h={0.05} m={M.walnut} seg={32} />
          <B p={[(k * w) / 4, 0.35, 0]} s={[0.45, 0.7, 0.28]} m={M.steel} />
        </group>
      ))}
      {hi && (
        <>
          <C p={[0, 0.765, 0]} r={0.12} h={0.03} m={M.steel} />
          <C p={[0.6, 0.85, 0.05]} r={[0.05, 0.06]} h={0.2} m={mat('#dfeaf0', 0.05, 0.1)} />
        </>
      )}
    </group>
  )
}

/** Sofa. Origin = middle of the backrest (the layout's obstacle); the seat runs toward +z. */
export function Sofa({ w, tone, hi }: { w: number; tone: 0 | 1; hi: boolean }) {
  const f = SOFA[tone]
  const cw = (w - 0.36) / 3
  return (
    <group>
      <B p={[0, 0.05, 0.36]} s={[w - 0.08, 0.1, 0.84]} m={M.walnut} />
      <B p={[0, 0.22, 0.36]} s={[w, 0.24, 0.9]} m={f} />
      <B p={[0, 0.56, 0]} s={[w, 0.48, 0.2]} m={f} />
      {[-1, 1].map((k) => (
        <B key={k} p={[k * (w / 2 - 0.09), 0.44, 0.37]} s={[0.18, 0.2, 0.88]} m={f} />
      ))}
      {[-1, 0, 1].map((k) => (
        <group key={k}>
          <B p={[k * (cw + 0.01), 0.39, 0.43]} s={[cw - 0.02, 0.11, 0.7]} m={CUSHION[tone]} />
          {hi && <B p={[k * (cw + 0.01), 0.66, 0.17]} s={[cw - 0.04, 0.36, 0.14]} m={CUSHION[tone]} />}
        </group>
      ))}
      {hi && <B p={[w / 2 - 0.36, 0.6, 0.3]} s={[0.34, 0.3, 0.12]} m={SOFA[1 - tone]} r={0.35} />}
    </group>
  )
}

export function CoffeeTable({ w, d, hi }: { w: number; d: number; hi: boolean }) {
  return (
    <group>
      <B p={[0, 0.4, 0]} s={[w, 0.04, d]} m={M.walnut} />
      {[-1, 1].flatMap((i) => [-1, 1].map((j) => <C key={`${i}${j}`} p={[i * (w / 2 - 0.08), 0.19, j * (d / 2 - 0.08)]} r={0.02} h={0.38} m={M.steel} seg={8} />))}
      {hi && (
        <>
          <B p={[-0.25, 0.44, 0]} s={[0.3, 0.04, 0.22]} m={mat('#2f4a6b', 0.8)} r={0.2} />
          <B p={[-0.25, 0.475, 0]} s={[0.26, 0.03, 0.2]} m={M.cream} r={0.35} />
          <C p={[0.3, 0.5, 0.05]} r={[0.05, 0.08]} h={0.16} m={mat('#c9822b', 0.5)} />
        </>
      )}
    </group>
  )
}

/** Kitchen island. w along local x; whoever works it stands on the −z side. */
export function Kitchen({ w, d, hi }: { w: number; d: number; hi: boolean }) {
  return (
    <group>
      <B p={[0, 0.05, 0]} s={[w - 0.06, 0.1, d - 0.1]} m={M.steel} />
      <B p={[0, 0.49, 0]} s={[w, 0.78, d]} m={M.cream} />
      <B p={[0, 0.49, d / 2 + 0.006]} s={[w, 0.78, 0.012]} m={M.oak} />
      <B p={[0, 0.9, 0]} s={[w + 0.06, 0.04, d + 0.06]} m={M.stone} />
      <B p={[w * 0.18, 0.921, -0.06]} s={[0.5, 0.004, 0.36]} m={M.chrome} />
      <C p={[w * 0.18, 1.05, 0.2]} r={0.015} h={0.28} m={M.chrome} seg={8} />
      <B p={[-w * 0.3, 1.08, 0.1]} s={[0.3, 0.32, 0.32]} m={M.steel} />
      {hi && (
        <>
          {[-0.6, 0, 0.6].map((x) => (
            <B key={x} p={[x * w * 0.6, 0.62, -d / 2 - 0.01]} s={[0.22, 0.02, 0.02]} m={M.chrome} />
          ))}
          <C p={[-w * 0.3, 0.97, -0.12]} r={0.035} h={0.1} m={M.cream} />
          <C p={[w * 0.42, 0.96, 0]} r={[0.14, 0.09]} h={0.08} m={M.walnut} />
          {[-0.05, 0.05, 0].map((x, i) => (
            <mesh key={i} position={[w * 0.42 + x, 1.02 + (i === 2 ? 0.05 : 0), i === 2 ? 0 : 0.04 * (i ? 1 : -1)]} material={mat('#e8873a', 0.6)}>
              <sphereGeometry args={[0.045, 12, 8]} />
            </mesh>
          ))}
        </>
      )}
    </group>
  )
}

/** Reception desk. Visitors come from +z; the front panel is oak with a stone ledge, the worktop sits behind it. */
export function Reception({ w, d, hi }: { w: number; d: number; hi: boolean }) {
  return (
    <group>
      <B p={[0, 0.54, d / 2 - 0.04]} s={[w, 1.08, 0.08]} m={M.oak} />
      <B p={[0, 1.1, d / 2 - 0.1]} s={[w + 0.06, 0.04, 0.3]} m={M.stone} />
      <B p={[0, 0.74, -0.05]} s={[w - 0.1, 0.04, d - 0.2]} m={M.oak} />
      {[-1, 1].map((k) => (
        <B key={k} p={[k * (w / 2 - 0.03), 0.37, 0]} s={[0.06, 0.74, d]} m={M.oak} />
      ))}
      <B p={[0, 0.04, d / 2 - 0.1]} s={[w - 0.04, 0.08, 0.04]} m={M.steel} />
      <B p={[0.2, 0.98, 0.02]} s={[0.56, 0.34, 0.03]} m={M.steel} />
      <B p={[0.2, 0.83, 0.05]} s={[0.06, 0.16, 0.04]} m={M.steel} />
      {hi && <C p={[-w / 2 + 0.3, 1.2, d / 2 - 0.1]} r={[0.06, 0.05]} h={0.16} m={mat('#efe6d8', 0.5)} />}
    </group>
  )
}

/** Waiting bench. Origin = middle of the backrest; seats in front toward +z. */
export function Bench({ w, hi }: { w: number; hi: boolean }) {
  return (
    <group>
      <B p={[0, 0.43, 0.32]} s={[w, 0.06, 0.46]} m={M.oak} />
      {hi && <B p={[0, 0.48, 0.33]} s={[w - 0.06, 0.05, 0.42]} m={mat('#c9822b', 0.9)} />}
      <B p={[0, 0.76, 0.02]} s={[w, 0.36, 0.06]} m={M.oak} />
      {[-1, 0, 1].map((k) => (
        <B key={k} p={[k * (w / 2 - 0.12), 0.2, 0.3]} s={[0.05, 0.4, 0.42]} m={M.steel} />
      ))}
    </group>
  )
}

export function Rug({ w, d, color, border }: { w: number; d: number; color: string; border: string }) {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={0.006} material={mat(border, 1)} receiveShadow>
        <planeGeometry args={[w, d]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.009} material={mat(color, 1)} receiveShadow>
        <planeGeometry args={[w - 0.16, d - 0.16]} />
      </mesh>
    </group>
  )
}

const LAMP = (on: boolean) => mat('#fff1d6', 0.4, 0, '#ffd9a0', on ? 2.6 : 0.15)

/** Linear pendant over a table, hung from the (unbuilt) 2.8 m ceiling. Lit at night; casts light only when `light`. */
export function LinearPendant({ length, on, light, hi }: { length: number; on: boolean; light: boolean; hi: boolean }) {
  return (
    <group>
      {/* hung high: from the seat camera (~2 m up) a bar near eye height would cut across the wall screen */}
      <B p={[0, 2.45, 0]} s={[length, 0.035, 0.06]} m={M.brass} />
      <mesh position-y={2.431} rotation-x={Math.PI / 2} material={LAMP(on)}>
        <planeGeometry args={[length - 0.04, 0.04]} />
      </mesh>
      {hi && [-1, 1].map((k) => <C key={k} p={[(k * length) / 2.6, 2.625, 0]} r={0.005} h={0.35} m={M.brass} seg={6} />)}
      {light && <pointLight position={[0, 1.9, 0]} intensity={7} distance={8} decay={1.8} color="#ffd9a8" />}
    </group>
  )
}

/** Dome pendant (lounge, kitchen, reception). */
export function DomePendant({ r = 0.22, y = 2.15, on, light, hi }: { r?: number; y?: number; on: boolean; light: boolean; hi: boolean }) {
  return (
    <group>
      <mesh position-y={y} material={M.brass} castShadow={hi}>
        <sphereGeometry args={[r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh position-y={y + 0.002} rotation-x={Math.PI / 2} material={LAMP(on)}>
        <circleGeometry args={[r * 0.92, 24]} />
      </mesh>
      {hi && <C p={[0, (y + r + 2.8) / 2, 0]} r={0.005} h={2.8 - y - r} m={M.brass} seg={6} />}
      {light && <pointLight position={[0, y - 0.25, 0]} intensity={4} distance={6} decay={1.8} color="#ffd9a8" />}
    </group>
  )
}

function drawScreen(c: HTMLCanvasElement, lines: string[]) {
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, c.height)
  grad.addColorStop(0, '#132030')
  grad.addColorStop(1, '#0c141e')
  g.fillStyle = grad
  g.fillRect(0, 0, c.width, c.height)
  const pad = 56
  const slot = (c.height - 2 * pad) / Math.max(4, lines.length)
  const top = (c.height - slot * lines.length) / 2 // the block sits in the middle of the screen
  const size = Math.min(44, slot * 0.62)
  const fit = (s: string, max: number) => {
    if (g.measureText(s).width <= max) return s
    while (s.length > 1 && g.measureText(`${s}…`).width > max) s = s.slice(0, -1)
    return `${s}…`
  }
  g.textBaseline = 'middle'
  lines.forEach((line, i) => {
    const y = top + (i + 0.5) * slot
    const [name, ...rest] = line.split(' · ')
    g.font = `700 ${size}px -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif`
    g.fillStyle = '#f6efe2'
    const head = fit(name, c.width * 0.42)
    g.fillText(head, pad, y)
    if (!rest.length) return
    const x = pad + g.measureText(head).width + size * 0.6
    g.font = `500 ${size}px -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif`
    g.fillStyle = '#9fb3c4'
    g.fillText(fit(rest.join(' · '), c.width - x - pad), x, y)
  })
}

/** A wall-mounted screen showing live lines (spec §8). Origin = its back, on the wall; it faces +z. */
export function WallScreen({ lines, width, night }: { lines: string[]; width: number; night: boolean }) {
  const h = (width * 9) / 16
  const canvas = useMemo(() => Object.assign(document.createElement('canvas'), { width: 1024, height: 576 }), [])
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [canvas])
  const key = lines.join('\n')
  useEffect(() => {
    drawScreen(canvas, key ? key.split('\n') : [])
    tex.needsUpdate = true
  }, [canvas, tex, key])
  useEffect(() => () => tex.dispose(), [tex])
  return (
    <group>
      <B p={[0, 0, 0.025]} s={[width + 0.06, h + 0.06, 0.05]} m={mat('#141414', 0.4, 0.3)} />
      <mesh position-z={0.052}>
        <planeGeometry args={[width, h]} />
        <meshStandardMaterial map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={night ? 0.9 : 0.6} roughness={0.35} />
      </mesh>
    </group>
  )
}

/** Claude Studio teaser (Drop 2): a screen on a stand. */
export function TeaserScreen() {
  return (
    <group>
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
  )
}

/** Claude Studio teaser: a camera on a tripod with a ring light. The lens looks +z. */
export function TeaserCamera() {
  return (
    <group>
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
  )
}

/** The studio before it opens: the teaser set, a presenter's stool, boxes not yet unpacked. Origin = middle of its back wall, room toward +z. */
export function StudioSet({ w }: { w: number }) {
  return (
    <group>
      <group position={[0, 0, 0.55]}>
        <TeaserScreen />
      </group>
      <group position={[0, 0, 3.4]} rotation-y={Math.PI}>
        <TeaserCamera />
      </group>
      <C p={[0, 0.34, 1.7]} r={0.2} h={0.05} m={M.walnut} />
      <C p={[0, 0.17, 1.7]} r={[0.03, 0.12]} h={0.32} m={M.steel} seg={10} />
      <B p={[w / 2 - 0.65, 0.22, 0.6]} s={[0.6, 0.44, 0.5]} m={mat('#c49a6c', 0.9)} r={0.1} />
      <B p={[w / 2 - 0.6, 0.6, 0.62]} s={[0.46, 0.32, 0.4]} m={mat('#b88b5c', 0.9)} r={-0.15} />
      <B p={[w / 2 - 1.3, 0.18, 0.5]} s={[0.5, 0.36, 0.42]} m={mat('#c49a6c', 0.9)} r={0.35} />
    </group>
  )
}
