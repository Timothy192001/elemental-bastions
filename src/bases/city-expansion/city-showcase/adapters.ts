// The two shapes our city kits come in, made into a `ShowcaseCity`. Only the shapes are named here, so this folder
// needs none of the kits to be there.
import type * as THREE from 'three'
import { siteFromObject } from './measure.ts'
import { siteFromBlueprint, siteForTier, type BlueprintLike, type CitySite } from './site.ts'
import { toTier, type ShowcaseCity, type ShowcaseTier } from './types.ts'

/** What `buildProgressiveCityShell` gives back. */
export interface ShellLike {
  readonly root: THREE.Object3D
  readonly tier: number
  upgradeTo(tier: ShowcaseTier, options?: { seconds?: number }): unknown
  update(dt: number, camera?: THREE.Camera): void
  dispose(): void
}

/** A growing city. `plan`: `getCityTierBlueprint` for its faction and seed, so flights know a tier before it is built. */
export function cityFromShell(shell: ShellLike, plan?: (tier: ShowcaseTier) => BlueprintLike): ShowcaseCity {
  const sites = new Map<ShowcaseTier, CitySite>()
  return {
    root: shell.root,
    siteOf(tier) {
      let s = sites.get(tier)
      if (!s) sites.set(tier, (s = plan ? siteFromBlueprint(plan(tier)) : siteForTier(tier)))
      return s
    },
    growTo(tier, seconds) {
      if (shell.tier !== tier) shell.upgradeTo(tier, { seconds })
      return true
    },
    update: (dt, camera) => shell.update(dt, camera),
    dispose: () => shell.dispose(),
  }
}

/** What the four faction kits give back (`buildTideCitySkin` and its like). */
export interface SkinLike {
  readonly group: THREE.Object3D
  update?(dt: number, camera?: THREE.Camera): void
  dispose(): void
}

/** A city built for one tier: measured once as it stands. Another tier is another city. */
export function cityFromSkin(skin: SkinLike, tier: number): ShowcaseCity {
  const built = toTier(tier)
  const site = siteFromObject(skin.group)
  return {
    root: skin.group,
    // A tier not built yet is guessed to be as much bigger as the growth tiers are.
    siteOf(t) {
      if (t === built) return site
      const guess = siteForTier(t)
      const k = guess.half / siteForTier(built).half
      return { ...guess, x: site.x, z: site.z, half: site.half * k, front: site.z + (site.front - site.z) * k, top: Math.max(site.top, guess.top) }
    },
    update: (dt, camera) => skin.update?.(dt, camera),
    dispose: () => skin.dispose(),
  }
}
