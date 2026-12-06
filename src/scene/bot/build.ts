import * as THREE from 'three'
import type { BotProp } from '@shared/bots'
import { furRing } from './fur'
import { accentFeather, botMaterials, type Quality } from './materials'
import { buildMarker, type MarkerKind } from './markers'
import { buildEnvelope, buildProp } from './props'
import { textures } from './textures'

// Geometry ported as-is from the approved spike (grokbotoffice/spikes/helmet-bot/index.html).

const R = new THREE.Vector3(0.46, 0.4, 0.43) // head ellipsoid radii
const Z = new THREE.Vector3(0, 0, 1)
const dirOf = (az: number, el: number) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))

function placeOnHead<T extends THREE.Object3D>(obj: T, az: number, el: number, lift: number): T {
  const d = dirOf(az, el)
  const p = new THREE.Vector3(d.x * R.x, d.y * R.y, d.z * R.z).multiplyScalar(lift)
  const n = new THREE.Vector3(p.x / (R.x * R.x), p.y / (R.y * R.y), p.z / (R.z * R.z)).normalize()
  obj.position.copy(p)
  obj.quaternion.setFromUnitVectors(Z, n)
  return obj
}

function wrapGrid(azW: number, elLo: number, elHi: number, lift: number, segs = 48): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, segs, segs)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const d = dirOf(p.getX(i) * 2 * azW, elLo + (elHi - elLo) * (p.getY(i) + 0.5))
    p.setXYZ(i, d.x * R.x * lift, d.y * R.y * lift, d.z * R.z * lift)
  }
  g.computeVertexNormals()
  return g
}

function featherGeo(curve: THREE.Curve<THREE.Vector3>, width: number, rows = 48, cols = 10): THREE.BufferGeometry {
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= rows; i++) {
    const t = i / rows
    const c = curve.getPointAt(t)
    const tan = curve.getTangentAt(t)
    const side = new THREE.Vector3().crossVectors(tan, Z).normalize()
    const back = new THREE.Vector3().crossVectors(side, tan).normalize()
    for (let j = 0; j <= cols; j++) {
      const u = j / cols
      const curl = Math.pow(Math.abs(u - 0.5) * 2, 2) * width * 0.25
      const p = c.clone().addScaledVector(side, (u - 0.5) * width).addScaledVector(back, -curl)
      pos.push(p.x, p.y, p.z)
      uv.push(u, t)
    }
  }
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j
      const b = a + cols + 1
      idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
  const o = new THREE.Mesh(geo, mat)
  o.castShadow = true
  o.receiveShadow = true
  return o
}

export interface BotParts {
  root: THREE.Group
  upper: THREE.Group
  head: THREE.Group
  arms: THREE.Group[]
  legs: THREE.Mesh[]
  eyes: THREE.Group[]
  feather: THREE.Group
  markers: Record<MarkerKind, THREE.Group>
  envelope: THREE.Group
  prop: THREE.Group
  eyeMat: THREE.MeshStandardMaterial
  markerMat: THREE.MeshStandardMaterial
  dispose(): void
}

/** accent: a non-GOAT bot's colour (spec §5), on its feather; GOAT bots have none and keep their look. */
export function buildBot(prop: BotProp | undefined, quality: Quality, accent?: string): BotParts {
  textures()
  const M = botMaterials(quality)
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffd25e', emissiveIntensity: 6 })
  const markerMat = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffa31a', emissiveIntensity: 3 })
  const root = new THREE.Group()
  const upper = new THREE.Group()
  root.add(upper)

  const legs = [-1, 1].map((s) => {
    const leg = mesh(new THREE.CapsuleGeometry(0.095, 0.06, 8, 16), M.dark)
    leg.position.set(s * 0.17, 0.125, 0.02)
    root.add(leg)
    return leg
  })

  const prof = new THREE.SplineCurve(
    [[0.001, 0.08], [0.24, 0.095], [0.36, 0.15], [0.42, 0.26], [0.435, 0.38], [0.42, 0.5], [0.37, 0.62], [0.27, 0.71], [0.12, 0.77], [0.001, 0.79]].map(
      ([x, y]) => new THREE.Vector2(x, y),
    ),
  ).getPoints(48)
  upper.add(mesh(new THREE.LatheGeometry(prof, 72), M.shell))

  const belt = mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.07, 72, 1, true), M.leather)
  belt.position.y = 0.3
  const buckle = mesh(new THREE.BoxGeometry(0.09, 0.07, 0.02), M.gold)
  buckle.position.set(0, 0.3, 0.44)
  const badgeGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.02, 40)
  badgeGeo.rotateX(Math.PI / 2)
  const badge = mesh(badgeGeo, M.gold)
  badge.position.set(0, 0.52, 0.405)
  badge.rotation.x = -0.25
  const badgeRing = mesh(new THREE.TorusGeometry(0.05, 0.007, 8, 40), M.gold)
  badgeRing.position.z = 0.012
  badge.add(badgeRing)
  upper.add(belt, buckle, badge)

  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group()
    pivot.position.set(s * 0.39, 0.58, 0.02)
    const arm = mesh(new THREE.CapsuleGeometry(0.075, 0.12, 8, 16), M.shell)
    arm.position.y = -0.11
    const hand = mesh(new THREE.SphereGeometry(0.078, 24, 16), M.dark)
    hand.position.y = -0.25
    hand.scale.set(1, 0.9, 0.85)
    const thumb = mesh(new THREE.CapsuleGeometry(0.025, 0.04, 6, 10), M.dark)
    thumb.position.set(-s * 0.05, -0.22, 0.05)
    thumb.rotation.z = s * 0.6
    pivot.add(arm, hand, thumb)
    pivot.rotation.z = s * 0.35
    upper.add(pivot)
    return pivot
  })

  // The job prop sits in the right hand (+x side), turned to face forward.
  const held = buildProp(prop, M)
  held.position.set(-0.05, -0.31, 0.12)
  held.rotation.z = -0.35
  held.scale.setScalar(1.7)
  arms[1].add(held)

  const envelope = buildEnvelope(M)
  envelope.position.set(0, 0.45, 0.52)
  envelope.rotation.x = -0.3
  envelope.scale.setScalar(1.5)
  envelope.visible = false
  upper.add(envelope)

  const head = new THREE.Group()
  head.position.y = 1.0
  upper.add(head)
  const skull = mesh(new THREE.SphereGeometry(1, 64, 48), M.shell)
  skull.scale.copy(R)
  head.add(skull, mesh(wrapGrid(0.95, -0.64, 0.22, 1.012), M.visor))

  const eyes = [-1, 1].map((s) => {
    const pivot = placeOnHead(new THREE.Group(), s * 0.3, -0.2, 1.02)
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.068, 32, 16), eyeMat)
    e.scale.set(1, 1.2, 0.3)
    pivot.add(e)
    head.add(pivot)
    return pivot
  })
  const smileGeo = new THREE.TorusGeometry(0.04, 0.011, 8, 24, Math.PI)
  smileGeo.rotateZ(Math.PI)
  head.add(placeOnHead(new THREE.Mesh(smileGeo, eyeMat), 0, -0.43, 1.02))

  const helmet = new THREE.Group()
  helmet.position.y = 0.19
  head.add(helmet)
  const dome = new THREE.Group()
  dome.scale.y = 0.9
  dome.add(mesh(new THREE.SphereGeometry(0.5, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2), M.steel))
  for (let k = 0; k < 4; k++) {
    const band = mesh(new THREE.TorusGeometry(0.503, 0.02, 8, 48, Math.PI / 2), M.gold)
    band.rotation.y = (k * Math.PI) / 2
    for (const a of [0.3, 0.6, 0.9, 1.2]) {
      const rv = mesh(new THREE.SphereGeometry(0.016, 10, 8), M.gold)
      rv.position.set(0.522 * Math.cos(a), 0.522 * Math.sin(a), 0)
      band.add(rv)
    }
    dome.add(band)
  }
  const rimGeo = new THREE.TorusGeometry(0.505, 0.022, 12, 96)
  rimGeo.rotateX(Math.PI / 2)
  const rimRing = mesh(rimGeo, M.gold)
  rimRing.position.y = 0.09
  const socket = mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.07, 24), M.gold)
  socket.position.y = 0.47
  const finial = mesh(new THREE.SphereGeometry(0.03, 16, 12), M.gold)
  finial.position.y = 0.52
  helmet.add(dome, rimRing, socket, finial, furRing(quality === 'high' ? 48 : 12))

  // Neck and cheek guard: one lamellar band from cheek to cheek around the back.
  const g0 = 1.02
  const gL = Math.PI * 2 - 2 * g0
  const guard = mesh(new THREE.CylinderGeometry(0.46, 0.47, 0.36, 64, 1, true, g0, gL), M.steel)
  guard.position.y = -0.18
  const trim = mesh(new THREE.CylinderGeometry(0.476, 0.476, 0.03, 64, 1, true, g0, gL), M.gold)
  trim.position.y = -0.35
  helmet.add(guard, trim)
  for (const y of [-0.1, -0.22]) {
    const r = 0.464 + (-y / 0.36) * 0.01
    const groove = mesh(new THREE.CylinderGeometry(r, r, 0.008, 64, 1, true, g0, gL), M.groove)
    groove.position.y = y
    helmet.add(groove)
  }
  for (const th of [g0, Math.PI * 2 - g0]) {
    const edge = mesh(new THREE.BoxGeometry(0.02, 0.36, 0.02), M.gold)
    edge.position.set(0.467 * Math.sin(th), -0.18, 0.467 * Math.cos(th))
    edge.rotation.y = th
    helmet.add(edge)
  }
  for (let th = g0 + 0.15; th < Math.PI * 2 - g0; th += 0.3) {
    const rv = mesh(new THREE.SphereGeometry(0.014, 10, 8), M.gold)
    rv.position.set(0.482 * Math.sin(th), -0.3, 0.482 * Math.cos(th))
    helmet.add(rv)
  }

  const feather = new THREE.Group()
  feather.position.y = 0.53
  const curve = new THREE.CatmullRomCurve3(
    [[0, 0, 0], [0.015, 0.16, -0.03], [0.06, 0.32, -0.09], [0.14, 0.45, -0.18], [0.24, 0.53, -0.28]].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  )
  feather.add(mesh(featherGeo(curve, 0.2), accent ? accentFeather(quality, accent) : M.feather), mesh(new THREE.TubeGeometry(curve, 40, 0.007, 6), M.quill))
  helmet.add(feather)

  const markers = {} as Record<MarkerKind, THREE.Group>
  for (const kind of ['waiting', 'error', 'stale'] as const) {
    const mk = buildMarker(kind, markerMat)
    mk.position.set(0, 2.45, 0.1)
    mk.visible = false
    root.add(mk)
    markers[kind] = mk
  }

  return {
    root, upper, head, arms, legs, eyes, feather, markers, envelope, prop: held, eyeMat, markerMat,
    dispose() {
      // Shared materials and fur stay cached; geometries are per bot.
      root.traverse((o) => {
        if (o instanceof THREE.Mesh && !(o.material instanceof THREE.ShaderMaterial)) o.geometry.dispose()
      })
      eyeMat.dispose()
      markerMat.dispose()
    },
  }
}
