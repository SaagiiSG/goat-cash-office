import * as THREE from 'three'

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = false): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

let cache: { noise: THREE.Texture; visorAlpha: THREE.Texture; feather: THREE.Texture } | null = null

export function textures() {
  if (cache) return cache
  const noise = canvasTex(256, 256, (g) => {
    const d = g.createImageData(256, 256)
    for (let i = 0; i < d.data.length; i += 4) {
      const v = 110 + Math.random() * 40
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v
      d.data[i + 3] = 255
    }
    g.putImageData(d, 0, 0)
  })
  const visorAlpha = canvasTex(256, 256, (g) => {
    g.fillStyle = '#000'
    g.fillRect(0, 0, 256, 256)
    g.fillStyle = '#fff'
    g.beginPath()
    g.roundRect(6, 6, 244, 244, 90)
    g.fill()
  })
  const feather = canvasTex(256, 1024, (g, W, H) => {
    const cx = W / 2
    const shape = (t: number) => THREE.MathUtils.smoothstep(t, 0, 0.15) * Math.sqrt(Math.max(0, 1 - t * t * t))
    for (let y = H - 8; y > 8; y -= 1.6) {
      const t = 1 - y / H
      for (const s of [-1, 1]) {
        if (Math.random() < 0.04) continue // little splits in the vane
        const len = (W / 2 - 6) * shape(t) * (0.88 + Math.random() * 0.12)
        const L = 30 + 26 * t + (Math.random() - 0.5) * 10
        g.strokeStyle = `hsla(27, 42%, ${L}%, 0.95)`
        g.lineWidth = 1.6
        g.beginPath()
        g.moveTo(cx, y)
        g.quadraticCurveTo(cx + s * len * 0.5, y - len * 0.16, cx + s * len, y - len * 0.55)
        g.stroke()
      }
    }
    g.strokeStyle = '#efe2c8'
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(cx, H)
    g.lineTo(cx, 8)
    g.stroke()
  }, true)
  cache = { noise, visorAlpha, feather }
  return cache
}
