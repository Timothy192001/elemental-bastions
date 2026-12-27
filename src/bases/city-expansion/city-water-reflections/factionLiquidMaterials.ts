// The liquids' materials: made when first asked for, shared by every surface of the same liquid, moved by one clock.
import * as THREE from 'three'
import { CLOCK, KNOBS, LIQUIDS, type LiquidId, type LiquidLook, type LiquidQuality } from './liquids.ts'
import { liquidNoiseTexture } from './liquidNoise.ts'
import { knobUniform, patchLiquid } from './liquidShaders.ts'

/** Clear liquids lie under everything else that is see-through (smoke, glass, sparks), and ice on the water. */
export const LIQUID_ORDER = { water: -3, ice: -2, lava: 0, cloud: -1 } as const

interface Made {
  look: LiquidLook
  material: THREE.MeshStandardMaterial
  shiftA: THREE.Vector4
  shiftB: THREE.Vector4
}

export function makeLiquidMaterial(
  look: LiquidLook,
  quality: LiquidQuality,
  shared: { time: { value: number }; noise: { value: THREE.Texture } },
): Made {
  const solid = look.family === 'lava'
  const material = new THREE.MeshStandardMaterial({
    name: `eb-liquid-${look.id}`,
    roughness: look.family === 'cloud' ? 1 : 0.1,
    metalness: 0,
    transparent: !solid,
    depthWrite: solid,
  })
  const low = quality === 'low'
  material.defines = {
    ...material.defines,
    // waves a metre: a cloud-sea heaves in long swells, water in short ones
    LQ_WAVE: look.family === 'cloud' ? '0.12' : '1.4',
    ...(low ? { LQ_LOW: '' } : {}),
    ...(look.family === 'water' || look.family === 'ice' ? { LQ_CLEAR: '' } : {}),
  }
  const shiftA = new THREE.Vector4()
  const shiftB = new THREE.Vector4()
  const own: Record<string, { value: unknown }> = {
    uLqDeep: { value: new THREE.Color(look.colors[0]) },
    uLqLight: { value: new THREE.Color(look.colors[1]) },
    uLqThird: { value: new THREE.Color(look.colors[2]) },
    uLqScale: { value: new THREE.Vector3(...look.scale) },
    uLqShiftA: { value: shiftA },
    uLqShiftB: { value: shiftB },
    uLqSwell: { value: look.swell },
    uLqTime: shared.time,
    uLqNoise: shared.noise,
  }
  for (const k of KNOBS[look.family]) own[knobUniform(k)] = { value: look.knobs[k] }
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own)
    patchLiquid(s, look.family, KNOBS[look.family])
  }
  material.customProgramCacheKey = () => `eb-liquid-${look.family}${low ? '-low' : ''}`
  return { look, material, shiftA, shiftB }
}

export class LiquidMaterials {
  readonly quality: LiquidQuality
  private readonly made = new Map<LiquidId, Made>()
  /** the same, to walk through every frame */
  private readonly list: Made[] = []
  private readonly time = { value: 0 }
  private readonly noise: { value: THREE.DataTexture }
  private clock = 0

  constructor(quality: LiquidQuality = 'medium') {
    this.quality = quality
    this.noise = { value: liquidNoiseTexture(quality === 'high' ? 8 : quality === 'medium' ? 4 : 1) }
  }

  get(id: LiquidId): THREE.MeshStandardMaterial {
    let m = this.made.get(id)
    if (!m) {
      const look = LIQUIDS[id]
      if (!look) throw new Error(`No liquid ${String(id)}`)
      this.made.set(id, (m = makeLiquidMaterial(look, this.quality, { time: this.time, noise: this.noise })))
      this.list.push(m)
      this.move(m)
    }
    return m.material
  }

  /** Once a frame, in seconds: a handful of numbers, whatever the size of the city. */
  update(dt: number): void {
    this.clock += Math.max(0, dt)
    this.time.value = this.clock % CLOCK
    for (const m of this.list) this.move(m)
  }

  private move(m: Made): void {
    // `layerShift` for all four layers, written out: this runs every frame, and its little arrays were 2 KB of garbage
    const { drift, scale } = m.look
    const t = this.clock
    const { shiftA: a, shiftB: b } = m
    const k0 = scale[0] * t
    const k1 = scale[1] * t
    const k2 = scale[2] * t
    a.x = drift[0][0] * k0
    a.y = drift[0][1] * k0
    a.z = drift[1][0] * k1
    a.w = drift[1][1] * k1
    b.x = drift[2][0] * k2
    b.y = drift[2][1] * k2
    b.z = drift[3][0] * k2
    b.w = drift[3][1] * k2
    a.x -= Math.floor(a.x)
    a.y -= Math.floor(a.y)
    a.z -= Math.floor(a.z)
    a.w -= Math.floor(a.w)
    b.x -= Math.floor(b.x)
    b.y -= Math.floor(b.y)
    b.z -= Math.floor(b.z)
    b.w -= Math.floor(b.w)
  }

  dispose(): void {
    for (const m of this.made.values()) m.material.dispose()
    this.made.clear()
    this.list.length = 0
    this.noise.value.dispose()
  }
}
