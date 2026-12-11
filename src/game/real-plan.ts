// Pure plan for the real (scanned, CC0) material sets (realism upgrade, Stage 2): which texture files each quality
// tier loads, how the element marks the surface, and the dirt gradient at the foot of walls and cliffs.
// No DOM, no Three: real-materials.ts builds the materials from it. Tests in real-plan.test.ts.

export type RealTier = 'low' | 'medium' | 'high'
export type RealMap = 'col' | 'nor' | 'rough'

/** `mean` is the colour texture's average in linear light (measured from the 256 px file): the shader divides by it, so a
 *  set only adds detail and the material's tint or vertex colours set the colour (the scan's own colour = tint `mean`).
 *  Every processed set (public/textures/real/<name>/, made by tools/assets/process.mjs) with its world tiling in
 *  metres (the scan's real size from Poly Haven; far things pass a bigger `tile` so they do not shimmer). */
export const REAL_SETS = {
  cliff_side: { tile: 1.83, mean: [0.213, 0.09, 0.03], note: 'mountains and cliffs' },
  rock_boulder_cracked: { tile: 1.39, mean: [0.516, 0.314, 0.169], note: 'mountain rock, boulders' },
  castle_wall_slates: { tile: 2.5, mean: [0.278, 0.231, 0.149], note: 'stone wall courses' },
  grey_roof_tiles: { tile: 3, mean: [0.124, 0.112, 0.074], note: 'roof tiles (tinted per city)' },
  plastered_wall_03: { tile: 4, mean: [0.253, 0.209, 0.169], note: 'white and plaster walls' },
} as const satisfies Record<string, { tile: number; mean: readonly [number, number, number]; note: string }>
export type RealSet = keyof typeof REAL_SETS

/** Tim's tier rule: High colour + normal + roughness at 1024, Medium colour + normal at 512, Low colour at 256. */
export const REAL_TIER: Record<RealTier, { maps: RealMap[]; px: number }> = {
  high: { maps: ['col', 'nor', 'rough'], px: 1024 },
  medium: { maps: ['col', 'nor'], px: 512 },
  low: { maps: ['col'], px: 256 },
}

/** Sizes made per map by process.mjs (TEX_SIZES there). */
export const MADE: Record<RealMap, number[]> = { col: [1024, 512, 256], nor: [1024, 512], rough: [1024] }

/** The files a set loads on a tier: the tier's size, or the nearest smaller one that was made. */
export function texturePlan(set: string, tier: RealTier): Partial<Record<RealMap, string>> {
  const t = REAL_TIER[tier]
  const out: Partial<Record<RealMap, string>> = {}
  for (const m of t.maps) {
    const px = MADE[m].filter((s) => s <= t.px).sort((a, b) => b - a)[0] ?? Math.min(...MADE[m])
    out[m] = `./textures/real/${set}/${set}_${m}_${px}.webp`
  }
  return out
}

/** How an element marks stone and timber (LOOK.md: soot near Fire, moss near Earth, salt and algae near Water,
 *  pale and clean for Air). colour = what the marks are, amount = how much, where = 'low' (from the foot up),
 *  'up' (on surfaces facing the sky), 'all'. */
export const ELEMENT_WEAR = {
  earth: { color: [0.24, 0.31, 0.15], amount: 0.45, where: 'up' },
  fire: { color: [0.06, 0.05, 0.05], amount: 0.4, where: 'all' },
  water: { color: [0.62, 0.66, 0.6], amount: 0.35, where: 'low' },
  air: { color: [0.92, 0.9, 0.86], amount: 0.2, where: 'up' },
  none: { color: [0.5, 0.5, 0.5], amount: 0, where: 'all' },
} as const satisfies Record<string, { color: readonly [number, number, number]; amount: number; where: 'low' | 'up' | 'all' }>
export type WearKind = keyof typeof ELEMENT_WEAR

/** Dirt band at the foot of walls and cliffs: darkest at the ground, gone by `band` metres up; the top bleaches. */
export const DIRT = { band: 2.4, dark: 0.55, bleachFrom: 0.75, bleach: 0.12, detailFrom: 15, detailTo: 30, detailScale: 8 }

/** Darkening at height h above the foot (1 = untouched, DIRT.dark at the ground). Same maths as the shader. */
export function dirtAt(h: number): number {
  const t = Math.max(0, Math.min(1, h / DIRT.band))
  const s = t * t * (3 - 2 * t)
  return DIRT.dark + (1 - DIRT.dark) * s
}

/** How much of the fine detail normal shows at distance d (1 near, 0 past DIRT.detailTo). */
export function detailAt(d: number): number {
  const t = Math.max(0, Math.min(1, (d - DIRT.detailFrom) / (DIRT.detailTo - DIRT.detailFrom)))
  return 1 - t * t * (3 - 2 * t)
}

/** Triplanar blend weights from a world normal: sharpened so faces do not smear into each other. */
export function triWeights(nx: number, ny: number, nz: number, sharp = 4): [number, number, number] {
  const a = Math.abs(nx) ** sharp
  const b = Math.abs(ny) ** sharp
  const c = Math.abs(nz) ** sharp
  const s = a + b + c || 1
  return [a / s, b / s, c / s]
}

/** A seeded variant 0..n-1 for a block at (x, z) (breaks up repeated wall blocks; same hash as cities use). */
export function variantAt(x: number, z: number, n: number): number {
  const s = Math.sin(Math.floor(x) * 127.1 + Math.floor(z) * 311.7) * 43758.5453
  return Math.floor((s - Math.floor(s)) * n) % n
}
