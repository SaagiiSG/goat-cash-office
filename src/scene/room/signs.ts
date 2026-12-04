import * as THREE from 'three'

export interface SignStyle {
  bg: string
  fg: string
  font?: string // CSS font weight + family; size is computed
  radius?: number
  padX?: number
}

/** Text rendered to a canvas texture: works offline and covers Cyrillic with the system font. */
export function textTexture(lines: string[], w: number, h: number, style: SignStyle): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const r = style.radius ?? h * 0.18
  g.fillStyle = style.bg
  g.beginPath()
  g.roundRect(0, 0, w, h, r)
  g.fill()
  g.fillStyle = style.fg
  g.textBaseline = 'middle'
  const size = Math.floor((h * 0.62) / Math.max(1, lines.length))
  g.font = `${style.font ?? '700'} ${size}px -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif`
  lines.forEach((line, i) => {
    g.textAlign = 'center'
    g.fillText(line, w / 2, (h / (lines.length + 1)) * (i + 1), w - (style.padX ?? 40))
  })
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

export function woodTexture(base: string, repeat: [number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')!
  g.fillStyle = base
  g.fillRect(0, 0, 1024, 1024)
  const plank = 128
  for (let y = 0; y < 1024; y += plank) {
    const offset = (y / plank) % 2 ? 300 : 0
    for (let x = -offset; x < 1024; x += 600) {
      g.fillStyle = `rgba(${90 + Math.random() * 40}, ${55 + Math.random() * 25}, ${25 + Math.random() * 15}, ${0.12 + Math.random() * 0.12})`
      g.fillRect(x, y, 600, plank)
      g.fillStyle = 'rgba(60,35,18,0.35)'
      g.fillRect(x, y, 3, plank)
    }
    g.fillStyle = 'rgba(60,35,18,0.4)'
    g.fillRect(0, y, 1024, 3)
    for (let i = 0; i < 18; i++) {
      g.strokeStyle = `rgba(70,40,20,${0.05 + Math.random() * 0.08})`
      g.lineWidth = 1 + Math.random() * 2
      g.beginPath()
      const yy = y + Math.random() * plank
      for (let x = 0; x <= 1024; x += 32) g.lineTo(x, yy + Math.sin(x * 0.01 + i) * 3)
      g.stroke()
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(...repeat)
  t.anisotropy = 8
  return t
}
