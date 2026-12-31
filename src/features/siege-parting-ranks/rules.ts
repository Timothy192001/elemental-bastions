// The way the ranks open for the hero: every number, how wide the lane is where, and one soldier's steps out of it and back.
// Pure: no page, no Three. What is kept a soldier lies in arrays made once; numbers go in and out through `io`, for a call
// that passes fractions leaves one behind for each on Node 22.

export const LANE = {
  /** m to either side of the hero, ahead of them and behind them that nobody stands in */
  beside: 1.75,
  ahead: 1.6,
  behind: 1.3,
  /** how far it goes ahead and back (m), and over how much of its end it closes */
  reach: 10,
  back: 6.5,
  close: 2.5,
  /** it ends this far short of the nearest enemy, and is gone when that leaves less than `least` */
  short: 3.5,
  least: 1.5,
  /** m a second it grows and shrinks */
  grow: 7,
  /** it stays where it lies until the player looks this far away from it (rad), or a little for `settle` s; then it turns
   *  this fast (rad/s): nobody shuffles about for a glance */
  hold: 0.35,
  settle: 0.8,
  turn: 4,
  /** a hero this fast (m/s) is always given the way they look */
  run: 2,
} as const

export const STEP = {
  /** a soldier who stands sets out for no less than this (m) */
  worth: 0.25,
  /** m/s: the slowest and the fastest step, and what the hero's own speed and the soldier's add to the fastest */
  slow: 0.9,
  fast: 1.8,
  hurry: 0.35,
  /** whoever steps aside turns this far at most (rad), this share of it a second, and never faster than this (rad/s) */
  turn: 1.2,
  ease: 7,
  spin: 5,
  /** whoever crosses the lane goes round the hero: this far before or behind them (m), beginning so far to the side; at most
   *  this fast (m/s), and not before a hero who runs (`LANE.run`): there is no keeping ahead of one */
  round: 1.2,
  from: 1.9,
  rush: 6,
  /** on the other side of the hero by this much, a soldier's lane is the other way too (m) */
  swap: 0.7,
} as const

/** Half the width of the lane `a` metres ahead of the hero (behind: below 0), when it reaches `reach` ahead. */
export function halfWidth(a: number, reach: number): number {
  if (reach <= 0) return 0
  const L = LANE
  if (a >= reach || a <= -L.back) return 0
  const edge = a > 0 ? reach - a : L.back + a
  const shut = edge >= L.close ? 1 : edge / L.close
  // (from the hero's shoulders to the lane's own width over the second metre)
  const off = a > 0 ? a : -a
  const wide = a > 0 ? L.ahead : L.behind
  const t = off <= 1 ? 0 : off >= 2 ? 1 : off - 1
  // (with an enemy near it is narrower, too: the ranks close up)
  const open = reach >= 4 ? 1 : reach / 4
  return (L.beside + (wide - L.beside) * t) * open * shut * (2 - shut)
}

/** Where somebody `r` metres off the lane's middle stands when it is `w` wide to that side: never within it, the order of a
 *  rank kept, and those far out hardly moved. */
export function outward(r: number, w: number): number {
  const c = Math.cbrt(w * Math.sqrt(w) + r * Math.sqrt(r))
  return c * c
}

export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** What is solid, in cells of half a metre: nobody steps into a rock, a tent or a row of stakes. */
export class Solids {
  private static readonly W = 256
  private readonly cells: Uint8Array
  private readonly minZ: number
  private readonly rows: number

  constructor(minZ: number, maxZ: number, circles: readonly { x: number; z: number; r: number }[], room = 0.35) {
    const W = Solids.W
    this.minZ = minZ
    this.rows = Math.max(1, Math.ceil((maxZ - minZ) * 2))
    this.cells = new Uint8Array(W * this.rows)
    for (const c of circles) {
      const r = c.r + room
      for (let j = Math.max(0, Math.floor((c.z - r - minZ) * 2)); j <= Math.min(this.rows - 1, (c.z + r - minZ) * 2); j++) {
        for (let i = Math.max(0, Math.floor((c.x - r + 64) * 2)); i <= Math.min(W - 1, (c.x + r + 64) * 2); i++) {
          const dx = (i + 0.5) / 2 - 64 - c.x
          const dz = (j + 0.5) / 2 + minZ - c.z
          if (dx * dx + dz * dz < r * r) this.cells[j * W + i] = 1
        }
      }
    }
  }

  /** The cell of a place, -1 off the field. */
  at(x: number, z: number): boolean {
    const i = Math.floor((x + 64) * 2)
    const j = Math.floor((z - this.minZ) * 2)
    return i < 0 || j < 0 || i >= Solids.W || j >= this.rows || this.cells[j * Solids.W + i] === 1
  }
}

const MOST = 1536
/** `Parting.io`: where a soldier stands by the rules, which way they face and how fast they go; then the same as drawn. */
export const IO = { x: 0, z: 1, yaw: 2, pace: 3 } as const

export class Parting {
  readonly io = new Float64Array(4)
  /** the hero: x, z, their pace (m/s); the way the player looks (rad); m to the nearest enemy */
  readonly hero = new Float64Array(5)
  solids: Solids | null = null
  /** m ahead the lane reaches now, and which way it lies */
  private readonly lane = new Float64Array(2)
  private aiming = false
  /** s the player has been looking a little past the lane */
  private past = 0
  private laid = false
  private n = 0
  private readonly slots = new Map<number, number>()
  private readonly dx = new Float64Array(MOST)
  private readonly dz = new Float64Array(MOST)
  private readonly turned = new Float64Array(MOST)
  private readonly pace = new Float64Array(MOST)
  private readonly side = new Int8Array(MOST)
  private readonly going = new Uint8Array(MOST)
  private readonly to = new Float64Array(2)

  get reach(): number {
    return this.lane[0]
  }

  get yaw(): number {
    return this.lane[1]
  }

  /** How many have stepped aside. */
  get aside(): number {
    let n = 0
    for (let i = 0; i < this.n; i++) if (this.dx[i] !== 0 || this.dz[i] !== 0) n++
    return n
  }

  /** `open`: may there be a lane at all? */
  lay(open: boolean, dt: number): void {
    const { hero, lane } = this
    const L = LANE
    let want = open ? Math.min(L.reach, hero[4] - L.short) : 0
    if (want < L.least) want = 0
    const most = L.grow * dt
    const d = want - lane[0]
    lane[0] += d > most ? most : d < -most ? -most : d
    if (!this.laid || (lane[0] <= 0 && want <= 0)) {
      lane[1] = hero[3]
      this.laid = true
      return
    }
    const off = wrap(hero[3] - lane[1])
    const far = off < 0 ? -off : off
    this.past = far > 0.04 ? this.past + dt : 0
    if (far > L.hold || this.past > L.settle || hero[2] > L.run) this.aiming = true
    if (far < 0.01) this.aiming = false
    if (!this.aiming) return
    const turn = L.turn * dt
    lane[1] = wrap(lane[1] + (off > turn ? turn : off < -turn ? -turn : off))
  }

  private free(px: number, pz: number, tx: number, tz: number): boolean {
    const s = this.solids
    return !s || (!s.at(px + tx, pz + tz) && !s.at(px + tx / 2, pz + tz / 2))
  }

  /** How far off their place the lane wants somebody who stands at `io`, into `to`. */
  private aim(i: number): void {
    const { io, hero, lane, to } = this
    to[0] = to[1] = 0
    const x = io[IO.x] - hero[0]
    const z = io[IO.z] - hero[1]
    if (x * x + z * z > 200) return
    const s = Math.sin(lane[1])
    const c = Math.cos(lane[1])
    const a = x * s + z * c
    const w = halfWidth(a, lane[0])
    if (w <= 0) return
    // (to the one hand: the way is (c, -s))
    const r = x * c - z * s
    if (i >= 0 && (this.side[i] === 0 || r * this.side[i] < -STEP.swap)) this.side[i] = r < 0 ? -1 : 1
    const hand = i >= 0 ? this.side[i] : r < 0 ? -1 : 1
    for (let k = 0; k < 2; k++) {
      const h = k ? -hand : hand
      const own = r * h > 0 ? r * h : 0
      const by = h * outward(own, w) - r
      if (!this.free(io[IO.x], io[IO.z], c * by, -s * by)) continue
      to[0] = c * by
      to[1] = -s * by
      return
    }
  }

  /** Soldier `key` stands at `io` by the rules: takes their next step, and leaves in `io` how they are drawn. */
  step(key: number, dt: number): void {
    let i = this.slots.get(key) ?? -1
    this.aim(i)
    const { io, to, dx, dz, turned, going } = this
    if (i < 0) {
      if ((to[0] === 0 && to[1] === 0) || this.n >= MOST) return
      this.slots.set(key, (i = this.n++))
    }
    const S = STEP
    const gx = to[0] - dx[i]
    const gz = to[1] - dz[i]
    const gap = Math.sqrt(gx * gx + gz * gz)
    // (whoever has got there stands, until it is worth a step again: following a lane that creeps would be a glide)
    if (gap < 1e-6) going[i] = 0
    else if (gap > S.worth || io[IO.pace] > 0.8 || (to[0] === 0 && to[1] === 0)) going[i] = 1
    const ox = dx[i]
    const oz = dz[i]
    if (going[i] && dt > 0) {
      const top = S.fast + S.hurry * (this.hero[2] + io[IO.pace])
      let v = gap * 3
      v = v < S.slow ? S.slow : v > top ? top : v
      const part = v * dt >= gap ? 1 : (v * dt) / gap
      dx[i] = part === 1 ? to[0] : dx[i] + gx * part
      dz[i] = part === 1 ? to[1] : dz[i] + gz * part
      if (this.hero[2] < LANE.run) this.pass(i, S.rush * dt)
    }
    let mx = dt > 0 ? (dx[i] - ox) / dt : 0
    let mz = dt > 0 ? (dz[i] - oz) / dt : 0
    let want = 0
    const own = io[IO.pace]
    if (mx !== 0 || mz !== 0) {
      mx += Math.sin(io[IO.yaw]) * own
      mz += Math.cos(io[IO.yaw]) * own
      this.pace[i] = Math.sqrt(mx * mx + mz * mz)
      want = wrap(Math.atan2(mx, mz) - io[IO.yaw])
      want = want > S.turn ? S.turn : want < -S.turn ? -S.turn : want
    } else this.pace[i] = own
    const spin = (want - turned[i]) * Math.min(1, S.ease * dt)
    const most = S.spin * dt
    turned[i] += spin > most ? most : spin < -most ? -most : spin
    if (want === 0 && turned[i] < 0.002 && turned[i] > -0.002) turned[i] = 0
    this.put(i)
  }

  /** Somebody who is on the way across goes round the hero, `most` metres at a time. */
  private pass(i: number, most: number): void {
    if (this.lane[0] <= 0) return
    const { io, hero, lane, dx, dz } = this
    const x = io[IO.x] + dx[i] - hero[0]
    const z = io[IO.z] + dz[i] - hero[1]
    if (x * x + z * z > 9) return
    const s = Math.sin(lane[1])
    const c = Math.cos(lane[1])
    const off = (x * c - z * s) / STEP.from
    const near = 1 - off * off
    if (near <= 0) return
    const a = x * s + z * c
    // (a soft hill of a way: no steeper than it is long)
    const by = STEP.round * near * near - (a < 0 ? -a : a)
    if (by <= 0) return
    const go = (by > most ? most : by) * (a < 0 ? -1 : 1)
    dx[i] += s * go
    dz[i] += c * go
  }

  private put(i: number): void {
    const { io } = this
    io[IO.x] += this.dx[i]
    io[IO.z] += this.dz[i]
    io[IO.yaw] += this.turned[i]
  }

  /** The same for a picture: nobody takes a step. False: this one is where the rules have them. */
  show(key: number, alive: boolean): boolean {
    const i = this.slots.get(key)
    if (i === undefined || (this.dx[i] === 0 && this.dz[i] === 0 && this.turned[i] === 0)) return false
    this.put(i)
    if (alive) this.io[IO.pace] = this.pace[i]
    return true
  }
}
