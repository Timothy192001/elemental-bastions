// The symbols and small charges a crest is made of, as plain outlines (pure). All drawn for this game from simple
// geometry; the four faction emblems are the city landmarks' own. Unit space: x and y in -1..1, y up.
import { emblemShapes, EMBLEM_NAMES } from '../../city-details/banners-emblems-water/index.ts'
import type { FactionId } from '../../core/index.ts'

export type Pt = readonly [number, number]

/** One piece: its outline, what is cut out of it, and which of the crest's two colours it takes. */
export interface Piece {
  readonly outline: readonly Pt[]
  readonly holes?: readonly (readonly Pt[])[]
  readonly tone: 'charge' | 'accent'
}

export interface CrestSymbol {
  readonly name: string
  readonly faction: FactionId
  readonly pieces: readonly Piece[]
}

const TAU = Math.PI * 2

export function ngon(n: number, r: number, turn = 0, cx = 0, cy = 0): Pt[] {
  return Array.from({ length: n }, (_, i): Pt => [cx + Math.cos(turn + (i / n) * TAU) * r, cy + Math.sin(turn + (i / n) * TAU) * r])
}

export const moved = (pts: readonly Pt[], x: number, y: number, scale = 1, turn = 0): Pt[] => {
  const c = Math.cos(turn) * scale
  const s = Math.sin(turn) * scale
  return pts.map(([a, b]): Pt => [x + a * c - b * s, y + a * s + b * c])
}

const flip = (pts: readonly Pt[]): Pt[] => pts.map(([x, y]): Pt => [-x, y])

/** A stroke along a curve: `at(t)` for t in 0..1, `half(t)` wide to either side. */
export function stroke(at: (t: number) => Pt, half: (t: number) => number, steps = 24): Pt[] {
  const left: Pt[] = []
  const right: Pt[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const [x, y] = at(t)
    const [ax, ay] = at(Math.max(0, t - 0.01))
    const [bx, by] = at(Math.min(1, t + 0.01))
    const l = Math.hypot(bx - ax, by - ay) || 1
    const w = half(t)
    left.push([x - ((by - ay) / l) * w, y + ((bx - ax) / l) * w])
    right.push([x + ((by - ay) / l) * w, y - ((bx - ax) / l) * w])
  }
  return left.concat(right.reverse())
}

/** A quadratic curve. */
const bow = (a: Pt, b: Pt, c: Pt) => (t: number): Pt => {
  const u = 1 - t
  return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]
}

/** Thin at both ends. */
const lens = (w: number) => (t: number): number => w * Math.sin(Math.PI * Math.min(1, Math.max(0, t)))
/** Full at the root, thin at the tip. */
const taper = (w: number) => (t: number): number => w * (1 - t * 0.94)

function drop(r: number, cx = 0, cy = 0): Pt[] {
  const out: Pt[] = [[cx, cy + r * 2.1]]
  for (let i = 0; i <= 16; i++) {
    const a = 0.5 - (i / 16) * (Math.PI + 1)
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return out
}

const charge = (outline: readonly Pt[], ...holes: (readonly Pt[])[]): Piece => ({ outline, holes, tone: 'charge' })
const accent = (outline: readonly Pt[], ...holes: (readonly Pt[])[]): Piece => ({ outline, holes, tone: 'accent' })

const emblem = (faction: FactionId, accents: readonly number[]): CrestSymbol => ({
  name: EMBLEM_NAMES[faction],
  faction,
  pieces: emblemShapes(faction).map((s, i): Piece => ({ outline: s.outline, holes: s.holes, tone: accents.includes(i) ? 'accent' : 'charge' })),
})

/** A leaf-shaped tongue of fire, its tip bent to one side. */
const tongue = (h: number, w: number, bend: number): Pt[] => stroke(bow([0, 0], [-bend, h * 0.55], [bend * 0.7, h]), (t) => w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)), 0.9), 18)

/** A shell's coil: one ribbon winding outwards. */
const coil = (t: number): Pt => {
  const a = -0.5 + t * TAU * 1.62
  const r = 0.084 * Math.exp(0.222 * (t * TAU * 1.62))
  return [Math.cos(a) * r * 1.02 - 0.05, Math.sin(a) * r * 1.02 + 0.08]
}

export const SYMBOLS = {
  keystone: emblem('stone', [0]),
  mesa: {
    name: 'Stepped Mesa',
    faction: 'stone',
    pieces: [
      charge([[-1, -0.72], [-0.9, -0.36], [-0.12, -0.36], [-0.04, -0.72]]),
      charge([[0.08, -0.72], [0, -0.36], [0.9, -0.36], [1, -0.72]]),
      charge([[-0.74, -0.26], [-0.64, 0.1], [0.2, 0.1], [0.28, -0.26]]),
      charge([[0.4, -0.26], [0.32, 0.1], [0.62, 0.1], [0.74, -0.26]]),
      charge([[-0.46, 0.2], [-0.36, 0.56], [0.34, 0.56], [0.46, 0.2]]),
      accent([[-0.2, 0.68], [0, 0.98], [0.2, 0.68], [0, 0.62]]),
      accent([[-0.86, -0.82], [0.86, -0.82], [0.76, -0.94], [-0.76, -0.94]]),
    ],
  },
  geode: {
    name: 'Split Geode',
    faction: 'stone',
    pieces: [
      ...[1, -1].map((s) => charge([[0.1, 0.98], [0.72, 0.62], [0.98, 0], [0.72, -0.62], [0.1, -0.98], [0.1, -0.7], [0.5, -0.42], [0.68, 0], [0.5, 0.42], [0.1, 0.7]].map(([x, y]): Pt => [x * s, y * s]))),
      ...[1, -1].map((s) => accent([[0.08, 0.5], [0.36, 0.24], [0.42, -0.12], [0.24, -0.42], [0.08, -0.5], [0.2, -0.04]].map(([x, y]): Pt => [x * s, y * s]))),
    ],
  },
  monoliths: {
    name: 'Leaning Monoliths',
    faction: 'stone',
    pieces: [
      charge([[-0.86, -0.62], [-0.72, 0.36], [-0.44, 0.52], [-0.38, -0.62]]),
      charge([[-0.24, -0.62], [-0.2, 0.84], [0.12, 0.98], [0.26, -0.62]]),
      charge([[0.4, -0.62], [0.52, 0.18], [0.8, 0.06], [0.88, -0.62]]),
      accent([[-1, -0.74], [1, -0.74], [0.82, -0.92], [-0.82, -0.92]]),
      accent(ngon(4, 0.13, 0, 0.62, 0.52)),
    ],
  },
  spark: emblem('flame', [0, 7]),
  cinder: {
    name: 'Cinder Rose',
    faction: 'flame',
    pieces: [
      ...Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * TAU
        return charge(moved(tongue(0.66, 0.17, 0.16), -Math.sin(a) * 0.32, Math.cos(a) * 0.32, 1, a))
      }),
      accent(ngon(7, 0.22, Math.PI / 2), ngon(7, 0.1, -Math.PI / 2)),
    ],
  },
  beacon: {
    name: 'Hill Beacon',
    faction: 'flame',
    pieces: [
      charge([[-0.66, -0.06], [0.66, -0.06], [0.42, -0.34], [-0.42, -0.34]]),
      charge([[-0.13, -0.42], [0.13, -0.42], [0.2, -0.72], [-0.2, -0.72]]),
      charge([[-0.52, -0.8], [0.52, -0.8], [0.66, -0.96], [-0.66, -0.96]]),
      accent(moved(tongue(0.92, 0.2, 0.2), -0.12, 0.06)),
      accent(moved(flip(tongue(0.62, 0.15, 0.16)), 0.28, 0.06)),
    ],
  },
  coals: {
    name: 'Banked Coals',
    faction: 'flame',
    pieces: [
      ...([[-0.62, -0.62], [0, -0.62], [0.62, -0.62], [-0.31, -0.09]] as const).map(([x, y], i) => charge(ngon(6, 0.31, Math.PI / 6 + i * 0.12, x, y))),
      accent(ngon(6, 0.31, Math.PI / 6, 0.31, -0.09), ngon(6, 0.15, Math.PI / 6, 0.31, -0.09)),
      charge(ngon(6, 0.31, Math.PI / 6, 0, 0.44)),
      ...[1, -1].map((s) => accent(stroke((t) => [s * (0.52 + Math.sin(t * Math.PI * 2) * 0.09), 0.3 + t * 0.6], lens(0.075), 18))),
      accent(ngon(4, 0.13, 0, 0, 0.9)),
    ],
  },
  kite: emblem('gale', [10, 11]),
  swift: {
    name: 'Storm Swift',
    faction: 'gale',
    pieces: [
      ...[1, -1].map((s) => charge([[0.02, 0.3], [0.3, 0.52], [0.66, 0.5], [1, 0.12], [0.7, 0.24], [0.4, 0.14], [0.14, -0.14], [0.02, -0.3]].map(([x, y]): Pt => [x * s, y]))),
      accent([[0, 0.74], [0.1, 0.5], [0.09, 0.1], [0, -0.1], [-0.09, 0.1], [-0.1, 0.5]]),
      ...[1, -1].map((s) => accent([[0.03, -0.38], [0.12, -0.36], [0.36, -0.94], [0.06, -0.6]].map(([x, y]): Pt => [x * s, y]))),
    ],
  },
  vane: {
    name: 'Weather Vane',
    faction: 'gale',
    pieces: [
      charge([[-0.98, 0.5], [-0.72, 0.36], [-0.72, 0.29], [0.56, 0.29], [0.56, 0.08], [1, 0.36], [0.56, 0.64], [0.56, 0.43], [-0.72, 0.43], [-0.72, 0.36], [-0.98, 0.22], [-0.86, 0.36]]),
      charge([[-0.05, 0.2], [0.05, 0.2], [0.09, -0.74], [-0.09, -0.74]]),
      charge([[-0.4, -0.8], [0.4, -0.8], [0.54, -0.96], [-0.54, -0.96]]),
      accent([[-0.05, 0.52], [0, 0.98], [0.42, 0.52]]),
      ...[1, -1].map((s) => accent(stroke(bow([0.16 * s, -0.42], [0.4 * s, -0.44], [0.62 * s, -0.14]), lens(0.09), 14))),
    ],
  },
  reeds: {
    name: 'Bent Reeds',
    faction: 'gale',
    pieces: [
      ...[-0.5, -0.22, 0.06, 0.34].map((x, i) => charge(stroke(bow([x, -0.72], [x - 0.12, 0.16 + (i % 2) * 0.2], [x + 0.56, 0.52 + (i % 2) * 0.36]), taper(0.085), 18))),
      accent([[-0.82, -0.8], [0.7, -0.8], [0.5, -0.94], [-0.62, -0.94]]),
      accent(stroke(bow([-0.96, 0.72], [-0.6, 0.92], [-0.2, 0.7]), lens(0.055), 14)),
      accent(stroke(bow([-0.98, 0.4], [-0.72, 0.54], [-0.48, 0.38]), lens(0.05), 14)),
    ],
  },
  crests: emblem('tide', [2, 3, 4]),
  nautilus: {
    name: 'Deep Nautilus',
    faction: 'tide',
    pieces: [
      charge(stroke(coil, (t) => 0.02 + 0.14 * t * t, 72)),
      accent(ngon(12, 0.075, 0, -0.05, 0.08)),
      ...[0, 1, 2].map((i) => accent(ngon(10, 0.085 - i * 0.018, 0, 0.42 + i * 0.2, 0.84 - i * 0.12))),
    ],
  },
  cascade: {
    name: 'Cascade',
    faction: 'tide',
    pieces: [
      charge([[-0.86, 0.96], [0.86, 0.96], [0.7, 0.74], [-0.7, 0.74]]),
      ...([[-0.52, -0.3, 0.1], [-0.18, -0.56, 0.12], [0.18, -0.42, 0.12], [0.52, -0.16, 0.1]] as const).map(([x, low, w]) => charge([[x - w, 0.66], [x + w, 0.66], [x + w, low + 0.12], [x, low], [x - w, low + 0.12]])),
      ...([[-0.52, -0.56], [0.18, -0.7], [0.52, -0.44]] as const).map(([x, y]) => accent(drop(0.085, x, y))),
      accent([[-0.72, -0.84], [0.72, -0.84], [0.5, -0.97], [-0.5, -0.97]]),
    ],
  },
  ripple: {
    name: 'Ringing Drop',
    faction: 'tide',
    pieces: [
      accent(drop(0.25, 0, 0.32)),
      ...[0.42, 0.7, 0.98].map((r) => charge(stroke((t) => [Math.cos(Math.PI * (1.08 + 0.84 * t)) * r, Math.sin(Math.PI * (1.08 + 0.84 * t)) * r * 0.82 + 0.06], lens(0.085), 26))),
    ],
  },
} as const satisfies Record<string, CrestSymbol>

export type SymbolId = keyof typeof SYMBOLS
export const SYMBOL_IDS = Object.keys(SYMBOLS) as SymbolId[]
export const symbolsOf = (faction: FactionId): SymbolId[] => SYMBOL_IDS.filter((id) => SYMBOLS[id].faction === faction)

/** Small signs set round a symbol or strewn over the cloth. */
export const CHARGES = {
  chip: { name: 'Stone chip', outline: [[-0.8, -0.5], [-0.46, 0.66], [0.5, 0.8], [0.86, -0.2], [0.24, -0.8]] },
  ember: { name: 'Ember', outline: [[0, 1], [0.24, 0.24], [0.8, 0], [0.24, -0.24], [0, -1], [-0.24, -0.24], [-0.8, 0], [-0.24, 0.24]] },
  plume: { name: 'Plume', outline: stroke(bow([-0.7, -0.8], [-0.5, 0.5], [0.8, 0.8]), lens(0.34), 14) },
  bead: { name: 'Water bead', outline: moved(drop(0.62), 0, -0.36) },
  ring: { name: 'Ring', outline: ngon(18, 0.9), holes: [ngon(18, 0.5)] },
  lozenge: { name: 'Lozenge', outline: [[0, 1], [0.62, 0], [0, -1], [-0.62, 0]] },
} as const satisfies Record<string, { name: string; outline: readonly Pt[]; holes?: readonly (readonly Pt[])[] }>

export type ChargeId = keyof typeof CHARGES
export const CHARGE_IDS = Object.keys(CHARGES) as ChargeId[]

/** A symbol as an inline SVG, for buttons. Its accents are the same colour, a little fainter. */
export function symbolSvg(pieces: readonly { outline: readonly Pt[]; holes?: readonly (readonly Pt[])[]; tone?: Piece['tone'] }[]): string {
  const ring = (pts: readonly Pt[]): string => `M${pts.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join('L')}Z`
  const path = (p: (typeof pieces)[number]): string => `<path fill-rule="evenodd"${p.tone === 'accent' ? ' opacity=".62"' : ''} d="${ring(p.outline)}${(p.holes ?? []).map(ring).join('')}"/>`
  return `<svg viewBox="-1.1 -1.1 2.2 2.2" fill="currentColor" aria-hidden="true">${pieces.map(path).join('')}</svg>`
}
