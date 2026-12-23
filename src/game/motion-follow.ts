// What a body's weight does on top of its clips (pure: no DOM, no three.js): it gives under a blow and whips back, its
// chest and arms swing on when the legs stop, its shoulders come late into a turn, its knees take the weight whenever
// one thing ends and the next begins, and it breathes harder the harder it has worked. motion-graph.ts asks for it
// before the feet are planted, so the boots stay where they stand through all of it.

import type { HitSide } from './motion-types.ts'

export const FOLLOW = {
  /** a blow: the chest's spring (rad/s, share of critical damping), radians it goes at full strength, the looser head
   *  behind it and how much further that goes */
  blow: { speed: 15, damp: 0.42, chest: 0.17, head: 21, headDamp: 0.3, whip: 0.8, most: 0.3 },
  /** a change of speed: radians of chest per m/s2 that is left over, at most; the spring swings past once */
  swing: { speed: 8.5, damp: 0.42, push: 0.0042, most: 0.11, arms: 1.1 },
  /** a turn: radians the shoulders are late per rad/s, at most */
  late: { speed: 11, damp: 0.5, turn: 0.022, most: 0.12 },
  /** the knees take the weight: the spring, and how far down each thing takes the hips (m) */
  give: { speed: 10.5, damp: 0.62, most: 0.12, go: 0.012, stop: 0.03, end: 0.024, blow: 0.034, step: 0.018, land: 0.085, evade: 0.042, plant: 0.04 },
  /** working hard: seconds until it tells, until it is over; how much quicker and deeper the breath gets */
  effort: { build: 9, rest: 7, quick: 0.75, deep: 1.5 },
} as const

interface Spring {
  x: number
  v: number
}
const spring = (): Spring => ({ x: 0, v: 0 })
const clamp = (v: number, most: number): number => Math.max(-most, Math.min(most, v))

function toward(s: Spring, to: number, speed: number, damp: number, h: number): void {
  s.v += ((to - s.x) * speed * speed - 2 * damp * speed * s.v) * h
  s.x += s.v * h
}

/** The kick that takes a resting spring `far` from its place at its furthest. */
export function kickFor(far: number, speed: number, damp: number): number {
  const w = Math.sqrt(1 - damp * damp)
  return far * speed * Math.exp((damp / w) * Math.atan2(w, damp))
}

export class Follow {
  // (x: to the body's left, z: forward; what the chest and the head tip toward, radians)
  private readonly blowX = spring()
  private readonly blowZ = spring()
  private readonly headX = spring()
  private readonly headZ = spring()
  private readonly swingX = spring()
  private readonly swingZ = spring()
  private readonly lateY = spring()
  private readonly giveY = spring()
  private worked = 0

  /** how far the chest tips (toward its left, forward), how far the head goes beyond it, how far the arms stay behind */
  chestX = 0
  chestZ = 0
  headTipX = 0
  headTipZ = 0
  armsX = 0
  armsZ = 0
  /** radians the shoulders are late in a turn (+ = to the left) */
  twist = 0
  /** how far the hips sit lower (m, never below 0) */
  down = 0
  /** 0 = rested .. 1 = out of breath */
  get effort(): number {
    return this.worked
  }

  /** A blow from that side, 0..1. */
  blow(side: HitSide, strength: number): void {
    const B = FOLLOW.blow
    const k = kickFor(B.chest, B.speed, B.damp) * (0.3 + 0.7 * Math.max(0, Math.min(1, strength)))
    if (side === 'left') this.blowX.v -= k
    else if (side === 'right') this.blowX.v += k
    else if (side === 'front') this.blowZ.v -= k
    else this.blowZ.v += k
    this.give(FOLLOW.give.blow * (0.3 + 0.7 * strength))
  }

  /** The knees take the weight, this far (m). One thing right after the other does not add up. */
  give(far: number): void {
    const G = FOLLOW.give
    this.giveY.v = Math.max(this.giveY.v, kickFor(far, G.speed, G.damp))
  }

  /** `ax, az`: the push beyond what the lean takes up (m/s2); `spin`: rad/s; `work`: 0..1, how hard it is at it. */
  update(dt: number, ax: number, az: number, spin: number, work: number): void {
    const { blow: B, swing: W, late: L, give: G, effort: E } = FOLLOW
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6))
    const h = dt / n
    const sx = -clamp(ax * W.push, W.most)
    const sz = -clamp(az * W.push, W.most)
    const late = -clamp(spin * L.turn, L.most)
    for (let i = 0; i < n; i++) {
      toward(this.blowX, 0, B.speed, B.damp, h)
      toward(this.blowZ, 0, B.speed, B.damp, h)
      toward(this.headX, this.blowX.x, B.head, B.headDamp, h)
      toward(this.headZ, this.blowZ.x, B.head, B.headDamp, h)
      toward(this.swingX, sx, W.speed, W.damp, h)
      toward(this.swingZ, sz, W.speed, W.damp, h)
      toward(this.lateY, late, L.speed, L.damp, h)
      toward(this.giveY, 0, G.speed, G.damp, h)
    }
    this.worked += (work - this.worked) * (1 - Math.exp(-dt / (work > this.worked ? E.build : E.rest)))
    const bx = clamp(this.blowX.x, B.most)
    const bz = clamp(this.blowZ.x, B.most)
    this.chestX = bx + this.swingX.x
    this.chestZ = bz + this.swingZ.x
    this.headTipX = clamp((this.headX.x - this.blowX.x) * (1 + B.whip), B.most)
    this.headTipZ = clamp((this.headZ.x - this.blowZ.x) * (1 + B.whip), B.most)
    this.armsX = this.swingX.x * W.arms - bx * 0.5
    this.armsZ = this.swingZ.x * W.arms - bz * 0.5
    this.twist = this.lateY.x
    this.down = Math.max(0, Math.min(G.most, this.giveY.x))
  }
}

/** Where a breath is (-1 = out .. 1 = in): in quicker than out, and a rest at the bottom. `t`: breaths. */
export function breathAt(t: number): number {
  const a = t * Math.PI * 2
  return Math.sin(a + 0.45 * Math.sin(a))
}

/** Which leg has the weight (-1 .. 1): it stays there a while, then goes over. `t`: there and back. */
export function weightAt(t: number): number {
  return Math.sin(Math.sin(t * Math.PI * 2) * Math.PI * 0.5)
}
