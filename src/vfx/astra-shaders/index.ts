import { createEmberVortex, createLavaImpact } from './flame.ts'
import { createWaterCaustics, createFrostRefraction } from './tide.ts'
import { createEarthShockwave, createMonolithDustRing } from './stone.ts'
import { createWindRibbon, createGoldenLeafTrail } from './gale.ts'
import { createUniformPool } from './pool.ts'
import type { ShaderQuality } from './material.ts'

export { createEmberVortex, createLavaImpact } from './flame.ts'
export { createWaterCaustics, createFrostRefraction } from './tide.ts'
export { createEarthShockwave, createMonolithDustRing } from './stone.ts'
export { createWindRibbon, createGoldenLeafTrail } from './gale.ts'
export { createUniformPool, type EffectSlot, type UniformPool } from './pool.ts'
export type { ElementalMaterial, ElementalShaderOptions, ShaderQuality } from './material.ts'

export interface ElementalPackOptions {
  quality?: ShaderQuality
}

/**
 * Attach the materials to front-facing UV disks or quads and call pack.tick(dtSeconds).
 * All eight start looping. For a one-shot, call pack.pool.acquire(pack.flame.lavaImpact, 0.6).
 * Extra factory instances can share the pool but keep their own quality and disposal.
 */
export function createElementalShaderPack(options: ElementalPackOptions = {}) {
  const flame = { emberVortex: createEmberVortex(options), lavaImpact: createLavaImpact(options) }
  const tide = { waterCaustics: createWaterCaustics(options), frostRefraction: createFrostRefraction(options) }
  const stone = { earthShockwave: createEarthShockwave(options), monolithDustRing: createMonolithDustRing(options) }
  const gale = { windRibbon: createWindRibbon(options), goldenLeafTrail: createGoldenLeafTrail(options) }
  const materials = [
    ...Object.values(flame), ...Object.values(tide), ...Object.values(stone), ...Object.values(gale),
  ]
  const pool = createUniformPool()
  for (const material of materials) pool.acquire(material)
  let disposed = false

  function setQuality(quality: ShaderQuality): void {
    if (disposed) return
    const high = quality === 'high' ? 1 : 0
    for (const material of materials) {
      if (material.defines.ASTRA_HIGH === high) continue
      material.defines.ASTRA_HIGH = high
      material.needsUpdate = true
    }
  }

  function dispose(): void {
    if (disposed) return
    disposed = true
    pool.dispose()
    for (const material of materials) material.dispose()
  }

  return { flame, tide, stone, gale, pool, tick: pool.tick, setQuality, dispose }
}

export type ElementalShaderPack = ReturnType<typeof createElementalShaderPack>
