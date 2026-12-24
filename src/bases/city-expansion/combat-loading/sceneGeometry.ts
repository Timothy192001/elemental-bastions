// Every shape of the loading scene, worked out from numbers (no model or picture files). Pure.
import { PART } from './choreography.ts'

/** The same numbers every time: the wall falls apart the same way on every visit. */
export function dice(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const NOISE_SIZE = 128

/** Add one layer of soft random blobs, `cells` across, that tiles. */
function blobs(sum: Float32Array, size: number, cells: number, amp: number, seed: number): void {
  const roll = dice(seed)
  const grid = new Float32Array(cells * cells)
  for (let i = 0; i < grid.length; i++) grid[i] = roll()
  const step = size / cells
  const row = new Float32Array(size)
  const next = new Float32Array(size)
  // each row of the grid stretched along x once, then blended down y
  const stretch = (r: number, into: Float32Array) => {
    for (let x = 0; x < size; x++) {
      const c = Math.floor(x / step)
      const f = x / step - c
      const a = grid[r * cells + c]
      into[x] = a + (grid[r * cells + ((c + 1) % cells)] - a) * f * f * (3 - 2 * f)
    }
  }
  for (let r = 0; r < cells; r++) {
    stretch(r, row)
    stretch((r + 1) % cells, next)
    for (let k = 0; k < step; k++) {
      const f = k / step
      const e = f * f * (3 - 2 * f)
      const o = (r * step + k) * size
      for (let x = 0; x < size; x++) sum[o + x] += (row[x] + (next[x] - row[x]) * e) * amp
    }
  }
}

/** A tiling picture of three different cloud-like noises (r, g, b), each 0..255. */
export function noisePixels(size = NOISE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4).fill(255)
  for (let c = 0; c < 3; c++) {
    const sum = new Float32Array(size * size)
    for (let o = 0, cells = 4, amp = 1; o < 5 && cells <= size / 2; o++, cells *= 2, amp *= 0.52) blobs(sum, size, cells, amp, 97 * c + o + 11)
    let low = Infinity
    let high = -Infinity
    for (let i = 0; i < sum.length; i++) {
      if (sum[i] < low) low = sum[i]
      if (sum[i] > high) high = sum[i]
    }
    for (let i = 0; i < sum.length; i++) out[i * 4 + c] = Math.round(((sum[i] - low) / (high - low)) * 255)
  }
  return out
}

export interface Mesh {
  /** numbers in the order of `sizes`, one vertex after the other */
  data: Float32Array
  index: Uint16Array
  /** how many numbers each attribute takes */
  sizes: number[]
}

export const MAT = { cloth: 0, under: 1, leather: 2, metal: 3, skin: 4, hollow: 5, cloak: 6 } as const

interface Ring {
  /** place along the part's curve */
  v: number
  /** half width fore and aft, and to the sides (m) */
  a: number
  b: number
  /** depth of the cloth's folds (share of the width) */
  fold?: number
  /** how far the wind lifts it (m) */
  blow?: number
  mat?: number
  /** half the opening left in the ring (radians, 0 = closed) */
  open?: number
}

/** One warrior in robes: every part a stack of rings along its curve (`choreography.ts` moves the curves). */
export function warriorMesh(): Mesh {
  const data: number[] = []
  const index: number[] = []
  const loft = (part: number, around: number, mat: number, rings: Ring[]) => {
    const first = data.length / 12
    rings.forEach((r, i) => {
      // the ring to measure the slope against: the next one, or for the last a step beyond it
      const n = rings[i + 1]
      const p = rings[i - 1]
      const to = n ?? { v: r.v + (r.v - p.v) * 0.5, a: r.a + (r.a - p.a) * 0.5, b: r.b + (r.b - p.b) * 0.5 }
      const half = Math.PI - (r.open ?? 0)
      for (let k = 0; k <= around; k++) {
        const ang = -half + (2 * half * k) / around
        data.push(part, r.v, ang, r.blow ?? 0, r.a, r.b, r.fold ?? 0, r.mat ?? mat, to.a, to.b, to.v, rings.length > 1 ? i / (rings.length - 1) : 0)
      }
      if (i === 0) return
      for (let k = 0; k < around; k++) {
        const q = first + i * (around + 1) + k
        const o = q - (around + 1)
        index.push(o, q, o + 1, o + 1, q, q + 1)
      }
    })
  }
  const curve = (n: number, f: (v: number, i: number) => Ring): Ring[] => Array.from({ length: n + 1 }, (_, i) => f(i / n, i))

  loft(PART.torso, 20, MAT.cloth, [
    { v: 0, a: 0.15, b: 0.175, fold: 0.03 },
    { v: 0.17, a: 0.14, b: 0.165, fold: 0.04 },
    // the belt
    { v: 0.2, a: 0.15, b: 0.176, mat: MAT.leather },
    { v: 0.34, a: 0.146, b: 0.172, mat: MAT.leather },
    { v: 0.37, a: 0.134, b: 0.163, fold: 0.05 },
    { v: 0.55, a: 0.148, b: 0.188, fold: 0.05 },
    { v: 0.75, a: 0.15, b: 0.205, fold: 0.04 },
    { v: 0.9, a: 0.11, b: 0.14, fold: 0.02 },
    { v: 1, a: 0.07, b: 0.075 },
  ])
  loft(PART.skirt, 56, MAT.cloth, curve(12, (v) => ({ v, a: 0.15 + 0.17 * v ** 0.8, b: 0.175 + 0.15 * v ** 0.8, fold: 0.03 + 0.2 * v, blow: 0.09 * v * v, open: 0.12 + v * 0.62 })))
  for (const leg of [PART.legA, PART.legB]) loft(leg, 12, MAT.under, curve(12, (v) => ({ v, a: 0.095 - 0.045 * v + 0.012 * Math.sin(v * 9), b: 0.09 - 0.04 * v, fold: 0.07 })))
  for (const boot of [PART.bootA, PART.bootB])
    loft(boot, 10, MAT.leather, [{ v: 0, a: 0.03, b: 0.03 }, { v: 0.1, a: 0.06, b: 0.05 }, { v: 0.4, a: 0.062, b: 0.05 }, { v: 0.75, a: 0.045, b: 0.052 }, { v: 0.95, a: 0.028, b: 0.036 }, { v: 1, a: 0.006, b: 0.008 }])
  // wide sleeves: they hang and flutter from the elbow on, with a bound wrist inside
  for (const arm of [PART.armA, PART.armB]) {
    loft(arm, 18, MAT.cloth, curve(12, (v) => ({ v: v * 0.93, a: 0.078 + 0.075 * Math.max(0, v - 0.35) ** 1.3 * 1.7, b: 0.074 + 0.03 * v, fold: 0.06 + 0.12 * v, blow: 0.05 * v * v })))
    loft(arm, 10, MAT.leather, [{ v: 0.7, a: 0.046, b: 0.046 }, { v: 1, a: 0.036, b: 0.036 }])
  }
  for (const hand of [PART.handA, PART.handB])
    loft(hand, 10, MAT.skin, [{ v: 0, a: 0.026, b: 0.026 }, { v: 0.3, a: 0.043, b: 0.032 }, { v: 0.65, a: 0.05, b: 0.034 }, { v: 0.9, a: 0.034, b: 0.024 }, { v: 1, a: 0.006, b: 0.005 }])
  loft(PART.mantle, 36, MAT.cloak, curve(8, (v) => ({ v, a: 0.1 + 0.095 * v ** 0.7, b: 0.105 + 0.185 * v ** 0.65, fold: 0.02 + 0.09 * v, blow: 0.02 * v })))
  // the hood: from its drooping tip over the crown to the rim, then back inside into the dark
  loft(PART.hood, 22, MAT.cloak, [
    { v: 0, a: 0.008, b: 0.008 }, { v: 0.12, a: 0.062, b: 0.06, fold: 0.05 }, { v: 0.3, a: 0.118, b: 0.11, fold: 0.04 }, { v: 0.5, a: 0.156, b: 0.14, fold: 0.03 },
    { v: 0.72, a: 0.172, b: 0.147, fold: 0.03 }, { v: 0.92, a: 0.168, b: 0.134, fold: 0.03 }, { v: 1, a: 0.162, b: 0.124 }, { v: 1, a: 0.142, b: 0.106, mat: MAT.hollow }, { v: 0.8, a: 0.125, b: 0.1, mat: MAT.hollow }, { v: 0.6, a: 0.01, b: 0.01, mat: MAT.hollow },
  ])
  loft(PART.face, 14, MAT.skin, [{ v: 0, a: 0.01, b: 0.01 }, { v: 0.2, a: 0.07, b: 0.062 }, { v: 0.5, a: 0.086, b: 0.07 }, { v: 0.8, a: 0.07, b: 0.052 }, { v: 1, a: 0.01, b: 0.01 }])
  // the cloak: an open sheet behind the back that widens as it streams
  loft(PART.cloak, 40, MAT.cloak, curve(20, (v) => ({ v, a: 0.1 + 0.12 * v, b: 0.2 + 0.24 * v ** 0.8, fold: 0.02 + 0.26 * v, blow: 0.02 + 0.2 * v ** 1.4, open: 1.55 - 0.1 * v })))
  for (const sash of [PART.sashA, PART.sashB]) loft(sash, 6, MAT.metal, curve(14, (v) => ({ v, a: 0.006, b: 0.026 + 0.012 * v, blow: 0.01 + 0.06 * v })))
  return { data: new Float32Array(data), index: new Uint16Array(index), sizes: [4, 4, 4] }
}

export const STONE = { block: 0, city: 1, roof: 2 } as const

/** The shattered rampart the fight is over, and the fortress city far behind it. */
export function fortressMesh(): Mesh {
  const data: number[] = []
  const index: number[] = []
  const roll = dice(20331)
  const quad = (c: number[][], n: number[], w: number, h: number, kind: number, seed: number) => {
    const o = data.length / 12
    const uv = [[0, 0], [w, 0], [w, h], [0, h]]
    c.forEach((p, i) => data.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[i][0], uv[i][1], w, h, kind, seed))
    index.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  /** A box by its middle and size, turned by `rx`, `ry`, `rz`. */
  const corner: number[][] = []
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, kind: number, rx = 0, ry = 0, rz = 0, taper = 1) => {
    const [cx, sx, cy, sy, cz, sz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)]
    const turn = (a: number, b: number, c: number): number[] => {
      const [a1, b1] = [a * cz - b * sz, a * sz + b * cz]
      const [b2, c2] = [b1 * cx - c * sx, b1 * sx + c * cx]
      return [a1 * cy + c2 * sy, b2, -a1 * sy + c2 * cy]
    }
    for (let n = 0; n < 8; n++) {
      const t = n & 2 ? taper : 1
      const q = turn(((n & 1 ? w : -w) * t) / 2, (n & 2 ? h : -h) / 2, ((n & 4 ? d : -d) * t) / 2)
      corner[n] = [q[0] + x, q[1] + y, q[2] + z]
    }
    const p = (i: number, j: number, k: number) => corner[(i > 0 ? 1 : 0) + (j > 0 ? 2 : 0) + (k > 0 ? 4 : 0)]
    const seed = roll()
    quad([p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)], turn(0, 0, 1), w, h, kind, seed)
    quad([p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1)], turn(0, 0, -1), w, h, kind, seed)
    quad([p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1)], turn(1, 0, 0), d, h, kind, seed)
    quad([p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1)], turn(-1, 0, 0), d, h, kind, seed)
    if (taper > 0.02) quad([p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)], turn(0, 1, 0), w, d, kind, seed)
  }
  const jit = (k: number) => (roll() - 0.5) * k

  // the wall: courses of blocks left and right of the breach, which is ragged and narrows towards its foot
  const edge = (y: number) => 1.75 + 0.13 * Math.min(0, y) + 0.45 * Math.sin(y * 2.3) + jit(0.5)
  for (const s of [-1, 1]) {
    for (let row = 0; row < 15; row++) {
      const y = -0.3 - row * 0.5 - 0.25
      const start = Math.max(0.3, edge(y))
      for (let x = start + (row % 2) * 0.35, first = true; x < 12.5; first = false) {
        const w = 0.8 + roll() * 0.5
        // at the breach the wall's whole thickness shows
        const deep = x < start + 1.3 ? 4 : 1
        for (let k = 0; k < deep; k++) {
          if (first && roll() < 0.25) continue
          const loose = x < start + 1 ? 1 : 0.12
          box(s * (x + w / 2), y + jit(0.03), 1.75 - k * 0.95 + jit(0.07 + 0.12 * loose), w - 0.03, 0.47, 0.92, STONE.block, jit(0.06 * loose), jit(0.12 * loose), jit(0.09 * loose))
        }
        x += w
      }
    }
    // the walkway's slabs
    for (let k = 0; k < 4; k++) {
      for (let x = edge(0) + 0.1 + roll() * 0.4; x < 12.5; x += 1.12) {
        const near = x < 2.8 ? 1 : 0.1
        box(s * (x + 0.55), -0.16 - near * roll() * 0.08, 1.75 - k * 0.98, 1.08, 0.3, 0.94, STONE.block, jit(0.1 * near), jit(0.05), jit(0.12 * near))
      }
    }
    // the parapet behind the fighters: whole further out, broken towards the breach
    for (let x = 2.3 + roll() * 0.3; x < 12.5; x += 1.55) {
      const broken = x < 5 && roll() < 0.55
      box(s * x, 0.22, -1.72, 1.5, 0.46, 0.5, STONE.block, 0, jit(0.04), 0)
      const h = broken ? 0.22 + roll() * 0.3 : 0.78
      box(s * (x + 0.1), 0.45 + h / 2, -1.72, 0.92, h, 0.5, STONE.block, 0, jit(0.1), broken ? jit(0.3) : jit(0.03))
      if (!broken) box(s * (x + 0.1), 0.45 + h + 0.06, -1.72, 1.02, 0.12, 0.6, STONE.block)
    }
  }
  // what fell: a heap in the breach, and pieces lying on the walkway
  for (let i = 0; i < 70; i++) {
    const x = jit(4.6)
    const size = 0.25 + roll() * 0.6
    box(x, -4.9 + Math.abs(x) * 0.8 + roll() * 1.3, 1 + jit(3), size * 1.3, size, size, STONE.block, jit(3), jit(3), jit(3))
  }
  for (let i = 0; i < 26; i++) {
    const s = roll() < 0.5 ? -1 : 1
    const size = 0.08 + roll() * 0.2
    box(s * (2 + roll() * 5.5), size * 0.35, 1.9 - roll() * 3.2, size * 1.4, size, size, STONE.block, jit(1), jit(3), jit(1))
  }

  // the city: a curtain wall and towers under tapering roofs, the citadel over the breach
  const tower = (x: number, z: number, w: number, h: number, foot = -9) => {
    box(x, foot + h / 2, z, w, h, w, STONE.city, 0, 0.35)
    box(x, foot + h + 0.3, z, w * 1.22, 0.8, w * 1.22, STONE.city, 0, 0.35)
    const top = w * (0.9 + roll() * 0.7)
    box(x, foot + h + 0.7 + top / 2, z, w * 1.3, top, w * 1.3, STONE.roof, 0, 0.35, 0, 0.01)
  }
  box(0, -5, -34, 90, 8, 2, STONE.city)
  for (let i = 0; i < 40; i++) box(-44 + i * 2.25, -0.6, -33.6, 1.2, 1, 1, STONE.city)
  for (const [x, z, w, h] of [[-23, -34, 4, 13], [-14.5, -34, 3.2, 12], [-7, -40, 3, 14.5], [13, -34, 3.4, 12.6], [22, -35, 4.2, 14], [31, -36, 4, 12], [-33, -36, 4, 14]]) tower(x, z, w, h)
  tower(3.6, -52, 6.5, 19)
  tower(-0.8, -50, 3.2, 17)
  tower(8.4, -50, 3.4, 16)
  tower(3.6, -55, 3, 26)
  for (let i = 0; i < 34; i++) {
    const x = jit(74)
    const w = 2 + roll() * 2.6
    const h = 6 + roll() * 5.5
    const z = -38 - roll() * 12
    const yaw = jit(1)
    box(x, -9 + h / 2, z, w, h, w, STONE.city, 0, yaw)
    box(x, -9 + h + w * 0.28, z, w * 1.2, w * 0.56, w * 1.2, STONE.roof, 0, yaw, 0, 0.25)
  }
  return { data: new Float32Array(data), index: new Uint16Array(index), sizes: [3, 3, 4, 2] }
}

export const SHARD = { stone: 0, ice: 1, debris: 2 } as const

/** A six-sided splinter standing on the origin, 1 high, 1 thick; its facets are lit flat by the shader. */
export function splinterMesh(): Mesh {
  const data: number[] = []
  const index: number[] = []
  const rings = [[0, 0.86], [0.28, 1], [0.74, 0.74], [1, 0]]
  for (const [y, r] of rings) {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + y * 0.5
      // (uneven sides: a broken stone, not a pencil)
      const q = r * (1 + 0.22 * Math.sin(k * 2.4 + y * 3))
      data.push(Math.cos(a) * q, y + (r > 0 && y > 0 ? 0.07 * Math.sin(k * 1.7) : 0), Math.sin(a) * q)
    }
  }
  for (let i = 0; i < 3; i++) for (let k = 0; k < 6; k++) {
    const a = i * 6 + k
    const b = i * 6 + ((k + 1) % 6)
    index.push(a, b, a + 6, b, b + 6, a + 6)
  }
  return { data: new Float32Array(data), index: new Uint16Array(index), sizes: [3] }
}

/** Every splinter about: place and delay, direction and length, then thickness, kind, seed, turn. */
export function splinters(spread: number): Float32Array {
  const out: number[] = []
  const roll = dice(771)
  const jit = (k: number) => (roll() - 0.5) * k
  // Stone's monoliths break out of the walkway's edge and the breach, marching from its warrior to the middle
  for (let i = 0; i < 30; i++) {
    const k = i / 29
    const big = i % 3 === 0 ? 1 : 0.35
    const x = (-3.7 + k * 5.2) * (spread + (1 - spread) * k)
    const y = Math.abs(x) < 1.9 ? -2.6 - roll() * 0.6 : -0.35
    // taller towards the middle, where they reach for the fight
    const len = (y < -1 ? 3 : 0.8) + (0.35 + roll() * 0.65) * big * (0.9 + 1.5 * k)
    out.push(x + jit(0.4), y, 0.1 + jit(1.7), k * 0.55 + roll() * 0.08, 0.3 + jit(0.6), 1, jit(0.4), len, (0.13 + roll() * 0.1) * (0.6 + big * 1.1), SHARD.stone, roll(), roll() * 6)
  }
  // Tide's ice, along the stream (its place along it is the first number) and pointing on towards the foe
  for (let i = 0; i < 26; i++) {
    const s = 0.3 + (i / 26) * 0.64
    out.push(s, jit(1), jit(1), roll() * 0.1, -1 + jit(0.5), jit(1.7), jit(1.5), 0.3 + roll() * 0.55 * s, 0.03 + roll() * 0.05, SHARD.ice, roll(), roll() * 6)
  }
  // pieces the big burst throws up
  for (let i = 0; i < 44; i++) {
    const x = jit(5)
    const size = 0.04 + roll() ** 2 * 0.17
    out.push(x, -0.2 + roll() * 0.8, jit(2.6), roll(), x * 0.45 + jit(1.6), 1.4 + roll() * 2.6, jit(2) + 0.7, size * 1.9, size, SHARD.debris, roll(), roll() * 6)
  }
  return new Float32Array(out)
}
