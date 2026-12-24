// Where in the city the creatures live. The host says; whatever it leaves out is found on the starter base's plan. Pure.
import { makeRng, type FactionId } from '../../core/index.ts'
import { isWalkable, starterBaseLayout, type Rect } from '../../layout/index.ts'
import { MIN_WATER } from './species.ts'

export interface Spot3 {
  x: number
  /** Height above the city's zero. */
  y: number
  z: number
}

/** Open water: the space between the banks, and the height of its surface. */
export interface WaterRun {
  rect: Rect
  level: number
}

/** All in the city's own metres, round its middle. */
export interface CityHabitat {
  /** Half the city's width; the sky birds keep over it. */
  radius: number
  /** Lamps, braziers, forge mouths: moths circle them, embers leave them. */
  lamps: readonly Spot3[]
  /** Flowers, shrubs, planters: butterflies visit and settle on them. */
  flowers: readonly Spot3[]
  /** Canals and pools. There are no fish without them. */
  water: readonly WaterRun[]
  /** Open paving where birds come down. */
  courts: readonly { x: number; z: number; radius: number }[]
}

export interface Ground {
  heightAt(x: number, z: number): number
  /** True where nothing can stand. */
  blocked(x: number, z: number): boolean
}

export interface CitySite {
  habitat: CityHabitat
  ground: Ground
}

export interface SiteInput {
  faction: FactionId
  seed: number
  habitat?: Partial<CityHabitat>
  heightAt?: (x: number, z: number) => number
  blocked?: (x: number, z: number) => boolean
}

const wide = (w: WaterRun): boolean =>
  w.rect.maxX - w.rect.minX >= MIN_WATER && w.rect.maxZ - w.rect.minZ >= MIN_WATER

export function citySite({ faction, seed, habitat = {}, heightAt, blocked }: SiteInput): CitySite {
  const layout = starterBaseLayout(faction, seed)
  const ground: Ground = {
    heightAt: heightAt ?? (() => 0),
    // A host with ground of its own is not held to the starter base's walls.
    blocked: blocked ?? (habitat.courts ? () => false : (x, z) => !isWalkable(layout, x, z, 0.3)),
  }
  const rng = makeRng(seed * 7919 + 311)
  const scatter = (n: number, y: number, r: number): Spot3[] => {
    const out: Spot3[] = []
    for (let tries = 0; out.length < n && tries < n * 60; tries++) {
      const x = (rng() * 2 - 1) * 34
      const z = (rng() * 2 - 1) * 37
      if (!isWalkable(layout, x, z, r) || out.some((o) => Math.hypot(o.x - x, o.z - z) < 5)) continue
      out.push({ x, y: ground.heightAt(x, z) + y, z })
    }
    return out
  }
  return {
    ground,
    habitat: {
      radius: habitat.radius ?? 38,
      lamps: habitat.lamps?.length ? habitat.lamps : scatter(7, 2.4, 0.5),
      // With no flowers given they settle on the paving, as they do to drink; never on thin air.
      flowers: habitat.flowers?.length ? habitat.flowers : scatter(14, 0.02, 0.4),
      water: (habitat.water ?? []).filter(wide),
      courts: habitat.courts?.length ? habitat.courts : scatter(3, 0, 2.5).map(({ x, z }) => ({ x, z, radius: 3.2 })),
    },
  }
}
