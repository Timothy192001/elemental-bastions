// Paints the standards' cloth (pure): one faction's cut, dyed and embroidered, once for each sign it can show. All in one
// picture, a row a faction and a column a sign, so every standard on the field is one draw call.
import { DistanceField, emblemShapes } from '../../bases/city-details/banners-emblems-water/emblems.ts'
import { FACTION_IDS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { LOOKS } from '../city-banner-cloth-sway/looks.ts'

/** m: along the wind, and high; as the old pennants */
export const CLOTH = [1.25, 0.66] as const
/** One cloth in the picture (pixels), and the bare margin round it that keeps neighbours apart when it is drawn small. */
export const CELL = { w: 256, h: 128, edge: 4 } as const
/** Its columns: the faction's emblem while no order has been given, then `TACTICS`' own: wall, wedge, loose. */
export const SIGNS = 4
export const PICTURE = [CELL.w * SIGNS, CELL.h * FACTION_IDS.length] as const

const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const step = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const band = (v: number, half: number, soft: number): number => 1 - step(half - soft, half + soft, Math.abs(v))
const off = (v: number): number => Math.abs(v - Math.round(v))
const bytes = (hex: string): readonly number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** Is there cloth? `s` 0 at the pole .. 1, `y` -0.5 at the foot .. 0.5. Each faction keeps the cut its pennants had. */
export function cut(faction: FactionId, s: number, y: number): boolean {
  if (s < 0 || s > 1 || Math.abs(y) > 0.5) return false
  const h = Math.abs(y)
  if (faction === 'stone') return s < (h > 0.3 || h < 0.1 ? 1 : 0.85)
  if (faction === 'flame') return s < 0.6 + h * 0.8
  if (faction === 'gale') return h < (1 - s) * 0.62
  return s < 0.91 + 0.08 * Math.sin(y * 13)
}

/** Metres to the cloth's end at each pixel, 0 where there is none (the pole's side is no end). */
function room(faction: FactionId): Float32Array {
  const { w, h } = CELL
  const d = new Float32Array(w * h)
  const px = CLOTH[0] / (w - CELL.edge * 2)
  const py = CLOTH[1] / (h - CELL.edge * 2)
  const pd = Math.sqrt(px * px + py * py)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const [s, y] = place(i, j)
    d[j * w + i] = cut(faction, Math.max(0, s), y) ? 9 : 0
  }
  const pass = (i: number, j: number, dir: 1 | -1): void => {
    const o = j * w + i
    if (!d[o]) return
    const near = (a: number, b: number, by: number): void => {
      if (a < 0 || b < 0 || b >= h) return
      d[o] = Math.min(d[o], (a >= w ? 0 : d[b * w + a]) + by)
    }
    near(i - dir, j, px)
    near(i, j - dir, py)
    near(i - dir, j - dir, pd)
    near(i + dir, j - dir, pd)
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) pass(i, j, 1)
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) pass(i, j, -1)
  return d
}

/** Where a pixel lies on the cloth. Rows run up, as a texture's do. */
const place = (i: number, j: number): [s: number, y: number] => [
  (i + 0.5 - CELL.edge) / (CELL.w - CELL.edge * 2), (j + 0.5 - CELL.edge) / (CELL.h - CELL.edge * 2) - 0.5,
]

/** Where the sign sits: metres from the pole, and the round field it is sewn on. */
export const SIGN = { at: 0.36, round: 0.215 } as const

/** Metres to the edge of a sign, below 0 inside it; `x`, `y` from its middle. */
function signs(faction: FactionId): readonly ((x: number, y: number) => number)[] {
  const emblem = new DistanceField(emblemShapes(faction), 96)
  const shield = (x: number, y: number): number => Math.max(Math.abs(x) - 0.047, y - 0.09, Math.abs(x) * 0.85 - y * 0.55 - 0.066)
  const chevron = (x: number, y: number): number => Math.max((Math.abs(x + Math.abs(y) * 0.72 - 0.045) - 0.032) * 0.81, Math.abs(y) - 0.145)
  const man = (x: number, y: number): number => Math.sqrt(x * x + y * y) - 0.047
  return [
    (x, y) => emblem.at(x / 0.165, y / 0.165) * 0.165,
    // three shields side by side, two points of a wedge, three men apart
    (x, y) => Math.min(shield(x - 0.115, y), shield(x, y), shield(x + 0.115, y)),
    (x, y) => Math.min(chevron(x - 0.035, y), chevron(x + 0.075, y)),
    (x, y) => Math.min(man(x - 0.085, y), man(x + 0.075, y - 0.1), man(x + 0.075, y + 0.1)),
  ]
}

/** Soft noise over a small grid. */
function noise(rnd: () => number): (x: number, y: number) => number {
  const n = 32
  const g = Float32Array.from({ length: n * n }, rnd)
  return (x, y) => {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const a = step(0, 1, x - i)
    const b = step(0, 1, y - j)
    const at = (p: number, q: number): number => g[(q & (n - 1)) * n + (p & (n - 1))]
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  }
}

/** Paints one faction's row into the picture (`PICTURE`, RGBA, rows run up). */
export function paintRow(picture: Uint8Array, faction: FactionId): void {
  const look = LOOKS[faction]
  const [field, thread, gold, dust] = [look.field, look.thread, look.gold, look.dust].map(bytes)
  const row = FACTION_IDS.indexOf(faction)
  const far = room(faction)
  const all = signs(faction)
  const cloud = noise(makeRng(9100 + row))
  const c = [0, 0, 0]
  const lay = (to: readonly number[], k: number, shade = 1): void => {
    if (k > 0) for (let q = 0; q < 3; q++) c[q] += (to[q] * shade - c[q]) * k
  }
  const { w, h } = CELL
  const soft = 0.004
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const [s, v] = place(i, j)
    const x = s * CLOTH[0]
    const y = v * CLOTH[1]
    const d = far[j * w + i]
    // the dyed field: threads, slubs, weather, and a lozenge damask, tone in tone
    const slub = cloud(x * 9, y * 90) - 0.5
    const worn = cloud(x * 5 + 7, y * 5) - 0.5
    const lozenge = band(Math.max(off(x / 0.11 + y / 0.11), off(x / 0.11 - y / 0.11)) - 0.36, 0.05, 0.03)
    const tone = 0.96 + ((i ^ j) & 1) * 0.07 + slub * 0.2 + worn * 0.34 + lozenge * 0.16
    for (let q = 0; q < 3; q++) c[q] = field[q] * tone
    // dust and sun where it whips about
    lay(dust, step(0.55, 1, s) * clamp(0.22 + worn) * 0.5)
    // a stripe of the faction's thread that runs along its cut, and the braid outside it with a stitched hem
    lay(thread, band(d - 0.092, 0.008, soft), 0.9 + slub * 0.4)
    lay(field, 1 - step(0.052, 0.06, d), 0.42)
    lay(gold, band(d - 0.034, 0.015, soft), 0.62 + 0.4 * (0.5 + 0.5 * Math.cos((x + y) * 210)))
    // the sleeve the pole goes through
    lay(field, 1 - step(0.045, 0.05, x), 0.5)
    lay(gold, band(x - 0.055, 0.007, soft), 0.85)
    // the round the sign is sewn on
    const dx = x - SIGN.at
    const r = Math.sqrt(dx * dx + y * y)
    lay(field, 1 - step(SIGN.round - soft, SIGN.round, r), 0.36 + slub * 0.1)
    lay(gold, band(r - SIGN.round, 0.011, soft), 0.7 + 0.34 * (0.5 + 0.5 * Math.cos(Math.atan2(y, dx) * 60)))
    // the end is frayed; under a hole the colour goes on, or its rim would be drawn dark
    const there = d > 0.013 * cloud(x * 60, y * 60) ? 255 : 0
    for (let n = 0; n < SIGNS; n++) {
      const e = r < SIGN.round ? all[n](dx, y) : 1
      const on = 1 - step(-soft, soft, e)
      const cord = band(e - 0.006, 0.005, soft)
      const satin = 0.94 + 0.1 * Math.sin((x * 0.6 + y) * 420)
      const o = ((row * h + j) * PICTURE[0] + n * w + i) * 4
      for (let q = 0; q < 3; q++) {
        const light = n ? 0.35 * thread[q] + 0.65 * [246, 226, 178][q] : thread[q]
        const under = c[q] + (gold[q] * 0.7 - c[q]) * cord * 0.8
        picture[o + q] = Math.max(0, Math.min(255, under + (light * satin - under) * on))
      }
      picture[o + 3] = there
    }
  }
}
