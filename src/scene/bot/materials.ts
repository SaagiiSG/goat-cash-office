import * as THREE from 'three'
import { textures } from './textures'

export type Quality = 'high' | 'low'

function make(quality: Quality) {
  const t = textures()
  const high = quality === 'high'
  return {
    shell: high
      ? new THREE.MeshPhysicalMaterial({ color: '#e1ded8', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 })
      : new THREE.MeshStandardMaterial({ color: '#e1ded8', roughness: 0.42 }),
    dark: new THREE.MeshStandardMaterial({ color: '#2a2b30', roughness: 0.55 }),
    visor: high
      ? new THREE.MeshPhysicalMaterial({ color: '#0a0b0f', roughness: 0.12, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, alphaTest: 0.5, alphaMap: t.visorAlpha })
      : new THREE.MeshStandardMaterial({ color: '#0a0b0f', roughness: 0.15, metalness: 0.1, alphaTest: 0.5, alphaMap: t.visorAlpha }),
    steel: new THREE.MeshStandardMaterial({ color: '#3c3f44', metalness: 0.8, roughness: 0.42, bumpMap: t.noise, bumpScale: 0.4, side: THREE.DoubleSide }),
    gold: new THREE.MeshStandardMaterial({ color: '#d9a73e', metalness: 1, roughness: 0.28, side: THREE.DoubleSide }),
    groove: new THREE.MeshStandardMaterial({ color: '#2b2d31', metalness: 0.6, roughness: 0.6, side: THREE.DoubleSide }),
    leather: new THREE.MeshStandardMaterial({ color: '#6a3d20', roughness: 0.65 }),
    quill: new THREE.MeshStandardMaterial({ color: '#efe2c8', roughness: 0.6 }),
    feather: new THREE.MeshStandardMaterial({ map: t.feather, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.85 }),
    paper: new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.8 }),
    red: new THREE.MeshStandardMaterial({ color: '#c8323c', roughness: 0.45 }),
    glass: new THREE.MeshStandardMaterial({ color: '#a8d8ff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35 }),
    screen: new THREE.MeshStandardMaterial({ color: '#0d1422', emissive: '#1d3d6b', emissiveIntensity: 0.6, roughness: 0.3 }),
    barBlue: new THREE.MeshStandardMaterial({ color: '#3b82f6', emissive: '#3b82f6', emissiveIntensity: 0.6 }),
    barGreen: new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 0.6 }),
  }
}

export type BotMaterials = ReturnType<typeof make>
const sets: Partial<Record<Quality, BotMaterials>> = {}

/** Materials are shared by every bot of the same quality; only eyes and markers are per bot. */
export function botMaterials(quality: Quality): BotMaterials {
  return (sets[quality] ??= make(quality))
}

const feathers = new Map<string, THREE.MeshStandardMaterial>()
/** A non-GOAT bot's feather in its accent colour (spec §5), shared by every bot of that quality and colour. */
export function accentFeather(quality: Quality, accent: string): THREE.MeshStandardMaterial {
  const key = `${quality}${accent}`
  let m = feathers.get(key)
  if (!m) {
    m = botMaterials(quality).feather.clone()
    m.color.set(accent)
    feathers.set(key, m)
  }
  return m
}
