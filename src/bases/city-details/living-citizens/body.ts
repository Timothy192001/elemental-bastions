// The citizens' bodies and clothes: one merged mesh per trade, worked out once from numbers. Rest pose: standing, arms down.
import type * as THREE from 'three'
import { Matrix4 } from 'three'
import type { CitizenRole } from './types.ts'
import type { CitizenTheme } from './look.ts'
import { buildBeard, buildHair, buildHead, buildHood } from './head.ts'
import { Mesher, only, smooth, type Paint, type Skin, type SkinOf, type SlotName, type V } from './mesher.ts'

const paint = (slot: SlotName, layer: Paint['layer'], rough: number, metal = 0, glow = 0): Paint => ({ slot, layer, rough, metal, glow })
const TUNIC = paint('tunic', 'weave', 0.88), UNDER = paint('under', 'weave', 0.9), OUTER = paint('outer', 'wool', 0.93), TRIM = paint('trim', 'weave', 0.62, 0.12)
const HIDE = paint('leather', 'hide', 0.62), STEEL = paint('metal', 'metal', 0.42, 0.78), BRASS = paint('trim', 'metal', 0.38, 0.8), WOOD = paint('wood', 'grain', 0.68)
/** Trousers that are left off under a long robe, where nobody sees them. */
const LEGS = paint('legs', 'weave', 0.9)
const SKIN = paint('skin', 'skin', 0.62)

// --- which bones carry what

const torso: SkinOf = (_, y) => (y < 1.1 ? ['pelvis', 'spine', smooth(1.0, 1.1, y)] : y < 1.3 ? ['spine', 'chest', smooth(1.13, 1.27, y)] : ['chest', 'neck', smooth(1.45, 1.54, y)])
const armSkin = (s: 1 | -1): SkinOf => {
  const [u, f, h] = s === 1 ? (['armL', 'foreL', 'handL'] as const) : (['armR', 'foreR', 'handR'] as const)
  return (_, y): Skin => (y > 1.3 ? [u, 'chest', smooth(1.41, 1.47, y) * 0.55] : y > 1.0 ? [u, f, smooth(1.185, 1.095, y)] : [f, h, smooth(0.905, 0.875, y)])
}
const legSkin = (s: 1 | -1): SkinOf => {
  const [t, k, f] = s === 1 ? (['thighL', 'shinL', 'footL'] as const) : (['thighR', 'shinR', 'footR'] as const)
  return (_, y): Skin => (y > 0.7 ? [t, 'pelvis', smooth(0.86, 0.98, y)] : y > 0.28 ? [t, k, smooth(0.55, 0.43, y)] : [k, f, smooth(0.15, 0.07, y)])
}
/** Cloth below the belt swings with whichever leg is under it. */
const skirt: SkinOf = (x, y, z) => {
  if (y > 0.985) return ['pelvis', 'spine', smooth(1.0, 1.1, y)]
  const a = Math.abs(Math.atan2(x, z)), side = x >= 0 ? 'skirtL' : 'skirtR'
  return a < Math.PI / 2 ? ['skirtF', side, smooth(0.35, 1.35, a)] : ['skirtB', side, smooth(0.35, 1.35, Math.PI - a)]
}
const cloak: SkinOf = (_, y) => (y > 1.32 ? ['chest', 'cloakUp', smooth(1.42, 1.32, y)] : ['cloakUp', 'cloakLow', smooth(1.2, 0.8, y)])

interface Detail {
  fine: boolean
  /** columns: body, limb, cloth with folds */
  body: number
  limb: number
  cloth: number
}

// --- shared parts

const folds = (d: Detail, n: number, from: number, depth: number, low: number): ((a: number, y: number) => number) => {
  const k = d.fine ? n : Math.round(n * 0.7)
  return (a, y) => {
    const t = smooth(from, low, y)
    return t * depth * (Math.cos(a * k + Math.sin(a * 2 + 0.7) * 0.8) * 0.75 + Math.cos(a * (k >> 1) + 2) * 0.45)
  }
}
const inFolds = (push: (a: number, y: number) => number, depth: number) => (a: number, y: number): number => 1 - Math.max(0, -push(a, y) / depth) * 0.45

type Ring = readonly [number, number, number, number?]
const TRUNK: readonly Ring[] = [
  [1.475, 0.066, 0.064, -0.012], [1.455, 0.092, 0.072, -0.014], [1.435, 0.138, 0.086, -0.012], [1.405, 0.172, 0.102, -0.006], [1.36, 0.178, 0.114, 0.0], [1.3, 0.172, 0.118, 0.003],
  [1.24, 0.163, 0.114, 0.003], [1.17, 0.153, 0.108, 0.002], [1.1, 0.15, 0.105, 0.001], [1.04, 0.156, 0.109, 0], [0.98, 0.166, 0.116, -0.002],
]

function trunk(m: Mesher, d: Detail, p: Paint, out = 0, o: { from?: number; to?: number } = {}): void {
  const rings = TRUNK.filter((r) => r[0] <= (o.from ?? 9) && r[0] >= (o.to ?? 0)).map((r): Ring => [r[0], r[1] + out, r[2] + out, r[3]])
  // Drawn in at the belt: soft creases above it and slanting ones from the shoulders.
  const push = (a: number, y: number): number =>
    0.0045 * smooth(1.26, 1.1, y) * Math.cos(a * 11 + y * 22) + 0.0035 * smooth(1.18, 1.34, y) * Math.cos(a * 5 + y * 46) * smooth(1.45, 1.38, y)
  m.loft(rings, d.body, { paint: p, skin: torso, push, between: d.fine ? 2 : 1, open: (a, y) => (1 - 0.35 * smooth(1.42, 1.3, y) * smooth(0.75, 1.4, Math.abs(Math.sin(a)) * 1.45)) * inFolds(push, 0.012)(a, y) })
  m.loft([[1.5, 0.049, 0.05, -0.01], [1.44, 0.056, 0.058, -0.012]], d.limb, { paint: SKIN, skin: torso })
  m.loft([[1.56, 0.047, 0.05, -0.012], [1.52, 0.048, 0.051, -0.014], [1.485, 0.051, 0.053, -0.013], [1.45, 0.06, 0.058, -0.012]], d.limb, { paint: SKIN, skin: torso, open: (_, y) => 0.55 + smooth(1.54, 1.48, y) * 0.3 })
}

/** Crossed lapels and a collar band: the left side lies over the right. */
function lapels(m: Mesher, d: Detail, p: Paint, out: number, low = 1.045): void {
  const n = d.fine ? 9 : 6
  for (const s of [-1, 1]) {
    const line: V[] = []
    for (let i = 0; i <= n; i++) {
      // From behind the neck, over the collar bone, down to the other hip.
      const t = i / n
      const y = 1.487 - Math.pow(Math.max(0, (t - 0.22) / 0.78), 1.1) * (1.487 - low)
      const a = t < 0.22 ? Math.PI * (1 - (t / 0.22) * 0.62) * s : (Math.PI * 0.38 * (1 - (t - 0.22) / 0.78) - 0.13 * ((t - 0.22) / 0.78)) * s
      const r = ringAt(TRUNK, y), lift = out + (s === 1 ? 0.007 : 0.003)
      line.push([Math.sin(a) * (r[0] + lift) * (t < 0.3 ? 0.98 : 1), y, r[2] + Math.cos(a) * (r[1] + lift)])
    }
    m.tube(line, (v) => 0.0135 + v * 0.004, d.fine ? 7 : 5, p, torso, 0.42)
  }
}

function ringAt(rings: readonly Ring[], y: number): [number, number, number] {
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i], b = rings[i + 1]
    if (y <= a[0] && y >= b[0]) {
      const k = (a[0] - y) / (a[0] - b[0])
      return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, (a[3] ?? 0) + ((b[3] ?? 0) - (a[3] ?? 0)) * k]
    }
  }
  const e = y > rings[0][0] ? rings[0] : rings[rings.length - 1]
  return [e[1], e[2], e[3] ?? 0]
}

function belt(m: Mesher, d: Detail, p: Paint, o: { y?: number; high?: number; out?: number; buckle?: boolean; ends?: Paint } = {}): void {
  const y = o.y ?? 1.03, h = o.high ?? 0.026, out = o.out ?? 0.008, r = ringAt(TRUNK, y)
  m.loft([[y + h, r[0] + out - 0.006, r[1] + out - 0.006], [y + h * 0.75, r[0] + out + 0.004, r[1] + out + 0.004], [y - h * 0.75, r[0] + out + 0.005, r[1] + out + 0.005], [y - h, r[0] + out - 0.005, r[1] + out - 0.005]],
    d.body, { paint: p, skin: torso, push: (a, q) => (p.layer === 'hide' ? 0 : 0.0025 * Math.sin(q * 260 + Math.sin(a * 2) * 2)) })
  const z = r[2] + r[1] + out
  if (o.buckle) {
    m.block([0, y, z + 0.006], [0.024, h * 1.05, 0.004], 0.003, BRASS, torso)
    m.block([0, y, z + 0.01], [0.013, h * 0.55, 0.003], 0.002, HIDE, torso)
  }
  if (o.ends) {
    // A knot and two hanging ends.
    m.ball([0.05, y, z + 0.004], [0.022, 0.018, 0.014], 5, 7, o.ends, torso)
    for (const s of [0, 1]) {
      m.grid({
        rows: 5, cols: 2, paint: (v) => (v > 0.86 ? TRIM : o.ends!), skin: skirt, size: [0.05, 0.28],
        at: (u, v) => [0.05 + (u - 0.5) * (0.036 + v * 0.018) + (s ? 0.028 : -0.02) * v, y - 0.01 - v * (s ? 0.27 : 0.21), z + 0.012 + 0.012 * v + Math.sin(v * 5 + s) * 0.004 + (u - 0.5) * 0.008],
      })
    }
  }
}

function sleeve(m: Mesher, d: Detail, s: 1 | -1, p: Paint, o: { wide?: number; to?: number; cuff?: Paint; out?: number } = {}): void {
  const to = o.to ?? 0.9, w = o.wide ?? 0, out = o.out ?? 0, skin = armSkin(s)
  const r = (y: number): number => 0.057 - smooth(1.4, 1.14, y) * 0.013 - smooth(1.14, 0.9, y) * 0.01 + w * smooth(1.3, 0.92, y) + out
  const ys = [1.4, 1.36, 1.3, 1.24, 1.19, 1.16, 1.14, 1.12, 1.09, 1.03, 0.97, 0.93, 0.9].filter((y) => y > to + 0.005)
  const rings: Ring[] = [[1.45, 0, 0, -0.012], [1.446, 0.024, 0.03, -0.012], [1.434, 0.041, 0.047, -0.012], [1.415, 0.051, 0.055, -0.012], ...ys.map((y): Ring => [y, r(y), r(y) * 1.06, -0.012]), [to, r(to), r(to) * 1.06, -0.012], [to - 0.003, r(to) - 0.006, r(to) - 0.006, -0.012], [to + 0.03, r(to) - 0.01, r(to) - 0.01, -0.012]]
  m.loft(rings, d.limb, {
    x: 0.188 * s, skin, paint: p,
    push: (a, y) => (y > 1.41 ? 0 : Math.sin(y * 105 + Math.sin(a + s) * 1.6) * 0.0032 * smooth(0, 0.02, Math.abs(y - to)) + Math.cos(a * 4 + y * 20) * 0.0018),
    open: (a, y) => 1 - 0.4 * smooth(1.42, 1.3, y) * smooth(0.2, 1, -Math.sin(a) * s) * smooth(1.05, 1.25, y),
  })
  if (o.cuff) {
    const c = r(to)
    m.loft([[to + 0.036, c - 0.001, c * 1.06 - 0.001, -0.012], [to + 0.032, c + 0.006, c * 1.06 + 0.006, -0.012], [to + 0.002, c + 0.006, c * 1.06 + 0.006, -0.012], [to - 0.004, c - 0.004, c - 0.004, -0.012]], d.limb, { x: 0.188 * s, paint: o.cuff, skin })
  }
}

function bareArm(m: Mesher, d: Detail, s: 1 | -1, from: number): void {
  const rings: Ring[] = ([[1.2, 0.042, 0.045], [1.16, 0.0385, 0.042], [1.13, 0.0375, 0.042], [1.09, 0.041, 0.044], [1.05, 0.0415, 0.043], [0.98, 0.034, 0.035], [0.92, 0.0275, 0.03], [0.885, 0.0245, 0.029], [0.865, 0.02, 0.03]] as const)
    .filter((r) => r[0] <= from).map((r) => [r[0], r[1], r[2], -0.01] as const)
  m.loft(rings, d.limb, { x: 0.188 * s, paint: SKIN, skin: armSkin(s), between: d.fine ? 2 : 1 })
}

/** Strips of cloth wound round a limb. */
function wraps(m: Mesher, d: Detail, s: 1 | -1, limb: 'arm' | 'leg', p: Paint): void {
  const arm = limb === 'arm', x = (arm ? 0.188 : 0.092) * s, top = arm ? 1.075 : 0.4, low = arm ? 0.9 : 0.12
  const n = d.fine ? 14 : 8, rings: Ring[] = []
  for (let i = 0; i <= n; i++) {
    const y = top + (low - top) * (i / n), t = i / n
    const base = arm ? 0.0465 - t * 0.0135 : 0.071 + Math.sin(t * 2.4) * 0.006 - t * 0.014
    rings.push([y, base + (i % 2 ? 0.0032 : 0), base * 1.06 + (i % 2 ? 0.0032 : 0), arm ? -0.01 : -0.006 - Math.sin(t * 2.4) * 0.008])
  }
  m.loft(rings, d.limb, { x, paint: p, skin: arm ? armSkin(s) : legSkin(s), push: (a) => Math.sin(a) * 0.001, open: (_, y) => 0.82 + 0.18 * Math.cos(((y - top) / (low - top)) * n * Math.PI + Math.PI) })
}

/** A hand with its fingers: `curl` 0 open, 1 a fist. The palm faces the thigh, the thumb is in front. */
function hand(m: Mesher, d: Detail, s: 1 | -1, curl: number, glove?: Paint): void {
  const bone = only(s === 1 ? 'handL' : 'handR'), x = 0.188 * s, p = glove ?? SKIN, c = d.fine ? 8 : 6, z0 = -0.01
  m.loft([[0.897, 0.0195, 0.027, z0], [0.875, 0.0175, 0.032, z0 + 0.001], [0.845, 0.0155, 0.039, z0 + 0.003], [0.815, 0.0145, 0.041, z0 + 0.002], [0.798, 0.011, 0.037, z0 + 0.001], [0.792, 0, 0, z0]], c, { x, paint: p, skin: bone, square: 0.85 })
  const inward = -s
  const lengths = [0.07, 0.078, 0.072, 0.056]
  if (d.fine) {
    lengths.forEach((len, i) => {
      const z = z0 + 0.03 - i * 0.0195, line: V[] = [[x, 0.812, z]]
      let a = 0, px = x, py = 0.803
      line.push([px, py, z])
      for (let k = 0; k < 3; k++) {
        a += (0.12 + curl * [1.35, 1.6, 1.0][k]) * (1 + i * 0.05)
        const l = len * [0.45, 0.32, 0.23][k]
        px += Math.sin(a) * l * inward
        py -= Math.cos(a) * l
        line.push([px, py, z - i * 0.001 * k])
      }
      m.tube(line, (v) => 0.0088 - v * 0.002 - (v === 1 ? 0.003 : 0), 5, p, bone)
    })
  } else {
    const a = 0.15 + curl * 1.5
    m.tube([[x, 0.81, z0], [x, 0.8, z0], [x + Math.sin(a) * 0.034 * inward, 0.8 - Math.cos(a) * 0.034, z0], [x + (Math.sin(a) * 0.034 + Math.sin(a * 2) * 0.034) * inward, 0.8 - (Math.cos(a) + Math.cos(a * 2)) * 0.034, z0]], (v) => 0.0125 - v * 0.004, 6, p, bone, 2.9)
  }
  const t = curl
  m.tube([[x, 0.878, z0 + 0.018], [x + 0.008 * inward, 0.853, z0 + 0.038], [x + (0.014 + t * 0.014) * inward, 0.828, z0 + 0.046 - t * 0.004], [x + (0.018 + t * 0.026) * inward, 0.806 + t * 0.006, z0 + 0.046 - t * 0.018]], (v) => 0.0125 - v * 0.0045, d.fine ? 6 : 5, p, bone)
}

function leg(m: Mesher, d: Detail, s: 1 | -1, p: Paint, loose = 0.012): void {
  m.loft([[0.97, 0.08, 0.1, -0.004], [0.88, 0.083, 0.094, -0.004], [0.75, 0.074 + loose * 0.4, 0.083 + loose * 0.4, 0], [0.62, 0.064 + loose * 0.6, 0.07 + loose * 0.6, 0.002], [0.54, 0.057 + loose * 0.7, 0.062 + loose * 0.7, 0.004], [0.49, 0.055 + loose * 0.7, 0.062 + loose * 0.7, 0.006], [0.44, 0.055 + loose, 0.06 + loose, 0], [0.36, 0.057 + loose, 0.06 + loose, -0.008], [0.27, 0.05 + loose, 0.053 + loose, -0.006], [0.2, 0.044 + loose, 0.047 + loose, -0.004]],
    d.limb, { x: 0.092 * s, paint: p, skin: legSkin(s), between: d.fine ? 2 : 1, push: (a, y) => Math.sin(y * 62 + Math.sin(a) * 2) * 0.0035 * smooth(0.75, 0.4, y) + Math.cos(a * 5 + y * 9) * 0.002, open: (a, y) => 0.72 + 0.28 * smooth(0.95, 0.3, y) - 0.15 * smooth(0, 1, -Math.sin(a) * s) })
}

/** Soft boots with a turned-down top, a sole and a heel. `tall` is where they end. */
function boot(m: Mesher, d: Detail, s: 1 | -1, tall = 0.33): void {
  const x = 0.092 * s, skin = legSkin(s), foot = only(s === 1 ? 'footL' : 'footR')
  const dust = (_: number, y: number): number => 0.72 + 0.28 * smooth(0.02, 0.2, y)
  m.loft([[tall - 0.012, 0.055, 0.057, -0.008], [tall, 0.066, 0.068, -0.008], [tall - 0.004, 0.072, 0.074, -0.008], [tall - 0.045, 0.07, 0.072, -0.008], [tall - 0.05, 0.062, 0.065, -0.007], [0.2, 0.052, 0.056, -0.004], [0.13, 0.044, 0.052, 0.0], [0.09, 0.043, 0.056, 0.006], [0.06, 0.042, 0.06, 0.008]],
    d.limb, { x, paint: HIDE, skin, push: (a, y) => (y < tall - 0.055 && y > 0.08 ? Math.sin(y * 120 + Math.cos(a) * 1.5) * 0.0028 : 0), open: dust })
  // The foot, heel to toe.
  const cols = d.fine ? 12 : 8
  const along: readonly (readonly [number, number, number])[] = [[-0.068, 0.012, 0.032], [-0.062, 0.03, 0.062], [-0.03, 0.037, 0.088], [0.02, 0.038, 0.1], [0.07, 0.043, 0.078], [0.12, 0.046, 0.057], [0.16, 0.041, 0.046], [0.185, 0.028, 0.036], [0.194, 0.0, 0.024]]
  m.grid({
    rows: along.length - 1, cols, closed: true, paint: HIDE, skin: foot, size: [0.2, 0.26],
    at: (u, v) => {
      const [z, w, h] = along[Math.round(v * (along.length - 1))], a = u * Math.PI * 2, c = Math.cos(a), t = Math.sin(a)
      return [x + Math.sign(t) * Math.pow(Math.abs(t), 0.7) * w + s * 0.006 * smooth(0, 0.16, z), c > 0 ? 0.02 + c * (h - 0.02) : 0.02 + c * 0.006, z]
    },
    open: () => 0.8,
  })
  const SOLE: Paint = { ...HIDE, slot: 'dark', rough: 0.85 }
  const n = d.fine ? 18 : 10, edge = (a: number, out: number): readonly [number, number] => {
    const z = 0.063 + Math.cos(a) * (0.131 + out), k = Math.sin(a)
    return [x + s * 0.006 * smooth(0, 0.16, z) + k * (0.041 + 0.007 * smooth(-0.02, 0.13, z) + out), z]
  }
  m.grid({
    rows: 3, cols: n, closed: true, paint: SOLE, skin: foot, size: [0.7, 0.03],
    at: (u, v) => {
      const a = u * Math.PI * 2, q = edge(a, v > 0.9 ? -0.002 : v < 0.1 ? -0.006 : 0.004)
      return [q[0], v < 0.1 ? 0.022 : v < 0.5 ? 0.019 : v < 0.9 ? 0.004 : 0.001, q[1]]
    },
  })
  m.tube([[x - 0.05 * s, 0.16, 0.03], [x, 0.155, 0.058], [x + 0.05 * s, 0.16, 0.03], [x + 0.045 * s, 0.17, -0.04], [x, 0.172, -0.062], [x - 0.045 * s, 0.17, -0.04], [x - 0.05 * s, 0.16, 0.03]], 0.0068, 5, { ...HIDE, rough: 0.5 }, skin, 1.6)
}

/** A tunic's or robe's skirt with a trimmed hem, folded over at the edge. */
function hemmed(m: Mesher, d: Detail, p: Paint, trim: Paint, to: number, o: { flare?: number; out?: number; depth?: number; n?: number; arc?: readonly [number, number] } = {}): void {
  const flare = o.flare ?? 0.075, out = o.out ?? 0, depth = o.depth ?? 0.014, top = 1.035, rows = d.fine ? 9 : 6
  const push = folds(d, o.n ?? 11, 1.0, depth, to)
  const rings: Ring[] = []
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, y = top + (to + 0.045 - top) * t, k = Math.pow(t, 0.8)
    rings.push([y, 0.16 + out + flare * k, 0.113 + out + (flare + 0.02) * k, -0.002])
  }
  const last = rings[rings.length - 1]
  rings.push([to, last[1] + 0.004, last[2] + 0.004, -0.002], [to + 0.002, last[1] - 0.008, last[2] - 0.008, -0.002], [to + 0.05, last[1] - 0.012, last[2] - 0.012, -0.002])
  const n = rings.length - 1
  m.loft(rings, d.cloth, { paint: (v) => (v * n > rows ? trim : p), skin: skirt, push, open: (a, y) => inFolds(push, depth)(a, y) * (0.85 + 0.15 * smooth(to, to + 0.3, y)), ...(o.arc ? { arc: o.arc } : {}) })
}

/** A cloak down the back, its edges brought forward over the shoulders. */
function cape(m: Mesher, d: Detail, slot: SlotName, to: number): void {
  const p: Paint = { ...OUTER, slot }, rows = d.fine ? 12 : 8, cols = d.cloth
  m.grid({
    rows: rows + 1, cols, paint: (v) => (v * (rows + 1) > rows - 0.6 && v * (rows + 1) < rows ? TRIM : p), skin: cloak, size: [1.1, 1.43 - to],
    vs: [...Array.from({ length: rows }, (_, i) => (i / (rows - 1)) * ((rows - 1) / (rows + 1))), (rows - 0.3) / (rows + 1), 1],
    at: (u, v) => {
      const i = Math.min(1, v * ((rows + 1) / (rows - 0.3))), s = u * 2 - 1
      const y = v === 1 ? to + 0.012 : 1.462 + (to - 1.462) * Math.pow(i, 0.92)
      const wide = 1.95 - smooth(0.05, 0.4, i) * 0.52, a = s * wide
      const rx = 0.115 + smooth(0, 0.09, i) * 0.13 + i * 0.035, rz = 0.082 + smooth(0, 0.14, i) * 0.06 + i * 0.05 + smooth(0.2, 0.6, i) * 0.035
      const fold = smooth(0.08, 0.9, i) * 0.017 * (Math.cos(a * (d.fine ? 9 : 6) + Math.sin(a * 3)) + 0.4 * Math.cos(a * 4 + 1)), k = v === 1 ? -0.012 : 0
      return [Math.sin(a) * (rx + fold + k), y - smooth(0, 0.2, i) * 0.02 * Math.cos(a), -0.016 - Math.cos(a) * (rz + fold + k)]
    },
    open: (u, v) => 1 - smooth(0.1, 0.9, v) * 0.35 * (0.5 - 0.5 * Math.cos((u * 2 - 1) * 1.45 * (d.fine ? 9 : 6))),
  })
}

/** The short round of cloth over the shoulders that hoods and cloaks hang from. */
function mantle(m: Mesher, d: Detail, p: Paint, trim: Paint): void {
  const push = folds(d, 9, 1.42, 0.007, 1.27)
  const skin: SkinOf = (x, y) => (y < 1.465 && Math.abs(x) > 0.12 ? ['chest', x > 0 ? 'armL' : 'armR', smooth(0.12, 0.23, Math.abs(x)) * 0.82] : ['chest', 'neck', smooth(1.46, 1.52, y) * 0.5])
  const rings: Ring[] = [[1.492, 0.064, 0.066, -0.012], [1.482, 0.084, 0.079, -0.012], [1.472, 0.13, 0.096, -0.012], [1.459, 0.2, 0.116, -0.012], [1.43, 0.25, 0.144, -0.016], [1.375, 0.262, 0.162, -0.018], [1.32, 0.271, 0.175, -0.018], [1.29, 0.275, 0.18, -0.018], [1.262, 0.278, 0.184, -0.018], [1.264, 0.27, 0.176, -0.018], [1.3, 0.262, 0.168, -0.018]]
  m.loft(rings, d.cloth, { paint: (v) => (v > 0.7 ? trim : p), skin, push, open: inFolds(push, 0.007) })
}

function hoodDown(m: Mesher, d: Detail, slot: SlotName): void {
  // Gathered round the neck, heavy behind.
  const p: Paint = { ...OUTER, slot }, rows = d.fine ? 8 : 6, cols = d.fine ? 26 : 16
  m.grid({
    rows, cols, closed: true, paint: p, skin: (_, y) => ['chest', 'neck', smooth(1.46, 1.53, y) * 0.5], size: [0.8, 0.2],
    at: (u, v) => {
      const a = u * Math.PI * 2, back = 0.5 - 0.5 * Math.cos(a), t = v * Math.PI * 2
      const r = 0.017 + back * back * 0.034 + Math.sin(a * 7) * 0.002, R = 0.083 + back * 0.026
      return [Math.sin(a) * (R + Math.cos(t) * r), 1.482 - back * 0.012 + Math.sin(t) * r * (0.8 + back * 0.35), -0.012 + Math.cos(a) * (R * 0.92 + Math.cos(t) * r) - back * 0.018]
    },
    open: (_, v) => (Math.cos(v * Math.PI * 2) < -0.3 ? 0.55 : 1),
  })
}

function strap(m: Mesher, d: Detail, s: 1 | -1, p: Paint, out: number): void {
  const line: V[] = [], n = d.fine ? 16 : 10
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, y = 1.235 + Math.cos(a) * 0.215, over = Math.sin(a), r = ringAt(TRUNK, Math.min(1.45, y))
    const x = Math.cos(a) * 0.118 * s
    line.push([x, y, r[2] + Math.sign(over) * Math.sqrt(Math.max(0.02, 1 - (x / (r[0] + out)) ** 2)) * (r[1] + (over > 0 ? out : out * 0.6)) * Math.min(1, Math.abs(over) * 2.6)])
  }
  m.tube(line, 0.0135, 5, p, torso, 0.36)
}

function base(m: Mesher, d: Detail, o: { hands: readonly [number, number]; glove?: Paint; boots?: number; leg?: Paint; bun?: 'knot' | 'tail'; beard?: number }): void {
  buildHead(m, d.fine)
  buildHair(m, d.fine, o.bun ? { bun: o.bun } : {})
  if (o.beard !== undefined) buildBeard(m, d.fine, o.beard)
  for (const s of [1, -1] as const) {
    hand(m, d, s, o.hands[s === 1 ? 0 : 1], o.glove)
    leg(m, d, s, o.leg ?? UNDER)
    boot(m, d, s, o.boots)
  }
}

// --- the trades

function merchant(m: Mesher, d: Detail): void {
  base(m, d, { hands: [0.12, 0.08], beard: 0.045, bun: 'knot', boots: 0.3, leg: LEGS })
  trunk(m, d, TUNIC)
  hemmed(m, d, { ...TUNIC, slot: 'longRobe' }, TRIM, 0.2, { flare: 0.07, depth: 0.016, n: 12 })
  for (const s of [1, -1] as const) {
    sleeve(m, d, s, UNDER, { to: 0.9, cuff: TRIM })
    sleeve(m, d, s, OUTER, { to: 1.06, wide: 0.03, out: 0.007, cuff: TRIM })
    if (d.fine) bareArm(m, d, s, 0.93)
  }
  lapels(m, d, TRIM, 0.006)
  belt(m, d, { ...TRIM, layer: 'wool', rough: 0.85 }, { high: 0.042, out: 0.012, ends: OUTER })
  // An open long coat over it all.
  const gap = 0.52
  m.loft(TRUNK.slice(2, 9).map((r): Ring => [r[0], r[1] + 0.02, r[2] + 0.018, r[3]]), d.body, { paint: OUTER, skin: torso, arc: [gap, Math.PI * 2 - gap], between: d.fine ? 2 : 1 })
  hemmed(m, d, OUTER, TRIM, 0.36, { flare: 0.075, out: 0.026, depth: 0.018, n: 10, arc: [gap, Math.PI * 2 - gap] })
  for (const s of [1, -1]) {
    // The coat's edge band.
    const line: V[] = [1.43, 1.38, 1.3, 1.2, 1.1, 1.03].map((y) => {
      const r = ringAt(TRUNK, y), a = gap * s
      return [Math.sin(a) * (r[0] + 0.024), y, r[2] + Math.cos(a) * (r[1] + 0.024)] as const
    })
    m.tube(line, 0.011, 5, TRIM, torso, 0.5)
  }
  hoodDown(m, d, 'outer')
  // A soft wide cap with a rolled brim.
  const CAP = OUTER, h = only('head')
  m.loft([[1.8, 0, 0, -0.03], [1.797, 0.045, 0.048, -0.028], [1.784, 0.084, 0.09, -0.024], [1.762, 0.106, 0.116, -0.018], [1.742, 0.104, 0.114, -0.014], [1.722, 0.088, 0.106, -0.009]], d.body, { paint: CAP, skin: h, push: (a, y) => Math.cos(a * 8) * 0.0035 * smooth(1.725, 1.76, y) })
  m.grid({
    rows: 6, cols: d.body, closed: true, paint: TRIM, skin: h, size: [0.6, 0.09],
    at: (u, v) => {
      const a = u * Math.PI * 2, t = v * Math.PI * 2
      return [Math.sin(a) * (0.086 + Math.cos(t) * 0.0105), 1.716 + Math.sin(t) * 0.0165 - Math.cos(a) * -0.004, -0.008 + Math.cos(a) * (0.105 + Math.cos(t) * 0.0105)]
    },
  })
  // Purse and keys at the belt.
  m.ball([-0.135, 0.955, 0.088], [0.036, 0.046, 0.028], 7, 9, HIDE, skirt)
  m.tube([[-0.16, 0.99, 0.09], [-0.135, 0.997, 0.112], [-0.11, 0.99, 0.112]], 0.0055, 5, BRASS, skirt)
}

function smith(m: Mesher, d: Detail): void {
  base(m, d, { hands: [0.92, 0.95], beard: 0.06, boots: 0.34, bun: 'tail' })
  trunk(m, d, TUNIC)
  hemmed(m, d, TUNIC, TUNIC, 0.66, { flare: 0.03, depth: 0.006 })
  for (const s of [1, -1] as const) {
    // Sleeves rolled above the elbow, thick wrist bands.
    sleeve(m, d, s, TUNIC, { to: 1.17, out: 0.006, cuff: { ...TUNIC, rough: 0.95 } })
    bareArm(m, d, s, 1.2)
    m.loft([[0.985, 0.036, 0.037, -0.01], [0.982, 0.0415, 0.0425, -0.01], [0.93, 0.0365, 0.038, -0.01], [0.927, 0.03, 0.031, -0.01]], d.limb, { x: 0.188 * s, paint: HIDE, skin: armSkin(s) })
    m.tube([[0.188 * s + 0.04, 0.956, 0], [0.188 * s, 0.956, 0.031], [0.188 * s - 0.04, 0.956, 0], [0.188 * s, 0.956, -0.052], [0.188 * s + 0.04, 0.956, 0]], 0.004, 4, BRASS, armSkin(s))
  }
    // The hide apron: a bib over the chest and a heavy skirt to the shins, scorched at the hem.
  const APRON: Paint = { slot: 'outer', layer: 'hide', rough: 0.72 }, EDGE: Paint = { slot: 'leather', layer: 'hide', rough: 0.55 }
  m.loft(TRUNK.slice(4, 10).map((r): Ring => [r[0], r[1] + 0.012, r[2] + 0.013, r[3]]), d.fine ? 14 : 9, { paint: APRON, skin: torso, arc: [-1.0, 1.0], between: 2 })
  m.loft([[1.045, 0.169, 0.124, 0], [0.98, 0.189, 0.146, 0], [0.85, 0.208, 0.17, 0], [0.7, 0.217, 0.187, 0], [0.56, 0.222, 0.197, 0], [0.45, 0.225, 0.202, 0], [0.43, 0.226, 0.203, 0], [0.432, 0.22, 0.196, 0]], d.fine ? 20 : 12, {
    paint: (v) => (v > 0.94 ? EDGE : APRON), skin: skirt, arc: [-1.45, 1.45], push: folds(d, 6, 1.0, 0.009, 0.45), open: (_, y) => 0.7 + 0.3 * smooth(0.42, 0.75, y),
  })
  for (const s of [1, -1] as const) {
    const top: V[] = [[0.095 * s, 1.355, 0.112], [0.1 * s, 1.41, 0.098], [0.098 * s, 1.458, 0.045], [0.085 * s, 1.465, -0.03], [0.05 * s, 1.42, -0.105], [-0.01 * s, 1.3, -0.13], [-0.06 * s, 1.15, -0.121], [-0.09 * s, 1.05, -0.105]]
    m.tube(top, 0.0125, 5, EDGE, torso, 0.4)
    m.block([0.093 * s, 1.352, 0.12], [0.013, 0.013, 0.004], 0.003, BRASS, torso)
  }
  m.block([0.06, 0.9, 0.166], [0.055, 0.05, 0.006], 0.004, EDGE, skirt)
  m.tube([[0.04, 0.93, 0.172], [0.04, 1.0, 0.16]], 0.006, 5, STEEL, skirt)
  m.tube([[0.075, 0.93, 0.172], [0.077, 0.985, 0.162]], 0.008, 5, WOOD, skirt)
  belt(m, d, EDGE, { high: 0.022, out: 0.02, buckle: true })
  // A cloth round the brow.
  m.loft([[1.722, 0.08, 0.09, -0.008], [1.717, 0.0905, 0.103, -0.008], [1.688, 0.0935, 0.107, -0.007], [1.683, 0.08, 0.094, -0.006]], d.body, { paint: TRIM, skin: only('head'), push: (a, y) => Math.sin(y * 420 + a * 3) * 0.0012 })
  // Hammer in the right hand: handle, collar, a square face and a cross peen.
  const R = only('propR'), L = only('propL')
  m.tube([[0, -0.085, 0], [0, -0.05, 0], [0, 0.05, 0], [0, 0.15, 0], [0, 0.31, 0]], (v) => 0.0165 - Math.sin(v * Math.PI) * 0.003, 8, WOOD, R)
  m.block([0, 0.27, 0.012], [0.024, 0.026, 0.026], 0.004, STEEL, R)
  m.place = new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.27, 0.037)
  m.block([0, 0, 0], [0.027, 0.013, 0.027], 0.004, STEEL, R)
  m.place = new Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 0.27, -0.042)
  m.block([0, 0, 0], [0.024, 0.032, 0.024], 0.004, STEEL, R, 0.32)
  m.place = new Matrix4()
  // Tongs in the left, closed on a glowing bar.
  for (const s of [1, -1]) {
    m.tube([[0.017 * s, -0.12, 0], [0.013 * s, -0.02, 0], [0.004 * s, 0.13, 0], [-0.012 * s, 0.19, 0], [-0.013 * s, 0.25, 0], [-0.004 * s, 0.31, 0.012 * s]], (v) => 0.0062 - v * 0.001, 6, STEEL, L)
  }
  m.ball([0, 0.145, 0], [0.012, 0.012, 0.01], 5, 7, STEEL, L)
  m.block([0, 0.352, 0], [0.018, 0.075, 0.012], 0.003, { slot: 'hot', layer: 'metal', rough: 0.6, metal: 0.1, glow: 2.4 }, L)
}

function guard(m: Mesher, d: Detail, theme: Readonly<CitizenTheme>): void {
  base(m, d, { hands: [0.45, 1], boots: 0.42, glove: HIDE, beard: 0.012 })
  trunk(m, d, TUNIC)
  hemmed(m, d, TUNIC, TRIM, 0.52, { flare: 0.07, depth: 0.013 })
  for (const s of [1, -1] as const) {
    sleeve(m, d, s, TUNIC, { to: 0.92 })
    // Vambraces: two plates and their straps.
    m.loft([[1.085, 0.05, 0.053, -0.01], [1.083, 0.055, 0.058, -0.01], [1.0, 0.0505, 0.053, -0.01], [0.925, 0.044, 0.046, -0.01], [0.921, 0.037, 0.039, -0.01]], d.limb, { x: 0.188 * s, paint: STEEL, skin: armSkin(s) })
    for (const y of [1.055, 0.955]) m.loft([[y + 0.012, 0.05, 0.053, -0.01], [y + 0.009, 0.058, 0.061, -0.01], [y - 0.009, 0.058, 0.061, -0.01], [y - 0.012, 0.045, 0.048, -0.01]], d.limb, { x: 0.188 * s, paint: HIDE, skin: armSkin(s) })
    // Shoulder guard of three overlapping lames.
    for (let i = 0; i < 3; i++) {
      const y = 1.468 - i * 0.036, r = 0.069 + i * 0.006, side = s === 1 ? 'armL' : 'armR'
      m.grid({
        rows: 4, cols: d.fine ? 12 : 8, paint: (v) => (v > 0.78 ? BRASS : STEEL), skin: () => ['chest', side, 0.35 + i * 0.27], size: [0.24, 0.07],
        at: (u, v) => {
          const a = (u - 0.5) * 3.5, t = Math.pow(v, 0.8), q = r * (i ? 0.62 + 0.38 * Math.sin(Math.min(1, t * 1.15 + 0.45) * Math.PI * 0.5) : Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5)) + (v === 1 ? -0.003 : 0)
          return [(0.186 + Math.cos(a) * q) * s, y - t * 0.05 - (1 - Math.cos(a)) * 0.004, -0.012 + Math.sin(a) * q * 1.12]
        },
      })
    }
  }
  // A coat of plates: rows of small lames laced over a backing.
  const rows = d.fine ? 5 : 4, top = 1.39, h = 0.4 / rows
  for (let i = 0; i < rows; i++) {
    const a = ringAt(TRUNK, top - i * h), b = ringAt(TRUNK, Math.max(0.98, top - (i + 1) * h))
    const n = d.fine ? 22 : 14
    m.loft([[top - i * h + 0.008, a[0] + 0.006, a[1] + 0.006, a[2]], [top - i * h, a[0] + 0.013, a[1] + 0.013, a[2]], [top - (i + 1) * h + 0.006, b[0] + 0.021, b[1] + 0.021, b[2]], [top - (i + 1) * h - 0.006, b[0] + 0.0215, b[1] + 0.0215, b[2]], [top - (i + 1) * h - 0.007, b[0] + 0.012, b[1] + 0.012, b[2]]],
      n * 2, { paint: (v) => (v > 0.72 ? { ...TRIM, metal: 0.4 } : STEEL), skin: torso, push: (q) => 0.0028 * Math.abs(Math.cos((q * n) / 2)) - 0.001, open: (q) => 0.7 + 0.3 * Math.min(1, Math.abs(Math.cos((q * n) / 2)) * 2.5) })
  }
  m.loft([[1.452, 0.108, 0.082, -0.013], [1.448, 0.122, 0.092, -0.013], [1.4, 0.19, 0.121, -0.006], [1.372, 0.194, 0.13, -0.002], [1.37, 0.18, 0.118, -0.002]], d.body, { paint: HIDE, skin: torso })
  belt(m, d, HIDE, { high: 0.026, out: 0.026, buckle: true })
  strap(m, d, 1, HIDE, 0.034)
  cape(m, d, 'outer', 0.42)
  hoodDown(m, d, 'outer')
  for (const s of [1, -1]) m.ball([0.118 * s, 1.437, 0.076], [0.019, 0.019, 0.009], 5, 9, BRASS, torso)
  // Helm: a ridged skull, a brim, cheek plates and a lamed neck guard.
  const H = only('head')
  m.loft([[1.803, 0, 0, -0.008], [1.8, 0.02, 0.022, -0.008], [1.785, 0.052, 0.06, -0.007], [1.758, 0.078, 0.091, -0.006], [1.725, 0.09, 0.107, -0.006], [1.698, 0.093, 0.111, -0.006]], d.body, { paint: STEEL, skin: H, push: (a) => 0.0022 * Math.abs(Math.cos(a * 5)) })
  m.loft([[1.704, 0.092, 0.11, -0.006], [1.7, 0.098, 0.116, -0.006], [1.684, 0.112, 0.138, -0.004], [1.68, 0.111, 0.137, -0.004], [1.688, 0.09, 0.108, -0.006]], d.body, { paint: (v) => (v > 0.45 ? BRASS : STEEL), skin: H })
  for (let i = 0; i < 3; i++) m.loft([[1.688 - i * 0.029, 0.093 + i * 0.006, 0.11 + i * 0.007, -0.006], [1.684 - i * 0.029, 0.099 + i * 0.006, 0.116 + i * 0.007, -0.006], [1.652 - i * 0.029, 0.106 + i * 0.006, 0.123 + i * 0.008, -0.006], [1.65 - i * 0.029, 0.1 + i * 0.006, 0.117 + i * 0.008, -0.006]], d.fine ? 16 : 10, { paint: STEEL, skin: H, arc: [1.75, Math.PI * 2 - 1.75] })
  for (const s of [1, -1]) {
    m.grid({ rows: 4, cols: 4, paint: STEEL, skin: H, size: [0.05, 0.1], at: (u, v) => [(0.088 - v * v * 0.016 + Math.sin(u * Math.PI) * 0.006) * s, 1.688 - v * 0.105, 0.052 - u * (0.056 - v * 0.018) - v * 0.004] })
  }
  m.block([0, 1.735, 0.103], [0.013, 0.021, 0.005], 0.004, BRASS, H)
  m.ball([0, 1.806, -0.008], [0.011, 0.015, 0.011], 5, 7, BRASS, H)
  polearm(m, d, theme.polearm)
}

/** The long weapon, upright along +y with its grip at 0; its front is +z. */
function polearm(m: Mesher, d: Detail, kind: CitizenTheme['polearm']): void {
  const R = only('propR'), low = -1.14, top = 0.93
  const line: V[] = Array.from({ length: 6 }, (_, i) => [0, low + ((top - low) * i) / 5, 0] as const)
  m.tube(line, 0.0148, d.fine ? 9 : 6, WOOD, R)
  m.tube([[0, low - 0.005, 0], [0, low + 0.004, 0], [0, low + 0.09, 0], [0, low + 0.095, 0]], (v) => (v < 0.2 ? 0.01 : 0.019), 8, STEEL, R)
  m.tube([[0, top - 0.14, 0], [0, top - 0.135, 0], [0, top + 0.02, 0], [0, top + 0.03, 0]], (v) => (v === 1 ? 0.01 : 0.0205), 8, BRASS, R)
  m.tube([[0, -0.13, 0], [0, -0.05, 0], [0, 0.05, 0], [0, 0.13, 0]], 0.0165, 7, HIDE, R)
  // Blades are drawn in x, y and turned so that they face the front.
  m.place = new Matrix4().makeRotationY(-Math.PI / 2).setPosition(0, top, 0)
  const BLADE: Paint = { ...STEEL, rough: 0.3, metal: 0.8 }
  const spike = (h: number, w: number): void => m.plate([[-w * 0.4, 0], [-w, h * 0.3], [0, h], [w, h * 0.3], [w * 0.4, 0]], 0.007, BLADE, R, 0.8)
  if (kind === 'halberd') {
    spike(0.32, 0.024)
    m.plate([[0.014, 0.02], [0.05, 0.035], [0.12, -0.03], [0.142, 0.03], [0.147, 0.09], [0.135, 0.15], [0.105, 0.185], [0.055, 0.105], [0.014, 0.115]], 0.007, BLADE, R, 0.3)
    m.plate([[-0.014, 0.04], [-0.014, 0.1], [-0.07, 0.085], [-0.115, 0.045], [-0.07, 0.058]], 0.007, BLADE, R, 0.35)
  } else if (kind === 'glaive') {
    m.plate([[-0.018, 0], [-0.024, 0.12], [-0.022, 0.24], [0.0, 0.35], [0.05, 0.44], [0.058, 0.35], [0.05, 0.22], [0.034, 0.09], [0.02, 0]], 0.007, BLADE, R, 0.32)
  } else if (kind === 'trident') {
    spike(0.34, 0.021)
    for (const s of [1, -1]) m.plate([[0.012 * s, 0.03], [0.012 * s, 0.065], [0.062 * s, 0.09], [0.07 * s, 0.17], [0.083 * s, 0.27], [0.097 * s, 0.17], [0.092 * s, 0.075], [0.06 * s, 0.045]], 0.007, BLADE, R, 0.3)
  } else {
    m.plate([[-0.012, 0], [-0.03, 0.1], [-0.026, 0.24], [0, 0.42], [0.026, 0.24], [0.03, 0.1], [0.012, 0]], 0.008, BLADE, R, 0.7)
    for (const s of [1, -1]) m.plate([[0.014 * s, 0.01], [0.014 * s, 0.05], [0.06 * s, 0.075], [0.105 * s, 0.13], [0.09 * s, 0.05], [0.05 * s, 0.015]], 0.006, BLADE, R, 0.3)
  }
  m.place = new Matrix4()
  // A tassel in the city's colour under the head.
  m.loft([[top - 0.135, 0.021, 0.021], [top - 0.15, 0.028, 0.028], [top - 0.2, 0.034, 0.034], [top - 0.262, 0.03, 0.03], [top - 0.27, 0.01, 0.01]], d.fine ? 14 : 8, { paint: { ...TUNIC, layer: 'grain' }, skin: R, push: (a) => Math.cos(a * 7) * 0.003 })
}

function recruit(m: Mesher, d: Detail): void {
  base(m, d, { hands: [0.96, 0.96], boots: 0.17, bun: 'tail', leg: { ...UNDER } })
  trunk(m, d, UNDER)
  // A crossed training jacket, short in the skirt, open at the sleeves.
  trunk2(m, d, TUNIC, 0.009)
  hemmed(m, d, TUNIC, TRIM, 0.7, { flare: 0.055, out: 0.008, depth: 0.01, n: 9 })
  for (const s of [1, -1] as const) {
    sleeve(m, d, s, TUNIC, { to: 1.09, wide: 0.012, out: 0.006, cuff: TRIM })
    bareArm(m, d, s, 1.16)
    wraps(m, d, s, 'arm', { ...UNDER, slot: 'white', rough: 0.95 })
    wraps(m, d, s, 'leg', { ...UNDER, slot: 'white', rough: 0.95 })
    for (const y of [0.395, 0.27]) m.loft([[y + 0.009, 0.07, 0.074, -0.01], [y + 0.006, 0.083, 0.089, -0.01], [y - 0.006, 0.083, 0.089, -0.01], [y - 0.009, 0.066, 0.07, -0.01]], d.limb, { x: 0.092 * s, paint: HIDE, skin: legSkin(s) })
  }
  lapels(m, d, TRIM, 0.013)
  belt(m, d, OUTER, { high: 0.036, out: 0.02, ends: OUTER })
  // A band round the brow.
  m.loft([[1.712, 0.081, 0.093, -0.008], [1.709, 0.0915, 0.1045, -0.008], [1.69, 0.0925, 0.106, -0.007], [1.686, 0.08, 0.093, -0.006]], d.body, { paint: TRIM, skin: only('head') })
}

function trunk2(m: Mesher, d: Detail, p: Paint, out: number): void {
  const rings = TRUNK.slice(1).map((r): Ring => [r[0], r[1] + out, r[2] + out, r[3]])
  const push = (a: number, y: number): number => 0.0045 * smooth(1.28, 1.08, y) * Math.cos(a * 9 + y * 25) + 0.003 * Math.cos(a * 5 + y * 40) * smooth(1.44, 1.36, y)
  m.loft(rings, d.body, { paint: p, skin: torso, push, between: d.fine ? 2 : 1, open: inFolds(push, 0.01) })
}

function villager(m: Mesher, d: Detail): void {
  base(m, d, { hands: [0.35, 0.2], beard: 0.02, bun: 'knot', boots: 0.3, leg: LEGS })
  trunk(m, d, TUNIC)
  hemmed(m, d, { ...TUNIC, slot: 'longRobe' }, { ...TRIM, slot: 'longRobe', rough: 0.7 }, 0.17, { flare: 0.078, depth: 0.016, n: 12 })
  hemmed(m, d, { ...TUNIC, slot: 'shortRobe' }, { ...TRIM, slot: 'shortRobe', rough: 0.7 }, 0.58, { flare: 0.07, depth: 0.013, n: 10 })
  // An over-tunic to the hip, open at the sides' hem.
  hemmed(m, d, UNDER, TRIM, 0.8, { flare: 0.05, out: 0.013, depth: 0.011, n: 9 })
  for (const s of [1, -1] as const) sleeve(m, d, s, TUNIC, { to: 0.905, wide: 0.012, cuff: TRIM })
  lapels(m, d, UNDER, 0.005)
  belt(m, d, HIDE, { high: 0.02, out: 0.016, buckle: true })
  m.ball([0.13, 0.965, 0.1], [0.03, 0.036, 0.022], 6, 8, HIDE, skirt)
  // Hooded cloak.
  cape(m, d, 'outer', 0.34)
  mantle(m, d, OUTER, TRIM)
  buildHood(m, d.fine)
  hoodDown(m, d, 'hoodDown')
  m.ball([0, 1.432, 0.118], [0.021, 0.021, 0.009], 5, 9, BRASS, torso)
  // A woven basket hanging from the left hand.
  const B: Paint = { slot: 'basket', layer: 'weave', rough: 0.85 }, hang = only('handL'), y0 = -0.3
  m.place = new Matrix4().makeRotationY(Math.PI / 2).setPosition(0.215, 0.805, -0.01)
  m.loft([[y0 + 0.14, 0.108, 0.074], [y0 + 0.152, 0.12, 0.085], [y0 + 0.14, 0.126, 0.09], [y0 + 0.125, 0.118, 0.083], [y0 + 0.07, 0.112, 0.077], [y0 + 0.018, 0.097, 0.066], [y0, 0.084, 0.055], [y0, 0, 0]], d.fine ? 20 : 12, { paint: B, skin: hang, push: (a, y) => (y < y0 + 0.13 && y > y0 ? 0.0028 * Math.cos(a * 10) * Math.sign(Math.sin(y * 210)) : 0) })
  m.tube(Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8) * Math.PI) * 0.118, y0 + 0.14 + Math.sin((i / 8) * Math.PI) * 0.16, -0.027 * Math.sin((i / 8) * Math.PI)] as const), 0.0065, 6, B, hang)
  for (let i = 0; i < (d.fine ? 6 : 4); i++) {
    const a = i * 2.4, r = i ? 0.058 : 0
    m.ball([Math.cos(a) * r, y0 + 0.14 + (i % 2) * 0.014, Math.sin(a) * r * 0.6], [0.034, 0.03, 0.034], 5, 7, { slot: 'basket', layer: 'skin', rough: 0.55 }, hang)
  }
  m.place = new Matrix4()
}

// --- what the workers stand at

/** An anvil on a banded stump; its top meets the smith's hammer (`SMITH.bar`). */
function anvil(m: Mesher): void {
  const at = only('pelvis')
  m.loft([[0.53, 0, 0], [0.53, 0.2, 0.2], [0.515, 0.215, 0.215], [0.3, 0.212, 0.212], [0.08, 0.228, 0.228], [0, 0.24, 0.24]], 22, { paint: WOOD, skin: at, push: (a, y) => (y < 0.52 ? Math.cos(a * 9) * 0.004 + Math.cos(a * 4 + 1) * 0.006 : 0), open: (_, y) => 0.55 + 0.45 * smooth(0, 0.25, y) })
  for (const y of [0.42, 0.14]) m.loft([[y + 0.022, 0.212, 0.212], [y + 0.02, 0.229, 0.229], [y - 0.02, 0.231, 0.231], [y - 0.022, 0.212, 0.212]], 22, { paint: STEEL, skin: at })
  const IRON: Paint = { slot: 'metal', layer: 'metal', rough: 0.55, metal: 0.85 }, FACE: Paint = { ...IRON, rough: 0.3, metal: 0.7 }
  m.block([0, 0.56, 0], [0.15, 0.03, 0.1], 0.008, IRON, at, 0.86)
  m.block([0, 0.63, 0], [0.105, 0.045, 0.06], 0.012, IRON, at, 0.8)
  m.block([0.02, 0.705, 0], [0.13, 0.034, 0.062], 0.012, IRON, at, 1.2)
  m.block([0.02, 0.79, 0], [0.165, 0.055, 0.068], 0.007, IRON, at)
  m.block([0.02, 0.8465, 0], [0.163, 0.0085, 0.066], 0.003, FACE, at)
  m.tube([[-0.13, 0.785, 0], [-0.17, 0.79, 0], [-0.24, 0.803, 0], [-0.31, 0.82, 0], [-0.365, 0.836, 0]], (v) => 0.055 * Math.pow(1 - v, 0.62) + 0.004, 12, IRON, at)
}

/** A trestle table under a cloth, with wares: bolts of cloth, jars, a bowl of fruit, a scale. */
function table(m: Mesher): void {
  const at = only('pelvis'), W: Paint = WOOD
  for (const s of [1, -1]) {
    for (const z of [1, -1]) m.tube([[0.66 * s, 0, 0.23 * z], [0.6 * s, 0.86, 0.12 * z]], 0.026, 8, W, at)
    m.block([0.63 * s, 0.35, 0], [0.02, 0.026, 0.19], 0.006, W, at)
  }
  for (const z of [-0.2, 0, 0.2]) m.block([0, 0.88, z], [0.82, 0.018, 0.098], 0.006, W, at)
  // The runner over the middle, falling to both sides.
  const line: V[] = [[0, 0.5, 0.325], [0, 0.6, 0.322], [0, 0.72, 0.318], [0, 0.84, 0.312], [0, 0.893, 0.306], [0, 0.903, 0.28], [0, 0.903, 0], [0, 0.903, -0.28], [0, 0.893, -0.306], [0, 0.8, -0.312], [0, 0.7, -0.318]]
  m.grid({
    rows: line.length - 1, cols: 20, skin: at, size: [0.9, 1.3], paint: (v) => (v < 0.1 || v > 0.9 ? TRIM : paint('under', 'weave', 0.86)),
    at: (u, v) => {
      const q = line[Math.round(v * (line.length - 1))], fall = smooth(0.89, 0.6, q[1]), f = Math.sin(u * 38) * 0.014 * fall
      return [(u - 0.5) * (0.98 + fall * 0.05), q[1], q[2] + (q[2] > 0 ? f : -f)]
    },
  })
  const cloth = (x: number, z: number, y: number, p: Paint, len = 0.2): void => {
    m.tube([[x - len, y, z], [x - len * 0.98, y, z], [x + len * 0.98, y, z], [x + len, y, z]], (v) => (v === 0 || v === 1 ? 0.008 : 0.044), 12, p, at)
  }
  cloth(-0.5, -0.1, 0.945, TUNIC)
  cloth(-0.5, 0.0, 0.945, OUTER)
  cloth(-0.5, -0.05, 1.018, TRIM)
  const jar = (x: number, z: number, k: number): void => {
    m.loft([[0.9 + 0.2 * k, 0.026 * k, 0.026 * k], [0.9 + 0.21 * k, 0.042 * k, 0.042 * k], [0.9 + 0.185 * k, 0.034 * k, 0.034 * k], [0.9 + 0.15 * k, 0.062 * k, 0.062 * k], [0.9 + 0.09 * k, 0.075 * k, 0.075 * k], [0.9 + 0.02 * k, 0.048 * k, 0.048 * k], [0.9, 0.046 * k, 0.046 * k]].map(([y, a, b]) => [y, a, b, z] as const), 14, { x, paint: (v) => (v > 0.4 && v < 0.62 ? TRIM : paint('goods', 'skin', 0.34)), skin: at, between: 2 })
  }
  jar(0.62, 0.1, 1)
  jar(0.5, -0.07, 0.8)
  jar(0.68, -0.12, 0.65)
  m.loft([[0.965, 0.128, 0.128], [0.975, 0.14, 0.14], [0.96, 0.138, 0.138], [0.92, 0.09, 0.09], [0.905, 0.06, 0.06]].map(([y, a, b]) => [y, a, b, 0.04] as const), 18, { x: 0.13, paint: WOOD, skin: at })
  for (let i = 0; i < 7; i++) m.ball([0.13 + Math.cos(i * 1.05) * (i ? 0.074 : 0), 0.975 + (i ? 0 : 0.032), 0.04 + Math.sin(i * 1.05) * (i ? 0.074 : 0)], [0.037, 0.034, 0.037], 6, 8, paint('goods', 'skin', 0.45), at)
  // The scale.
  m.tube([[-0.17, 0.905, -0.1], [-0.17, 0.915, -0.1], [-0.17, 0.92, -0.1], [-0.17, 1.19, -0.1]], (v) => (v < 0.6 ? 0.045 : 0.007), 10, BRASS, at)
  m.tube([[-0.3, 1.17, -0.1], [-0.17, 1.185, -0.1], [-0.04, 1.17, -0.1]], 0.0055, 6, BRASS, at)
  for (const s of [-1, 1]) {
    const x = -0.17 + s * 0.13
    m.loft([[1.01, 0.045, 0.045, -0.1], [1.0, 0.04, 0.04, -0.1], [0.99, 0, 0, -0.1]], 12, { x, paint: BRASS, skin: at })
    for (let i = 0; i < 3; i++) m.tube([[x, 1.17, -0.1], [x + Math.cos(i * 2.1) * 0.043, 1.01, -0.1 + Math.sin(i * 2.1) * 0.043]], 0.0014, 3, BRASS, at)
  }
}

export type PropKind = 'anvil' | 'table'

export function buildCitizen(role: CitizenRole, theme: Readonly<CitizenTheme>, fine: boolean, far = false): THREE.BufferGeometry {
  const m = new Mesher()
  m.coarse = far
  const d: Detail = fine ? { fine, body: 28, limb: 14, cloth: 44 } : { fine, body: 16, limb: 8, cloth: 24 }
  if (role === 'merchant') merchant(m, d)
  else if (role === 'smith') smith(m, d)
  else if (role === 'guard') guard(m, d, theme)
  else if (role === 'recruit') recruit(m, d)
  else villager(m, d)
  return m.build()
}

export function buildProp(kind: PropKind): THREE.BufferGeometry {
  const m = new Mesher()
  if (kind === 'anvil') anvil(m)
  else table(m)
  return m.build()
}
