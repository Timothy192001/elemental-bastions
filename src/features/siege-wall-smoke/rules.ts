// How a battered wall smokes and crumbles: every number, how many cards a device lets go, and the shape of a broken block.
// Pure: no DOM, no Three.
import type { FactionId } from '../../bases/core/index.ts'

export type Tier = 'low' | 'medium' | 'high'

/** What the dust is ground from, and the stone that lies at the foot of the wall (sRGB). */
export const STONE: Readonly<Record<FactionId, { dust: number; block: number }>> = {
  stone: { dust: 0xa59a82, block: 0x8f8d7e },
  tide: { dust: 0xcfd6d6, block: 0xb4c0c6 },
  flame: { dust: 0x85776c, block: 0x625651 },
  gale: { dust: 0xcdbf9f, block: 0xbcb39d },
}

export const SMOKE = {
  /** Cards a second the walls may let go, all together, and how many of them at once. The pool is the whole fight's (`PLUMES.most`). */
  rate: { low: 8, medium: 18, high: 30 },
  most: { low: 10, medium: 24, high: 38 },
  /** Smoke waits while less than this share is left: what a blow throws up comes first. */
  spare: 0.45,
  /** The cards are not drawn much further off than this (m). */
  far: 105,
  /** A card is flat and turns to the eye: this share of its size off the face, or the wall cuts it in a straight line. */
  clear: 0.5,
  dust: { size: 2.3, life: [1.2, 2.2], strength: 0.6, out: 1.5, fall: -0.45 },
  /** What runs down the face and rolls out along the ground: one card in so many of a blow's. */
  foot: { every: 2, size: 2.5, out: 2.6, strength: 0.5, life: [1.6, 2.7] },
  column: { size: 2.7, life: [3.6, 5.4], strength: 0.62, rise: 1.3, lift: 0.6, hexes: [0x2e2825, 0x433a35] },
  /** Blocks: how much of the wall's colour, how far one differs from the next, and how much paler soot is than it was. */
  block: { tone: 0.45, vary: 0.16, soot: 0.55 },
} as const

/** Tokens for cards: a blow may take many at once, a siege that goes on may not take the pool from the fighters' moves. */
export class Meter {
  left: number
  private readonly rate: number
  private readonly most: number
  constructor(tier: Tier) {
    this.rate = SMOKE.rate[tier]
    this.left = this.most = SMOKE.most[tier]
  }

  step(dt: number): void {
    this.left = Math.min(this.most, this.left + this.rate * Math.max(0, dt))
  }

  /** `keep`: the share that has to be left over for something more pressing. */
  take(keep = 0): boolean {
    if (this.left < 1 + this.most * keep) return false
    this.left--
    return true
  }
}

/** Small steady numbers of its own, so nothing else in the game is dealt another hand. */
export class Dice {
  private s: number
  constructor(seed: number) {
    this.s = (seed | 0) || 0x51ed27
  }
  next(): number {
    this.s ^= this.s << 13
    this.s ^= this.s >>> 17
    this.s ^= this.s << 5
    return (this.s >>> 0) / 4294967296
  }
  in(r: readonly [number, number] | readonly number[]): number {
    return r[0] + (r[1] - r[0]) * this.next()
  }
}

/**
 * A corner of a wall block that has been knocked out of its bed: (x, y, z) in -0.5..0.5 with the block's arrises broken off.
 * The same corner moves the same way in every face it belongs to, so the stone stays closed.
 */
export function chipped(x: number, y: number, z: number, out: Float32Array | number[], at: number): void {
  const d = new Dice(Math.round((x + 0.5) * 4) * 73 + Math.round((y + 0.5) * 4) * 1291 + Math.round((z + 0.5) * 4) * 20411 + 977)
  for (let i = 0; i < 4; i++) d.next()
  const edges = (Math.abs(x) > 0.49 ? 1 : 0) + (Math.abs(y) > 0.49 ? 1 : 0) + (Math.abs(z) > 0.49 ? 1 : 0)
  const k = 1 - (edges === 3 ? 0.1 + d.next() * 0.34 : edges === 2 ? d.next() * 0.16 : 0)
  out[at] = x * k + (d.next() - 0.5) * 0.07
  out[at + 1] = y * k + (d.next() - 0.5) * 0.07
  out[at + 2] = z * k + (d.next() - 0.5) * 0.07
}

/** The part a point lies nearest to: which way is out from there. -1 when there is none. */
export function nearestPart(parts: readonly { readonly box: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number } }[], x: number, z: number): number {
  let at = -1, best = Infinity
  for (let i = 0; i < parts.length; i++) {
    const b = parts[i].box
    const dx = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0
    const dz = z < b.minZ ? b.minZ - z : z > b.maxZ ? z - b.maxZ : 0
    const d = dx * dx + dz * dz
    if (d < best) {
      best = d
      at = i
    }
  }
  return at
}
