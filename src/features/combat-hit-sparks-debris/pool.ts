// The pieces in flight (pure: no three.js). One flat array made up front; nothing is allocated when a blow lands or in a
// frame. Each piece falls, is held back by the air and bounces off the ground it is really over.
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { BLOWS, DROP, DUST, GRAVITY, HIT, ICE, KINDS, SCRAPES, pieces, type Kind } from './rules.ts'

/** The ground's height there, for something at height `at` (the ramparts have a floor above another). */
export type Ground = (x: number, z: number, at: number) => number

/** Where a piece's numbers lie in its row. SX, SZ, C: the ground under it as a plane, `y = C + SX x + SZ z`. */
export const F = { X: 0, Y: 1, Z: 2, VX: 3, VY: 4, VZ: 5, AX: 6, AY: 7, AZ: 8, ANGLE: 9, SPIN: 10, SIZE: 11, AGE: 12, LIFE: 13, KIND: 14, SEED: 15, C: 16, SX: 17, SZ: 18, LIES: 19, WHOLE: 20, CURL: 21 } as const
export const ROW = 22

/** the longest step (s): a slow frame is taken in several */
const STEP = 1 / 30
/** slower off the ground than this (m/s) it lies down; faster onto it, ice breaks */
const STILL = 0.45
const BREAKS = 1.7
/** steeper than this is a wall or an edge, not a slope */
const STEEP = 0.7
/** each kind's thinnest half side, as a share of its longest */
const THIN = KINDS.map((k) => Math.min(...k.shape))

export class DebrisPool {
  readonly max: number
  readonly data: Float32Array
  live = 0
  /** pieces ever thrown, and bounces, for checks */
  thrown = 0
  bounces = 0
  private readonly ground: Ground
  private readonly rnd: () => number
  private turn = 0
  private readonly plane = new Float64Array(3)

  constructor(max: number, ground: Ground, seed = 1) {
    this.max = max
    this.data = new Float32Array(max * ROW)
    this.ground = ground
    this.rnd = makeRng(seed)
  }

  private between(r: readonly [number, number]): number {
    return r[0] + (r[1] - r[0]) * this.rnd()
  }

  /** A row for one more. When there is none left, the one most of the way through its life gives way, of a few looked at. */
  private row(): number {
    this.thrown++
    if (this.live < this.max) return this.live++ * ROW
    const { data } = this
    let best = 0
    let most = -1
    for (let i = 0; i < 6; i++) {
      this.turn = (this.turn + 7) % this.max
      const o = this.turn * ROW
      const gone = data[o + F.AGE] / data[o + F.LIFE]
      if (gone > most) {
        best = o
        most = gone
      }
    }
    return best
  }

  /** A blow of `faction` at (x, y, z), struck along (dx, dz), a unit vector. `hard`, `share`: 0-1. */
  burst(faction: FactionId, x: number, y: number, z: number, dx: number, dz: number, hard: number, share = 1, size = 1): void {
    this.under(x, y, z)
    const way = Math.atan2(dx, dz)
    const force = 0.75 + 0.35 * hard
    const big = size * (HIT.big[0] + (HIT.big[1] - HIT.big[0]) * hard)
    for (const [kind, count] of BLOWS[faction]) {
      const k = KINDS[kind]
      for (let n = pieces(count, hard, share); n > 0; n--) {
        const o = this.row()
        // (most of it on along the blow, some of it back)
        const yaw = way + (this.rnd() + this.rnd() - 1) * 2.4
        const up = this.between(k.steep)
        const v = this.between(k.speed) * force
        const flat = Math.cos(up) * v
        this.set(o, k, kind, x + (this.rnd() - 0.5) * 0.24, y + (this.rnd() - 0.5) * 0.4, z + (this.rnd() - 0.5) * 0.24, Math.sin(yaw) * flat, Math.sin(up) * v, Math.cos(yaw) * flat, this.between(k.size) * big)
        this.lay(o)
      }
    }
  }

  /** Somebody driven back by a blow of `faction` scrapes over the ground at (x, y, z), going (dx, dz), a unit vector, at
   *  `speed` m/s: a puff of dust that is dragged along a little, and one piece of the element. */
  scrape(faction: FactionId, x: number, y: number, z: number, dx: number, dz: number, speed: number): void {
    this.under(x, y, z)
    for (let n = 0; n < 2; n++) {
      const kind = n ? SCRAPES[faction] : DUST
      const k = KINDS[kind]
      const o = this.row()
      const side = (this.rnd() - 0.5) * (n ? 3 : 0.9)
      const along = speed * (n ? 0.55 : 0.3) * (0.7 + 0.6 * this.rnd())
      this.set(o, k, kind, x + (this.rnd() - 0.5) * 0.3, y + (n ? 0.06 : 0.12), z + (this.rnd() - 0.5) * 0.3, dx * along + dz * side, n ? 1.2 + 1.6 * this.rnd() : 0.35, dz * along - dx * side, this.between(k.size))
      this.lay(o)
    }
  }

  /** The ground under what is thrown next, as a plane. */
  private under(x: number, y: number, z: number): void {
    const h = this.ground(x, z, y)
    let sx = this.ground(x + 1, z, y) - h
    let sz = this.ground(x, z + 1, y) - h
    if (Math.abs(sx) > STEEP) sx = 0
    if (Math.abs(sz) > STEEP) sz = 0
    this.plane[0] = h - sx * x - sz * z
    this.plane[1] = sx
    this.plane[2] = sz
  }

  private lay(o: number): void {
    for (let i = 0; i < 3; i++) this.data[o + F.C + i] = this.plane[i]
  }

  private set(o: number, k: Kind, kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number): void {
    const { data: d, rnd } = this
    d[o + F.X] = x
    d[o + F.Y] = y
    d[o + F.Z] = z
    d[o + F.VX] = vx
    d[o + F.VY] = vy
    d[o + F.VZ] = vz
    const a = rnd() * Math.PI * 2
    const u = rnd() * 2 - 1
    const r = Math.sqrt(1 - u * u)
    d[o + F.AX] = Math.cos(a) * r
    d[o + F.AY] = u
    d[o + F.AZ] = Math.sin(a) * r
    d[o + F.ANGLE] = rnd() * Math.PI * 2
    d[o + F.SPIN] = k.spin * (0.5 + rnd())
    d[o + F.SIZE] = size
    d[o + F.AGE] = 0
    d[o + F.LIFE] = this.between(k.life)
    d[o + F.KIND] = kind
    d[o + F.SEED] = rnd()
    d[o + F.LIES] = 0
    d[o + F.WHOLE] = kind === ICE ? 1 : 0
    // (all of one gust turn the same way round)
    d[o + F.CURL] = k.curl * (0.7 + 0.6 * rnd())
  }

  update(dt: number): void {
    if (!(dt > 0)) return
    const n = Math.ceil(dt / STEP - 1e-6)
    for (let i = 0; i < n && this.live; i++) this.step(dt / n)
  }

  private step(dt: number): void {
    const { data: d } = this
    for (let i = this.live - 1; i >= 0; i--) {
      const o = i * ROW
      d[o + F.AGE] += dt
      if (d[o + F.AGE] >= d[o + F.LIFE]) {
        // (the last one takes its row)
        const last = --this.live * ROW
        if (last !== o) d.copyWithin(o, last, last + ROW)
        continue
      }
      if (d[o + F.LIES]) continue
      this.fly(o, KINDS[d[o + F.KIND]], dt)
    }
  }

  private fly(o: number, k: Kind, dt: number): void {
    const { data: d } = this
    // (the fall and the air solved together, so it goes the same way at any frame rate)
    const kept = Math.exp(-k.drag * dt)
    const run = (1 - kept) / k.drag
    const falls = (-GRAVITY * k.pull) / k.drag
    let vx = d[o + F.VX]
    let vz = d[o + F.VZ]
    const curl = d[o + F.CURL] * dt
    if (curl) {
      const c = Math.cos(curl)
      const s = Math.sin(curl)
      const was = vx
      vx = was * c + vz * s
      vz = vz * c - was * s
    }
    const vy = d[o + F.VY]
    d[o + F.X] += vx * run
    d[o + F.Z] += vz * run
    d[o + F.Y] += falls * dt + (vy - falls) * run
    d[o + F.VX] = vx * kept
    d[o + F.VZ] = vz * kept
    d[o + F.VY] = falls + (vy - falls) * kept
    d[o + F.ANGLE] += d[o + F.SPIN] * dt
    if (d[o + F.Y] < this.floor(o)) this.land(o, k)
  }

  /** How high its middle is when it touches. */
  private floor(o: number): number {
    const { data: d } = this
    // (a flat piece lies on its face, the others rest on about their half width)
    return d[o + F.C] + d[o + F.SX] * d[o + F.X] + d[o + F.SZ] * d[o + F.Z] + d[o + F.SIZE] * THIN[d[o + F.KIND]]
  }

  private land(o: number, k: Kind): void {
    const { data: d } = this
    const sx = d[o + F.SX]
    const sz = d[o + F.SZ]
    // the ground here may not be the ground where it was struck off: over the wall's edge it goes on falling
    d[o + F.C] = this.ground(d[o + F.X], d[o + F.Z], d[o + F.Y]) - sx * d[o + F.X] - sz * d[o + F.Z]
    const h = this.floor(o)
    if (d[o + F.Y] >= h) return
    d[o + F.Y] = h
    const len = Math.sqrt(sx * sx + 1 + sz * sz)
    const nx = -sx / len
    const ny = 1 / len
    const nz = -sz / len
    const into = d[o + F.VX] * nx + d[o + F.VY] * ny + d[o + F.VZ] * nz
    if (into >= 0) return
    this.bounces++
    const off = -into * k.bounce
    d[o + F.VX] = (d[o + F.VX] - into * nx) * k.grip + off * nx
    d[o + F.VY] = (d[o + F.VY] - into * ny) * k.grip + off * ny
    d[o + F.VZ] = (d[o + F.VZ] - into * nz) * k.grip + off * nz
    d[o + F.SPIN] *= 0.6
    if (d[o + F.WHOLE] && -into > BREAKS) this.shatter(o)
    else if (off < STILL && k.lies < 5) {
      d[o + F.LIES] = 1
      d[o + F.VX] = d[o + F.VY] = d[o + F.VZ] = d[o + F.SPIN] = 0
      d[o + F.LIFE] = Math.min(d[o + F.LIFE], d[o + F.AGE] + k.lies)
    }
  }

  /** A crystal breaks on the ground: it goes on smaller, and two splinters with it if there is room. */
  private shatter(o: number): void {
    const { data: d, rnd } = this
    d[o + F.WHOLE] = 0
    const size = d[o + F.SIZE]
    d[o + F.SIZE] = size * 0.7
    for (let n = 0; n < 2 && this.live < this.max; n++) {
      const p = this.live++ * ROW
      this.thrown++
      d.copyWithin(p, o, o + ROW)
      d[p + F.SIZE] = size * (0.3 + 0.25 * rnd())
      d[p + F.SEED] = rnd()
      d[p + F.VX] += (rnd() - 0.5) * 2.4
      d[p + F.VZ] += (rnd() - 0.5) * 2.4
      d[p + F.VY] += rnd() * 1.2
      d[p + F.SPIN] = KINDS[ICE].spin * (0.8 + rnd())
      d[p + F.ANGLE] += rnd() * 3
    }
  }

  clear(): void {
    this.live = 0
  }
}

/** 0-1: how big a piece still is. Everything solid shrinks away at its end; a drop that has landed is a splash. */
export function sizeNow(kind: number, age: number, life: number): number {
  const left = (life - age) / (kind === DROP ? 0.2 : 0.35)
  return left < 1 ? Math.max(0, left) : 1
}
