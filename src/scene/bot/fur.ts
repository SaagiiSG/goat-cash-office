import * as THREE from 'three'

// Shell texturing: stacked, slightly inflated copies of the rim that keep fewer strands per layer.
export const furUniforms = {
  uTime: { value: 0 },
  uLightDir: { value: new THREE.Vector3(2.5, 4, 3).normalize() },
}

const vertexShader = /* glsl */ `
  uniform float uLayer, uLen, uTime;
  varying vec2 vUv; varying vec3 vN;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position + normal * uLen * uLayer, 1.0);
    float k = uLayer * uLayer;
    wp.y -= uLen * 0.8 * k;
    wp.xz += vec2(sin(uTime * 1.7 + wp.y * 9.0), cos(uTime * 1.3 + wp.x * 7.0)) * 0.003 * k;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`

const fragmentShader = /* glsl */ `
  uniform float uLayer; uniform vec2 uDensity; uniform vec3 uRoot, uTip, uLightDir;
  varying vec2 vUv; varying vec3 vN;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec2 g = vUv * uDensity;
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.4;
    vec2 big = floor(g / 7.0);
    float h = mix(0.45, 1.0, hash(cell)) * mix(0.7, 1.0, hash(big));
    float r = 0.7 * (1.0 - uLayer / h);
    float a = uLayer == 0.0 ? 1.0 : (1.0 - smoothstep(r * 0.5, r, length(f))) * (1.0 - smoothstep(0.75, 1.0, uLayer / h));
    if (uLayer > h || a < 0.02) discard;
    float diff = dot(normalize(vN), normalize(uLightDir)) * 0.5 + 0.5;
    vec3 col = mix(uRoot, uTip, uLayer) * mix(0.85, 1.15, hash(cell + 1.3));
    col *= (0.4 + 0.75 * diff) * mix(0.4, 1.0, uLayer);
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const layerSets = new Map<number, THREE.ShaderMaterial[]>()
let ringGeo: THREE.TorusGeometry | null = null

function layers(count: number): THREE.ShaderMaterial[] {
  let set = layerSets.get(count)
  if (!set) {
    set = Array.from({ length: count }, (_, i) => {
      const m = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          ...furUniforms,
          uLayer: { value: i / count },
          uLen: { value: 0.085 },
          uDensity: { value: new THREE.Vector2(900, 150) },
          uRoot: { value: new THREE.Color('#3f3935') },
          uTip: { value: new THREE.Color('#9b928a') },
        },
      })
      m.alphaToCoverage = true
      return m
    })
    layerSets.set(count, set)
  }
  return set
}

/** The grey fur rim of the helmet. 48 layers on desktop, 12 on phones. */
export function furRing(layerCount: 48 | 12): THREE.Group {
  ringGeo ??= (() => {
    const g = new THREE.TorusGeometry(0.505, 0.085, 32, 160)
    g.rotateX(Math.PI / 2)
    return g
  })()
  const group = new THREE.Group()
  layers(layerCount).forEach((mat, i) => {
    const m = new THREE.Mesh(ringGeo!, mat)
    m.castShadow = i === 0
    group.add(m)
  })
  group.scale.y = 0.85
  return group
}
