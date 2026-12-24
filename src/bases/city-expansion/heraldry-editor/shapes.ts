// Every shape in the heraldry, as plain polygons (pure): how a cloth or shield is cut, how its field is divided, and the
// emblems. Cloth and shields are measured in units, x right and y down from the top left; emblems in -1..1, y up.
import type { FactionId } from '../../core/index.ts'

export type Pt = readonly [number, number]
/** Filled even-odd, so an outline inside another is a hole. */
export type Polys = Pt[][]

export type HeraldryKind = 'banner' | 'flag' | 'shield'
export const HERALDRY_KINDS: readonly HeraldryKind[] = ['banner', 'flag', 'shield']

/** Size in units, where the emblem sits and how far it reaches, and how deep the hem may be cut. */
export const KIND: Readonly<Record<HeraldryKind, { w: number; h: number; cx: number; cy: number; r: number; hem: number }>> = {
  banner: { w: 1, h: 2, cx: 0.5, cy: 0.82, r: 0.34, hem: 0.34 },
  flag: { w: 1.6, h: 1, cx: 0.62, cy: 0.5, r: 0.33, hem: 0.36 },
  shield: { w: 1, h: 1.2, cx: 0.5, cy: 0.55, r: 0.32, hem: 0 },
}

const TAU = Math.PI * 2

// ---------- helpers ----------

function arc(cx: number, cy: number, r: number, from: number, to: number, n = 20): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return out
}

const circle = (cx: number, cy: number, r: number, n = 40): Pt[] => arc(cx, cy, r, 0, TAU, n).slice(0, n)
const ring = (cx: number, cy: number, r: number, t: number): Polys => [circle(cx, cy, r, 56), circle(cx, cy, r - t, 56)]
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
const turn = (p: Pt[], a: number, cx = 0, cy = 0): Pt[] =>
  p.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)])
const flipX = (p: Pt[]): Pt[] => p.map(([x, y]) => [-x, y])
const move = (p: Pt[], dx: number, dy: number, k = 1): Pt[] => p.map(([x, y]) => [x * k + dx, y * k + dy])

/** A smooth closed or open line through the points (Catmull-Rom). */
function smooth(pts: Pt[], closed: boolean, steps = 8): Pt[] {
  const n = pts.length
  const at = (i: number): Pt => (closed ? pts[(i + n) % n] : pts[Math.min(n - 1, Math.max(0, i))])
  const out: Pt[] = []
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    for (let s = 0; s < steps; s++) {
      const t = s / steps
      const f = (k: 0 | 1): number =>
        0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)
      out.push([f(0), f(1)])
    }
  }
  if (!closed) out.push(pts[n - 1])
  return out
}

/** A stroke along a smooth line, `width(t)` wide at share t of it. */
function ribbon(pts: Pt[], width: (t: number) => number, steps = 10): Pt[] {
  const line = smooth(pts, false, steps)
  const left: Pt[] = []
  const right: Pt[] = []
  line.forEach(([x, y], i) => {
    const a = line[Math.max(0, i - 1)]
    const b = line[Math.min(line.length - 1, i + 1)]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const w = width(i / (line.length - 1)) / 2
    const nx = (-(b[1] - a[1]) / len) * w
    const ny = ((b[0] - a[0]) / len) * w
    left.push([x + nx, y + ny])
    right.push([x - nx, y - ny])
  })
  return [...left, ...right.reverse()]
}

const taper = (w: number, tip = 0.02) => (t: number): number => tip + (w - tip) * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) ** 0.8

function star(cx: number, cy: number, points: number, r: number, inner: number, turned = 0): Pt[] {
  return Array.from({ length: points * 2 }, (_, i): Pt => {
    const a = turned + Math.PI / 2 + (i * Math.PI) / points
    const q = i % 2 ? inner : r
    return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]
  })
}

// ---------- how cloth is cut ----------

export type CutId = 'straight' | 'swallowtail' | 'point' | 'scallop' | 'steps' | 'tails'
export const CUTS: Readonly<Record<CutId, string>> = {
  straight: 'Straight', swallowtail: 'Swallowtail', point: 'Spearpoint', scallop: 'Scalloped', steps: 'Rampart', tails: 'Three Tails',
}
export const CUT_IDS = Object.keys(CUTS) as CutId[]

/** The hem from one side (0) to the other (1), and how much of its depth is cut away there. */
function hemLine(cut: CutId): Pt[] {
  switch (cut) {
    case 'straight': return [[0, 0], [1, 0]]
    case 'swallowtail': return [[0, 0], [0.5, 1], [1, 0]]
    case 'point': return [[0, 0.8], [0.5, 0], [1, 0.8]]
    case 'scallop':
      return [0, 1, 2].flatMap((i) =>
        Array.from({ length: i < 2 ? 12 : 13 }, (_, k): Pt => [(i + k / 12) / 3, 0.42 - 0.42 * Math.sin((Math.PI * k) / 12)]))
    case 'steps': return [[0, 0.7], [0.18, 0.7], [0.18, 0.35], [0.36, 0.35], [0.36, 0], [0.64, 0], [0.64, 0.35], [0.82, 0.35], [0.82, 0.7], [1, 0.7]]
    case 'tails': return [[0, 0.42], [0.15, 0.16], [0.3, 0.42], [0.335, 1], [0.37, 0.24], [0.5, 0], [0.63, 0.24], [0.665, 1], [0.7, 0.42], [0.85, 0.16], [1, 0.42]]
  }
}

/** Clear cloth left round a cut-out edge, so its last texels are always see-through. */
const MARGIN = 0.012

/** A shield's outline, one shape a faction. Used for its paint and for its body, so the two always meet. */
export function shieldOutline(faction: FactionId): Pt[] {
  const m = 0.02
  const half = (): Pt[] => {
    switch (faction) {
      // a clipped wall shield
      case 'stone': return [[0.5, m], [0.8, m], [1 - m, 0.17], [1 - m, 0.84], [0.8, 1.05], [0.5, 1.2 - m]]
      // a heater with raised shoulders
      case 'flame': return [[0.5, 0.075], ...smooth([[0.6, 0.06], [0.8, 0.075], [0.97, m]], false, 5), ...smooth([[0.978, 0.05], [0.965, 0.5], [0.83, 0.86], [0.5, 1.2 - m]], false, 8)]
      // a long oval
      case 'gale': return Array.from({ length: 25 }, (_, i): Pt => {
        const a = -Math.PI / 2 + (i / 24) * Math.PI
        return [0.5 + 0.44 * Math.max(0, Math.cos(a)) ** 0.92, 0.6 + 0.58 * Math.sin(a)]
      })
      // a shell, waisted under the shoulders
      case 'tide': return smooth([[0.5, m], [0.7, 0.045], [0.93, 0.15], [0.965, 0.4], [0.9, 0.62], [0.88, 0.84], [0.7, 1.08], [0.5, 1.2 - m]], false, 6)
    }
  }
  const right = half()
  return [...right, ...right.slice(1, -1).reverse().map(([x, y]): Pt => [1 - x, y])]
}

/** The outline of a whole banner, flag or shield. */
export function outlineOf(kind: HeraldryKind, cut: CutId, faction: FactionId): Pt[] {
  if (kind === 'shield') return shieldOutline(faction)
  const { w, h, hem } = KIND[kind]
  const m = MARGIN
  const line = hemLine(cut)
  if (kind === 'banner') {
    const low = line.map(([t, d]): Pt => [m + t * (w - 2 * m), h - m - d * hem])
    return [[w - m, 0], ...low.reverse(), [m, 0]]
  }
  return [[0, m], ...line.map(([t, d]): Pt => [w - m - d * hem, m + t * (h - 2 * m)]), [0, h - m]]
}

// ---------- how a field is divided ----------

export type DivisionId =
  | 'plain' | 'split' | 'halves' | 'diagonal' | 'quarters' | 'pillar' | 'bars' | 'chief' | 'chevron' | 'checks' | 'ridges' | 'waves'
export const DIVISIONS: Readonly<Record<DivisionId, string>> = {
  plain: 'Plain', split: 'Split', halves: 'Halves', diagonal: 'Diagonal', quarters: 'Quarters', pillar: 'Pillar', bars: 'Bars',
  chief: 'Crown Band', chevron: 'Chevron', checks: 'Checkered', ridges: 'Ridgeline', waves: 'Tideline',
}
export const DIVISION_IDS = Object.keys(DIVISIONS) as DivisionId[]

/** The parts of a `w` by `h` field that take the second colour. */
export function divisionPolys(id: DivisionId, w: number, h: number, cx = w / 2, cy = h / 2): Polys {
  switch (id) {
    case 'plain': return []
    case 'split': return [rect(w / 2, 0, w, h)]
    case 'halves': return [rect(0, cy, w, h)]
    case 'diagonal': return [[[w, 0], [w, h], [0, h]]]
    case 'quarters': return [rect(0, 0, cx, cy), rect(cx, cy, w, h)]
    case 'pillar': return [rect(cx - w * 0.2, 0, cx + w * 0.2, h)]
    case 'bars': return [0, 1, 2].map((i) => rect(0, h * (0.14 + i * 0.29), w, h * (0.28 + i * 0.29)))
    case 'chief': return [rect(0, 0, w, h * 0.2), rect(0, h * 0.225, w, h * 0.245)]
    case 'chevron': {
      const [y, d, t] = [h * 0.62, h * 0.18, h * 0.12]
      return [[[0, y + d], [w / 2, y], [w, y + d], [w, y + d + t], [w / 2, y + t], [0, y + d + t]]]
    }
    case 'checks': {
      const c = w / 4
      return Array.from({ length: Math.ceil(h / c) * 4 }, (_, i) => [i % 4, i >> 2] as const)
        .filter(([x, y]) => (x + y) % 2 === 0).map(([x, y]) => rect(x * c, y * c, (x + 1) * c, Math.min(h, (y + 1) * c)))
    }
    case 'ridges': return [[[0, h * 0.8], [w * 0.2, h * 0.66], [w * 0.34, h * 0.74], [w * 0.62, h * 0.58], [w * 0.84, h * 0.73], [w, h * 0.67], [w, h], [0, h]]]
    case 'waves': {
      const band = (y: number, t: number): Pt[] => {
        const top = Array.from({ length: 33 }, (_, i): Pt => [(w * i) / 32, y + Math.sin((i / 32) * TAU * 2) * h * 0.018])
        return t > 0 ? [...top, ...top.map(([x, q]): Pt => [x, q + t]).reverse()] : [...top, [w, h], [0, h]]
      }
      return [band(h * 0.63, h * 0.03), band(h * 0.7, h * 0.05), band(h * 0.79, 0)]
    }
  }
}

// ---------- emblems ----------

export type MotifId =
  | 'ridge' | 'keystone' | 'cairn' | 'facet'
  | 'ember' | 'brazier' | 'sunburst' | 'anvil'
  | 'feather' | 'pinwheel' | 'wings' | 'streamers'
  | 'breaker' | 'dewdrop' | 'shell' | 'trident'

/** `main` takes the emblem colour, `accent` the trim's, laid over it. */
export interface Motif { name: string; faction: FactionId; main: Polys; accent: Polys }

const flame = (k: number, dx = 0, dy = 0): Pt[] =>
  move(smooth([[0.04, 1], [0.16, 0.62], [0.5, 0.22], [0.6, -0.3], [0.32, -0.82], [-0.06, -0.96], [-0.46, -0.74], [-0.62, -0.24], [-0.44, 0.16], [-0.3, 0.34], [-0.2, 0.12], [-0.06, 0.5]], true, 6), dx, dy, k)

const drop = (k: number, dx = 0, dy = 0): Pt[] =>
  move([...smooth([[0, 1], [0.2, 0.5], [0.52, 0], [0.58, -0.4], [0.36, -0.76], [0, -0.9]], false, 7), ...flipX(smooth([[0, 1], [0.2, 0.5], [0.52, 0], [0.58, -0.4], [0.36, -0.76], [0, -0.9]], false, 7)).reverse().slice(1)], dx, dy, k)

/** One wedge of a ring between two radii. */
const wedge = (r0: number, r1: number, a0: number, a1: number, cy = 0): Pt[] => [...arc(0, cy, r1, a0, a1, 8), ...arc(0, cy, r0, a1, a0, 8)]

const stone = (cx: number, cy: number, w: number, h: number, lean: number): Pt[] =>
  turn(Array.from({ length: 32 }, (_, i): Pt => {
    const a = (i / 32) * TAU
    const c = Math.cos(a)
    const s = Math.sin(a)
    return [cx + Math.sign(c) * Math.abs(c) ** 0.62 * w, cy + Math.sign(s) * Math.abs(s) ** 0.72 * h]
  }), lean, cx, cy)

function featherPolys(): Motif {
  const tilt = (p: Pt[]): Pt[] => turn(p, -0.6)
  const side = (k: number): Polys =>
    Array.from({ length: 7 }, (_, i): Pt[] => {
      // each barb group sweeps up and out from the quill, the longest in the middle
      const y = -0.52 + i * 0.2
      const reach = [0.24, 0.36, 0.42, 0.42, 0.37, 0.28, 0.16][i]
      const p: Pt[] = [[0.035, y], ...smooth([[0.035, y], [reach * 0.72, y + 0.1], [reach, y + 0.34]], false, 5), ...smooth([[reach * 0.86, y + 0.36], [reach * 0.45, y + 0.24], [0.035, y + 0.165]], false, 5)]
      return k > 0 ? p : flipX(p)
    })
  return {
    name: 'High Feather', faction: 'gale',
    main: [...side(1), ...side(-1)].map(tilt),
    accent: [tilt(ribbon([[-0.05, -1.05], [0, -0.6], [0, 0.2], [0.01, 1.02]], (t) => 0.075 - 0.055 * t))],
  }
}

function wingPolys(): Motif {
  const wing: Polys = [0, 1, 2, 3].map((i) => {
    const y = 0.42 - i * 0.27
    const reach = 1 - i * 0.17
    return [...smooth([[0.14, y - 0.12], [reach * 0.55, y + 0.02], [reach, y + 0.36 - i * 0.05]], false, 7), ...smooth([[reach * 0.93, y + 0.1 - i * 0.03], [reach * 0.55, y - 0.18], [0.14, y - 0.32]], false, 7)]
  })
  return {
    name: 'Skyward Wings', faction: 'gale', main: [...wing, ...wing.map(flipX)],
    accent: [[[0, 0.62], [0.1, 0.1], [0, -0.92], [-0.1, 0.1]]],
  }
}

const BLADE: Pt[] = [...smooth([[0.02, 0.16], [0.02, 0.56], [0.34, 0.9], [0.86, 0.88]], false, 8), ...smooth([[0.86, 0.88], [0.56, 0.66], [0.42, 0.36], [0.16, 0.05]], false, 8)]

const ANVIL: Pt[] = [
  ...smooth([[-0.98, 0.16], [-0.72, -0.04], [-0.36, -0.14]], false, 6), [-0.2, -0.3], [-0.24, -0.52], [-0.5, -0.66], [-0.5, -0.86],
  [0.56, -0.86], [0.56, -0.66], [0.3, -0.52], [0.26, -0.3], [0.44, -0.12], [0.8, -0.1], [0.8, 0.2], [-0.4, 0.2], [-0.42, 0.16],
]

export const MOTIFS: Readonly<Record<MotifId, Motif>> = {
  ridge: {
    name: 'Three Summits', faction: 'stone',
    main: [[[-1, -0.56], [-0.52, 0.26], [-0.26, -0.1], [0.12, 0.86], [0.5, 0.06], [0.64, 0.24], [1, -0.56]], rect(-1, -0.8, 1, -0.68)],
    accent: [[[0.12, 0.86], [0.5, 0.06], [0.42, -0.56], [0.2, -0.56], [0.27, -0.02], [0.1, 0.24]], [[-0.52, 0.26], [-0.26, -0.1], [-0.3, -0.56], [-0.46, -0.56], [-0.42, -0.16]], [[0.64, 0.24], [1, -0.56], [0.74, -0.56]]],
  },
  keystone: {
    name: 'Keystone Arch', faction: 'stone',
    main: [
      ...[0, 1, 2, 4, 5, 6].map((i) => wedge(0.5, 0.94, (i * Math.PI) / 7 + 0.035, ((i + 1) * Math.PI) / 7 - 0.035)),
      ...[-1, 1].flatMap((k) => [0, 1].map((j) => rect(k < 0 ? -0.94 : 0.5, -0.46 - j * 0.42, k < 0 ? -0.5 : 0.94, -0.06 - j * 0.42))),
    ],
    accent: [[[-0.27, 1.02], [0.27, 1.02], [0.12, 0.38], [-0.12, 0.38]], rect(-0.24, -0.88, 0.24, -0.7)],
  },
  cairn: {
    name: 'Waymark Cairn', faction: 'stone',
    main: [stone(0, -0.68, 0.86, 0.24, 0.02), stone(-0.05, -0.2, 0.62, 0.2, -0.07), stone(0.06, 0.2, 0.44, 0.16, 0.09)],
    accent: [stone(0, 0.5, 0.27, 0.11, -0.12), stone(0.02, 0.8, 0.14, 0.16, 0.2)],
  },
  facet: {
    name: 'Cut Crystal', faction: 'stone',
    main: Array.from({ length: 6 }, (_, i): Pt[] => {
      const at = (r: number, k: number, g: number): Pt => {
        const a = Math.PI / 6 + ((i + k) * TAU) / 6 + (k ? -g : g)
        return [Math.cos(a) * r, Math.sin(a) * r]
      }
      return [at(0.96, 0, 0.035), at(0.96, 1, 0.035), at(0.52, 1, 0.065), at(0.52, 0, 0.065)]
    }),
    accent: [turn(star(0, 0, 3, 0.42, 0.42), 0)],
  },
  ember: { name: 'Living Ember', faction: 'flame', main: [flame(1)], accent: [flame(0.5, 0.02, -0.38)] },
  brazier: {
    name: 'Watch Brazier', faction: 'flame',
    main: [
      [...arc(0, -0.02, 0.72, Math.PI, TAU, 18)], rect(-0.86, 0.02, 0.86, 0.15),
      [[-0.34, -0.62], [-0.16, -0.7], [-0.44, -1], [-0.62, -1]], [[0.34, -0.62], [0.16, -0.7], [0.44, -1], [0.62, -1]], rect(-0.07, -0.98, 0.07, -0.7),
    ],
    accent: [flame(0.44, 0, 0.62), flame(0.24, -0.46, 0.44), flipX(flame(0.24, -0.46, 0.44))],
  },
  sunburst: {
    name: 'Forge Sun', faction: 'flame',
    main: [
      ...Array.from({ length: 12 }, (_, i): Pt[] => {
        const long = i % 2 === 0
        const half = long ? 0.13 : 0.09
        return turn([[-half, 0.5], [0, long ? 1 : 0.8], [half, 0.5]], (i * TAU) / 12)
      }),
      circle(0, 0, 0.42), circle(0, 0, 0.3),
    ],
    accent: [circle(0, 0, 0.2)],
  },
  anvil: { name: 'Anvil and Sparks', faction: 'flame', main: [ANVIL], accent: [star(0.06, 0.66, 4, 0.36, 0.09), star(-0.5, 0.56, 4, 0.2, 0.05), star(0.6, 0.52, 4, 0.2, 0.05)] },
  feather: featherPolys(),
  pinwheel: { name: 'Gale Wheel', faction: 'gale', main: [0, 1, 2, 3].map((i) => turn(BLADE, (i * TAU) / 4)), accent: [circle(0, 0, 0.13)] },
  wings: wingPolys(),
  streamers: {
    name: 'Long Winds', faction: 'gale',
    main: [
      ribbon([[-0.95, 0.42], [-0.4, 0.62], [0.2, 0.4], [0.9, 0.7]], taper(0.24)),
      ribbon([[-0.8, -0.56], [-0.3, -0.36], [0.3, -0.6], [0.98, -0.3]], taper(0.24)),
    ],
    accent: [ribbon([[-1, -0.1], [-0.45, 0.14], [0.2, -0.12], [1, 0.2]], taper(0.2))],
  },
  breaker: {
    name: 'Breaking Wave', faction: 'tide',
    main: [
      ribbon([[-1, -0.5], [-0.62, -0.3], [-0.34, 0.2], [0.06, 0.62], [0.56, 0.6], [0.78, 0.2], [0.56, -0.1], [0.3, 0.04], [0.36, 0.26]], (t) => 0.34 - 0.27 * t, 12),
      [[-0.94, -0.62], ...smooth([[-0.5, -0.5], [-0.05, 0.08], [0.1, -0.24], [0.44, -0.46], [0.98, -0.62]], false, 8)],
    ],
    accent: [ribbon([[-1, -0.82], [-0.5, -0.74], [0, -0.84], [0.5, -0.74], [1, -0.82]], () => 0.11)],
  },
  dewdrop: {
    name: 'Deepwater Drop', faction: 'tide', main: [drop(0.78, 0, 0.24), [...arc(0, -0.52, 0.9, Math.PI * 1.17, Math.PI * 1.83, 18), ...arc(0, -0.34, 0.88, Math.PI * 1.81, Math.PI * 1.19, 18)].map(([x, y]): Pt => [x, y * 0.72 - 0.0])],
    accent: [ribbon([[-0.26, 0.12], [-0.27, -0.12], [-0.1, -0.3], [0.1, -0.3]], taper(0.12))],
  },
  shell: {
    name: 'Tidal Shell', faction: 'tide',
    main: Array.from({ length: 7 }, (_, i): Pt[] => {
      const a = Math.PI / 2 + (i - 3) * 0.335
      const reach = 1.5 - Math.abs(i - 3) * 0.14
      const from = 0.36
      const p = (r: number, da: number): Pt => [Math.cos(a + da) * r, -0.8 + Math.sin(a + da) * r]
      return [p(from, -0.11), ...Array.from({ length: 9 }, (_, k): Pt => p(reach + 0.13 * Math.sin((k / 8) * Math.PI), -0.142 + (0.284 * k) / 8)), p(from, 0.11)]
    }),
    accent: [[[-0.44, -0.64], [-0.2, -0.54], [0.2, -0.54], [0.44, -0.64], [0.3, -0.94], [-0.3, -0.94]]],
  },
  trident: {
    name: 'Harbour Trident', faction: 'tide',
    main: [
      rect(-0.065, -1, 0.065, 0.62), [[-0.19, 0.6], [0, 1.02], [0.19, 0.6], [0, 0.68]],
      ...[1, -1].map((k) => ribbon([[0, -0.16], [0.4 * k, -0.06], [0.56 * k, 0.24], [0.54 * k, 0.56]], () => 0.13)),
      ...[1, -1].map((k): Pt[] => [[0.36 * k, 0.5], [0.55 * k, 0.9], [0.72 * k, 0.5], [0.54 * k, 0.58]]),
    ],
    accent: [rect(-0.2, -0.36, 0.2, -0.26), circle(0, -0.16, 0.12)],
  },
}
export const MOTIF_IDS = Object.keys(MOTIFS) as MotifId[]

export type FrameId = 'none' | 'ring' | 'lozenge'
export const FRAMES: Readonly<Record<FrameId, string>> = { none: 'None', ring: 'Ring', lozenge: 'Lozenge' }
export const FRAME_IDS = Object.keys(FRAMES) as FrameId[]

/** What goes round an emblem, and how much smaller the emblem is inside it. */
export function framePolys(id: FrameId): { polys: Polys; inner: number } {
  if (id === 'ring') return { polys: [...ring(0, 0, 1.2, 0.1), ...ring(0, 0, 1.05, 0.03)], inner: 0.78 }
  if (id === 'lozenge') {
    const l = (r: number): Pt[] => [[0, r * 1.22], [r, 0], [0, -r * 1.22], [-r, 0]]
    return { polys: [l(1.32), l(1.2), l(1.13), l(1.09)], inner: 0.64 }
  }
  return { polys: [], inner: 1 }
}

/** Polygons as an SVG path (for buttons), y turned if they point up. */
export function svgPath(polys: Polys, up = false): string {
  const n = (v: number): string => String(Math.round(v * 1000) / 1000)
  return polys.map((p) => `M${p.map(([x, y]) => `${n(x)} ${n(up ? -y : y)}`).join('L')}Z`).join('')
}
