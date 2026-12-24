// Shield March: a squad channels together, raises one giant shield of its element and walks it up to a turret. Pure:
// what the shield takes, how slowly it goes, who stands where. stance.ts poses the soldiers, visuals.ts draws the shield.
//
// A march's own space: x = to its left, z = the way it goes, both from the middle of its front rank (m). `yaw` as in the
// game: 0 looks along +z, forward is (sin yaw, cos yaw).
import { clamp, type FactionId } from '../../core/index.ts'

export type ShieldShape = 'wall' | 'dome'

export interface MarchType {
  name: string
  shape: ShieldShape
  /** share of a turret's damage it takes away: the smallest squad's, and a full one's */
  absorb: readonly [number, number]
  /** share of the soldiers' own running speed */
  slow: number
  /** metres one shuffle (both feet once) covers */
  stride: number
  /** share of each shuffle's time in which the squad moves; the rest it holds and braces (1 = it never stops) */
  push: number
  /** how high it stands (walls; m) */
  height: number
}

export const SHIELD_MARCH = {
  /** soldiers it takes to raise one, and how many can join in */
  minSquad: 3,
  maxSquad: 12,
  /** seconds to raise it and to let it go; it neither moves nor is whole before it is up */
  raise: 0.9,
  lower: 0.5,
  /** the squad sets off once it is this far up */
  goAt: 0.85,
  /** how fast the whole formation swings round (rad/s) */
  turn: 0.7,
  /** it stands and holds this close to where it was sent (m) */
  arrive: 0.8,
  /** soldiers side by side, and rank behind rank (m) */
  spacing: 0.95,
  rank: 1.05,
  /** a wall stands this far ahead of the front rank, reaches this far past its ends, and its ends bow back by this much */
  ahead: 1.05,
  overhang: 0.95,
  bow: 0.55,
  /** a wall covers whoever stands up to this far behind the last rank */
  behind: 1.4,
  /** a dome's rim is this far outside its outer ring */
  rim: 1.1,
  /** how fast the shield's size follows the squad's (1/s) */
  resize: 2.5,
} as const

export const MARCHES: Readonly<Record<FactionId, Readonly<MarchType>>> = {
  /** takes the most, inches along: a lunge, then everybody holds */
  stone: { name: 'Marching Rampart', shape: 'wall', absorb: [0.5, 0.85], slow: 0.12, stride: 0.62, push: 0.58, height: 2.5 },
  tide: { name: 'Standing Wave', shape: 'wall', absorb: [0.42, 0.75], slow: 0.17, stride: 0.72, push: 0.92, height: 2.7 },
  flame: { name: 'Furnace Wall', shape: 'wall', absorb: [0.38, 0.7], slow: 0.17, stride: 0.72, push: 0.85, height: 2.9 },
  /** takes the least, but from every side, and goes the quickest */
  gale: { name: 'Turning Sky', shape: 'dome', absorb: [0.35, 0.65], slow: 0.22, stride: 0.8, push: 1, height: 0 },
}

const smooth = (u: number): number => {
  const k = clamp(u, 0, 1)
  return k * k * (3 - 2 * k)
}

/** How many of `count` soldiers channel; 0 when there are too few for a shield. */
export const channelers = (count: number): number => (count >= SHIELD_MARCH.minSquad ? Math.min(Math.floor(count), SHIELD_MARCH.maxSquad) : 0)

/** Share (0..1) of a turret's damage a whole shield takes away with this many soldiers behind it. Each one more helps less. */
export function absorbShare(faction: FactionId, count: number): number {
  const n = channelers(count)
  if (!n) return 0
  const [least, most] = MARCHES[faction].absorb
  const u = (n - SHIELD_MARCH.minSquad) / (SHIELD_MARCH.maxSquad - SHIELD_MARCH.minSquad)
  return least + (most - least) * (1 - (1 - u) ** 1.6)
}

/** Average speed of the march (m/s) for soldiers who run at `runSpeed`. */
export const marchSpeed = (faction: FactionId, runSpeed: number): number => runSpeed * MARCHES[faction].slow

/** Share of one shuffle's way covered at share `u` (0..1) of its time: Stone lunges and holds, Gale glides. */
export const pushed = (faction: FactionId, u: number): number => {
  const { push } = MARCHES[faction]
  return push >= 1 ? u : smooth(u / push)
}

// ---- who stands where

export interface Spot {
  x: number
  z: number
}

const columns = (n: number): number => clamp(Math.ceil(n / 2), 3, 6)
/** A dome's soldiers: an outer ring, and from seven on some of them inside it. */
const inside = (n: number): number => (n > 6 ? Math.floor(n / 3) : 0)
const innerRing = (n: number): number => (inside(n) > 1 ? Math.max(0.56, (inside(n) * 1.1) / (Math.PI * 2)) : 0)
const outerRing = (n: number): number => Math.max(1.15, ((n - inside(n)) * 1.3) / (Math.PI * 2), inside(n) ? innerRing(n) + 1 : 0)

/** Half of the shield's width: a wall's half length, a dome's radius (m). 0 without a squad. */
export function shieldHalf(faction: FactionId, count: number): number {
  const n = channelers(count)
  if (!n) return 0
  if (MARCHES[faction].shape === 'dome') return outerRing(n) + SHIELD_MARCH.rim
  return ((columns(n) - 1) * SHIELD_MARCH.spacing) / 2 + SHIELD_MARCH.overhang
}

/** Soldier `i`'s place in the march's own space; false for one who has none (too many, or no shield). */
export function slotAt(faction: FactionId, i: number, count: number, out: Spot): boolean {
  const n = channelers(count)
  if (i < 0 || i >= n) return false
  if (MARCHES[faction].shape === 'dome') {
    const inner = inside(n)
    const outer = n - inner
    const ring = i < outer
    const m = ring ? outer : inner
    const r = ring ? outerRing(n) : innerRing(n)
    // (an outer ring has somebody at its head; the inner one looks through its gaps)
    const a = ((ring ? i : i - outer + 0.5) / m) * Math.PI * 2
    out.x = Math.sin(a) * r
    out.z = Math.cos(a) * r
    return true
  }
  const cols = columns(n)
  const rank = Math.floor(i / cols)
  const here = Math.min(cols, n - rank * cols)
  // the rear rank looks through the gaps of the front one where the two would stand in line
  const shift = rank > 0 && here % 2 === cols % 2 ? 0.5 : 0
  out.x = ((i % cols) - (here - 1) / 2 + shift) * SHIELD_MARCH.spacing
  out.z = -rank * SHIELD_MARCH.rank
  return true
}

/** How far ahead a wall stands at `x` (m to its left), for a wall `half` as long. */
export const wallAt = (x: number, half: number): number => SHIELD_MARCH.ahead - SHIELD_MARCH.bow * (half > 0 ? x / half : 0) ** 2

// ---- one march

export type MarchPhase = 'down' | 'raise' | 'march' | 'hold' | 'lower'

export class ShieldMarch {
  readonly faction: FactionId
  phase: MarchPhase = 'down'
  /** the middle of the front rank (a dome: its middle), and the way it goes */
  x = 0
  z = 0
  yaw = 0
  /** soldiers channeling now */
  count = 0
  /** how far up it is, 0..1 */
  level = 0
  /** half its width now (m): eases after the squad's size */
  half = 0
  /** ground covered (m) and speed over it this tick (m/s): the soldiers' feet go by `dist` */
  dist = 0
  speed = 0
  /** damage taken away so far; the last blow: seconds since, and where: a wall -1..1 along it, a dome its angle from ahead */
  absorbed = 0
  hitAgo = 99
  hitAt = 0
  private u = 0
  private from = 0

  constructor(faction: FactionId) {
    this.faction = faction
  }

  get up(): boolean {
    return this.phase !== 'down'
  }

  /** Begin with `count` soldiers round (x, z), facing `yaw`. False, and nothing happens, when there are too few. */
  raise(x: number, z: number, yaw: number, count: number): boolean {
    const n = channelers(count)
    if (!n) return false
    if (this.phase === 'down') {
      this.x = x
      this.z = z
      this.yaw = yaw
      this.half = shieldHalf(this.faction, n)
      this.dist = this.u = this.absorbed = 0
      this.hitAgo = 99
    }
    this.count = n
    if (this.phase === 'down' || this.phase === 'lower') this.phase = 'raise'
    return true
  }

  lower(): void {
    if (this.up) this.phase = 'lower'
    this.speed = 0
  }

  /**
   * One tick. `count`: soldiers alive and in it (too few, and the shield falls); `runSpeed`: how fast they run (m/s);
   * `goal`: where to (null: stand and hold).
   */
  step(dt: number, count: number, runSpeed: number, goal: Readonly<Spot> | null): void {
    if (!(dt > 0) || !this.up) return
    this.hitAgo += dt
    this.speed = 0
    const n = channelers(count)
    if (!n) this.phase = 'lower'
    if (this.phase === 'lower') {
      this.level = Math.max(0, this.level - dt / SHIELD_MARCH.lower)
      if (this.level <= 0) {
        this.phase = 'down'
        this.count = 0
      }
      return
    }
    this.count = n
    this.level = Math.min(1, this.level + dt / SHIELD_MARCH.raise)
    this.half += (shieldHalf(this.faction, n) - this.half) * (1 - Math.exp(-SHIELD_MARCH.resize * dt))
    if (this.phase === 'raise' && this.level < SHIELD_MARCH.goAt) return

    const gx = goal ? goal.x - this.x : 0
    const gz = goal ? goal.z - this.z : 0
    const way = Math.hypot(gx, gz)
    if (way <= SHIELD_MARCH.arrive) {
      this.phase = 'hold'
      return
    }
    this.phase = 'march'
    const off = Math.atan2(Math.sin(Math.atan2(gx, gz) - this.yaw), Math.cos(Math.atan2(gx, gz) - this.yaw))
    const most = SHIELD_MARCH.turn * dt
    this.yaw += clamp(off, -most, most)
    // nobody walks a shield sideways: it turns first, then goes
    const ahead = Math.max(0, Math.cos(off)) ** 4
    const type = MARCHES[this.faction]
    const was = this.from + pushed(this.faction, this.u)
    this.u += (marchSpeed(this.faction, Math.max(0, runSpeed)) * ahead * dt) / type.stride
    while (this.u >= 1) {
      this.u--
      this.from++
    }
    const gone = Math.min(way, (this.from + pushed(this.faction, this.u) - was) * type.stride)
    this.from %= 1024
    this.dist += gone
    this.speed = gone / dt
    this.x += Math.sin(this.yaw) * gone
    this.z += Math.cos(this.yaw) * gone
  }

  /** Soldier `i`'s place in the world; false when they have none. */
  slot(i: number, out: Spot): boolean {
    if (!slotAt(this.faction, i, this.count, out)) return false
    const { x, z } = out
    const c = Math.cos(this.yaw)
    const s = Math.sin(this.yaw)
    out.x = this.x + x * c + z * s
    out.z = this.z - x * s + z * c
    return true
  }

  /** Is the shield between a shot from (sx, sz) and somebody at (vx, vz)? A wall only stops what comes from ahead of it. */
  covers(sx: number, sz: number, vx: number, vz: number): boolean {
    return this.crossing(sx, sz, vx, vz) !== null
  }

  /** What is left of a turret's `damage`, shot from (sx, sz) at somebody at (vx, vz). `sx, sz` is the turret, not the shell. */
  take(damage: number, sx: number, sz: number, vx: number, vz: number): number {
    const at = damage > 0 ? this.crossing(sx, sz, vx, vz) : null
    if (at === null) return damage
    const off = damage * absorbShare(this.faction, this.count) * this.level
    this.absorbed += off
    this.hitAgo = 0
    this.hitAt = at
    return damage - off
  }

  /** Where the shot meets the shield (as `hitAt`), or null. */
  private crossing(sx: number, sz: number, vx: number, vz: number): number | null {
    if (this.level <= 0) return null
    const c = Math.cos(this.yaw)
    const s = Math.sin(this.yaw)
    const ax = (sx - this.x) * c - (sz - this.z) * s
    const az = (sx - this.x) * s + (sz - this.z) * c
    const bx = (vx - this.x) * c - (vz - this.z) * s
    const bz = (vx - this.x) * s + (vz - this.z) * c
    if (MARCHES[this.faction].shape === 'dome') {
      if (Math.hypot(bx, bz) > this.half || Math.hypot(ax, az) <= this.half) return null
      return Math.atan2(ax, az)
    }
    const ranks = Math.ceil(this.count / columns(this.count)) - 1
    const back = -ranks * SHIELD_MARCH.rank - SHIELD_MARCH.behind
    if (bz < back || Math.abs(bx) > this.half || bz >= wallAt(bx, this.half) || az <= SHIELD_MARCH.ahead) return null
    // (read off the wall's own line at the end that matters, a hand's breadth from exact)
    const line = wallAt(bx, this.half)
    const x = bx + ((ax - bx) * (line - bz)) / (az - bz)
    return Math.abs(x) <= this.half ? x / this.half : null
  }
}
