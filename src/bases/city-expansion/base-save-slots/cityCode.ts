// A city as text to copy and paste, and reading one back. Pure. Pasted text comes from strangers: every field is
// checked and copied over by name (anything unknown is left behind), and sizes and counts are held to what a phone can
// build, before the composer's own `validateBlueprint` says whether the parts fit together.
import { FACTION_IDS } from '../../core/index.ts'
import {
  DENSITY_TIERS, DISTRICT_KINDS, PLOT_RULES, PROP_KINDS, resolveBlueprint, validateBlueprint,
  type CityBlueprint, type DistrictBlueprint, type DistrictTweak, type FactionSlot, type PlotBlueprint,
  type PlotKind, type PropMix, type RoadBlueprint, type ThemeConfig, type ThemeTweak,
} from '../../city-details/district-composer/index.ts'

export const CITY_FORMAT = 'elemental-bastions-city'
export const CITY_FORMAT_VERSION = 1

/** The most a stored or pasted city may hold. The cities that come with the game stay under a third of each. */
export const CITY_LIMITS_IN = {
  /** Characters of pasted text. */
  text: 200_000,
  /** Characters of `extras`, all modules together. */
  extras: 60_000,
  districts: 24,
  plots: 200,
  roads: 24,
  points: 32,
  /** Props and street lanterns together. */
  props: 500,
  /** Half the ground, metres. */
  ground: 150,
  height: 60,
} as const

/** What other modules keep with a base (moved buildings, banners), under the module's own name. Kept and copied
 *  unread: whoever takes something out must check it, for it may have come from a pasted city. */
export type CityExtras = Record<string, unknown>

export interface ParsedCity {
  city: CityBlueprint
  extras: CityExtras
}

/** Something wrong with the text, in words for the player. */
class Fault extends Error {}

type Raw = Record<string, unknown>

function record(v: unknown, what: string): Raw {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Fault(`${what} is missing or damaged`)
  return v as Raw
}

function num(v: unknown, what: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Fault(`${what} is not a number`)
  if (v < min || v > max) throw new Fault(`${what} must be from ${min} to ${max}`)
  return v
}

function oneOf<T extends string>(v: unknown, all: readonly T[], what: string): T {
  if (typeof v !== 'string' || !(all as readonly string[]).includes(v)) throw new Fault(`${what} is not one the game knows`)
  return v as T
}

function word(v: unknown, what: string): string {
  if (typeof v !== 'string' || v === '' || v.length > 60) throw new Fault(`${what} has no usable id`)
  return v
}

function list<T>(v: unknown, what: string, most: number, read: (item: unknown, what: string) => T): T[] {
  if (!Array.isArray(v)) throw new Fault(`${what} is missing or damaged`)
  if (v.length > most) throw new Fault(`${what} has more than ${most} entries`)
  return v.map((item, i) => read(item, `${what} ${i + 1}`))
}

/** Reads only the fields that are there; `readers` names every field there may be. */
function some<T>(v: unknown, what: string, readers: { [K in keyof T]-?: (value: unknown, what: string) => T[K] }): Partial<T> {
  const raw = record(v, what)
  const out: Partial<T> = {}
  for (const key of Object.keys(readers) as (keyof T & string)[]) {
    if (Object.hasOwn(raw, key) && raw[key] !== undefined) out[key] = readers[key](raw[key], `${what}: ${key}`)
  }
  return out
}

/** As `some`, but every field must be there. */
function every<T>(v: unknown, what: string, readers: { [K in keyof T]-?: (value: unknown, what: string) => T[K] }): T {
  const out = some<T>(v, what, readers)
  for (const key of Object.keys(readers)) if (!Object.hasOwn(out, key)) throw new Fault(`${what}: ${key} is missing`)
  return out as T
}

/** A map from ids to something, null included if `read` lets it. */
function byId<T>(v: unknown, what: string, most: number, read: (item: unknown, what: string) => T): Record<string, T> {
  const entries = Object.entries(record(v, what))
  if (entries.length > most) throw new Fault(`${what} has more than ${most} entries`)
  return Object.fromEntries(entries.map(([id, item]) => [word(id, what), read(item, `${what} ${id}`)]))
}

const within = (min: number, max: number) => (v: unknown, what: string): number => num(v, what, min, max)
const place = within(-500, 500)
const size = within(0.1, 300)
const turn = within(-100, 100)
const color = (v: unknown, what: string): number => Math.floor(num(v, what, 0, 0xffffff))
const flag = (v: unknown, what: string): boolean => {
  if (typeof v !== 'boolean') throw new Fault(`${what} must be true or false`)
  return v
}

const PLOT = {
  kind: (v: unknown, w: string) => oneOf(v, Object.keys(PLOT_RULES) as PlotKind[], w),
  x: place,
  z: place,
  yaw: turn,
  width: size,
  depth: size,
  height: within(0.01, CITY_LIMITS_IN.height),
}
const readPlot = (v: unknown, what: string): PlotBlueprint => every<PlotBlueprint>(v, what, { id: word, ...PLOT })

const readMix = (v: unknown, what: string): PropMix =>
  every<PropMix>(v, what, {
    kind: (k, w) => oneOf(k, PROP_KINDS, w),
    count: within(0, CITY_LIMITS_IN.props),
    place: (p, w) => oneOf(p, ['edge', 'wall', 'scatter'], w),
  })

const DISTRICT = {
  kind: (v: unknown, w: string) => oneOf(v, DISTRICT_KINDS, w),
  x: place,
  z: place,
  yaw: turn,
  width: size,
  depth: size,
  props: (v: unknown, w: string) => list(v, w, 24, readMix),
}
const readPlots = (v: unknown, what: string): PlotBlueprint[] => list(v, what, CITY_LIMITS_IN.plots, readPlot)
const readDistrict = (v: unknown, what: string): DistrictBlueprint =>
  every<DistrictBlueprint>(v, what, { id: word, ...DISTRICT, plots: readPlots })

const readRoad = (v: unknown, what: string): RoadBlueprint =>
  every<RoadBlueprint>(v, what, {
    id: word,
    kind: (k, w) => oneOf(k, ['grid', 'spline'], w),
    points: (p, w) => list(p, w, CITY_LIMITS_IN.points, (q, at) => every<{ x: number; z: number }>(q, at, { x: place, z: place })),
    width: size,
    lanternEvery: within(0, 500),
  })

const readTheme = (v: unknown, what: string): ThemeTweak =>
  some<ThemeTweak>(v, what, {
    palette: (p, w) =>
      some<NonNullable<ThemeTweak['palette']>>(p, w, {
        ground: color, wall: color, trim: color, roof: color, timber: color, metal: color,
        cloth: color, paving: color, road: color, glow: color, leaf: color,
      }),
    wallPattern: (p, w) => oneOf<ThemeConfig['wallPattern']>(p, ['ashlar', 'basalt', 'render', 'panel'], w),
    roofPitch: within(0, 3),
    eaveLift: within(0, 3),
    timbered: flag,
    signature: (s, w) => oneOf<ThemeConfig['signature']>(s, ['cairn', 'firebowl', 'windmast', 'basin'], w),
  })

const readTweak = (v: unknown, what: string): DistrictTweak | null =>
  v === null ? null : some<DistrictTweak>(v, what, {
    ...DISTRICT,
    plots: (p, w) =>
      byId(p, w, CITY_LIMITS_IN.plots, (t, at) => (t === null ? null : some<Omit<PlotBlueprint, 'id'>>(t, at, PLOT))),
    addPlots: readPlots,
  })

const readSlot = (v: unknown, what: string): FactionSlot =>
  some<FactionSlot>(v, what, {
    theme: readTheme,
    propSwap: (p, w) => {
      const kind = (k: unknown, at: string) => oneOf(k, PROP_KINDS, at)
      return some<NonNullable<FactionSlot['propSwap']>>(p, w, {
        lantern: kind, brazier: kind, crate: kind, barrel: kind, planter: kind, banner: kind, bench: kind, weaponRack: kind,
      })
    },
    districts: (d, w) => byId(d, w, CITY_LIMITS_IN.districts, readTweak),
  })

function readBlueprint(v: unknown): CityBlueprint {
  const raw = record(v, 'The city')
  if (raw.schema !== 1) throw new Fault('This is not a city this version of the game can read')
  return every<CityBlueprint>(raw, 'The city', {
    schema: () => 1,
    id: word,
    name: (n, w) => {
      if (typeof n !== 'string') throw new Fault(`${w} is not text`)
      return n.slice(0, 200)
    },
    faction: (f, w) => oneOf(f, FACTION_IDS, w),
    seed: within(-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
    density: (d, w) => oneOf(d, DENSITY_TIERS, w),
    origin: (o, w) => {
      const far = within(-10_000, 10_000)
      return every<CityBlueprint['origin']>(o, w, { x: far, y: far, z: far, yaw: turn })
    },
    ground: (g, w) => {
      const half = within(1, CITY_LIMITS_IN.ground)
      return every<CityBlueprint['ground']>(g, w, { halfWidth: half, halfDepth: half })
    },
    districts: (d, w) => list(d, w, CITY_LIMITS_IN.districts, readDistrict),
    roads: (r, w) => list(r, w, CITY_LIMITS_IN.roads, readRoad),
    factionOverrides: (o, w) =>
      some<CityBlueprint['factionOverrides']>(o, w, { stone: readSlot, flame: readSlot, gale: readSlot, tide: readSlot }),
  })
}

/** Objects nested this deep are nobody's layout, and would only trouble whoever walks through them. */
const DEEPEST = 12

function shallow(v: unknown, left: number): boolean {
  if (typeof v !== 'object' || v === null) return true
  return left > 0 && Object.values(v).every((x) => shallow(x, left - 1))
}

function readExtras(v: unknown): CityExtras {
  if (v === undefined) return {}
  const raw = record(v, 'What was added to the city')
  if (!shallow(raw, DEEPEST) || JSON.stringify(raw).length > CITY_LIMITS_IN.extras) throw new Fault('Too much was added to this city')
  // its own copy, JSON only
  return JSON.parse(JSON.stringify(raw)) as CityExtras
}

/** Reads a stored or pasted city, `{ city, extras }`. Throws a sentence for the player. */
export function readCity(city: unknown, extras?: unknown): ParsedCity {
  return { city: readBlueprint(city), extras: readExtras(extras) }
}

/** Why this city cannot be built by its faction, or null if it can. */
export function cityProblem(city: CityBlueprint): string | null {
  try {
    const b = resolveBlueprint(city)
    const plots = b.districts.reduce((n, d) => n + d.plots.length, 0)
    if (plots > CITY_LIMITS_IN.plots) return `The city has more than ${CITY_LIMITS_IN.plots} buildings`
    let props = b.districts.reduce((n, d) => n + d.props.reduce((m, p) => m + p.count, 0), 0)
    for (const r of b.roads) {
      if (r.lanternEvery <= 0) continue
      // counted down both sides, which is more than are ever placed
      for (let i = 1; i < r.points.length; i++) {
        props += (2 * Math.hypot(r.points[i].x - r.points[i - 1].x, r.points[i].z - r.points[i - 1].z)) / r.lanternEvery
      }
    }
    if (props > CITY_LIMITS_IN.props) return `The city has more than ${CITY_LIMITS_IN.props} lanterns, crates and the like`
    const problems = validateBlueprint(city)
    if (problems.length === 0) return null
    const more = problems.length > 1 ? ` (and ${problems.length - 1} more)` : ''
    return `The city does not fit together: ${problems[0]}${more}`
  } catch (e) {
    return `The city does not fit together: ${e instanceof Error ? e.message : 'unknown fault'}`
  }
}

/** A city as text to share. Where it stands on its map and what it was called inside the save stay behind. */
export function exportCity(city: CityBlueprint, extras: CityExtras = {}): string {
  const shared: CityBlueprint = { ...city, id: 'shared-city', origin: { x: 0, y: 0, z: 0, yaw: 0 } }
  const more = Object.keys(extras).length > 0 ? { extras } : {}
  return JSON.stringify({ format: CITY_FORMAT, version: CITY_FORMAT_VERSION, city: shared, ...more }, null, 1)
}

/** Reads what `exportCity` wrote, or a bare `CityBlueprint` as JSON. Never throws. */
export function parseCity(text: string): ParsedCity | { error: string } {
  const t = text.trim()
  if (t === '') return { error: 'Paste a city first' }
  if (t.length > CITY_LIMITS_IN.text) return { error: 'This text is too long to be a city' }
  let raw: Raw
  try {
    raw = record(JSON.parse(t), 'The city')
  } catch {
    return { error: 'This is not a whole city. Copy all of the text, from the first { to the last }' }
  }
  try {
    const wrapped = Object.hasOwn(raw, 'format')
    if (wrapped && raw.format !== CITY_FORMAT) throw new Fault('This text is from something else, not a city')
    if (wrapped && raw.version !== CITY_FORMAT_VERSION) throw new Fault('This city is from another version of the game')
    const parsed = wrapped ? readCity(raw.city, raw.extras) : readCity(raw)
    const problem = cityProblem(parsed.city)
    return problem ? { error: problem } : parsed
  } catch (e) {
    return { error: e instanceof Fault ? e.message : 'This city cannot be read' }
  }
}
