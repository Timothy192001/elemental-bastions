// The field medic tents' rules (pure): every number, where a tent may stand, and how the wounded recover beside it.
// Which fight they stand in: `siege.ts` (the War Gate's sieges), `raid.ts` (the raid on the walkable city).

export const TENT = {
  /** m from the tent's middle within which the wounded recover: the ring on the ground */
  radius: 9,
  /** share of their full health a second (forty seconds from the brink to whole), and how long after a blow it begins again */
  rate: 0.025,
  calm: 2.5,
  /** what of it is solid (m), and the free ground it asks for */
  solid: 1.95,
  room: 2.7,
  /** m between a tent's middle and the middle of a road */
  road: 6.2,
  /** the wounded who are seen to shimmer at once, at most */
  most: 16,
} as const

export interface Point { x: number; z: number }

export interface Tent extends Point {
  /** its open front looks this way: 0 along +z, `atan2(x, z)` */
  yaw: number
  side: 'attacker' | 'defender'
  /** how many recover here now */
  busy: number
}

/** Those who recover now, for the shimmer: one list, filled anew each tick. */
export class Patients {
  n = 0
  readonly x = new Float32Array(TENT.most)
  readonly y = new Float32Array(TENT.most)
  readonly z = new Float32Array(TENT.most)

  add(x: number, y: number, z: number): void {
    if (this.n >= TENT.most) return
    this.x[this.n] = x
    this.y[this.n] = y
    this.z[this.n] = z
    this.n++
  }
}

/** What the looks read, whichever fight it is. */
export interface Camp {
  readonly tents: readonly Tent[]
  readonly patients: Patients
  /** false: the medics have packed up, and no ring is shown */
  readonly open: boolean
}

/** The tent of this side somebody stands beside, or null. */
export function tentAt(tents: readonly Tent[], side: Tent['side'], x: number, z: number): Tent | null {
  for (let i = 0; i < tents.length; i++) {
    const t = tents[i]
    // (squared: this is asked of every soldier, every tick)
    if (t.side === side && (t.x - x) * (t.x - x) + (t.z - z) * (t.z - z) <= TENT.radius * TENT.radius) return t
  }
  return null
}

/** Health after `dt` seconds of care. Nobody is made more than whole, and the fallen stay fallen. */
export const mended = (hp: number, max: number, dt: number): number => (hp > 0 && hp < max ? Math.min(max, hp + max * TENT.rate * dt) : hp)

/** Pushes a body of radius `r` out of whatever tent it is in. */
export function pushOut(tents: readonly Tent[], p: Point, r: number): void {
  for (let i = 0; i < tents.length; i++) {
    const dx = p.x - tents[i].x
    const dz = p.z - tents[i].z
    const need = TENT.solid + r
    const dd = dx * dx + dz * dz
    if (dd >= need * need) continue
    const d = Math.sqrt(dd)
    p.x = tents[i].x + (d > 1e-6 ? dx / d : 1) * need
    p.z = tents[i].z + (d > 1e-6 ? dz / d : 0) * need
  }
}

/** The nearest place to (x, z) that is free, looked for in widening circles; null when there is none within 12 m. */
export function nearestFree(x: number, z: number, free: (x: number, z: number) => boolean): Point | null {
  if (free(x, z)) return { x, z }
  for (let d = 1; d <= 12; d++) for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    const at = { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d }
    if (free(at.x, at.z)) return at
  }
  return null
}

/** A tent at (x, z) that opens towards `to`. */
export const pitch = (at: Point, to: Point, side: Tent['side']): Tent => ({ x: at.x, z: at.z, yaw: Math.atan2(to.x - at.x, to.z - at.z), side, busy: 0 })
