// A city's heraldry as plain data (pure): dyes, trims, each faction's presets, a design made from a seed, checks on a
// stored one, share codes. The shapes are in shapes.ts, the painting in paint.ts.
import { FACTION_IDS, FACTION_NAMES, clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import {
  CUT_IDS, DIVISION_IDS, FRAME_IDS, MOTIFS, MOTIF_IDS, type CutId, type DivisionId, type FrameId, type MotifId,
} from './shapes.ts'

export interface HeraldryDesign {
  faction: FactionId
  /** A whole number, 0 to 2^32 - 1: where the wear and stains fall, and what `defaultHeraldry` picked from. */
  seed: number
  /** Colours as 0xrrggbb: the cloth, the divisions, the emblem, and the trim with the emblem's details. */
  field: number
  second: number
  emblem: number
  trim: number
  division: DivisionId
  motif: MotifId
  frame: FrameId
  border: BorderId
  cut: CutId
  /** The emblem's size, 0.6 to 1.15 of the usual. */
  scale: number
  /** 0 fresh from the loom, 1 years on a wall. */
  wear: number
}

export type BorderId = 'plain' | 'double' | 'rope' | 'blocks' | 'teeth' | 'wave'
export const BORDERS: Readonly<Record<BorderId, string>> = {
  plain: 'Plain Hem', double: 'Double Hem', rope: 'Rope', blocks: 'Battlement', teeth: 'Teeth', wave: 'Wavelet',
}
export const BORDER_IDS = Object.keys(BORDERS) as BorderId[]

export interface Dye { name: string; color: number; metal?: true }
/** What dyers can make, and thread or leaf of real metal. Any other colour may be mixed too. */
export const DYES: readonly Dye[] = [
  { name: 'Moss', color: 0x4a6e35 }, { name: 'Pine', color: 0x1f4429 }, { name: 'Clay', color: 0x94583a }, { name: 'Ochre', color: 0xb58734 },
  { name: 'Crimson', color: 0x9c1f22 }, { name: 'Oxblood', color: 0x551417 }, { name: 'Ember', color: 0xc4561f }, { name: 'Charcoal', color: 0x282523 },
  { name: 'Cloud', color: 0xd6d9d6 }, { name: 'Slate', color: 0x586672 }, { name: 'Sky', color: 0x7ca6c2 }, { name: 'Linen', color: 0xcdbd9c },
  { name: 'Deep Sea', color: 0x17426a }, { name: 'Harbour', color: 0x256fa3 }, { name: 'Teal', color: 0x1f7a7b }, { name: 'Plum', color: 0x4e2c50 },
  { name: 'Gold', color: 0xd0a040, metal: true }, { name: 'Silver', color: 0xc2c7cb, metal: true },
  { name: 'Bronze', color: 0xa36c3b, metal: true }, { name: 'Dark Iron', color: 0x4a4b50, metal: true },
]
const BY_COLOR = new Map(DYES.map((d) => [d.color, d]))
export const isMetal = (color: number): boolean => BY_COLOR.get(color)?.metal === true
export const dyeName = (color: number): string => BY_COLOR.get(color)?.name ?? `#${hex(color)}`
export const hex = (color: number): string => color.toString(16).padStart(6, '0')

const dye = (name: string): number => DYES.find((d) => d.name === name)!.color
type Scheme = readonly [field: number, second: number, emblem: number, trim: number]
const scheme = (a: string, b: string, c: string, d: string): Scheme => [dye(a), dye(b), dye(c), dye(d)]

export interface FactionHeraldry {
  schemes: readonly Scheme[]
  divisions: readonly DivisionId[]
  borders: readonly BorderId[]
  cuts: readonly CutId[]
}

/** What a faction's own weavers reach for first. The player may choose anything. */
export const FACTION_HERALDRY: Readonly<Record<FactionId, FactionHeraldry>> = {
  stone: {
    schemes: [scheme('Pine', 'Moss', 'Linen', 'Gold'), scheme('Moss', 'Pine', 'Linen', 'Bronze'), scheme('Linen', 'Pine', 'Moss', 'Bronze'), scheme('Clay', 'Pine', 'Linen', 'Gold')],
    divisions: ['plain', 'ridges', 'chief', 'pillar', 'quarters'], borders: ['blocks', 'double', 'plain'], cuts: ['steps', 'straight', 'point'],
  },
  flame: {
    schemes: [scheme('Crimson', 'Oxblood', 'Gold', 'Gold'), scheme('Oxblood', 'Crimson', 'Linen', 'Gold'), scheme('Charcoal', 'Crimson', 'Ember', 'Bronze'), scheme('Ember', 'Oxblood', 'Linen', 'Bronze')],
    divisions: ['plain', 'chevron', 'diagonal', 'chief', 'split'], borders: ['teeth', 'double', 'rope'], cuts: ['swallowtail', 'point', 'tails'],
  },
  gale: {
    schemes: [scheme('Cloud', 'Sky', 'Slate', 'Gold'), scheme('Slate', 'Cloud', 'Cloud', 'Silver'), scheme('Sky', 'Cloud', 'Linen', 'Gold'), scheme('Cloud', 'Slate', 'Deep Sea', 'Gold')],
    divisions: ['plain', 'diagonal', 'bars', 'chevron', 'pillar'], borders: ['rope', 'plain', 'double'], cuts: ['tails', 'swallowtail', 'scallop'],
  },
  tide: {
    schemes: [scheme('Deep Sea', 'Harbour', 'Cloud', 'Silver'), scheme('Harbour', 'Deep Sea', 'Cloud', 'Gold'), scheme('Teal', 'Deep Sea', 'Linen', 'Silver'), scheme('Cloud', 'Harbour', 'Deep Sea', 'Gold')],
    divisions: ['waves', 'plain', 'chief', 'halves', 'split'], borders: ['wave', 'rope', 'double'], cuts: ['scallop', 'swallowtail', 'straight'],
  },
}

export const SCALE = { min: 0.6, max: 1.15 }

const pick = <T>(rng: Rng, from: readonly T[]): T => from[Math.floor(rng() * from.length)]

const FACTION_SALT: Readonly<Record<FactionId, number>> = { stone: 0x51, flame: 0xf1a, gale: 0x9a1e, tide: 0x71de }

/** The design a faction's city starts with: the same seed always gives the same one. */
export function defaultHeraldry(faction: FactionId, seed = 1): HeraldryDesign {
  const s = seed >>> 0
  const rng = makeRng(s ^ FACTION_SALT[faction])
  const f = FACTION_HERALDRY[faction]
  const [field, second, emblem, trim] = pick(rng, f.schemes)
  return {
    faction, seed: s, field, second, emblem, trim,
    division: legibleDivision(pick(rng, f.divisions), second, emblem),
    motif: pick(rng, MOTIF_IDS.filter((m) => MOTIFS[m].faction === faction)),
    frame: rng() < 0.6 ? 'none' : pick(rng, FRAME_IDS),
    border: pick(rng, f.borders), cut: pick(rng, f.cuts), scale: 1, wear: 0.25,
  }
}

/** Divisions that pass behind the emblem need a second colour it can be seen on. */
function legibleDivision(id: DivisionId, second: number, emblem: number): DivisionId {
  return id !== 'plain' && colorGap(second, emblem) < CLEAR ? 'plain' : id
}

/**
 * One city's colours for one of its districts: the emblem, dyes and trim stay, the way the field is divided, bordered and
 * cut varies. District 0 is the city's own design.
 */
export function districtHeraldry(design: HeraldryDesign, district: number): HeraldryDesign {
  if (!(district > 0)) return { ...design }
  const rng = makeRng((design.seed ^ Math.imul(Math.floor(district), 0x9e3779b1)) >>> 0)
  const f = FACTION_HERALDRY[design.faction]
  const swap = rng() < 0.4 && colorGap(design.second, design.emblem) >= CLEAR
  const second = swap ? design.field : design.second
  return {
    ...design,
    seed: Math.floor(rng() * 4294967296),
    field: swap ? design.second : design.field, second,
    division: legibleDivision(pick(rng, f.divisions), second, design.emblem),
    border: pick(rng, f.borders), cut: pick(rng, f.cuts),
    wear: clamp(design.wear + (rng() - 0.5) * 0.3, 0, 1),
  }
}

// ---------- can the emblem be seen ----------

function lab(color: number): [number, number, number] {
  const [r, g, b] = [16, 8, 0].map((s) => {
    const v = ((color >> s) & 255) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505)
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b)
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

/** How far apart two colours look (CIE76). */
export function colorGap(a: number, b: number): number {
  const [p, q] = [lab(a), lab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

/** Colours closer than this are hard to tell apart across a square. */
export const CLEAR = 30

/** What the editor warns about, or an empty line. */
export function legibilityNote(d: HeraldryDesign): string {
  if (colorGap(d.emblem, d.field) < CLEAR) return 'The emblem is hard to see on this cloth.'
  if (d.division !== 'plain' && colorGap(d.emblem, d.second) < CLEAR) return 'The emblem is hard to see on the second colour.'
  return ''
}

// ---------- stored and shared designs ----------

const whole = (v: unknown, max: number, or: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : or)
const oneOf = <T extends string>(v: unknown, from: readonly T[], or: T): T => (from.includes(v as T) ? (v as T) : or)
const between = (v: unknown, min: number, max: number, or: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(clamp(v, min, max) * 100) / 100 : or

/** Whatever was stored, made into a design that can be painted; what is missing or broken comes from the default. */
export function normalizeHeraldry(raw: unknown, faction: FactionId, seed = 1): HeraldryDesign {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof HeraldryDesign, unknown>>
  const d = defaultHeraldry(oneOf(r.faction, FACTION_IDS, faction), whole(r.seed, 0xffffffff, seed >>> 0))
  return {
    faction: d.faction, seed: d.seed,
    field: whole(r.field, 0xffffff, d.field), second: whole(r.second, 0xffffff, d.second),
    emblem: whole(r.emblem, 0xffffff, d.emblem), trim: whole(r.trim, 0xffffff, d.trim),
    division: oneOf(r.division, DIVISION_IDS, d.division), motif: oneOf(r.motif, MOTIF_IDS, d.motif),
    frame: oneOf(r.frame, FRAME_IDS, d.frame), border: oneOf(r.border, BORDER_IDS, d.border), cut: oneOf(r.cut, CUT_IDS, d.cut),
    scale: between(r.scale, SCALE.min, SCALE.max, d.scale), wear: between(r.wear, 0, 1, d.wear),
  }
}

export const sameHeraldry = (a: HeraldryDesign, b: HeraldryDesign): boolean =>
  (Object.keys(a) as (keyof HeraldryDesign)[]).every((k) => a[k] === b[k])

/** One sentence for a screen reader. */
export function describeHeraldry(d: HeraldryDesign): string {
  return `${FACTION_NAMES[d.faction]} heraldry: ${MOTIFS[d.motif].name} in ${dyeName(d.emblem)} on ${dyeName(d.field)}, ${dyeName(d.trim)} trim.`
}

const checksum = (s: string): string => {
  let h = 7
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) % 1296
  return h.toString(36).padStart(2, '0')
}

/** A design as a short code a friend can type in. */
export function encodeHeraldry(design: HeraldryDesign): string {
  const d = normalizeHeraldry(design, design.faction, design.seed)
  const lists = [FACTION_IDS.indexOf(d.faction), DIVISION_IDS.indexOf(d.division), MOTIF_IDS.indexOf(d.motif), FRAME_IDS.indexOf(d.frame), BORDER_IDS.indexOf(d.border), CUT_IDS.indexOf(d.cut)]
  const body = [
    lists.map((i) => i.toString(36)).join(''), hex(d.field) + hex(d.second), hex(d.emblem) + hex(d.trim),
    Math.round(d.scale * 100).toString(36).padStart(2, '0') + Math.round(d.wear * 100).toString(36).padStart(2, '0'), d.seed.toString(36),
  ].join('-')
  return `EBH1-${body}-${checksum(body)}`.toUpperCase()
}

/** The design in a code, or null if it was mistyped. */
export function decodeHeraldry(code: string): HeraldryDesign | null {
  const m = /^ebh1-([0-9a-z]{6})-([0-9a-f]{12})-([0-9a-f]{12})-([0-9a-z]{4})-([0-9a-z]{1,7})-([0-9a-z]{2})$/.exec(code.trim().toLowerCase())
  if (!m) return null
  const body = m.slice(1, 6).join('-')
  if (checksum(body) !== m[6]) return null
  const at = [...m[1]].map((c) => parseInt(c, 36))
  const d = {
    faction: FACTION_IDS[at[0]], division: DIVISION_IDS[at[1]], motif: MOTIF_IDS[at[2]], frame: FRAME_IDS[at[3]], border: BORDER_IDS[at[4]], cut: CUT_IDS[at[5]],
    field: parseInt(m[2].slice(0, 6), 16), second: parseInt(m[2].slice(6), 16), emblem: parseInt(m[3].slice(0, 6), 16), trim: parseInt(m[3].slice(6), 16),
    scale: parseInt(m[4].slice(0, 2), 36) / 100, wear: parseInt(m[4].slice(2), 36) / 100, seed: parseInt(m[5], 36),
  }
  if (Object.values(d).some((v) => v === undefined)) return null
  const clean = normalizeHeraldry(d, d.faction, d.seed)
  return sameHeraldry(clean, d) ? clean : null
}
