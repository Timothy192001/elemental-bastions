// Pure forest layout for the Long Road (Tim, 11 Dec: "trees on the outside of the map ... lots of it, like a
// forest, so you know what kind of path to take, that it's linear ... in the distance lots of trees on both
// sides"). A thick wood fills the valley's outer edges on both sides of the road, climbs onto the cliff tops and
// runs on to the map's edge, so the way north reads as one clear corridor. No DOM, no Three: forest.ts draws it.

import { outsideValley, roadX } from './outposts.ts'

export const FOREST = {
  /** half width of the open corridor along the road (m from the road's middle line) where no tree stands */
  corridor: 78,
  /** the wood thickens over this many metres past the corridor */
  thicken: 26,
  /** a tree keeps this far from any base, zone or feature (the blocker's pad) */
  keepOff: 26,
  /** spacing of the jittered grid inside the valley, on the cliff tops near the rim, and far out */
  spacing: { valley: 7, rim: 9, far: 15 },
  /** how far past the valley wall's foot the near rim band runs before the far band starts */
  rimBand: 230,
  /** no trees on the valley wall's face (between its foot and this far out: the rock rises over 14 m) */
  wallFace: { from: -1.5, to: 17 },
  /** the citadel's part of the map (north of this z the valley floor is the castle's: trees only on the cliff tops) */
  citadelZ: -236,
  /** tree size (m): height range near, and the far band's trees a little taller */
  height: { min: 11, max: 19, farK: 1.25 },
  /** trunk colliders inside the valley (the player can walk into the wood but not through a trunk) */
  trunkR: 0.5,
  /** share of trees kept on a touch phone */
  phoneShare: 0.6,
} as const

export interface ForestTree {
  x: number
  z: number
  /** height (m) */
  h: number
  /** width as a share of the usual (0.75..1.3) */
  w: number
  /** turn (radians) */
  yaw: number
  /** colour pick 0..1 (dark cedar .. lighter hinoki) */
  tone: number
  /** in the valley (walkable: gets a trunk collider) */
  inValley: boolean
  /** in the far band (drawn cheaply sooner) */
  far: boolean
}

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

/**
 * The forest's trees over a square map `half` m from the middle. `blocked(x, z, pad)` is the fortress's plant
 * blocker (bases, trenches, palisades, plots); `share` thins it evenly (a phone).
 */
export function forestTrees(half: number, blocked: (x: number, z: number, pad: number) => boolean, share = 1, seed = 4242): ForestTree[] {
  const F = FOREST
  const r = rng(seed)
  const out: ForestTree[] = []
  const lay = (step: number, keep: (x: number, z: number) => { p: number; valley: boolean; far: boolean } | null) => {
    for (let gz = -half + step / 2; gz < half; gz += step) {
      for (let gx = -half + step / 2; gx < half; gx += step) {
        const x = gx + (r() - 0.5) * step * 0.9
        const z = gz + (r() - 0.5) * step * 0.9
        const roll = r()
        const k = keep(x, z)
        if (!k || roll > k.p * share) continue
        const hk = k.far ? F.height.farK : 1
        out.push({
          x,
          z,
          h: (F.height.min + r() * (F.height.max - F.height.min)) * hk,
          w: 0.75 + r() * 0.55,
          yaw: r() * Math.PI * 2,
          tone: r(),
          inValley: k.valley,
          far: k.far,
        })
      }
    }
  }
  // inside the valley: the outer edges either side of the road, never in the citadel's ground
  lay(F.spacing.valley, (x, z) => {
    if (z > F.citadelZ) return null
    const out_ = outsideValley(x, z)
    if (out_ > F.wallFace.from) return null
    const d = Math.abs(x - roadX(z)) - F.corridor
    if (d < 0) return null
    if (blocked(x, z, F.keepOff)) return null
    return { p: 0.35 + 0.6 * smooth(d / F.thicken), valley: true, far: false }
  })
  // on the cliff tops: thick near the rim, then the far band to the map's edge
  lay(F.spacing.rim, (x, z) => {
    const o = outsideValley(x, z)
    if (o < F.wallFace.to || o > F.wallFace.to + F.rimBand) return null
    return { p: 0.9, valley: false, far: false }
  })
  lay(F.spacing.far, (x, z) => {
    const o = outsideValley(x, z)
    if (o <= F.wallFace.to + F.rimBand) return null
    return { p: 0.95, valley: false, far: true }
  })
  return out
}

/** Trunk colliders for the trees a fighter can reach (those in the valley). */
export function forestColliders(trees: readonly ForestTree[]): { x: number; z: number; r: number }[] {
  return trees.filter((t) => t.inValley).map((t) => ({ x: t.x, z: t.z, r: FOREST.trunkR }))
}
