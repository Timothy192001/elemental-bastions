// The four architectural styles as plain data. Pure.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import type { CityThemePreset } from './types.ts'

const PRESETS: Readonly<Record<FactionId, CityThemePreset>> = {
  stone: {
    id: 'stone',
    name: 'Granite and Moss',
    summary: 'Heavy quarried granite in uneven courses, moss in every joint, ochre-glazed channel tiles.',
    palette: {
      stone: 0x8c8a80, stoneAlt: 0x6f6e66, mortar: 0x5a5548,
      basalt: 0x4a4b46, basaltAlt: 0x35372f,
      timber: 0x7a5432, timberDark: 0x3c2615,
      roof: 0x9a7238, roofAlt: 0x6e4c26,
      paver: 0x87816f, paverAlt: 0x67634f,
      metal: 0x55534e, patina: 0x6d4527,
      cloth: 0x465237, clothAccent: 0xc9983f,
      growth: 0x4c5235, glow: 0xc9a14a,
    },
    masonryLook: { courses: 5, blocks: 4, irregular: 0.85, joint: 0.012, bevel: 0.045, relief: 0.034, pitting: 0.75, veins: 0, growth: 0.6, streaks: 0.4, rough: 0.9 },
    basaltLook: { cells: 5, gloss: 0.15, ember: 0, growth: 0.5 },
    timberLook: { boards: 4, silver: 0.12, grain: 0.7, rough: 0.76 },
    roofLook: { shape: 'barrel', cols: 7, rows: 5, glaze: 0.55, growth: 0.5 },
    paverLook: { shape: 'cobble', cells: 9, growth: 0.65, rough: 0.86 },
    metalLook: { hammered: 0.9, patina: 0.5, rough: 0.55 },
    clothLook: { motif: 'steps', fade: 0.35 },
  },
  flame: {
    id: 'flame',
    name: 'Basalt and Ember-Brass',
    summary: 'Black volcanic stone with live seams, soot-dark cedar, ember brass, crimson glaze.',
    palette: {
      stone: 0x57504c, stoneAlt: 0x3f3835, mortar: 0x2a2422,
      basalt: 0x2b2829, basaltAlt: 0x191719,
      timber: 0x5d3220, timberDark: 0x26120c,
      roof: 0x7a2822, roofAlt: 0x481816,
      paver: 0x4b4542, paverAlt: 0x35302f,
      metal: 0xb9823e, patina: 0x4a2a18,
      cloth: 0x792624, clothAccent: 0xd9a04a,
      growth: 0x231d1b, glow: 0xff5a1c,
    },
    masonryLook: { courses: 7, blocks: 4, irregular: 0.45, joint: 0.009, bevel: 0.026, relief: 0.026, pitting: 1, veins: 0, growth: 0.45, streaks: 0.7, rough: 0.84 },
    basaltLook: { cells: 6, gloss: 0.8, ember: 0.7, growth: 0.15 },
    timberLook: { boards: 4, silver: 0, grain: 0.85, rough: 0.66 },
    roofLook: { shape: 'barrel', cols: 8, rows: 6, glaze: 0.8, growth: 0.3 },
    paverLook: { shape: 'hex', cells: 7, growth: 0.3, rough: 0.74 },
    metalLook: { hammered: 0.5, patina: 0.45, rough: 0.34 },
    clothLook: { motif: 'chevron', fade: 0.25 },
  },
  gale: {
    id: 'gale',
    name: 'Limestone and Sky-Teal',
    summary: 'Pale, wind-worn limestone in long slim courses, silvered cedar, sky-teal shingles.',
    palette: {
      stone: 0xcfc6b0, stoneAlt: 0xb3a98f, mortar: 0xa1977f,
      basalt: 0x6c7274, basaltAlt: 0x52585b,
      timber: 0x9a7f62, timberDark: 0x594736,
      roof: 0x4d7a7f, roofAlt: 0x385a62,
      paver: 0xbdb299, paverAlt: 0x9c927a,
      metal: 0x9a7c4c, patina: 0x5f9488,
      cloth: 0x467279, clothAccent: 0xece3cb,
      growth: 0x86805a, glow: 0xbfeaf0,
    },
    masonryLook: { courses: 8, blocks: 3, irregular: 0.5, joint: 0.009, bevel: 0.03, relief: 0.02, pitting: 0.5, veins: 0, growth: 0.25, streaks: 0.5, rough: 0.88 },
    basaltLook: { cells: 5, gloss: 0.2, ember: 0, growth: 0.3 },
    timberLook: { boards: 5, silver: 0.65, grain: 1, rough: 0.84 },
    roofLook: { shape: 'shingle', cols: 6, rows: 6, glaze: 0.45, growth: 0.3 },
    paverLook: { shape: 'sett', cells: 8, growth: 0.3, rough: 0.84 },
    metalLook: { hammered: 0.35, patina: 0.6, rough: 0.42 },
    clothLook: { motif: 'feather', fade: 0.5 },
  },
  tide: {
    id: 'tide',
    name: 'Sea-Marble and Indigo',
    summary: 'Broad veined sea-marble slabs, driftwood, verdigris bronze, deep-indigo scale tiles.',
    palette: {
      stone: 0xc3cbc8, stoneAlt: 0xa0afaf, mortar: 0x7f8c8b,
      basalt: 0x3a4a54, basaltAlt: 0x28353f,
      timber: 0x8d8272, timberDark: 0x4c443a,
      roof: 0x2b3657, roofAlt: 0x1b233b,
      paver: 0x8a999a, paverAlt: 0x65777b,
      metal: 0x86683f, patina: 0x4f8f80,
      cloth: 0x283156, clothAccent: 0xcfd9d6,
      growth: 0x4f6056, glow: 0x7fd4e6,
    },
    masonryLook: { courses: 4, blocks: 3, irregular: 0.25, joint: 0.007, bevel: 0.018, relief: 0.016, pitting: 0.12, veins: 0.8, growth: 0.35, streaks: 0.55, rough: 0.46 },
    basaltLook: { cells: 5, gloss: 0.5, ember: 0, growth: 0.4 },
    timberLook: { boards: 5, silver: 0.85, grain: 0.95, rough: 0.86 },
    roofLook: { shape: 'scale', cols: 7, rows: 8, glaze: 0.85, growth: 0.25 },
    paverLook: { shape: 'pebble', cells: 11, growth: 0.45, rough: 0.6 },
    metalLook: { hammered: 0.45, patina: 0.8, rough: 0.4 },
    clothLook: { motif: 'wave', fade: 0.3 },
  },
}

export function getCityThemePreset(faction: FactionId): CityThemePreset {
  return PRESETS[faction]
}

/** Every style, in the factions' own order. */
export function listCityThemes(): readonly CityThemePreset[] {
  return FACTION_IDS.map((f) => PRESETS[f])
}
