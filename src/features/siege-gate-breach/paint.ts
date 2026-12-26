// The four marks painted once into one picture (pure, seeded), a cell each, two by two, up is up on the gate.
//   red: how much it covers · green: from its dark to its pale colour · blue: what glows · alpha: height, 0.5 = level
import { makeRng } from '../../bases/core/index.ts'

export const CELL_PX = 128
const N = 64
const table = ((): Float32Array => {
  const rnd = makeRng(6421)
  return Float32Array.from({ length: N * N }, rnd)
})()
const at = (i: number, j: number): number => table[(j & (N - 1)) * N + (i & (N - 1))]
export const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** Soft noise, 0-1. */
function noise(x: number, y: number): number {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const u = smooth(0, 1, x - i)
  const v = smooth(0, 1, y - j)
  const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u
  const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u
  return a + (b - a) * v
}
const cloud = (x: number, y: number): number => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1 + 4) * 0.3 + noise(x * 4.3 + 21, y * 4.3 + 13) * 0.15

/** (`Math.hypot` takes any number of numbers, and is many times slower for it: these run for every dot of the picture) */
const dist = (x: number, y: number): number => Math.sqrt(x * x + y * y)

/** cover, tone, glow, height */
export type Texel = [number, number, number, number]

/** Planks torn open along the grain: pale fresh fibres, dark splits between them, ragged ends above and below. */
function splinter(x: number, y: number, out: Texel): void {
  // the grain runs up the door; every strand ends where it likes
  const strand = Math.floor((x + noise(x * 3 + 7, y * 1.3 + 2) * 0.12) * 17)
  const end = 0.3 + at(strand + 40, 3) * 0.62
  const low = 0.3 + at(strand + 40, 9) * 0.62
  const across = 1 - smooth(0.3, 0.74, Math.abs(x) + (at(strand + 11, 21) - 0.5) * 0.25)
  const torn = across * (1 - smooth(end - 0.1, end, y)) * (1 - smooth(low - 0.1, low, -y))
  const fibre = noise(x * 34 + 5, y * 2.6 + 30)
  // the blow itself: a gash slantwise through the middle
  const gash = Math.exp(-(((y - x * 0.55 + (noise(x * 7 + 3, 8) - 0.5) * 0.16) / 0.06) ** 2)) * (1 - smooth(0.25, 0.6, Math.abs(x)))
  // splits that run on past the tear
  let split = 0
  for (let i = 0; i < 4; i++) {
    const at0 = -0.42 + i * 0.27 + (at(i, 50) - 0.5) * 0.12 + (noise(y * 3 + i * 9, 40 + i) - 0.5) * 0.08
    const far = 0.62 + at(i, 51) * 0.32
    split = Math.max(split, (1 - smooth(0.008, 0.03, Math.abs(x - at0))) * (1 - smooth(far - 0.2, far, Math.abs(y))))
  }
  const dark = Math.max(gash, split, smooth(0.62, 0.8, fibre) * 0.6 * torn)
  out[0] = Math.max(torn * 0.93, gash, split * 0.95)
  out[1] = Math.max(0, Math.min(1, 0.5 + fibre * 0.6 - dark * 1.1))
  out[2] = 0
  out[3] = 0.5 + torn * (fibre - 0.4) * 0.5 - dark * 0.35
}

/** Soot licked upward from where the fire took hold, charred scales at its foot, embers in their cracks. */
function scorch(x: number, y: number, out: Texel): void {
  const up = (y + 0.55) / 1.45
  const wide = 0.5 - 0.3 * up + (cloud(x * 2.4 + 5, y * 1.6 + 5) - 0.5) * 0.5
  const tongue = noise(x * 6 + 12, y * 0.9 + 17)
  const foot = smooth(-0.95, -0.55, y)
  const body = (1 - smooth(wide - 0.16, wide + 0.16, Math.abs(x))) * foot * (1 - smooth(0.35 + tongue * 0.45, 0.6 + tongue * 0.5, y))
  const char = 1 - smooth(0.2, 0.55, dist(x * 1.1, y + 0.35) + (cloud(x * 5, y * 5 + 9) - 0.5) * 0.3)
  // burnt wood breaks into scales
  const sx = Math.abs(((x * 6 + noise(x * 4, y * 9) * 0.5 + 40) % 1) - 0.5)
  const sy = Math.abs(((y * 4 + noise(x * 9 + 3, y * 3) * 0.7 + 40) % 1) - 0.5)
  const seam = Math.max(smooth(0.36, 0.48, sx), smooth(0.4, 0.49, sy)) * char
  const grain = cloud(x * 9 + 30, y * 9 + 30)
  out[0] = Math.min(1, Math.max(body * (0.55 + grain * 0.4), char * 0.96))
  out[1] = Math.max(0, Math.min(1, (1 - char) * 0.25 * grain + char * (1 - seam) * (grain - 0.35) * 0.7))
  out[2] = seam * smooth(0.4, 0.62, cloud(x * 5 + 50, y * 5 + 11))
  out[3] = 0.5 - seam * 0.3 + char * (grain - 0.5) * 0.3
}

/** Cracks from the middle outward: which way, how far, how they wander; each forks once. */
const RAYS = ((): { a: number; to: number; w: number; salt: number }[] => {
  const rnd = makeRng(733)
  const main = Array.from({ length: 9 }, (_, i) => ({ a: ((i + rnd() * 0.8) / 9) * Math.PI * 2, to: 0.55 + rnd() * 0.38, w: 0.02 + rnd() * 0.016, salt: rnd() * 50 }))
  return [...main, ...main.map((m) => ({ a: m.a + (rnd() < 0.5 ? -1 : 1) * (0.25 + rnd() * 0.2), to: m.to * 0.85, w: m.w * 0.7, salt: m.salt + 3 }))]
})()

/** Frost driven into the face: white cracks in a star, ice-blue beside them, a breath of rime between. */
function frost(x: number, y: number, out: Texel): void {
  const r = dist(x, y)
  const a = Math.atan2(y, x)
  let crack = 0
  let near = 0
  for (const c of RAYS) {
    if (r > c.to) continue
    const off = a - c.a - (noise(r * 6 + c.salt, c.salt) - 0.5) * 0.75
    const side = Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) * r
    const w = c.w * (1.15 - r / c.to)
    crack = Math.max(crack, 1 - smooth(w * 0.5, w, side))
    near = Math.max(near, (1 - smooth(0, 0.14, side)) * (1 - r / c.to))
  }
  const rime = cloud(x * 8 + 4, y * 8 + 60)
  // needles of ice across the rime
  const needle = smooth(0.66, 0.86, noise((x + y) * 13 + 9, (x - y) * 3 + 9)) + smooth(0.68, 0.86, noise((x - y) * 13 + 31, (x + y) * 3 + 21))
  const breath = 1 - smooth(0.3, 0.88, r + (rime - 0.5) * 0.7)
  out[0] = Math.min(1, Math.max(crack, near * 0.75, breath * (0.4 + rime * 0.25 + needle * 0.25)))
  out[1] = Math.min(1, crack * 0.95 + needle * 0.35 * breath + rime * 0.45)
  out[2] = crack * 0.6
  out[3] = 0.5 + breath * (rime - 0.5) * 0.25 + near * 0.1 - crack * 0.3
}

/** Stone broken away: a hollow of flat facets with fresh pale faces, a dark lip above, hairlines running off. */
function chip(x: number, y: number, out: Texel): void {
  const r = dist(x, y)
  const a = Math.atan2(y, x)
  // the nearest of a few scattered middles: a facet each
  let one = 9
  let two = 9
  let id = 0
  const [px, py] = [x * 2.6 + 20, y * 2.6 + 20]
  for (let j = Math.floor(py) - 1; j <= Math.floor(py) + 1; j++)
    for (let i = Math.floor(px) - 1; i <= Math.floor(px) + 1; i++) {
      const d = dist(i + 0.15 + at(i, j) * 0.7 - px, j + 0.15 + at(i + 31, j + 7) * 0.7 - py)
      if (d < one) {
        two = one
        one = d
        id = at(i + 13, j + 41)
      } else if (d < two) two = d
    }
  const edge = 0.48 + noise(Math.cos(a) * 3 + 9, Math.sin(a) * 3 + 9) * 0.3 + (noise(Math.cos(a) * 9 + 30, Math.sin(a) * 9 + 30) - 0.5) * 0.14
  const inside = 1 - smooth(edge - 0.04, edge, r)
  const seam = (1 - smooth(0.02, 0.1, two - one)) * inside
  let hair = 0
  for (let i = 0; i < 4; i++) {
    const off = a - (i * 1.7 + 0.4) - (noise(r * 7 + i * 5, i + 3) - 0.5) * 0.7
    const side = Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) * r
    hair = Math.max(hair, (1 - smooth(0.008, 0.026, side)) * (1 - smooth(0.7, 0.92, r)) * smooth(0.2, 0.4, r))
  }
  const grain = cloud(x * 14 + 3, y * 14 + 8)
  // (light comes from above: the upper lip throws its shadow into the hollow)
  const lip = inside * smooth(edge - 0.26, edge - 0.02, r) * smooth(-0.1, 0.5, Math.sin(a))
  out[0] = Math.max(inside * 0.95, hair * 0.85)
  out[1] = Math.max(0, Math.min(1, inside * (0.42 + id * 0.4 + (grain - 0.5) * 0.5) - lip * 0.6 - seam * 0.3))
  out[2] = 0
  out[3] = 0.5 - inside * (0.22 + id * 0.12) - seam * 0.1 + (grain - 0.5) * 0.12 - hair * 0.2
}

const PAINT = [splinter, scorch, frost, chip]

/** One spot of a mark: (x, y) from its middle, 1 at its edge. Nothing reaches the edge. */
export function texel(cell: number, x: number, y: number, out: Texel): Texel {
  PAINT[cell](x, y, out)
  const far = Math.max(Math.abs(x), Math.abs(y))
  out[0] = Math.max(0, out[0]) * (1 - smooth(0.88, 0.98, far))
  if (out[0] <= 0) {
    out[0] = out[1] = out[2] = 0
    out[3] = 0.5
  }
  return out
}

/** Paints a few rows at a time, so no frame waits for it. */
export class Painter {
  readonly edge: number
  readonly data: Uint8Array<ArrayBuffer>
  private readonly px: number
  private row = 0
  private readonly t: Texel = [0, 0, 0, 0]

  constructor(px = CELL_PX) {
    this.px = px
    this.edge = px * 2
    this.data = new Uint8Array(this.edge * this.edge * 4)
  }

  get done(): boolean {
    return this.row >= this.edge
  }

  rows(n: number): void {
    const { edge, px, data, t } = this
    for (const to = Math.min(edge, this.row + n); this.row < to; this.row++)
      for (let i = 0; i < edge; i++) {
        texel((this.row >= px ? 2 : 0) + (i >= px ? 1 : 0), (((i % px) + 0.5) / px) * 2 - 1, (((this.row % px) + 0.5) / px) * 2 - 1, t)
        for (let c = 0; c < 4; c++) data[(this.row * edge + i) * 4 + c] = Math.max(0, Math.min(255, Math.round(t[c] * 255)))
      }
  }
}
