import * as THREE from 'three'
import type { BotProp } from '@shared/bots'
import type { BotMaterials } from './materials'

const m = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
  const o = new THREE.Mesh(geo, mat)
  o.castShadow = true
  return o
}

function heartShape(s: number): THREE.Shape {
  const h = new THREE.Shape()
  h.moveTo(0, -0.9 * s)
  h.bezierCurveTo(-1.1 * s, -0.1 * s, -0.9 * s, 0.8 * s, 0, 0.35 * s)
  h.bezierCurveTo(0.9 * s, 0.8 * s, 1.1 * s, -0.1 * s, 0, -0.9 * s)
  return h
}

function bars(M: BotMaterials, w: number, h: number): THREE.Group {
  const g = new THREE.Group()
  const heights = [0.35, 0.6, 0.5, 0.85]
  heights.forEach((k, i) => {
    const bar = m(new THREE.BoxGeometry(w / 6, h * k, 0.004), i === 3 ? M.barGreen : M.barBlue)
    bar.position.set(-w / 2 + (i + 0.75) * (w / 4.5), -h / 2 + (h * k) / 2, 0)
    g.add(bar)
  })
  return g
}

/** Each bot holds its job, in the same art style as the bot. Built at the right hand's origin, facing +z. */
export function buildProp(prop: BotProp | undefined, M: BotMaterials): THREE.Group {
  const g = new THREE.Group()
  switch (prop) {
    case 'compass': {
      const disc = m(new THREE.CylinderGeometry(0.085, 0.085, 0.022, 32), M.gold)
      disc.rotation.x = Math.PI / 2
      const face = m(new THREE.CircleGeometry(0.07, 32), M.paper)
      face.position.z = 0.012
      const north = m(new THREE.ConeGeometry(0.014, 0.06, 4), M.red)
      north.position.set(0, 0.03, 0.016)
      const south = m(new THREE.ConeGeometry(0.014, 0.06, 4), M.dark)
      south.position.set(0, -0.03, 0.016)
      south.rotation.z = Math.PI
      g.add(disc, face, north, south)
      break
    }
    case 'heart': {
      const geo = new THREE.ExtrudeGeometry(heartShape(0.09), { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 })
      geo.center()
      g.add(m(geo, M.red))
      break
    }
    case 'magnifier': {
      const ring = m(new THREE.TorusGeometry(0.075, 0.014, 12, 40), M.dark)
      const lens = m(new THREE.CircleGeometry(0.075, 32), M.glass)
      const handle = m(new THREE.CapsuleGeometry(0.016, 0.09, 6, 10), M.leather)
      handle.position.set(0.075, -0.09, 0)
      handle.rotation.z = Math.PI / 5
      g.add(ring, lens, handle)
      break
    }
    case 'price-tag': {
      const s = new THREE.Shape()
      s.moveTo(-0.06, -0.08).lineTo(0.06, -0.08).lineTo(0.06, 0.05).lineTo(0, 0.1).lineTo(-0.06, 0.05).lineTo(-0.06, -0.08)
      const hole = new THREE.Path().absarc(0, 0.055, 0.012, 0, Math.PI * 2, true)
      s.holes.push(hole)
      const tag = m(new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false }), M.paper)
      const rim = m(new THREE.TorusGeometry(0.014, 0.004, 8, 20), M.gold)
      rim.position.set(0, 0.055, 0.004)
      const stripe = m(new THREE.BoxGeometry(0.09, 0.014, 0.002), M.red)
      stripe.position.set(0, -0.02, 0.009)
      g.add(tag, rim, stripe)
      break
    }
    case 'camera': {
      const body = m(new THREE.BoxGeometry(0.17, 0.1, 0.07), M.dark)
      const lens = m(new THREE.CylinderGeometry(0.035, 0.04, 0.06, 24), M.groove)
      lens.rotation.x = Math.PI / 2
      lens.position.z = 0.06
      const glass = m(new THREE.CircleGeometry(0.03, 24), M.glass)
      glass.position.z = 0.092
      const flash = m(new THREE.BoxGeometry(0.04, 0.02, 0.03), M.gold)
      flash.position.set(-0.05, 0.06, 0)
      g.add(body, lens, glass, flash)
      break
    }
    case 'phone-chart': {
      const phone = m(new THREE.BoxGeometry(0.09, 0.17, 0.012), M.dark)
      const screen = m(new THREE.PlaneGeometry(0.078, 0.15), M.screen)
      screen.position.z = 0.0065
      const chart = bars(M, 0.06, 0.08)
      chart.position.set(0, -0.01, 0.008)
      g.add(phone, screen, chart)
      break
    }
    case 'clipboard-chart': {
      const board = m(new THREE.BoxGeometry(0.15, 0.2, 0.01), M.leather)
      const paper = m(new THREE.PlaneGeometry(0.125, 0.165), M.paper)
      paper.position.set(0, -0.01, 0.006)
      const clip = m(new THREE.BoxGeometry(0.06, 0.025, 0.02), M.gold)
      clip.position.set(0, 0.095, 0.008)
      const chart = bars(M, 0.09, 0.08)
      chart.position.set(0, -0.03, 0.008)
      g.add(board, paper, clip, chart)
      break
    }
  }
  return g
}

/** Envelope carried during a handoff. */
export function buildEnvelope(M: BotMaterials): THREE.Group {
  const g = new THREE.Group()
  g.add(m(new THREE.BoxGeometry(0.2, 0.13, 0.012), M.paper))
  const flap = new THREE.Shape()
  flap.moveTo(-0.1, 0.065).lineTo(0, -0.005).lineTo(0.1, 0.065).lineTo(-0.1, 0.065)
  const f = m(new THREE.ShapeGeometry(flap), M.quill)
  f.position.z = 0.0065
  const seal = m(new THREE.CircleGeometry(0.014, 20), M.red)
  seal.position.set(0, 0.0, 0.007)
  g.add(f, seal)
  return g
}
