import * as THREE from 'three'

export type MarkerKind = 'waiting' | 'error' | 'stale'

/** Status markers float above the bot. Each has its own shape so status reads without color too. */
export function buildMarker(kind: MarkerKind, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  if (kind === 'waiting') {
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.1, 6, 12), mat)
    bar.position.y = 0.06
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 12), mat)
    dot.position.y = -0.07
    g.add(bar, dot)
  } else if (kind === 'error') {
    for (const r of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.13, 6, 12), mat)
      bar.rotation.z = r
      g.add(bar)
    }
  } else {
    const curve = new THREE.CatmullRomCurve3(
      [[-0.05, 0.07], [-0.03, 0.11], [0.03, 0.11], [0.055, 0.07], [0.02, 0.02], [0, -0.01]].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    )
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.022, 8), mat))
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), mat)
    dot.position.y = -0.08
    g.add(dot)
  }
  return g
}
