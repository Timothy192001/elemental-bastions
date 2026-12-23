// The arena format: a Map Forge bundle manifest (forge/runtime/types.ts, version 1) that may also describe itself in
// words instead of baked files. Two things are allowed on top of the bundle format, both optional:
//
//  - `heightmap.encoding: 'procedural'`: the ground as a list of features (recipe.ts) in place of base64 heights.
//  - `procedural`: ground layers, water, placed and scattered assets, clouds and embers. A manifest without
//    `assets.scene` needs it; a baked bundle may add it for water or clouds of its own.
//
// Pure data, no three.js. A manifest straight out of Map Forge is valid here as it is.
import { parseScatterPack } from './forge/assets/scatter/validate.ts'
import type { ScatterLayer } from './forge/assets/scatter/types.ts'
import { isAssetId, type AssetId } from './forge/assets/catalog.ts'
import { manifestProblems } from './forge/runtime/validate-manifest.ts'
import type { HeightmapData, HexColor, MapManifest, RectBounds } from './forge/runtime/types.ts'

export type Vec2 = [x: number, z: number]
export type Band = [min: number, max: number]

// ---- the ground --------------------------------------------------------------------------------------------------

/** Ground features, applied in order: each takes the height so far and changes it. */
export type HeightFeature =
  /** Rolling noise; `ridged` gives sharp crests. Fades in from `from` to `to` metres out (default: everywhere). */
  | { type: 'noise'; amp: number; wave: number; octaves?: number; ridged?: boolean; from?: number; to?: number }
  /** The land climbs (or falls, with a negative `height`) from `from` to `to` metres out; optionally only in a
   *  compass sector (`azimuth` and half `width` in degrees, 0 = +Z, 90 = +X, softened over `fade` degrees).
   *  `rough` makes its edge wander (m). */
  | { type: 'rise'; from: number; to: number; height: number; power?: number; square?: boolean; azimuth?: number; width?: number; fade?: number; rough?: number }
  /** Level ground: a disc (`radius`) or a turned rectangle (`halfX`, `halfZ`, `yaw` in degrees). */
  | { type: 'flat'; x: number; z: number; radius?: number; halfX?: number; halfZ?: number; yaw?: number; blend: number; height: number }
  /** A ring-shaped trough: a moat or a basin round the middle, with `gaps` (compass degrees) left as crossings
   *  `gapHalf` metres to each side. */
  | { type: 'moat'; x: number; z: number; inner: number; outer: number; side: number; depth: number; gaps?: number[]; gapHalf?: number }
  /** A channel along a line. `jag` breaks the line up (m); `ember` 0..1 makes it a glowing fissure. */
  | { type: 'channel'; points: Vec2[]; half: number; side: number; depth: number; jag?: number; ember?: number }
  /** Stepped ground between two distances out. `sharp` 0..1. */
  | { type: 'terrace'; step: number; sharp: number; from?: number; to?: number }

export interface ProceduralHeightmap extends RectBounds {
  columns: number
  rows: number
  encoding: 'procedural'
  seed: number
  features: HeightFeature[]
}

// ---- what lies on it ---------------------------------------------------------------------------------------------

/** Scanned ground and stone (public/textures/arena; Poly Haven, CC0), Map Forge's own names. */
export const SCANS = {
  granite: { tile: 15, normal: 1.35 },
  limestone: { tile: 9, normal: 1.1 },
  basalt: { tile: 5, normal: 1.3 },
  'mossy-rock': { tile: 5.5, normal: 1.2 },
  meadow: { tile: 3.4, normal: 1.1 },
  moss: { tile: 3.4, normal: 1.1 },
  gravel: { tile: 3.6, normal: 1.2 },
  soil: { tile: 3.8, normal: 1.1 },
  flagstone: { tile: 4.2, normal: 1.3 },
  sand: { tile: 11, normal: 0.9 },
  mud: { tile: 2.8, normal: 1 },
  snow: { tile: 6.5, normal: 0.8 },
} as const
export type ScanId = keyof typeof SCANS

/** One ground layer. The first covers everything; each later one covers what is under it where all its rules agree. */
export interface GroundLayer {
  material: ScanId
  /** Average colour to aim for; omit for the scan's own. */
  color?: HexColor
  /** 0 = plain tint, 1 = all of the scan's own variation (default 1). */
  variation?: number
  /** Metres one repeat covers, if not the scan's own. */
  tile?: number
  /** How shiny against the scan (default 1; under 1 is wetter or glassier). */
  roughness?: number
  /** Degrees; soft over a fifth of the band. */
  slope?: Band
  /** World heights (m). */
  elevation?: Band
  /** Metres from the middle. */
  distance?: Band
  /** Broken into patches this size (m), covering this share. */
  patches?: { size: number; cover: number }
  /** 0..1 at most (default 1). */
  strength?: number
}

export type PavingShape =
  | { shape: 'ring'; x: number; z: number; inner: number; outer: number }
  | { shape: 'rect'; x: number; z: number; halfX: number; halfZ: number; yaw?: number }

/** Dressed paving with a crisp edge, drawn with the last ground layer. */
export interface Paving {
  shapes: PavingShape[]
  /** How ragged the edge is (m) and the share of slabs gone (0..1). */
  fray?: number
  gone?: number
}

export interface Placement {
  asset: AssetId
  /** Exactly one of these three. */
  at?: Vec2
  ring?: { x: number; z: number; radius: number; count: number; /** degrees */ start?: number; gaps?: number[]; gapHalf?: number }
  row?: { from: Vec2; to: Vec2; spacing: number }
  /** Degrees. For a ring: turned from facing the middle. For a row: turned from lying along it. */
  yaw?: number
  scale?: number | Band
  /** Random turn (degrees), shift (m) and missing share (0..1). */
  jitter?: { yaw?: number; shift?: number; gone?: number }
  /** Metres into the ground. */
  sink?: number
  variant?: number
  tint?: [HexColor, HexColor]
  /** False: walked through. */
  solid?: boolean
}

export interface WaterDef {
  /** World height of the surface. */
  level: number
  shallow: HexColor
  deep: HexColor
  /** How fast it hides the bed (per metre). */
  clarity: number
  /** Wave size (0 = glass). */
  waves: number
  /** Sea out to the horizon. */
  sea?: boolean
  /** The arena's own still water shows the columns round it: a mirrored picture taken once when the arena is built. */
  mirror?: { x: number; z: number; half: number; height: number }
}

export interface CloudDef {
  color: HexColor
  /** Wisps drifting past: how many (on a desktop), between which distances and heights, and how big. */
  wisps?: { count: number; distance: Band; height: Band; size: Band; opacity: number; speed: number }
  /** A sea of cloud below the arena. */
  sea?: { level: number; from: number }
}

export interface ProceduralArena {
  ground: GroundLayer[]
  paving?: Paving
  /** 0..1: damp ground in the low places, and how much of it is standing water film. */
  wetness?: number
  /** What the stone of each asset family is made of. */
  stone?: Partial<Record<StoneFamily, { material: ScanId; color?: HexColor; roughness?: number; normal?: number }>>
  placements?: Placement[]
  scatter?: ScatterLayer[]
  /** Metres round the middle where nothing solid is scattered (default 30). Placements are not held to it. */
  clear?: number
  water?: WaterDef
  clouds?: CloudDef
  /** Sparks off the glowing fissures, and the colour of the glow. */
  embers?: { count: number; color: HexColor; hot: HexColor }
  /** Mountains past the edge. */
  ridges?: boolean
}
export type StoneFamily = 'basalt' | 'obsidian' | 'cliff' | 'rock' | 'masonry'

export interface ArenaManifest extends Omit<MapManifest, 'heightmap' | 'assets'> {
  heightmap: HeightmapData | ProceduralHeightmap
  assets?: MapManifest['assets']
  procedural?: ProceduralArena
}

/** The light part of a manifest: all the match setup needs. */
export type ArenaCard = Pick<ArenaManifest, 'id' | 'name' | 'description' | 'bounds' | 'biome' | 'environment'>

export const isProcedural = (h: ArenaManifest['heightmap']): h is ProceduralHeightmap => h?.encoding === 'procedural'

// ---- checking ----------------------------------------------------------------------------------------------------

/** two cells of level ground, to run Map Forge's own checks on a manifest that has no baked heights */
const LEVEL: HeightmapData = { minX: -1, maxX: 1, minZ: -1, maxZ: 1, columns: 2, rows: 2, minHeight: 0, maxHeight: 0, encoding: 'uint16-base64', data: 'AAAAAAAAAAA=' }
const FEATURES: Record<HeightFeature['type'], string[]> = {
  noise: ['amp', 'wave'],
  rise: ['from', 'to', 'height'],
  flat: ['x', 'z', 'blend', 'height'],
  moat: ['x', 'z', 'inner', 'outer', 'side', 'depth'],
  channel: ['half', 'side', 'depth'],
  terrace: ['step', 'sharp'],
}
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const hex = (v: unknown): boolean => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const pair = (v: unknown): boolean => Array.isArray(v) && v.length === 2 && v.every(num)

/** Everything wrong with an arena's manifest, in plain lines. Empty when it can be played. */
export function arenaProblems(value: unknown): string[] {
  if (!value || typeof value !== 'object') return ['the manifest is not a JSON object']
  const m = value as ArenaManifest
  const h = m.heightmap
  const recipe = h && isProcedural(h)
  const out = manifestProblems({ ...m, heightmap: recipe ? LEVEL : h, assets: m.assets ?? { scene: 'none', sceneBytes: 0 } })
  const say = (ok: unknown, line: string): void => {
    if (!ok) out.push(line)
  }
  if (!m.assets) say(m.procedural, 'there is neither a scene (assets.scene) nor a procedural description')
  if (recipe) {
    say(num(h.seed), 'heightmap.seed must be a number')
    say(h.minX < h.maxX && h.minZ < h.maxZ, 'heightmap is empty')
    for (const key of ['columns', 'rows'] as const) say(Number.isInteger(h[key]) && h[key] >= 2 && h[key] <= 1025, `heightmap.${key} must be a whole number from 2 to 1025`)
    say(Array.isArray(h.features), 'heightmap.features must be a list')
    ;(Array.isArray(h.features) ? h.features : []).forEach((f, i) => {
      const at = `heightmap.features[${i}]`
      const keys = FEATURES[f?.type]
      if (!keys) return say(false, `${at}.type is unknown`)
      for (const k of keys) say(num((f as unknown as Record<string, unknown>)[k]), `${at}.${k} must be a number`)
      if (f.type === 'channel') say(Array.isArray(f.points) && f.points.length > 1 && f.points.every(pair), `${at}.points must be two or more [x, z]`)
      if (f.type === 'flat') say(num(f.radius) || (num(f.halfX) && num(f.halfZ)), `${at} needs a radius, or halfX and halfZ`)
      if (f.type === 'noise') say(f.wave > 0, `${at}.wave must be above 0`)
    })
  }
  const p = m.procedural
  if (!p) return out
  say(Array.isArray(p.ground) && p.ground.length >= 1 && p.ground.length <= 4, 'procedural.ground must be one to four layers')
  ;(Array.isArray(p.ground) ? p.ground : []).forEach((g, i) => {
    say(g?.material in SCANS, `procedural.ground[${i}].material must be one of ${Object.keys(SCANS).join(', ')}`)
    if (g?.color !== undefined) say(hex(g.color), `procedural.ground[${i}].color must be a #rrggbb colour`)
    for (const k of ['slope', 'elevation', 'distance'] as const) if (g?.[k] !== undefined) say(pair(g[k]), `procedural.ground[${i}].${k} must be [min, max]`)
  })
  for (const [k, s] of Object.entries(p.stone ?? {})) say(s && s.material in SCANS, `procedural.stone.${k}.material is unknown`)
  ;(p.placements ?? []).forEach((pl, i) => {
    say(isAssetId(pl?.asset), `procedural.placements[${i}].asset is unknown`)
    say([pl?.at, pl?.ring, pl?.row].filter(Boolean).length === 1, `procedural.placements[${i}] needs one of at, ring or row`)
    if (pl?.row) say(pl.row.spacing > 0.05, `procedural.placements[${i}].row.spacing must be above 0`)
  })
  if (p.scatter) {
    try {
      parseScatterPack({ id: 'arena', label: 'arena', biomes: ['*'], elevationUnit: 'meters', layers: p.scatter })
    } catch (e) {
      out.push(e instanceof Error ? e.message : String(e))
    }
  }
  if (p.water) say(num(p.water.level) && hex(p.water.shallow) && hex(p.water.deep) && num(p.water.clarity) && num(p.water.waves), 'procedural.water needs level, shallow, deep, clarity and waves')
  if (p.clouds) say(hex(p.clouds.color), 'procedural.clouds.color must be a #rrggbb colour')
  if (p.embers) say(num(p.embers.count) && hex(p.embers.color) && hex(p.embers.hot), 'procedural.embers needs count, color and hot')
  return out
}

export function assertArena(value: unknown): asserts value is ArenaManifest {
  const bad = arenaProblems(value)
  if (bad.length) throw new Error(`Map Forge arena "${(value as ArenaManifest | null)?.id ?? '?'}" cannot be loaded:\n  - ${bad.slice(0, 10).join('\n  - ')}`)
}
