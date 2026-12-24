// City fortifications, tiers 1 to 5: walls, towers and the Front War Gate. See README.md.
export * from './specs.ts'
export * from './plan.ts'
export * from './gate-motion.ts'
export { FORT_PALETTES, type FortPalette } from './textures.ts'
export { animateGatePortcullis, buildFortificationRing, dispose, fortificationMemory } from './ring.ts'
export type { FortificationOptions, FortificationRing } from './ring.ts'
