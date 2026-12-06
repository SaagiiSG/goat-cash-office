import type * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { accentFor } from '@shared/bots'
import { buildBot } from '@/scene/bot/build'
import { botMaterials } from '@/scene/bot/materials'

// jsdom has no 2D canvas: plain textures stand in for the drawn ones
vi.mock('@/scene/bot/textures', async () => {
  const { Texture } = await import('three')
  const t = { noise: new Texture(), visorAlpha: new Texture(), feather: new Texture() }
  return { textures: () => t }
})

const feather = (prop: Parameters<typeof buildBot>[0], accent?: string) => (buildBot(prop, 'low', accent).feather.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial

describe("a bot's accent in 3D (spec §5)", () => {
  it("tints a non-GOAT bot's feather with its accent, one material per colour", () => {
    const [a, b] = ['sales', 'helper'].map(accentFor)
    expect(a).not.toBe(b)
    const m = feather(undefined, a)
    expect(`#${m.color.getHexString()}`).toBe(a)
    expect(m).not.toBe(botMaterials('low').feather)
    expect(feather(undefined, a)).toBe(m)
    expect(`#${feather(undefined, b).color.getHexString()}`).toBe(b)
  })
  it("keeps a GOAT bot's feather as it is", () => {
    expect(feather('compass')).toBe(botMaterials('low').feather)
  })
})
