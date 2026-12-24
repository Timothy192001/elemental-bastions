// What a building is asked for, checked and filled in. Pure: no three.js.
import { FACTION_IDS, clamp, type FactionId } from '../../core/index.ts'
import { BUILDING_THEMES, type BuildingTheme } from './themes.ts'

export type PrefabId =
  | 'merchant-house'
  | 'craftsman-guildhall'
  | 'barracks-lodge'
  | 'watch-gate-annex'
  | 'tavern-hall'
  | 'courtyard-shrine'

export interface PrefabInfo {
  name: string
  floors: { min: number; max: number; usual: number }
}

export const PREFABS: Readonly<Record<PrefabId, PrefabInfo>> = {
  'merchant-house': { name: 'Merchant House', floors: { min: 2, max: 4, usual: 3 } },
  'craftsman-guildhall': { name: 'Craftsman Guildhall', floors: { min: 2, max: 3, usual: 2 } },
  'barracks-lodge': { name: 'Barracks Lodge', floors: { min: 2, max: 3, usual: 2 } },
  'watch-gate-annex': { name: 'Watch-Gate Annex', floors: { min: 3, max: 5, usual: 4 } },
  'tavern-hall': { name: 'Tea and Tavern Hall', floors: { min: 2, max: 4, usual: 3 } },
  'courtyard-shrine': { name: 'Courtyard Shrine', floors: { min: 1, max: 4, usual: 3 } },
}

export const PREFAB_IDS = Object.keys(PREFABS) as readonly PrefabId[]

/** Variants 0, 1 and 2: the usual plan, mirrored with another roof, and the usual plan with other trimmings. */
export const VARIANTS = 3

/**
 * 'full' for a building people walk up to, 'mid' for one down the street (no cut edges, studs or small parts),
 * 'far' for one across the city (plain walls and roofs in two draw calls).
 */
export type Detail = 'full' | 'mid' | 'far'

export const DETAILS: readonly Detail[] = ['full', 'mid', 'far']

export interface BuildingOptions {
  faction: FactionId
  seed?: number
  /** Storeys; held to what the prefab allows (`PREFABS`). */
  floors?: number
  /** Overall size, 1 = life size for a 1.8 m person. */
  scale?: number
  variant?: number
  /** Changes to the faction's own look. */
  theme?: Partial<BuildingTheme>
  detail?: Detail
}

export interface BuildingSpec {
  prefab: PrefabId
  faction: FactionId
  seed: number
  floors: number
  scale: number
  variant: number
  theme: BuildingTheme
  detail: Detail
}

const whole = (v: number | undefined, other: number): number => (v !== undefined && Number.isFinite(v) ? Math.round(v) : other)

export function resolveSpec(prefab: PrefabId, o: BuildingOptions): BuildingSpec {
  const info = PREFABS[prefab]
  if (!info) throw new Error(`No building prefab ${prefab}`)
  if (!FACTION_IDS.includes(o.faction)) throw new Error(`No faction ${o.faction}`)
  const scale = o.scale !== undefined && Number.isFinite(o.scale) ? clamp(o.scale, 0.25, 4) : 1
  return {
    prefab,
    faction: o.faction,
    seed: whole(o.seed, 1) >>> 0,
    floors: clamp(whole(o.floors, info.floors.usual), info.floors.min, info.floors.max),
    scale,
    variant: ((whole(o.variant, 0) % VARIANTS) + VARIANTS) % VARIANTS,
    theme: { ...BUILDING_THEMES[o.faction], ...o.theme },
    detail: o.detail ?? 'full',
  }
}

/** Two specs with one key are the same shape and share their geometry; size is left out, it is only a transform. */
export function specKey(s: BuildingSpec): string {
  const theme = Object.entries(s.theme).sort(([a], [b]) => (a < b ? -1 : 1))
  return [s.prefab, s.seed, s.floors, s.variant, s.detail, JSON.stringify(theme)].join('|')
}
