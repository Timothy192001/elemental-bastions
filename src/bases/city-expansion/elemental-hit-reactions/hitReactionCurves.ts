// How a struck body gives, second by second (pure: no DOM, no three.js). src/combat/hit-reactions answers a captain's blow from
// one of four sides in fixed tiers; here the push may come from any angle and the answer grows evenly with its force. The
// channels, the element accents and the joint limits are that folder's, so one `ReactionBody` puts either on the bones.
import { ACCENT, REACTION } from '../../../combat/hit-reactions/config.ts'
import { CHANNELS, clearPose, ease, limitPose, makePose, swell, type ReactionPose } from '../../../combat/hit-reactions/pose.ts'
import { clamp, type FactionId } from '../../core/index.ts'

/** flinch: chest and head; stagger: a foot has to step back under the hips; knockback: off the ground, down, a skid */
export type ReactionKind = 'flinch' | 'stagger' | 'knockback'

const RANK: Record<ReactionKind, number> = { flinch: 0, stagger: 1, knockback: 2 }

export const CURVES = {
  /** Force counts as hurt.ts `hitWeight` does: 1 is where feet move. More than `most` is felt no harder. */
  most: 3,
  /** Seconds, at the bottom and at the top of each kind's own range of force. */
  time: { flinch: [0.18, 0.28], stagger: [0.4, 0.52], knockback: [0.7, 0.85] },
  /** Metres the body is driven back, likewise. */
  shove: { flinch: [0, 0.08], stagger: [0.3, 0.6], knockback: [1.3, 2.6] },
  /** Knockback: the share of it spent in the air, and how high (m). */
  air: 0.52,
  height: [0.2, 0.34],
  /** The step back of a stagger, and the last slide of a knockback (m). */
  step: 0.17,
  skid: 0.14,
  /** A push this near to straight ahead or back moves the foot along that line only (so the same foot steps throughout). */
  straight: 0.25,
  /** A new blow takes over from the last one within this (s). */
  takeOver: 0.06,
  /** A lighter blow only takes over once this share of the harder one is done. */
  hold: REACTION.hold,
} as const

/** What each element does to the plain reaction, beside `ACCENT` (lift, sink, shiver, guard, turn). */
export const FORCE_OF: Readonly<Record<FactionId, { time: number; shove: number; head: number }>> = {
  flame: { time: 0.92, shove: 0.8, head: 1 },
  tide: { time: 1.12, shove: 1.35, head: 0.85 },
  stone: { time: 1.05, shove: 0.75, head: 1.3 },
  gale: { time: 1.08, shove: 1.6, head: 0.9 },
}

export function kindOf(force: number): ReactionKind {
  const { medium, launch } = REACTION.weight
  return force >= launch ? 'knockback' : force >= medium ? 'stagger' : 'flinch'
}

/** Where a force lies in its kind's range, 0..1. */
export function within(force: number): number {
  const { medium, launch } = REACTION.weight
  const f = clamp(force, 0, CURVES.most)
  return f >= launch ? (f - launch) / (CURVES.most - launch) : f >= medium ? (f - medium) / (launch - medium) : f / medium
}

/** A push along (dirX, dirZ) in the world as a body facing `yaw` (along sin yaw, cos yaw) feels it: [to its left, ahead]. */
export function localPush(dirX: number, dirZ: number, yaw: number): [left: number, ahead: number] {
  const s = Math.sin(yaw), c = Math.cos(yaw)
  return [dirX * c - dirZ * s, dirX * s + dirZ * c]
}

export interface Reaction {
  readonly kind: ReactionKind
  readonly faction: FactionId
  /** 0..1 within its kind */
  readonly k: number
  /** the way the body is pushed, by its own left and ahead (length 1) */
  readonly px: number
  readonly pz: number
  /** how high it was struck: 0 the hips, 1 the head */
  readonly high: number
  /** seconds it takes, metres it is driven */
  readonly time: number
  readonly shove: number
}

export function makeReaction(force: number, faction: FactionId, px: number, pz: number, high = 0.7): Reaction {
  const kind = kindOf(force), k = within(force), f = FORCE_OF[faction]
  const at = ([a, b]: readonly [number, number]): number => a + (b - a) * k
  const d = Math.hypot(px, pz) || 1
  return { kind, faction, k, px: px / d, pz: pz / d, high: clamp(high, 0, 1), time: at(CURVES.time[kind]) * f.time, shove: at(CURVES.shove[kind]) * f.shove }
}

/** Metres driven back after `t` s: hard at first, at rest at the end. */
export function shoveAt(r: Reaction, t: number): number {
  const u = clamp(t / r.time, 0, 1)
  return r.shove * (1 - (1 - u) * (1 - u))
}

/** Whether the feet carry the body (off the ground only in the first part of a knockback). */
export const planted = (r: Reaction, t: number): boolean => r.kind !== 'knockback' || t >= r.time * CURVES.air

/** The body `t` s into a reaction, on top of the clip that plays (written into `o`). Nothing at both ends. */
export function reactionAt(r: Reaction, t: number, o: ReactionPose): ReactionPose {
  clearPose(o)
  if (!(t > 0) || t >= r.time) return o
  const { px, pz, time: end } = r
  const a = ACCENT[r.faction]
  const head = FORCE_OF[r.faction].head * (0.7 + 0.6 * r.high)
  const chest = 0.8 + 0.4 * r.high
  if (r.kind === 'flinch') {
    // the chest gives, the head follows a moment late, further, and back past the middle
    const m = 0.35 + 0.65 * r.k
    bend(o, swell(t, 0.045, end) * m * chest, px, pz)
    nod(o, (swell(t - 0.015, 0.05, end * 0.62) - 0.3 * swell(t - end * 0.45, 0.07, end * 0.55)) * m * head, px, pz)
    const hips = swell(t, 0.06, end) * m * (1.3 - r.high)
    o.hipX = px * 0.05 * hips
    o.hipZ = pz * 0.06 * hips
    o.elbow = 0.3 * m * swell(t, end * 0.5, end)
  } else if (r.kind === 'stagger') {
    // the weight goes over the heels, a foot steps back under it, the arms fetch the balance back
    const m = 1 + 0.3 * r.k
    bend(o, swell(t, 0.08, end) * 0.75 * m * chest, px, pz)
    nod(o, swell(t - 0.025, 0.07, end * 0.7) * 0.75 * m * head, px, pz)
    const hips = swell(t - 0.02, 0.14, end - 0.02) * m
    o.hipX = px * 0.07 * hips
    o.hipZ = pz * 0.08 * hips
    o.drop = 0.05 * hips * a.sink
    foot(o, r, CURVES.step * swell(t - 0.03, 0.12, end - 0.03) * m * Math.sqrt(a.skid))
    const arms = swell(t - 0.03, 0.12, end - 0.03) * m
    o.armOutL = 0.5 * arms
    o.armOutR = 0.62 * swell(t - 0.055, 0.12, end - 0.055) * m
    o.armFwdL = -0.3 * arms
    o.armFwdR = -0.5 * arms
  } else {
    // thrown: the middle goes first, chest, head and limbs trail; then the ground, taken in the knees, and a low skid
    const air = end * CURVES.air
    const u = t / air
    const [low, high] = CURVES.height
    o.lift = t < air ? (low + (high - low) * r.k) * a.lift * 4 * u * (1 - u) : 0
    const arch = swell(t, 0.1, air + 0.06)
    bend(o, arch * chest, px, pz)
    nod(o, swell(t - 0.03, 0.09, air) * head, px, pz)
    o.armOutL = 0.55 * swell(t - 0.02, 0.14, air + 0.08)
    o.armOutR = 0.7 * swell(t - 0.04, 0.14, air + 0.08)
    o.tuck = 0.35 * swell(t - 0.04, air * 0.4, air)
    o.spin = Math.PI * 2 * a.spin * ease(u)
    const fold = swell(t - air, 0.07, end - air)
    o.pitch += 0.24 * fold
    o.elbow = 0.35 * fold
    o.drop = 0.09 * fold * a.sink
    foot(o, r, CURVES.skid * swell(t - air, 0.15, end - air) * a.skid)
  }
  // the element's own: jerked from the heat, arms over it; blown round
  const k = swell(t, Math.min(0.06, end * 0.3), end) * (r.kind === 'flinch' ? 0.5 : 1)
  o.twist += (px < 0 ? -1 : 1) * (a.turn * k + a.shiver * k * Math.sin(t * a.rate * Math.PI * 2))
  o.elbow += a.guard * k
  return limitPose(o)
}

function bend(o: ReactionPose, k: number, px: number, pz: number): void {
  o.pitch += (pz - Math.abs(px) * 0.25) * 0.38 * k
  o.roll -= px * 0.3 * k
  o.twist += px * 0.26 * k
}
function nod(o: ReactionPose, k: number, px: number, pz: number): void {
  o.headPitch += pz * 0.42 * k
  o.headRoll -= px * 0.3 * k
  o.headTwist += px * 0.26 * k
}
function foot(o: ReactionPose, r: Reaction, m: number): void {
  o.footX = Math.abs(r.px) < CURVES.straight ? 0 : r.px * m
  o.footZ = r.pz * m
}

export type ReactionBeat = 'land' | 'ready'

/** One body's reactions: the blow being answered, its clock, and a soft hand-over when the next one comes. */
export class HitReaction {
  now: Reaction | null = null
  t = 0
  /** metres driven back in the last `step`, along the push */
  moved = 0
  /** what happened in the last `step` */
  readonly beats: ReactionBeat[] = []
  private readonly left = makePose()
  private leftT = Infinity

  get active(): boolean {
    return this.now !== null || this.leftT < CURVES.takeOver
  }
  get planted(): boolean {
    return !this.now || planted(this.now, this.t)
  }

  /** False: the body is still busy with a harder one. */
  hit(r: Reaction): boolean {
    const had = this.now
    if (had && RANK[r.kind] < RANK[had.kind] && this.t < had.time * CURVES.hold) return false
    if (this.active) {
      this.pose(this.left)
      // (a turn half done goes on the short way)
      this.left.spin = Math.atan2(Math.sin(this.left.spin), Math.cos(this.left.spin))
      this.leftT = 0
    }
    this.now = r
    this.t = 0
    return true
  }

  step(dt: number): void {
    this.beats.length = 0
    this.moved = 0
    this.leftT += dt
    const r = this.now
    if (!r) return
    const was = this.t
    this.t += dt
    this.moved = shoveAt(r, this.t) - shoveAt(r, was)
    if (!planted(r, was) && planted(r, this.t)) this.beats.push('land')
    if (this.t < r.time) return
    this.beats.push('ready')
    this.now = null
  }

  /** What the body adds now. (`out` may be the pose this hands over from.) */
  pose(out: ReactionPose): ReactionPose {
    const l = this.leftT < CURVES.takeOver ? 1 - this.leftT / CURVES.takeOver : 0
    for (let i = 0; i < held.length; i++) held[i] = l > 0 ? this.left[CHANNELS[i]] * l : 0
    if (this.now) reactionAt(this.now, this.t, out)
    else clearPose(out)
    for (let i = 0; i < held.length; i++) out[CHANNELS[i]] += held[i]
    return out
  }
}
const held = new Float64Array(CHANNELS.length)
