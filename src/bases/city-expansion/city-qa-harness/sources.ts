// Adapters from the city modules to the harness. They take the module as it was imported, so this folder depends on none
// of them: one that is not there, or lost its builder, is reported as missing.
import type * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { CityQaMount, CityQaRequest, CityQaSource } from './types.ts'

export type CityModule = Readonly<Record<string, unknown>>
type Build = (config: Record<string, unknown>) => unknown

interface Skin {
  group: THREE.Object3D
  update(dt: number, camera?: THREE.Camera): void
  floorAt?(x: number, z: number): number | null
  dispose(): void
}
interface Shell {
  root: THREE.Object3D
  update(dt: number, camera?: THREE.Camera): void
  dispose(): void
}

/** The four faction city kits (`src/bases/city-factions/<faction>/`), each with its own name for "phone". */
const KITS: Readonly<Record<FactionId, { build: string; sunk?: number; quality(mobile: boolean): Record<string, unknown> }>> = {
  tide: { build: 'buildTideCitySkin', sunk: 2, quality: (m) => ({ quality: m ? 'phone' : 'desktop' }) },
  stone: { build: 'buildStoneCitySkin', quality: (m) => ({ textureSize: m ? 256 : 512 }) },
  flame: { build: 'buildFlameCitySkin', quality: (m) => ({ detail: m ? 'lite' : 'full' }) },
  gale: { build: 'buildGaleCitySkin', quality: (m) => ({ variations: { detail: m ? 'low' : 'medium' } }) },
}

/** The four faction kits (OV-1 to OV-4). Hand in the ones there are. */
export function factionKitSource(modules: Partial<Record<FactionId, CityModule>>): CityQaSource {
  return {
    id: 'faction kits',
    mount({ faction, tier, seed, profile }: CityQaRequest): CityQaMount | null {
      const build = modules[faction]?.[KITS[faction].build]
      if (typeof build !== 'function') return null
      const city = (build as Build)({ seed, tier, faction, ...KITS[faction].quality(profile === 'mobile') }) as Skin
      return {
        root: city.group,
        sunk: KITS[faction].sunk,
        floorAt: city.floorAt && ((x, z) => city.floorAt?.(x, z) ?? null),
        update: (dt, camera) => city.update(dt, camera),
        dispose: () => city.dispose(),
      }
    },
  }
}

/** The growing city, outpost to capital (`growth-tiers`, OV-5). */
export function growingCitySource(module: CityModule | undefined): CityQaSource {
  return {
    id: 'growing city',
    mount({ faction, tier, seed, profile }: CityQaRequest): CityQaMount | null {
      const build = module?.buildProgressiveCityShell
      if (typeof build !== 'function') return null
      const city = (build as Build)({ faction, seed, tier, quality: profile === 'mobile' ? 'low' : 'high', shadows: true }) as Shell
      return { root: city.root, sunk: 2, update: (dt, camera) => city.update(dt, camera), dispose: () => city.dispose() }
    },
  }
}
