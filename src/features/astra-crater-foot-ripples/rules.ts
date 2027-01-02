// Where a boot meets the Trial's crater water, and the rings it leaves. Pure: no DOM, no three.js.
//
// The timing is the lagoon's own (src/game/ripples.ts, MASTER_PLAN 3.6): a ring is born `RIPPLES.start` m wide, its
// leading crest runs out at `RIPPLES.speed` m/s (about √(g·h) for water a hand or two deep, which is what these pools
// are) and it is gone after `RIPPLES.life` s, its strength falling as `rippleAmp` does. A wading step is
// `RIPPLES.step` strong. What is new here is *where* and *when*: under each boot, once, as its sole goes down through the
// surface of water that is really there (the map's `arenaPools`, deeper than a film over the ground).
import { RIPPLES, rippleAmp, rippleFront } from '../../game/ripples.ts'

export { RIPPLES, rippleAmp, rippleFront }

export const CRATER = {
  /** rings the water knows at once (the shader's loop): phones / everything else */
  slots: { lite: 8, full: 16 },
  /** of those, how many a quality tier fills ('low' keeps fewer at once: the oldest, nearly settled, gives way) */
  share: { low: 0.75, medium: 1, high: 1 } as Readonly<Record<string, number>>,
  /** the boot joints' heights over a flat sole (m, a fighter of size 1; src/game/grounding.ts GROUNDING) */
  ankle: 0.098,
  ball: 0.025,
  /** less water than this over the ground (m) is wet mud, not water: no ring */
  film: 0.012,
  /** the sole goes this far under the surface before it counts as in (m) ... */
  enter: 0.004,
  /** ... and this far over it before it counts as out again (m): a planted boot that shivers stays in */
  leave: 0.022,
  /** slowest downward speed of a sole that makes a ring (m/s): a boot sinking into the mud does not */
  down: 0.12,
  /** one boot rings at most this often (s) */
  gap: 0.16,
  /** a boot that moved further than this in a frame was put somewhere (a new round, a rematch, a warp): no ring (m) */
  jump: 0.9,
  /** a boot under water lifted at least `lift` m off the bed and set down again within `bed` m of it: a stride through
   *  water too deep to step out of. It rings `wade` as strongly as a step in */
  lift: 0.06,
  bed: 0.03,
  wade: 0.55,
  /** a ring's strength from the sole's downward speed (m/s): `RIPPLES.step` × (base + per × speed), at most `most` */
  base: 0.6,
  per: 0.32,
  most: 2.2,
  /** in water shallower than `shallow` m a ring starts weaker, down to `thin` of its strength at the film */
  shallow: 0.05,
  thin: 0.45,
  /** with Reduce motion: how strongly the rings tilt the water */
  calm: 0.5,
  /** the clock is wound back by `wind` s when it passes it (the shader's float stays exact) */
  wind: 1800,
} as const

/** Pools as numbers: x, z, r (the drawn water reaches r × `REACH`), y (the water's height), four to a pool. */
export const REACH = 1.25
export const POOL_MAX = 32

export interface PoolLike {
  x: number
  z: number
  r: number
  y: number
}

export class Pools {
  readonly data = new Float64Array(POOL_MAX * 4)
  count = 0
  /** a circle round all of them: x, z, r */
  readonly all = new Float64Array(3)

  set(list: readonly PoolLike[]): void {
    const n = Math.min(POOL_MAX, list.length)
    let lx = Infinity, hx = -Infinity, lz = Infinity, hz = -Infinity
    for (let i = 0; i < n; i++) {
      const p = list[i]
      const o = i * 4
      this.data[o] = p.x
      this.data[o + 1] = p.z
      this.data[o + 2] = p.r
      this.data[o + 3] = p.y
      const r = p.r * REACH
      if (p.x - r < lx) lx = p.x - r
      if (p.x + r > hx) hx = p.x + r
      if (p.z - r < lz) lz = p.z - r
      if (p.z + r > hz) hz = p.z + r
    }
    this.count = n
    if (n === 0) {
      this.all[0] = this.all[1] = this.all[2] = 0
      return
    }
    const cx = (lx + hx) / 2
    const cz = (lz + hz) / 2
    const ex = (hx - lx) / 2
    const ez = (hz - lz) / 2
    this.all[0] = cx
    this.all[1] = cz
    this.all[2] = Math.sqrt(ex * ex + ez * ez)
  }

  /** The pool whose drawn water covers (x, z), or -1. */
  at(x: number, z: number): number {
    const d = this.data
    for (let i = 0; i < this.count; i++) {
      const o = i * 4
      const dx = x - d[o]
      const dz = z - d[o + 1]
      const r = d[o + 2] * REACH
      if (dx * dx + dz * dz < r * r) return i
    }
    return -1
  }

  /** Whether anything within `pad` m of (x, z) could be water. */
  near(x: number, z: number, pad: number): boolean {
    if (this.count === 0) return false
    const a = this.all
    const dx = x - a[0]
    const dz = z - a[1]
    const r = a[2] + pad
    if (dx * dx + dz * dz > r * r) return false
    const d = this.data
    for (let i = 0; i < this.count; i++) {
      const o = i * 4
      const ex = x - d[o]
      const ez = z - d[o + 1]
      const q = d[o + 2] * REACH + pad
      if (ex * ex + ez * ez < q * q) return true
    }
    return false
  }

  y(i: number): number {
    return this.data[i * 4 + 3]
  }
}

/** What a boot's step is told and answers, as numbers (none of them is boxed on the way): */
export const IO = {
  /** the sole's spot (m), the ripple clock (s), the frame's seconds */
  x: 0, y: 1, z: 2, now: 3, dt: 4,
  /** answered: the strength of a ring that starts now (0: none) */
  strength: 5,
  /** asked of the ground: the drawn ground's height at (x, z) */
  ground: 6,
} as const
export const ioArray = (): Float64Array => new Float64Array(8)

/** The ground's height under a boot in pool `pool`: into `io[IO.ground]` for the spot `io[IO.x]`, `io[IO.z]`. */
export interface GroundLike {
  height(pool: number, io: Float64Array): void
}

/**
 * The drawn ground round each pool, without asking the terrain every frame (its `surfaceAt` makes garbage at each call):
 * the terrain's own height samples on its `cell` m grid are read once per map round each pool, and a height is the same
 * two flat triangles between them as the ground's mesh (terrain.ts `surfaceAt`). Outside them: NaN.
 */
export class Bed {
  /** per pool: the grid index of its first node (x, z), nodes across (x, z), where its heights start */
  readonly meta = new Float64Array(POOL_MAX * 5)
  heights = new Float64Array(0)
  count = 0
  cell = 2
  half = 0

  fill(pools: Pools, height: (x: number, z: number) => number, cell: number, half: number): void {
    this.cell = cell
    this.half = half
    const d = pools.data
    let total = 0
    for (let i = 0; i < pools.count; i++) {
      const o = i * 4
      const r = d[o + 2] * REACH
      const ix = Math.floor((d[o] - r + half) / cell)
      const iz = Math.floor((d[o + 1] - r + half) / cell)
      const nx = Math.floor((d[o] + r + half) / cell) - ix + 2
      const nz = Math.floor((d[o + 1] + r + half) / cell) - iz + 2
      const m = i * 5
      this.meta[m] = ix
      this.meta[m + 1] = iz
      this.meta[m + 2] = nx
      this.meta[m + 3] = nz
      this.meta[m + 4] = total
      total += nx * nz
    }
    this.heights = new Float64Array(total)
    for (let i = 0; i < pools.count; i++) {
      const m = i * 5
      const ix = this.meta[m], iz = this.meta[m + 1], nx = this.meta[m + 2], nz = this.meta[m + 3], at = this.meta[m + 4]
      for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) this.heights[at + b * nx + a] = height(-half + (ix + a) * cell, -half + (iz + b) * cell)
    }
    this.count = pools.count
  }

  private readonly ask = ioArray()

  /** The height at `io[IO.x]`, `io[IO.z]` into `io[IO.ground]` (NaN: outside). Nothing is boxed on the way. */
  into(pool: number, io: Float64Array): void {
    io[IO.ground] = NaN
    if (pool < 0 || pool >= this.count) return
    const m = pool * 5
    const gx = (io[IO.x] + this.half) / this.cell
    const gz = (io[IO.z] + this.half) / this.cell
    const ix = Math.floor(gx)
    const iz = Math.floor(gz)
    const a = ix - this.meta[m]
    const b = iz - this.meta[m + 1]
    const nx = this.meta[m + 2]
    if (a < 0 || b < 0 || a + 1 >= nx || b + 1 >= this.meta[m + 3]) return
    const fx = gx - ix
    const fz = gz - iz
    const h = this.heights
    const o = this.meta[m + 4] + b * nx + a
    const hb = h[o + nx]
    const hd = h[o + 1]
    if (fx + fz <= 1) {
      const ha = h[o]
      io[IO.ground] = ha + (hd - ha) * fx + (hb - ha) * fz
      return
    }
    const hc = h[o + nx + 1]
    io[IO.ground] = hc + (hb - hc) * (1 - fx) + (hd - hc) * (1 - fz)
  }

  /** The same, for checks. */
  at(pool: number, x: number, z: number): number {
    const q = this.ask
    q[IO.x] = x
    q[IO.z] = z
    this.into(pool, q)
    return q[IO.ground]
  }
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** How strong a ring starts: from the sole's speed down into the water (m/s) and the water's depth there (m). */
export function entryStrength(downSpeed: number, depth: number): number {
  let k = CRATER.base + CRATER.per * (downSpeed > 0 ? downSpeed : 0)
  if (k > CRATER.most) k = CRATER.most
  const thin = CRATER.thin + (1 - CRATER.thin) * smooth(CRATER.film, CRATER.shallow, depth)
  return RIPPLES.step * k * thin
}

/**
 * Where one boot's sole is and what it last did. `step` is given the sole (its lowest point's height and the spot under
 * the boot that meets the water first) every frame and answers with the strength of a ring that starts there now, or 0.
 */
export class BootTrack {
  /** the sole is under a pool's surface */
  wet = false
  /** a sole under water that has lifted off the bed since it last set down */
  lifted = false
  known = false
  /** what the last frame did: 1 stepped in, 2 strode through; and the pool it is in */
  kind = 0
  pool = -1
  /** the sole's x, y, z, the clock when it last rang, the depth under it */
  readonly st = new Float64Array([0, 0, 0, -1e9, 0])

  forget(): void {
    this.known = false
    this.wet = false
    this.lifted = false
    this.kind = 0
    this.pool = -1
  }

  /**
   * One frame: the sole in `io` (x, y, z, the clock, the frame's seconds); `ground` tells the drawn ground. Answers what
   * it did (0 nothing, 1 stepped in, 2 strode through on the bed), with the ring's strength in `io[IO.strength]`.
   */
  step(io: Float64Array, pools: Pools, ground: GroundLike): number {
    const x = io[IO.x]
    const y = io[IO.y]
    const z = io[IO.z]
    const now = io[IO.now]
    const dt = io[IO.dt]
    io[IO.strength] = 0
    const st = this.st
    const dx = x - st[0]
    const dz = z - st[2]
    const was = st[1]
    const first = !this.known || dx * dx + dz * dz > CRATER.jump * CRATER.jump
    st[0] = x
    st[1] = y
    st[2] = z
    this.kind = 0
    this.known = true
    const i = pools.at(x, z)
    this.pool = i
    if (i < 0) {
      this.wet = this.lifted = false
      return 0
    }
    const top = pools.data[i * 4 + 3]
    ground.height(i, io)
    const depth = top - io[IO.ground]
    st[4] = depth
    if (!(depth >= CRATER.film)) {
      // the bank: wet mud, no water over it
      this.wet = this.lifted = false
      return 0
    }
    if (first || !(dt > 0)) {
      // put here (or no time passed): whatever it stands in, it did not step into it
      this.wet = y < top - CRATER.enter
      this.lifted = false
      return 0
    }
    const vy = (y - was) / dt
    if (!this.wet) {
      if (y >= top - CRATER.enter) return 0
      this.wet = true
      this.lifted = false
      if (vy > -CRATER.down || now - st[3] < CRATER.gap) return 0
      st[3] = now
      this.kind = 1
      io[IO.strength] = entryStrength(-vy, depth)
      return 1
    }
    if (y > top + CRATER.leave) {
      this.wet = this.lifted = false
      return 0
    }
    // under water: a stride along the bed rings as the boot sets down again
    const over = y - (top - depth)
    if (over > CRATER.lift) this.lifted = true
    else if (this.lifted && over < CRATER.bed && vy < -CRATER.down && now - st[3] >= CRATER.gap) {
      this.lifted = false
      st[3] = now
      this.kind = 2
      io[IO.strength] = entryStrength(-vy, depth) * CRATER.wade
      return 2
    }
    return 0
  }

  /** where the sole was last (m) */
  get x(): number {
    return this.st[0]
  }
  get y(): number {
    return this.st[1]
  }
  get z(): number {
    return this.st[2]
  }
  /** the clock when it last rang */
  get last(): number {
    return this.st[3]
  }
  /** the water's depth under it (m) */
  get depth(): number {
    return this.st[4]
  }

  /** The clock was wound back by `by` s. */
  wind(by: number): void {
    this.st[3] -= by
  }
}

/**
 * The sole of a boot from its ankle and ball joints (world, m) and the fighter's `size`: its lowest height, and the spot
 * that goes into the water first (the heel's side on a heel strike, the ball's on a sprinter's forefoot), into `out`
 * (x, y, z).
 */
export function soleOf(ax: number, ay: number, az: number, bx: number, by: number, bz: number, size: number, out: Float64Array): void {
  const heel = ay - CRATER.ankle * size
  const toe = by - CRATER.ball * size
  // 0: the heel is down first .. 1: the toes are
  const w = clamp01(0.5 + (heel - toe) / (0.06 * size))
  const u = 0.1 + 0.85 * w
  out[0] = ax + (bx - ax) * u
  out[1] = heel < toe ? heel : toe
  out[2] = az + (bz - az) * u
}

/**
 * The rings now on the water, four numbers each in two lists, as the shader reads them:
 * `a` = x, z, birth (clock s), strength; `b` = the pool's x, z, drawn radius (a ring stays in its own pool), crest scale.
 * When every slot in use is taken, the oldest ring gives way (as the lagoon's do: `addRipple`).
 */
export class RingPool {
  readonly a: Float32Array
  readonly b: Float32Array
  /** slots there are, slots in use now (a quality tier uses fewer) */
  readonly slots: number
  limit: number
  /** bumped at every change: the uniforms are copied when it moves */
  version = 0
  added = 0

  constructor(slots: number) {
    this.slots = slots
    this.limit = slots
    this.a = new Float32Array(slots * 4)
    this.b = new Float32Array(slots * 4)
    this.clear()
  }

  clear(): void {
    for (let i = 0; i < this.slots; i++) {
      this.a[i * 4 + 2] = -1e6
      this.a[i * 4 + 3] = 0
    }
    this.version++
  }

  /** Fewer (or more again) of the slots; those let go are emptied. */
  use(n: number): void {
    const k = n < 1 ? 1 : n > this.slots ? this.slots : Math.round(n)
    if (k === this.limit) return
    for (let i = k; i < this.slots; i++) this.a[i * 4 + 3] = 0
    this.limit = k
    this.version++
  }

  /** A ring from `r`: x, z, the clock now, strength, its pool's x, z and drawn radius, crest scale. Its slot. */
  add(r: Float64Array): number {
    const now = r[2]
    let pick = 0
    let oldest = Infinity
    for (let i = 0; i < this.limit; i++) {
      const o = i * 4
      // an empty or finished slot first
      const t = this.a[o + 3] <= 0 || now - this.a[o + 2] >= RIPPLES.life ? -Infinity : this.a[o + 2]
      if (t < oldest) {
        oldest = t
        pick = i
      }
    }
    const o = pick * 4
    for (let k = 0; k < 4; k++) {
      this.a[o + k] = r[k]
      this.b[o + k] = r[4 + k]
    }
    this.added++
    this.version++
    return pick
  }

  /** Rings still moving at `now`. */
  live(now: number): number {
    let n = 0
    for (let i = 0; i < this.limit; i++) {
      const o = i * 4
      if (this.a[o + 3] > 0 && rippleAmp(now - this.a[o + 2], this.a[o + 3]) > 0) n++
    }
    return n
  }

  /** The clock was wound back by `by` s. */
  wind(by: number): void {
    for (let i = 0; i < this.slots; i++) this.a[i * 4 + 2] -= by
    this.version++
  }
}

/** The water's tilt from one ring (as the shader has it, for checks): slope along the way out from its middle, at `dist` m,
 *  `age` s after it began, with `strength`, `scale` (its crests' spacing) and `depth` m of water there. */
export function ringSlope(dist: number, age: number, strength: number, scale: number, depth: number): number {
  if (age <= 0 || age >= RIPPLES.life || strength <= 0) return 0
  const L = dist + 1e-3
  const dd = L - rippleFront(age)
  const tail = RING.tail + age * RING.tailGrow
  const k = rippleAmp(age, strength) / Math.sqrt(1 + L * RING.spread)
  const lam = (RING.crest + age * RING.crestGrow) * scale
  const env = dd > 0 ? Math.exp(-dd * dd * RING.ahead) : Math.exp(-(dd * dd) / (tail * tail))
  let s = Math.sin((dd * 6.283185307) / lam) * env * k
  const young = 1 - age * RING.splashFade
  if (young > 0) s += Math.sin(L * RING.splashK) * Math.exp(-L * L * RING.splashW) * young * strength * RING.splash
  return s * RING.gain * smooth(0, RING.bank, depth)
}

/** The shape of a ring in the water (the shader's numbers). */
export const RING = {
  /** the train of crests behind the leading one is `tail` m long at birth and grows `tailGrow` m a second */
  tail: 0.12,
  tailGrow: 0.5,
  /** the leading crest's front is sharper than its tail: exp(-d² × ahead) (too sharp and, seen low across the water,
   *  an old ring reads as a drawn line) */
  ahead: 140,
  /** crest spacing (m) at birth and how it opens each second (the longer waves run ahead as the ring spreads) */
  crest: 0.13,
  crestGrow: 0.11,
  /** the strength thins as the ring widens (1 / √(1 + spread × r)): a step's ring is gentle by the time it reaches the
   *  bank */
  spread: 3.6,
  /** the boot's own dimple and the splash ring round it, while the ring is young */
  splash: 0.7,
  splashK: 30,
  splashW: 26,
  splashFade: 2.6,
  /** how far a ring tilts the water at strength 1 */
  gain: 1.05,
  /** water this shallow (m) and less: the rings die out on the bank */
  bank: 0.06,
} as const

/** The quality tier's share of the slots. */
export function slotsFor(slots: number, tier: string): number {
  const k = CRATER.share[tier] ?? CRATER.share.medium
  return Math.max(1, Math.round(slots * k))
}
