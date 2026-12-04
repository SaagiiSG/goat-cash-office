import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Card, Tier } from '@shared/protocol'

const ROWS: [keyof Card, string][] = [
  ['sell', 'Юу зардаг'],
  ['channel', 'Хаана'],
  ['country', 'Улс'],
  ['revenueUsd', 'Сарын орлого'],
  ['adSpendUsd', 'Зарын төсөв'],
  ['problem', 'Гол асуудал'],
  ['goal', 'Энэ сарын зорилго'],
]

function draw(c: HTMLCanvasElement, card: Card, tier: Tier) {
  const g = c.getContext('2d')!
  g.fillStyle = '#fbf7ef'
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = '#2b2118'
  g.font = '800 54px -apple-system, "Segoe UI", Roboto, sans-serif'
  g.fillText('Business card', 48, 86)
  g.fillStyle = '#2b2118'
  g.beginPath()
  g.roundRect(c.width - 170, 40, 120, 64, 32)
  g.fill()
  g.fillStyle = '#fbf7ef'
  g.font = '800 40px -apple-system, sans-serif'
  g.fillText(tier, c.width - 140, 87)
  ROWS.forEach(([key, label], i) => {
    const y = 170 + i * 66
    const v = card[key]
    g.fillStyle = '#8a7a66'
    g.font = '600 30px -apple-system, sans-serif'
    g.fillText(label, 48, y)
    g.fillStyle = v === undefined ? '#c9bfb0' : '#2b2118'
    g.font = '700 32px -apple-system, sans-serif'
    const text = v === undefined ? '—' : typeof v === 'number' ? `$${v.toLocaleString('en-US')}` : String(v)
    g.fillText(text, 400, y, c.width - 450)
  })
}

/** The member's business card pinned on the Strategy wall. It fills in as onboarding answers arrive. */
export function BusinessCardBoard({ card, tier }: { card: Card; tier: Tier }) {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 680
    return c
  }, [])
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [canvas])
  useEffect(() => {
    draw(canvas, card, tier)
    tex.needsUpdate = true
  }, [canvas, tex, card, tier])
  return (
    <group>
      <mesh position={[0, 0, -0.03]} castShadow>
        <boxGeometry args={[2.3, 1.6, 0.05]} />
        <meshStandardMaterial color="#8a5a33" roughness={0.6} />
      </mesh>
      <mesh>
        <planeGeometry args={[2.15, 1.43]} />
        <meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
    </group>
  )
}
