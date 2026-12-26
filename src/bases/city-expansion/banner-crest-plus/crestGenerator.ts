// A banner's design as plain data (pure): made from a seed, tidied from anything, and written as a short code to share.
import { FACTION_IDS, clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { CHARGE_IDS, SYMBOL_IDS, symbolsOf, type ChargeId, type SymbolId } from './symbols.ts'

/** The dyers' colours. New ones go at the end: codes and saves hold their places in this list. */
export const DYES = [
  { name: 'Bone', hex: 0xe8dfc8 }, { name: 'Ash', hex: 0x8b8d8c }, { name: 'Soot', hex: 0x24211f }, { name: 'Moss', hex: 0x3f6139 },
  { name: 'Fern', hex: 0x86a653 }, { name: 'Clay', hex: 0x9a5a38 }, { name: 'Madder', hex: 0x9c231f }, { name: 'Wine', hex: 0x54172a },
  { name: 'Ember', hex: 0xe0692b }, { name: 'Saffron', hex: 0xe9b04a }, { name: 'Brass', hex: 0xb98d45 }, { name: 'Deep sea', hex: 0x12335a },
  { name: 'Lagoon', hex: 0x1f6fa8 }, { name: 'Foam', hex: 0xb9e2ea }, { name: 'Slate', hex: 0x546b7d }, { name: 'Dusk', hex: 0x574a78 },
] as const

export const FIELDS = ['plain', 'pale', 'halves', 'bands', 'chevrons', 'bend', 'rays', 'waves', 'courses'] as const
export const ARRANGEMENTS = ['alone', 'crowned', 'flanked', 'ringed', 'strewn'] as const
export const PANELS = ['none', 'ring', 'disc', 'hexagon', 'lozenge'] as const
export const BORDERS = ['none', 'band', 'double', 'stitched'] as const
export const CUTS = ['straight', 'swallowtail', 'point', 'scallop', 'slant'] as const
export const COLOR_SLOTS = ['field', 'second', 'charge', 'accent', 'trim'] as const

export type FieldId = (typeof FIELDS)[number]
export type Arrangement = (typeof ARRANGEMENTS)[number]
export type PanelId = (typeof PANELS)[number]
export type BorderId = (typeof BORDERS)[number]
export type CutId = (typeof CUTS)[number]
export type ColorSlot = (typeof COLOR_SLOTS)[number]

export interface CrestDesign {
  /** Which faction's banner it began as; any faction may fly any symbol. */
  readonly faction: FactionId
  readonly symbol: SymbolId
  readonly charge: ChargeId
  readonly arrangement: Arrangement
  readonly panel: PanelId
  readonly pattern: FieldId
  readonly border: BorderId
  /** How the free end is cut. */
  readonly cut: CutId
  /** Places in `DYES`. */
  readonly colors: Readonly<Record<ColorSlot, number>>
}

const BASES: Readonly<Record<FactionId, CrestDesign>> = {
  stone: { faction: 'stone', symbol: 'keystone', charge: 'chip', arrangement: 'alone', panel: 'none', pattern: 'courses', border: 'band', cut: 'straight', colors: { field: 3, second: 2, charge: 0, accent: 10, trim: 10 } },
  flame: { faction: 'flame', symbol: 'spark', charge: 'ember', arrangement: 'alone', panel: 'none', pattern: 'rays', border: 'band', cut: 'swallowtail', colors: { field: 6, second: 7, charge: 9, accent: 0, trim: 2 } },
  gale: { faction: 'gale', symbol: 'kite', charge: 'plume', arrangement: 'alone', panel: 'none', pattern: 'bend', border: 'double', cut: 'point', colors: { field: 0, second: 13, charge: 14, accent: 11, trim: 14 } },
  tide: { faction: 'tide', symbol: 'crests', charge: 'bead', arrangement: 'alone', panel: 'none', pattern: 'waves', border: 'band', cut: 'scallop', colors: { field: 12, second: 11, charge: 0, accent: 13, trim: 11 } },
}

/** A faction's own colours as its city flies them. */
export const defaultCrest = (faction: FactionId): CrestDesign => BASES[faction]

const channel = (v: number): number => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
const luminance = (hex: number): number => 0.2126 * channel(((hex >> 16) & 255) / 255) + 0.7152 * channel(((hex >> 8) & 255) / 255) + 0.0722 * channel((hex & 255) / 255)

/** How far apart in lightness two dyes are, 1..21. */
export function contrast(a: number, b: number): number {
  const [x, y] = [luminance(DYES[a].hex), luminance(DYES[b].hex)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** Under this a crest is lost in its cloth from the yard below. */
export const LEGIBLE = 2.8

/** The colours that lie right behind the symbol. */
function behind(d: CrestDesign): number[] {
  if (d.panel === 'disc' || d.panel === 'hexagon' || d.panel === 'lozenge') return [d.colors.second]
  return d.pattern === 'plain' ? [d.colors.field] : [d.colors.field, d.colors.second]
}

export const isLegible = (d: CrestDesign): boolean => behind(d).every((c) => contrast(d.colors.charge, c) >= LEGIBLE)

const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(rng() * list.length))]

/** Dyes each faction's weavers reach for. */
const WARDROBE: Readonly<Record<FactionId, { cloth: readonly number[]; thread: readonly number[] }>> = {
  stone: { cloth: [3, 2, 5, 1, 4], thread: [0, 9, 10, 4] },
  flame: { cloth: [6, 7, 2, 8, 5], thread: [9, 0, 8, 10] },
  gale: { cloth: [0, 13, 14, 15, 1], thread: [14, 11, 0, 15, 9] },
  tide: { cloth: [12, 11, 13, 14, 15], thread: [0, 13, 9, 11] },
}

/** A crest of its own for a faction and a whole-number seed: always the same one, and always readable on its cloth. */
export function generateCrest(faction: FactionId, seed: number): CrestDesign {
  const rng = makeRng(Math.imul((Math.trunc(seed) || 0) + 1, 0x9e3779b1) ^ (FACTION_IDS.indexOf(faction) * 7919 + 63))
  const { cloth, thread } = WARDROBE[faction]
  const field = pick(rng, cloth)
  const panel = pick(rng, PANELS)
  const shape = {
    faction,
    symbol: pick(rng, symbolsOf(faction)),
    // mostly the faction's own small sign
    charge: rng() < 0.6 ? BASES[faction].charge : pick(rng, CHARGE_IDS),
    // (a lozenge leaves no room for signs beside its symbol)
    arrangement: pick(rng, panel === 'lozenge' ? (['alone', 'strewn'] as const) : ARRANGEMENTS),
    panel,
    pattern: pick(rng, FIELDS),
    border: pick(rng, BORDERS),
    cut: pick(rng, CUTS),
  }
  const second = pick(rng, cloth.filter((c) => c !== field))
  const wants = behind({ ...shape, colors: { field, second, charge: 0, accent: 0, trim: 0 } })
  const worst = (c: number): number => Math.min(...wants.map((b) => contrast(c, b)))
  const readable = (list: readonly number[]): number[] => list.filter((c) => worst(c) >= LEGIBLE)
  const all = DYES.map((_, i) => i)
  const mine = readable(thread)
  const best = all.reduce((a, b) => (worst(b) > worst(a) ? b : a))
  const charge = mine.length ? pick(rng, mine) : best
  let colors = { field, second, charge, accent: pick(rng, readable(thread.filter((c) => c !== charge)).concat(charge)), trim: pick(rng, thread.concat(cloth).filter((c) => c !== field)) }
  // light and dark cloth under one symbol can leave no thread that reads on both: then the cloth is all one colour
  if (worst(charge) < LEGIBLE) {
    const lone = all.reduce((a, b) => (contrast(b, field) > contrast(a, field) ? b : a))
    colors = { ...colors, second: field, charge: lone, accent: lone }
  }
  return { ...shape, colors }
}

const oneOf = <T>(v: unknown, list: readonly T[], or: T): T => (list.includes(v as T) ? (v as T) : or)
const dye = (v: unknown, or: number): number => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < DYES.length ? (v as number) : or)

/** Any stored or received value made into a whole design; what is wrong or missing falls back to the faction's own. */
export function normalizeCrest(raw: unknown, faction: FactionId = 'stone'): CrestDesign {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const f = oneOf(o.faction, FACTION_IDS, faction)
  const base = BASES[f]
  const c = (o.colors && typeof o.colors === 'object' ? o.colors : {}) as Record<string, unknown>
  return {
    faction: f,
    symbol: oneOf(o.symbol, SYMBOL_IDS, base.symbol),
    charge: oneOf(o.charge, CHARGE_IDS, base.charge),
    arrangement: oneOf(o.arrangement, ARRANGEMENTS, base.arrangement),
    panel: oneOf(o.panel, PANELS, base.panel),
    pattern: oneOf(o.pattern, FIELDS, base.pattern),
    border: oneOf(o.border, BORDERS, base.border),
    cut: oneOf(o.cut, CUTS, base.cut),
    colors: Object.fromEntries(COLOR_SLOTS.map((s) => [s, dye(c[s], base.colors[s])])) as Record<ColorSlot, number>,
  }
}

// ---------- codes ----------

const PREFIX = 'EBBC1-'
const LISTS = [
  ['faction', FACTION_IDS], ['symbol', SYMBOL_IDS], ['charge', CHARGE_IDS], ['arrangement', ARRANGEMENTS],
  ['panel', PANELS], ['pattern', FIELDS], ['border', BORDERS], ['cut', CUTS],
] as const

const checksum = (digits: readonly number[]): number => digits.reduce((h, d, i) => (h * 31 + d * (i + 7)) % 1296, 17)

/** A design as a short code: one letter or figure a choice, and two to catch a slip of the pen. */
export function encodeCrest(d: CrestDesign): string {
  const digits = [...LISTS.map(([key, list]) => (list as readonly string[]).indexOf(d[key])), ...COLOR_SLOTS.map((s) => d.colors[s])]
  return PREFIX + digits.map((n) => clamp(n, 0, 35).toString(36)).join('').toUpperCase() + checksum(digits).toString(36).padStart(2, '0').toUpperCase()
}

/** The design in a code, or null for a code that is not one. */
export function decodeCrest(code: string): CrestDesign | null {
  const text = code.trim().toUpperCase()
  const length = LISTS.length + COLOR_SLOTS.length
  if (!text.startsWith(PREFIX) || !new RegExp(`^[0-9A-Z]{${length + 2}}$`).test(text.slice(PREFIX.length))) return null
  const body = text.slice(PREFIX.length)
  const digits = [...body.slice(0, length)].map((c) => parseInt(c, 36))
  if (parseInt(body.slice(length), 36) !== checksum(digits)) return null
  if (LISTS.some(([, list], i) => digits[i] >= list.length) || digits.slice(LISTS.length).some((n) => n >= DYES.length)) return null
  return normalizeCrest({
    ...Object.fromEntries(LISTS.map(([key, list], i) => [key, list[digits[i]]])),
    colors: Object.fromEntries(COLOR_SLOTS.map((s, i) => [s, digits[LISTS.length + i]])),
  })
}
