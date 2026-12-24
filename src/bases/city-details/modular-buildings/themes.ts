// How each faction's buildings look: plain data, so a city can be re-skinned without touching a builder.
import type { FactionId } from '../../core/index.ts'

export type WindowShape = 'rect' | 'arch' | 'octagon' | 'round'
export type Lattice = 'grid' | 'diamond' | 'spokes' | 'ladder'
export type RoofTile = 'barrel' | 'scale'
export type Masonry = 'ashlar' | 'rubble'
export type Emblem = 'peak' | 'tongue' | 'vane' | 'crest'

/** Colours are 0xrrggbb; they tint light, neutral surface textures. */
export interface BuildingTheme {
  stone: number
  stoneDark: number
  plaster: number
  /** Posts, beams, rafters. */
  timber: number
  /** Doors, shutters, railings, window frames. */
  joinery: number
  roof: number
  ridge: number
  cloth: number
  clothAlt: number
  metal: number
  masonry: Masonry
  roofTile: RoofTile
  window: WindowShape
  lattice: Lattice
  emblem: Emblem
  /** Roof rise for every metre in from the eave. */
  pitch: number
  /** How hollow the slope is: 0 straight. */
  sag: number
  /** How far the eaves' corners turn up, in metres. */
  lift: number
  /** How far the eaves stand out past the wall, in metres. */
  eaves: number
}

export const BUILDING_THEMES: Readonly<Record<FactionId, Readonly<BuildingTheme>>> = {
  // Broad and heavy: rubble walls, low roofs of green glazed tile.
  stone: {
    stone: 0xa5a196, stoneDark: 0x817f76, plaster: 0xd8cbab, timber: 0x7d654d, joinery: 0x66745c,
    roof: 0x7b8f7c, ridge: 0x677968, cloth: 0x708b5b, clothAlt: 0xe6d9b4, metal: 0xa08a50,
    masonry: 'rubble', roofTile: 'barrel', window: 'octagon', lattice: 'grid', emblem: 'peak',
    pitch: 0.62, sag: 0.18, lift: 0.14, eaves: 0.95,
  },
  // Lacquer red on dark basalt, steep charcoal roofs with sharp corners.
  flame: {
    stone: 0x8a7f79, stoneDark: 0x665c59, plaster: 0xe5d5b9, timber: 0x91493a, joinery: 0x5f453c,
    roof: 0x706363, ridge: 0x97503f, cloth: 0xb04a38, clothAlt: 0xe3c791, metal: 0xcda660,
    masonry: 'ashlar', roofTile: 'barrel', window: 'arch', lattice: 'diamond', emblem: 'tongue',
    pitch: 0.8, sag: 0.38, lift: 0.5, eaves: 1.05,
  },
  // Pale stone and honey timber under tall slate roofs.
  gale: {
    stone: 0xd2ccbf, stoneDark: 0xb0aa9d, plaster: 0xefe7d8, timber: 0xb89772, joinery: 0xb0804f,
    roof: 0x98abb9, ridge: 0x7d909d, cloth: 0xd9a256, clothAlt: 0xf6ecd8, metal: 0xdcc98c,
    masonry: 'ashlar', roofTile: 'scale', window: 'round', lattice: 'spokes', emblem: 'vane',
    pitch: 1, sag: 0.22, lift: 0.26, eaves: 0.85,
  },
  // Sea-washed stone, blue-stained timber, long swept roofs of scale tile.
  tide: {
    stone: 0xc2cdd1, stoneDark: 0x99a7ae, plaster: 0xe6eeee, timber: 0x748794, joinery: 0x557689,
    roof: 0x587f95, ridge: 0x98b3bd, cloth: 0x5690b0, clothAlt: 0xe9f4f5, metal: 0xc2d0d6,
    masonry: 'ashlar', roofTile: 'scale', window: 'arch', lattice: 'ladder', emblem: 'crest',
    pitch: 0.74, sag: 0.45, lift: 0.36, eaves: 1,
  },
}
