// A face, hair, beard and hood, sculpted from one table of a real skull's widths and depths.
import { only, smooth, type Mesher, type Paint, type SkinOf } from './mesher.ts'

const SKIN: Paint = { slot: 'skin', layer: 'skin', rough: 0.62 }
const HAIR: Paint = { slot: 'hair', layer: 'grain', rough: 0.6 }
const BEARD: Paint = { slot: 'beard', layer: 'grain', rough: 0.7 }
const HEAD = only('head')

/** y, half width, front z, back z: from under the chin to the crown. */
const SKULL: readonly (readonly [number, number, number, number])[] = [
  [1.517, 0.02, 0.076, 0.034], [1.523, 0.038, 0.086, 0.004], [1.535, 0.0485, 0.0915, -0.022], [1.555, 0.0575, 0.092, -0.052],
  [1.58, 0.0645, 0.091, -0.072], [1.605, 0.0695, 0.0895, -0.086], [1.63, 0.073, 0.088, -0.095], [1.655, 0.0752, 0.088, -0.1],
  [1.68, 0.0757, 0.0895, -0.1015], [1.7, 0.0735, 0.0865, -0.098], [1.72, 0.067, 0.076, -0.088], [1.737, 0.054, 0.058, -0.07],
  [1.749, 0.035, 0.036, -0.047], [1.756, 0.0, -0.005, -0.005],
]

function skull(y: number): [number, number, number] {
  let i = 0
  while (i < SKULL.length - 2 && SKULL[i + 1][0] < y) i++
  const a = SKULL[i], b = SKULL[i + 1], k = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])))
  return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k]
}

const bell = (x: number, y: number, cx: number, cy: number, sx: number, sy: number): number =>
  Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2)

/** The head's surface at a height and an angle (0 the front), `out` metres off the skin. */
function onHead(y: number, a: number, out = 0): [number, number, number] {
  const [rx, zf, zb] = skull(y)
  const rz = (zf - zb) / 2, s = Math.sin(a), c = Math.cos(a)
  return [s * (rx + out), y, (zf + zb) / 2 + c * (rz + out)]
}

/** The features: metres forward of the plain skull. */
function face(x: number, y: number): number {
  const ax = Math.abs(x)
  const bridge = bell(x, y, 0, 1.648, 0.0085, 0.02) * 0.011, ridge = bell(x, y, 0, 1.628, 0.0088, 0.013) * 0.017
  const tip = bell(x, y, 0, 1.6155, 0.0105, 0.0065) * 0.014, wing = bell(ax, y, 0.011, 1.6125, 0.0055, 0.005) * 0.006
  const brow = bell(ax, y, 0.028, 1.6675, 0.026, 0.0065) * 0.0055, socket = -bell(ax, y, 0.0305, 1.6505, 0.0145, 0.0095) * 0.0115
  const cheek = bell(ax, y, 0.044, 1.625, 0.016, 0.013) * 0.0045, hollow = -bell(ax, y, 0.046, 1.585, 0.014, 0.016) * 0.004
  const lips = bell(x, y, 0, 1.5875, 0.017, 0.0038) * 0.0055 + bell(x, y, 0, 1.578, 0.0155, 0.0042) * 0.0062
  const mouth = -bell(x, y, 0, 1.5828, 0.021, 0.0018) * 0.005, under = -bell(x, y, 0, 1.567, 0.018, 0.005) * 0.004
  const chin = bell(x, y, 0, 1.543, 0.0165, 0.012) * 0.0055
  return bridge + ridge + tip + wing + brow + socket + cheek + hollow + lips + mouth + under + chin
}

export function buildHead(m: Mesher, fine: boolean): void {
  const cols = fine ? 32 : 18
  // More columns to the front, more rows across the face.
  const angle = (u: number): number => {
    const s = (u * 2 - 1) * Math.PI
    return s - 0.58 * Math.sin(s)
  }
  const ys = fine
    ? [1.517, 1.524, 1.536, 1.548, 1.558, 1.567, 1.5735, 1.5785, 1.5828, 1.5875, 1.593, 1.601, 1.6085, 1.6145, 1.62, 1.627, 1.635, 1.643, 1.6505, 1.658, 1.6655, 1.673, 1.684, 1.7, 1.72, 1.737, 1.749, 1.756]
    : [1.517, 1.526, 1.545, 1.566, 1.578, 1.5875, 1.602, 1.615, 1.628, 1.64, 1.6505, 1.6665, 1.685, 1.71, 1.737, 1.756]
  const y0 = ys[0], tall = 1.756 - y0
  m.grid({
    rows: ys.length - 1, cols, vs: ys.map((y) => (y - y0) / tall), closed: true, paint: SKIN, skin: HEAD, size: [0.5, tall],
    at: (u, v) => {
      const y = y0 + v * tall, p = onHead(y, angle(u))
      if (p[2] > 0.02) p[2] += face(p[0], y) * smooth(0.02, 0.05, p[2])
      return p
    },
    open: (u, v) => {
      const p = onHead(y0 + v * tall, angle(u))
      return p[2] < 0.02 ? 1 : 1 - bell(Math.abs(p[0]), p[1], 0.0305, 1.652, 0.014, 0.009) * 0.35 - bell(p[0], p[1], 0, 1.5828, 0.022, 0.0022) * 0.55 - bell(p[0], p[1], 0, 1.606, 0.012, 0.004) * 0.35
    },
  })
  const eye = fine ? 8 : 6
  for (const s of [1, -1]) {
    const x = 0.0305 * s
    m.ball([x, 1.6508, 0.0705], [0.0125, 0.0105, 0.0125], 6, eye, { slot: 'white', layer: 'skin', rough: 0.25 }, HEAD)
    m.ball([x * 0.98, 1.6505, 0.0787], [0.0054, 0.0056, 0.0048], 4, eye, { slot: 'dark', layer: 'skin', rough: 0.12 }, HEAD)
    // Lids over the eyes, lashes' shadow at their edge.
    m.tube([[x - 0.0135, 1.6505, 0.0735], [x - 0.007, 1.6562, 0.0815], [x, 1.6572, 0.0838], [x + 0.007, 1.6562, 0.0815], [x + 0.0135, 1.6505, 0.0735]],
      (v) => 0.0032 + 0.0012 * Math.sin(v * Math.PI), 5, SKIN, HEAD)
    m.tube([[x - 0.012, 1.6535, 0.0765], [x, 1.6545, 0.0852], [x + 0.012, 1.6535, 0.0765]], 0.0011, 4, HAIR, HEAD)
    const brow = (d: number): [number, number, number] => {
      const p = onHead(1.67 - Math.abs(d - 0.4) * 0.007, Math.asin(Math.min(0.95, (0.012 + d * 0.036) / 0.0757)) * s)
      return [p[0], p[1], p[2] + face(p[0], p[1]) + 0.0008]
    }
    m.tube([brow(0), brow(0.35), brow(0.7), brow(1)], (v) => 0.0034 * (1 - v * 0.55), 5, HAIR, HEAD, 0.6)
    m.ball([0.0775 * s, 1.638, -0.008], [0.0065, 0.029, 0.0165], fine ? 7 : 5, fine ? 8 : 6, SKIN, HEAD, -0.2)
    if (fine) m.ball([0.0825 * s, 1.642, -0.0055], [0.004, 0.0165, 0.0085], 5, 6, { ...SKIN, rough: 0.8 }, HEAD, -0.2)
  }
}

/** How low the hair comes at an angle: brow, temple, over the ears, nape. */
const hairline = (a: number): number => {
  const k = Math.abs(a)
  return 1.708 - smooth(0.55, 1.05, k) * 0.026 - smooth(1.2, 1.5, k) * 0.018 - smooth(1.75, 2.3, k) * 0.112
}

export function buildHair(m: Mesher, fine: boolean, o: { bun?: 'knot' | 'tail' }): void {
  const cols = fine ? 30 : 18, rows = fine ? 9 : 6
  m.grid({
    rows, cols, closed: true, paint: HAIR, skin: HEAD, size: [0.5, 0.2],
    at: (u, v) => {
      const a = (u * 2 - 1) * Math.PI, low = hairline(a), t = v * v * 0.45 + v * 0.55
      const y = 1.7557 + (low - 1.7557) * t
      const lock = Math.sin(a * 13) * 0.0016 + Math.sin(a * 7 + 1.3) * 0.0016
      const p = onHead(y, a, v === 0 ? 0 : v === 1 ? -0.003 : 0.0125 * Math.min(1, (1 - v) * 4) + lock * v)
      return [p[0], y + (v === 0 ? 0.0135 : 0.0125 * (1 - t)), p[2]]
    },
    open: (_, v) => 1 - v * 0.25,
  })
  const BUN: Paint = { ...HAIR, slot: 'bun' }
  if (o.bun === 'knot') {
    m.ball([0, 1.742, -0.087], [0.033, 0.029, 0.031], 7, 10, BUN, HEAD, 0.6)
    m.tube(ringLine([0, 1.732, -0.079], 0.021, 0.9), 0.0052, 5, { slot: 'bun', layer: 'weave', rough: 0.9 }, HEAD)
  } else if (o.bun === 'tail') {
    m.tube(ringLine([0, 1.705, -0.108], 0.011, 1.35), 0.0048, 5, { slot: 'bun', layer: 'weave', rough: 0.9 }, HEAD)
    m.tube([[0, 1.708, -0.092], [0, 1.708, -0.118], [0, 1.68, -0.142], [0, 1.62, -0.15], [0, 1.55, -0.143], [0, 1.5, -0.132], [0, 1.47, -0.128]],
      (v) => 0.006 + 0.019 * Math.sin(Math.min(1, v * 1.25 + 0.12) * Math.PI * 0.86) * (1 - v * 0.35), 8, BUN,
      (_, y) => ['head', 'chest', smooth(1.66, 1.48, y) * 0.6])
  }
}

function ringLine(c: [number, number, number], r: number, tilt: number): [number, number, number][] {
  return Array.from({ length: 11 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r
    return [c[0] + x, c[1] + z * Math.sin(tilt), c[2] + z * Math.cos(tilt)]
  })
}

/** `length` metres below the chin. */
export function buildBeard(m: Mesher, fine: boolean, length: number): void {
  const rows = fine ? 9 : 6, cols = fine ? 20 : 12
  m.grid({
    rows, cols, paint: BEARD, skin: HEAD, size: [0.22, 0.12],
    at: (u, v) => {
      const s = u * 2 - 1, a = s * 1.62, side = Math.abs(s)
      // The upper edge runs from the ears down under the cheekbone and beneath the lip.
      const top = 1.572 + smooth(0.28, 0.75, side) * 0.03 + smooth(0.8, 1, side) * 0.035
      const low = 1.519 + smooth(0.5, 1, side) * 0.05
      const y = top + (low - top) * v, p = onHead(Math.max(1.519, y), a, 0)
      const thick = Math.sin(Math.min(1, v * 1.6 + 0.02) * Math.PI * 0.62) * 0.013 * (1 - side * 0.45) + Math.sin(a * 17) * 0.0011 * v
      const drop = smooth(0.45, 1, v) * length * Math.pow(1 - side * side, 1.5)
      const back = v === 1 ? 0.03 : 0
      return [p[0] * (1 - drop * 3.5) + Math.sin(a) * thick, y - drop, p[2] + (p[2] > 0.02 ? face(p[0], y) * 0.7 : 0) + Math.cos(a) * thick - back * (1 - side)]
    },
    open: (_, v) => 1 - v * 0.2,
  })
  for (const s of [1, -1]) {
    m.tube([[0.002 * s, 1.5975, 0.1], [0.013 * s, 1.596, 0.0995], [0.024 * s, 1.586, 0.092], [0.03 * s, 1.572, 0.084]], (v) => 0.0052 * (1 - v * 0.4), 5, BEARD, HEAD)
  }
}

/** A hood drawn up: open at the face, a soft point behind, its skirts over the shoulders. */
export function buildHood(m: Mesher, fine: boolean): void {
  const OUT: Paint = { slot: 'hoodUp', layer: 'wool', rough: 0.92 }
  const cols = fine ? 26 : 16, rows = fine ? 11 : 8
  const skin: SkinOf = (_, y) => ['head', 'chest', smooth(1.6, 1.47, y)]
  // Rings from inside the rim, over it and back: z, half width, top y, bottom y.
  const rim: readonly (readonly [number, number, number, number])[] = [
    [0.045, 0.083, 1.757, 1.475], [0.083, 0.089, 1.768, 1.47], [0.094, 0.097, 1.779, 1.462], [0.082, 0.105, 1.787, 1.452], [0.045, 0.112, 1.793, 1.44],
    [0.0, 0.116, 1.795, 1.432], [-0.05, 0.115, 1.787, 1.43], [-0.095, 0.104, 1.765, 1.435], [-0.13, 0.082, 1.728, 1.45], [-0.152, 0.052, 1.685, 1.485], [-0.163, 0.022, 1.645, 1.55], [-0.165, 0, 1.6, 1.6],
  ]
  const pick = fine ? rim : [0, 2, 3, 5, 6, 7, 8, 9, 11].map((i) => rim[i])
  m.grid({
    rows, cols, closed: true, paint: OUT, skin, size: [0.9, 0.34],
    at: (u, v) => {
      const r = pick[Math.round(v * rows)], a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
      const mid = (r[2] + r[3]) / 2, h = (r[2] - r[3]) / 2, fold = v > 0.3 ? Math.sin(a * 6 + v * 4) * 0.0035 : 0
      // Narrower towards the throat.
      const w = r[1] * (1 - Math.max(0, -c) * 0.22) + fold
      return [s * w, mid + c * h, r[0] - Math.max(0, -c) * 0.03 * (1 - v)]
    },
    open: (_, v) => (v < 0.06 ? 0.35 : 1),
  })
}
