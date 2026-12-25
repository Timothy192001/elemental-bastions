// The four marks, painted once into one picture (pure, seeded): a cell each, side by side two by two.
//   red: how much it covers · green: from its dark to its pale colour · blue: what glows or glints · alpha: height, 0.5 = level
import { makeRng } from '../../bases/core/index.ts'
import { smooth } from './rules.ts'

/** One cell's edge (px); the picture is twice that. */
export const CELL_PX = 256
const TAU = Math.PI * 2

const LATTICE = 64
const table = ((): Float32Array => {
  const rnd = makeRng(9137)
  return Float32Array.from({ length: LATTICE * LATTICE }, rnd)
})()
const at = (i: number, j: number): number => table[(j & (LATTICE - 1)) * LATTICE + (i & (LATTICE - 1))]

/** Soft noise, 0-1. */
function noise(x: number, y: number): number {
  const i = Math.floor(x)
  const j = Math.floor(y)
  let u = x - i
  let v = y - j
  u *= u * (3 - 2 * u)
  v *= v * (3 - 2 * v)
  const a = at(i, j)
  const b = at(i, j + 1)
  return a + (at(i + 1, j) - a) * u + (b + (at(i + 1, j + 1) - b) * u - a - (at(i + 1, j) - a) * u) * v
}
const cloud = (x: number, y: number): number => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1 + 4) * 0.3 + noise(x * 4.3 + 21, y * 4.3 + 13) * 0.15
/** 1 along a wandering line, falling off to either side. */
const vein = (v: number, width: number): number => 1 - smooth(0, width, Math.abs(v - 0.5) * 2)

/** Broken plates: the nearest middle, how near the seam to the next one is, and a number of the plate's own. */
const plate = { x: 0, y: 0, seam: 0, id: 0 }
function plates(x: number, y: number, k: number, salt: number): typeof plate {
  const px = x * k + 32
  const py = y * k + 32
  const i = Math.floor(px)
  const j = Math.floor(py)
  let one = 9
  let two = 9
  for (let b = j - 1; b <= j + 1; b++)
    for (let a = i - 1; a <= i + 1; a++) {
      const cx = a + 0.12 + 0.76 * at(a + salt, b)
      const cy = b + 0.12 + 0.76 * at(a, b + salt + 17)
      const d = Math.hypot(cx - px, cy - py)
      if (d < one) {
        two = one
        one = d
        plate.x = (cx - 32) / k
        plate.y = (cy - 32) / k
        plate.id = at(a + salt + 5, b + 29)
      } else if (d < two) two = d
    }
  plate.seam = two - one
  return plate
}

/** cover, tone, glow, height */
export type Texel = [number, number, number, number]

/** A burnt ring round an ashen middle, soot flung outward, coals along the cracks of it. */
function scorch(x: number, y: number, r: number, a: number, out: Texel): void {
  const c = Math.cos(a)
  const s = Math.sin(a)
  const rag = cloud(c * 2.2 + 8, s * 2.2 + 8)
  const edge = 0.66 + rag * 0.26
  const soot = 1 - smooth(edge - 0.3, edge, r)
  // tongues of soot, thrown out from the middle
  const ray = smooth(0.52, 0.85, noise(c * 9 + 20, s * 9 + 20)) * (1 - smooth(0.6, 0.95, r)) * 0.6
  const ring = Math.exp(-(((r - 0.5 - (rag - 0.5) * 0.2) / 0.17) ** 2))
  const grain = cloud(x * 7 + 40, y * 7 + 40)
  const ash = (1 - smooth(0.12, 0.42, r + (grain - 0.5) * 0.3)) * 0.75
  out[0] = Math.max(soot * (0.62 + 0.38 * ring + (grain - 0.5) * 0.3), ray)
  out[1] = Math.min(1, ash + (grain - 0.4) * 0.25)
  const seams = vein(cloud(x * 4.5 + 11, y * 4.5 + 30), 0.11)
  const coals = smooth(0.6, 0.78, cloud(x * 15 + 5, y * 15 + 50))
  out[2] = Math.min(1, seams * (0.3 + ring) + coals * ring * 0.8) * (1 - smooth(0.62, 0.8, r))
  out[3] = 0.5 + (grain - 0.5) * 0.3 - seams * 0.12
}

/** A sheet of ice shattered from the middle: whole plates to its very edge, white along every seam. */
function frost(x: number, y: number, r: number, a: number, out: Texel): void {
  // plates drawn out along the rays, finer in the middle
  const bent = a + (cloud(x * 2 + 3, y * 2 + 3) - 0.5) * 0.5
  const p = plates(x, y, 4.6, 3)
  const far = Math.hypot(p.x, p.y)
  const reach = 0.6 + 0.3 * Math.abs(Math.cos(Math.atan2(p.y, p.x) * 3.5 + 0.6))
  const inside = far < reach ? 1 : 0
  const { seam, id } = p
  const crack = 1 - smooth(0.015, 0.075, seam)
  const rays = vein(noise(Math.cos(bent) * 5.5 + 30, Math.sin(bent) * 5.5 + 30), 0.13) * smooth(0.04, 0.2, r)
  const rime = cloud(x * 11 + 2, y * 11 + 60)
  const rim = smooth(reach - 0.24, reach, r)
  const fine = 1 - smooth(0.02, 0.09, plates(x, y, 11, 11).seam)
  const lines = Math.max(crack, rays * 0.7, fine * 0.35 * (1 - smooth(0.2, 0.6, r)))
  // (a breath of rime past the last plates)
  const breath = (1 - smooth(0.55, 0.93, r)) * smooth(0.42, 0.72, rime) * 0.4
  out[0] = Math.max(inside * Math.min(1, 0.5 + id * 0.18 + lines * 0.5 + rim * 0.2), breath) * (1 - smooth(0.88, 0.97, r))
  out[1] = Math.min(1, 0.2 + id * 0.3 + lines * 0.7 + rime * 0.15 + (1 - inside) * 0.5)
  out[2] = inside * Math.min(1, lines * 0.8 + (id > 0.8 ? 0.35 : 0))
  // every plate tips its own way
  out[3] = 0.5 + inside * ((x - p.x) * (id - 0.5) * 2.4 + (y - p.y) * (at(Math.floor(id * 63), 7) - 0.5) * 2.4 - crack * 0.22)
}

/** Cracks from the middle outward: their direction, how far they run. */
const CRACKS = ((): { a: number; to: number; w: number; salt: number }[] => {
  const rnd = makeRng(5521)
  return Array.from({ length: 13 }, (_, i) => ({ a: ((i + rnd()) / 13) * TAU - Math.PI, to: 0.5 + rnd() * 0.45, w: 0.014 + rnd() * 0.02, salt: rnd() * 50 }))
})()

/** A bowl struck into the ground, its lip thrown up, the earth split all round. */
function crater(x: number, y: number, r: number, a: number, out: Texel): void {
  const rag = cloud(x * 3 + 14, y * 3 + 50)
  const grain = cloud(x * 9 + 33, y * 9 + 5)
  const q = r + (rag - 0.5) * 0.3
  const bowl = 1 - smooth(0.14, 0.38, q)
  const lip = Math.exp(-(((q - 0.38) / 0.12) ** 2))
  let crack = 0
  for (const c of CRACKS) {
    if (r < 0.2 || r > c.to) continue
    // (it wanders as it runs, and thins to nothing)
    const off = a - c.a - (noise(r * 9 + c.salt, c.salt) - 0.5) * 0.6
    const side = Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) * r
    const w = c.w * (1 - r / c.to) * 1.7 * (0.6 + 0.8 * noise(r * 16, c.salt + 9))
    crack = Math.max(crack, 1 - smooth(w * 0.45, w, side))
  }
  const p = plates(x, y, 5.2, 23)
  const loose = 1 - smooth(0.5, 0.86, Math.hypot(p.x, p.y) + (p.id - 0.5) * 0.3)
  const seam = (1 - smooth(0.02, 0.1, p.seam)) * loose * smooth(0.3, 0.42, r)
  const dust = (1 - smooth(0.45, 0.92, r + (rag - 0.5) * 0.3)) * 0.42
  const split = Math.max(crack, seam * 0.75)
  out[0] = Math.max(bowl * 0.92, lip * 0.85, split * 0.95, dust * (0.7 + grain * 0.6))
  out[1] = Math.min(1, Math.max(0, 0.5 + lip * 0.4 + (grain - 0.5) * 0.7 + (p.id - 0.5) * 0.25 - bowl * 0.38 - split * 0.8))
  out[2] = 0
  out[3] = 0.5 + lip * 0.3 - bowl * 0.3 - split * 0.28 + (grain - 0.5) * 0.14 + loose * (p.id - 0.5) * 0.1
}

/** Dust swept round into a ring, in long curved strokes that trail off outward; between them the ground is scoured dark,
 *  or the pale dust would not be seen on pale ground. */
function swirl(x: number, y: number, r: number, a: number, out: Texel): void {
  // (wound tighter towards the middle: the strokes run along the turn)
  const turn = a + Math.log(r + 0.06) * 3.8
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  const strokes = noise(c * 7 + 20, s * 7 + 20 + r * 1.5) * 0.6 + noise(c * 15 + 40, s * 15 + 40 + r * 2.5) * 0.4
  const arms = 0.5 + 0.5 * Math.cos(turn * 3)
  const ring = smooth(0.16, 0.42, r) * (1 - smooth(0.6, 0.95, r + (strokes - 0.5) * 0.22))
  const eye = Math.exp(-(((r - 0.22) / 0.05) ** 2)) * 0.35
  const line = smooth(0.4, 0.72, strokes)
  // (dust lies in drifts, never in one clean stroke)
  const drift = 0.35 + 0.95 * smooth(0.3, 0.65, cloud(x * 4 + 17, y * 4 + 44)) * (0.7 + 0.6 * noise(x * 26 + 3, y * 26 + 8))
  out[0] = Math.min(1, ring * (0.5 * (1 - line) * (0.6 + 0.4 * arms) + drift * line * (0.6 + 0.36 * arms)) + eye * (0.4 + strokes))
  out[1] = Math.min(1, line * (0.75 + arms * 0.25))
  out[2] = 0
  out[3] = 0.5 + ring * (strokes - 0.5) * 0.5
}

const PAINT = [scorch, frost, crater, swirl]

/** One spot of a mark: (x, y) from its middle, 1 at its edge. */
export function texel(cell: number, x: number, y: number, out: Texel): Texel {
  const r = Math.hypot(x, y)
  if (r >= 0.98) {
    out[0] = out[1] = out[2] = 0
    out[3] = 0.5
    return out
  }
  PAINT[cell](x, y, r, Math.atan2(y, x), out)
  // (nothing of it reaches the cell's edge)
  out[0] *= 1 - smooth(0.9, 0.98, r)
  return out
}

/** Paints the picture a few rows at a time, so no frame waits for it. */
export class Painter {
  readonly edge: number
  readonly data: Uint8Array<ArrayBuffer>
  private row = 0
  private readonly px: number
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
    const to = Math.min(edge, this.row + n)
    for (; this.row < to; this.row++) {
      const down = this.row >= px ? 1 : 0
      const y = (((this.row % px) + 0.5) / px) * 2 - 1
      for (let i = 0; i < edge; i++) {
        texel(down * 2 + (i >= px ? 1 : 0), (((i % px) + 0.5) / px) * 2 - 1, y, t)
        const k = (this.row * edge + i) * 4
        // (a clamped array would round and hold by itself, but three.js wants this one)
        for (let c = 0; c < 4; c++) data[k + c] = Math.max(0, Math.min(255, Math.round(t[c] * 255)))
      }
    }
  }

  finish(): void {
    this.rows(this.edge)
  }
}
