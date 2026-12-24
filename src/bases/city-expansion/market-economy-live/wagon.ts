// A caravan's wagon, joiner's work throughout: a planked bed on two axles, spoked wheels with iron tyres, hoops and
// canvas, a pole with a yoke, a tailgate that is let down as a counter. Metres; the numbers are `WAGON`'s (route.ts).
import type { FactionId } from '../../core/index.ts'
import { WAGON } from './route.ts'
import { Workshop, type Parts } from './shapes.ts'
import { CARAVAN_THEMES } from './theme.ts'

const { half, floor, side, back, front, base, rear, fore } = WAGON
const TOP = floor + side
/** The tailgate's hinge, in the wagon's own space. */
export const HINGE = { y: floor, z: back } as const

/** The bed with its running gear, hoops, lamps and tools: everything that does not turn. */
export function chassis(faction: FactionId, seed: number): Parts {
  const t = CARAVAN_THEMES[faction]
  const w = new Workshop(seed)
  const long = front - back, mid = (front + back) / 2
  // floor boards along the bed, over cross bearers and two long sills
  for (let i = 0; i < 7; i++) w.box('wood', t.wood, [half * 2 / 7 - 0.006, 0.032, long], [-half + (i + 0.5) * (half * 2 / 7), floor - 0.016, mid], { vary: 0.16 })
  for (const z of [back + 0.12, 0, 0.9, base, front - 0.12]) w.box('wood', t.woodDark, [half * 2 + 0.1, 0.07, 0.08], [0, floor - 0.067, z])
  for (const x of [-0.42, 0.42]) w.box('wood', t.woodDark, [0.09, 0.1, long - 0.1], [x, floor - 0.15, mid])
  // rear axle on its bolster; the front one turns (see `pole`)
  w.box('wood', t.woodDark, [rear.x * 2 - 0.12, 0.13, 0.13], [0, rear.r, 0])
  w.box('wood', t.wood, [half * 2 - 0.1, floor - 0.2 - rear.r - 0.06, 0.14], [0, (floor - 0.2 + rear.r + 0.06) / 2, 0])
  w.box('wood', t.wood, [half * 2 - 0.2, 0.09, 0.16], [0, floor - 0.24, base])
  for (const x of [-1, 1]) {
    w.tube('metal', t.metal, [[x * 0.42, rear.r, 0.02], [x * 0.3, rear.r + 0.03, 0.8], [x * 0.12, floor - 0.27, base - 0.1]], 0.018, 6)
    // sides
    const X = x * (half + 0.018)
    if (t.sides === 'slats') {
      for (let i = 0; i < 4; i++) w.box('wood', t.wood, [0.024, 0.074, long], [X, floor + 0.055 + i * 0.112, mid], { vary: 0.16 })
    } else if (t.sides === 'lapped') {
      for (let i = 0; i < 4; i++) w.box('wood', i % 2 ? t.wood : t.clothB, [0.024, 0.135, long], [X + x * 0.008, floor + 0.06 + i * 0.112, mid], { turn: [0, 0, x * -0.13], vary: 0.1 })
    } else {
      for (let i = 0; i < 3; i++) w.box('wood', t.wood, [0.03, side / 3 - 0.005, long], [X, floor + (i + 0.5) * (side / 3), mid], { vary: 0.16 })
    }
    if (t.sides === 'plates') for (let i = 0; i < 4; i++) {
      const z = back + 0.42 + i * 0.82
      w.box('metal', t.metal, [0.012, side - 0.1, 0.56], [X + x * 0.02, floor + side / 2, z], { edge: 0.005 })
      for (const dy of [-0.14, 0.14]) for (const dz of [-0.23, 0.23]) w.lathe('metal', t.bright, [[0.001, 0.02], [0.02, 0.012], [0.024, 0]], [X + x * 0.026, floor + side / 2 + dy, z + dz], 6)
    }
    w.box('wood', t.woodDark, [0.055, 0.045, long + 0.06], [X, TOP + 0.02, mid])
    // stakes with their iron staples, and a hoop's foot in each
    for (const z of hoops()) {
      w.box('wood', t.woodDark, [0.045, side + 0.14, 0.07], [X + x * 0.036, floor + side / 2 - 0.05, z])
      for (const y of [floor + 0.09, TOP - 0.09]) w.box('metal', t.metal, [0.014, 0.03, 0.115], [X + x * 0.062, y, z], { edge: 0.004 })
    }
    // (irons for the water keg and the bucket)
    w.box('metal', t.metal, [0.03, 0.2, 0.03], [x * (half + 0.05), floor - 0.1, 1.2])
  }
  w.lathe('wood', t.wood, [[0.001, 0], [0.115, 0], [0.145, 0.15], [0.145, 0.22], [0.115, 0.37], [0.001, 0.37]], [half + 0.2, floor - 0.36, 1.2], 12)
  for (const y of [0.06, 0.29]) w.lathe('metal', t.metal, [[0.131, y], [0.137, y], [0.139, y + 0.03], [0.133, y + 0.03]], [half + 0.2, floor - 0.36, 1.2], 12)
  w.lathe('wood', t.woodDark, [[0.001, 0], [0.1, 0], [0.13, 0.25], [0.118, 0.25], [0.09, 0.03], [0.001, 0.03]], [-half - 0.2, floor - 0.36, 1.2], 12)
  w.tube('ware', 0x8d7650, arc(9, (a) => [-half - 0.2, floor - 0.12 + Math.sin(a) * 0.17, 1.2 + Math.cos(a) * 0.125]), 0.008, 5)
  // front board, the driver's bench on two irons, a foot rest
  w.box('wood', t.wood, [half * 2 + 0.03, side, 0.032], [0, floor + side / 2, front - 0.01], { grain: 'x' })
  w.box('wood', t.wood, [half * 2 - 0.1, 0.04, 0.34], [0, TOP + 0.06, front - 0.16], { grain: 'x' })
  w.box('wood', t.woodDark, [half * 2 - 0.1, 0.03, 0.24], [0, floor - 0.08, front + 0.16], { turn: [-0.45, 0, 0], grain: 'x' })
  // hoops of split ash, and the ridge pole they are lashed to
  for (const z of hoops()) w.tube('wood', t.wood, arc(17, (a) => coverAt(faction, a / Math.PI, z, 0.95)), 0.017, 6)
  w.tube('wood', t.woodDark, [0, 1, 2, 3, 4, 5, 6].map((i) => { const z = HOOP_BACK + (i / 6) * HOOP_LONG, p = coverAt(faction, 0.5, z, 0.915); return [0, p[1], z] as const }), 0.02, 6)
  // lamps at the back corners and by the bench
  for (const [x, z] of [[-half - 0.1, back + 0.02], [half + 0.1, back + 0.02], [half + 0.1, front - 0.1]] as const) lamp(w, faction, x, TOP + 0.16, z)
  // the house's pennon on a mast at the back
  const mast = TOP + 1.75, mx = -half + 0.02, mz = back + 0.1
  w.tube('wood', t.woodDark, [[mx, floor, mz], [mx, mast, mz]], [0.022, 0.014], 7)
  w.lathe('metal', t.bright, [[0.001, 0], [0.022, 0.01], [0.03, 0.04], [0.012, 0.09], [0.001, 0.15]], [mx, mast - 0.01, mz], 8)
  const len = faction === 'gale' ? 1.25 : 0.8, tall = faction === 'gale' ? 0.3 : 0.42
  w.sheet('cloth', 14, 8, (u, k) => [mx + 0.03 * Math.sin(u * 7) * u, mast - 0.08 - tall * k * (1 - 0.72 * u) - 0.14 * u - tall * 0.36 * u, mz - 0.015 - u * len],
    (u, k) => (k < 0.125 || k > 0.875 || u > 0.93 ? t.trim : Math.abs(u - 0.32) / 0.18 + Math.abs(k - 0.5) / 0.36 < 1 ? t.clothA : t.clothB), { crisp: true, loose: (u) => u * 2.2, uv: (u, k) => [u * len, k * tall] })
  // canvas over the hoops, on its own cloth
  const c = t.cover
  const lo = c.open * 0.42, hi = 1 - lo
  w.sheet('cloth', 28, 36, (u, k) => {
    const z = HOOP_BACK - 0.1 + k * (HOOP_LONG + 0.2)
    const between = Math.sin((((z - HOOP_BACK) / HOOP_LONG) * (HOOPS - 1)) * Math.PI) ** 2
    const s = lo + (hi - lo) * u
    const p = coverAt(faction, 1 - s, z, 1 + c.belly * between * Math.sin(s * Math.PI))
    // scalloped hem
    const hem = Math.max(0, 1 - Math.min(u, 1 - u) * 16) * 0.035 * Math.abs(Math.sin(k * Math.PI * 9))
    return [p[0], p[1] - hem, p[2]]
  }, (u, k) => {
    if (u < 0.07 || u > 0.93 || k < 0.028 || k > 0.972) return t.trim
    return Math.floor(k * 12) % c.stripe === 0 ? t.clothB : t.clothA
  }, { crisp: true, uv: (u, k) => [u * 2.6, k * 2.5], loose: (u, k) => 0.12 + (Math.min(u, 1 - u) < 0.1 ? 0.4 : 0) + (k < 0.03 || k > 0.97 ? 0.3 : 0) })
  // cloth that is rolled up lies along the hem
  if (c.open > 0.15) for (const x of [lo, hi]) {
    w.tube('cloth', t.clothB, Array.from({ length: 9 }, (_, i) => { const z = HOOP_BACK - 0.08 + (i / 8) * (HOOP_LONG + 0.16), p = coverAt(faction, 1 - x, z, 1.02); return [p[0], p[1] - 0.02, p[2]] as const }), [0.03, 0.05, 0.046, 0.052, 0.045, 0.052, 0.046, 0.05, 0.03], 8)
  }
  return w.build()
}

const HOOPS = 5
const HOOP_BACK = back + 0.1
const HOOP_LONG = 2.52
const hoops = (): number[] => Array.from({ length: HOOPS }, (_, i) => HOOP_BACK + (i / (HOOPS - 1)) * HOOP_LONG)

type V3 = readonly [number, number, number]
const arc = (n: number, at: (a: number) => V3): V3[] => Array.from({ length: n }, (_, i) => at((i / (n - 1)) * Math.PI))

/** A point of the cover's skin: `s` runs 0 to 1 from the left hem over the ridge; `k` 1 is the skin itself. */
function coverAt(faction: FactionId, s: number, z: number, k: number): V3 {
  const c = CARAVAN_THEMES[faction].cover
  const a = s * Math.PI
  const e = ((z - HOOP_BACK) / HOOP_LONG) * 2 - 1
  const x = Math.cos(a), y = Math.sin(a)
  // a pointed ridge narrows early, a flat one late; the walls stand up from the sides first
  const wide = Math.sign(x) * Math.abs(x) ** (c.peak > 1 ? 1 / (1 + (1 - y) * (c.peak - 1)) : 1)
  return [wide * (half + 0.055) * k, TOP + (y ** c.peak * c.height + c.ends * e * e * y) * k, z]
}

function lamp(w: Workshop, faction: FactionId, x: number, y: number, z: number): void {
  const t = CARAVAN_THEMES[faction]
  // an iron crane up from the rail
  const foot = Math.sign(x) * (half + 0.018)
  w.tube('metal', t.metal, [[foot, y - 0.18, z], [foot, y + 0.14, z], [foot + (x - foot) * 0.3, y + 0.215, z], [x, y + 0.225, z], [x, y + 0.165, z]], 0.0085, 6)
  w.lathe('metal', t.bright, [[0.001, 0.17], [0.018, 0.155], [0.055, 0.115], [0.055, 0.105], [0.001, 0.105]].reverse() as [number, number][], [x, y, z], 8)
  w.lathe('metal', t.metal, [[0.001, -0.015], [0.05, -0.015], [0.05, 0.005], [0.001, 0.005]], [x, y, z], 8)
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2; w.box('metal', t.metal, [0.007, 0.11, 0.007], [x + Math.cos(a) * 0.042, y + 0.055, z + Math.sin(a) * 0.042], { edge: 0.002 }) }
  w.lathe('glow', t.lamp, [[0.001, 0.006], [0.02, 0.01], [0.027, 0.04], [0.016, 0.075], [0.001, 0.1]], [x, y, z], 8, { vary: 0 })
}

/** The tailgate about its hinge: standing up at rest, turned back a quarter it is a counter. */
export function tailgate(faction: FactionId, seed: number): Parts {
  const t = CARAVAN_THEMES[faction]
  const w = new Workshop(seed)
  for (let i = 0; i < 3; i++) w.box('wood', t.wood, [half * 2 + 0.02, side / 3 - 0.005, 0.032], [0, (i + 0.5) * (side / 3), -0.018], { vary: 0.16, grain: 'x' })
  for (const x of [-0.5, 0, 0.5]) w.box('wood', t.woodDark, [0.07, side - 0.03, 0.03], [x, side / 2, -0.048])
  for (const x of [-0.5, 0.5]) {
    w.box('metal', t.metal, [0.045, 0.26, 0.008], [x, 0.14, 0.002], { edge: 0.003 })
    w.tube('metal', t.metal, [[x - 0.05, 0, -0.016], [x + 0.05, 0, -0.016]], 0.014, 7)
  }
  return w.build()
}

/** One wheel of radius 1 in the plane x = 0, its hub's face to +x. Scale it to size: `width` stays in the same proportion. */
export function wheel(faction: FactionId, seed: number): Parts {
  const t = CARAVAN_THEMES[faction]
  const w = new Workshop(seed)
  const spokes = 12, N = 36, W = 0.062
  const ring = (mat: 'wood' | 'metal', hex: number, prof: readonly V3[]): void => {
    w.sheet(mat, N, prof.length - 1, (u, k) => {
      const [x, r] = prof[Math.round(k * (prof.length - 1))], a = u * Math.PI * 2
      return [x, Math.cos(a) * r, Math.sin(a) * r]
    }, () => hex, { closed: true, uv: (u, k) => [k * 0.3, u * 6.28 * 0.8] })
  }
  const e = 0.008
  ring('wood', t.wood, [[-W, 0.87, 0], [-W, 0.95, 0]])
  ring('wood', t.wood, [[W, 0.95, 0], [W, 0.87, 0]])
  ring('wood', t.woodDark, [[W, 0.87, 0], [W - e, 0.86, 0], [-W + e, 0.86, 0], [-W, 0.87, 0]])
  ring('metal', t.metal, [[-W - 0.006, 0.955, 0], [-W - 0.006, 0.99, 0], [-W + e, 1, 0], [W - e, 1, 0], [W + 0.006, 0.99, 0], [W + 0.006, 0.955, 0]])
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
    // (dished: they lean out to the rim)
    w.tube('wood', t.wood, [[0.055, c * 0.13, s * 0.13], [0.03, c * 0.45, s * 0.45], [0, c * 0.88, s * 0.88]], [0.05, 0.036, 0.042], 7, { flat: 0.7, vary: 0.12 })
  }
  const hub: V3[] = [[-0.17, 0.001, 0], [-0.17, 0.1, 0], [-0.1, 0.13, 0], [0.04, 0.165, 0], [0.13, 0.14, 0], [0.24, 0.1, 0]]
  ring('wood', t.woodDark, hub)
  ring('metal', t.metal, [[-0.12, 0.128, 0], [-0.12, 0.142, 0], [-0.07, 0.152, 0], [-0.07, 0.14, 0]])
  ring('metal', t.metal, [[0.12, 0.14, 0], [0.12, 0.156, 0], [0.17, 0.142, 0], [0.17, 0.12, 0]])
  ring('metal', t.bright, [[0.22, 0.106, 0], [0.26, 0.106, 0], [0.285, 0.08, 0], [0.295, 0.001, 0]])
  return w.build()
}

/** The turning front: axle, pole, the yoke over both necks with its bows. The origin is on the ground under the axle. */
export function pole(faction: FactionId, seed: number): Parts {
  const t = CARAVAN_THEMES[faction]
  const w = new Workshop(seed)
  const Y = WAGON.yoke, r = fore.r
  w.box('wood', t.woodDark, [fore.x * 2 - 0.1, 0.12, 0.12], [0, r, 0])
  w.box('wood', t.wood, [0.62, floor - 0.29 - r - 0.06, 0.13], [0, (floor - 0.29 + r + 0.06) / 2, 0])
  w.lathe('metal', t.metal, [[0.001, 0], [0.2, 0], [0.2, 0.015], [0.001, 0.015]], [0, floor - 0.3, 0], 16)
  for (const x of [-1, 1]) w.tube('wood', t.woodDark, [[x * 0.3, r, -0.1], [x * 0.2, r + 0.02, 0.4], [x * 0.05, r + 0.08, 0.85]], 0.032, 7)
  w.tube('wood', t.wood, [[0, r + 0.02, -0.05], [0, r + 0.08, 0.85], [0, 0.86, 2], [0, 1.24, Y - 0.05], [0, 1.27, Y + 0.16]], [0.045, 0.045, 0.04, 0.036, 0.03], 9)
  // the beam dips over each neck and lies on it
  const beam = Array.from({ length: 21 }, (_, i) => { const x = -0.84 + i * 0.084; return [x, 1.485 + 0.045 * Math.cos((Math.abs(x) - WAGON.apart) * 7) * (Math.abs(x) > 0.08 ? 1 : 0.7), Y] as const })
  w.tube('wood', t.woodDark, beam, beam.map(([x]) => 0.05 - 0.012 * Math.abs(x)), 9)
  w.tube('metal', t.metal, arc(9, (a) => [0, 1.46 - Math.sin(a) * 0.17, Y + Math.cos(a) * 0.05]), 0.012, 6)
  for (const x of [-WAGON.apart, WAGON.apart]) {
    w.tube('wood', t.wood, arc(15, (a) => [x + Math.cos(a) * 0.205, 1.42 - Math.sin(a) ** 0.8 * 0.5, Y + Math.sin(a) * 0.05]), 0.016, 6)
    for (const k of [-0.205, 0.205]) w.lathe('metal', t.bright, [[0.001, 0], [0.022, 0], [0.022, 0.03], [0.001, 0.05]], [x + k, 1.535, Y], 7)
  }
  // a bell under the beam: one hears them come
  w.lathe('metal', t.bright, [[0.05, 0], [0.036, 0.05], [0.026, 0.08], [0.001, 0.09]], [0.16, 1.35, Y], 10)
  return w.build()
}
