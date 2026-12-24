// What a reaction adds to the body, second by second (pure). Everything is on top of the clip that plays, in the figure's
// own space: left +x, up +y, ahead +z; angles in radians, lengths in metres.
import type { HitSide } from '../../game/react.ts'
import { ACCENT, LIMIT, REACTION, TIME, type Accent, type Essence, type Tier } from './config.ts'
import { clamp, type Range } from './limits.ts'

export const CHANNELS = [
  'pitch', // the back bent forward (below 0: arched)
  'roll', // ... over to its right
  'twist', // the shoulders turned to its left
  'headPitch', 'headRoll', 'headTwist', // the head, on top of that
  'hipX', 'hipZ', 'drop', // the hips moved to the left, ahead and down
  'lift', // the whole body off the ground
  'spin', // ... and turned about the upright (to its left)
  'armOutL', 'armOutR', // the upper arms away from the sides
  'armFwdL', 'armFwdR', // ... and raised ahead
  'elbow', // both elbows bent further
  'tuck', // both knees bent further, off the ground
  'footX', 'footZ', // the foot that slides, along the ground
] as const
export type Channel = (typeof CHANNELS)[number]
export type ReactionPose = Record<Channel, number>

export function makePose(): ReactionPose {
  return Object.fromEntries(CHANNELS.map((c) => [c, 0])) as ReactionPose
}
export function clearPose(p: ReactionPose): ReactionPose {
  for (const c of CHANNELS) p[c] = 0
  return p
}

const OF: Partial<Record<Channel, Range>> = {
  pitch: LIMIT.spine, roll: LIMIT.side, twist: LIMIT.twist,
  headPitch: LIMIT.neck, headRoll: LIMIT.neck, headTwist: LIMIT.neck,
  armOutL: LIMIT.shoulder, armOutR: LIMIT.shoulder, armFwdL: LIMIT.shoulder, armFwdR: LIMIT.shoulder,
}

/** Keep what a reaction adds within what a spine, a neck and a shoulder can give (in place). */
export function limitPose(p: ReactionPose): ReactionPose {
  for (const c of CHANNELS) {
    const r = OF[c]
    if (r) p[c] = clamp(p[c], r)
  }
  return p
}

/** Which way a blow from that side pushes the body: [left, ahead]. */
export const PUSH: Record<HitSide, readonly [number, number]> = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] }

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
export const ease = (v: number): number => {
  const u = clamp01(v)
  return u * u * (3 - 2 * u)
}
/** Up to 1 at `top`, and back to 0 at `end`: at rest at both ends. */
export function swell(t: number, top: number, end: number): number {
  return t <= 0 || t >= end ? 0 : t < top ? Math.sin((t / top) * Math.PI * 0.5) : 1 - ease((t - top) / (end - top))
}
/** A throw's height, 0..1, `t` into `time` of it. */
const arc = (t: number, time: number): number => (t <= 0 || t >= time ? 0 : 4 * (t / time) * (1 - t / time))

/** The body `t` s into a reaction (written into `out`). */
export function reactionPose(tier: Tier, t: number, side: HitSide, essence: Essence | null, out: ReactionPose): ReactionPose {
  clearPose(out)
  const end = TIME[tier]
  if (t <= 0 || t >= end) return out
  const a = ACCENT[essence ?? 'plain']
  const [px, pz] = PUSH[side]
  if (tier === 'light') light(out, t, end, px, pz)
  else if (tier === 'medium') medium(out, t, end, px, pz, a)
  else thrown(out, t, tier, px, pz, a)
  accent(out, t, end, tier, side, a)
  return limitPose(out)
}

/** The chest gives, the head comes after it and snaps back past it, the elbows close: the guard is up again. */
function light(o: ReactionPose, t: number, end: number, px: number, pz: number): void {
  const chest = swell(t, 0.045, end)
  // (the neck is loose: a moment late, then further than the chest, and over the other way as that comes back)
  const head = swell(t - 0.015, 0.05, end * 0.62) - 0.3 * swell(t - end * 0.45, 0.07, end * 0.55)
  bend(o, chest, px, pz, 0.38, 0.3, 0.26)
  nod(o, head, px, pz, 0.46)
  o.hipX = px * 0.03 * chest
  o.hipZ = pz * 0.04 * chest
  o.elbow = 0.3 * swell(t, end * 0.55, end)
}

/** The weight goes over the heels; a foot slides back under it; the arms, thrown out, bring the balance back. */
function medium(o: ReactionPose, t: number, end: number, px: number, pz: number, a: Accent): void {
  const chest = swell(t, 0.07, end)
  const hips = swell(t - 0.02, 0.12, end - 0.02)
  const arms = swell(t - 0.03, 0.11, end - 0.03)
  bend(o, chest, px, pz, 0.2, 0.2, 0.2)
  nod(o, swell(t - 0.025, 0.07, end * 0.7), px, pz, 0.26)
  o.hipX = px * 0.06 * hips
  o.hipZ = pz * 0.07 * hips
  o.drop = 0.05 * hips * a.sink
  const slide = swell(t - 0.03, 0.14, end - 0.03) * a.skid
  o.footX = px * 0.09 * slide
  o.footZ = pz * 0.12 * slide
  // one arm leads the other, as they do when somebody catches themselves
  o.armOutL = 0.5 * arms
  o.armOutR = 0.62 * swell(t - 0.055, 0.11, end - 0.055)
  o.armFwdL = -0.3 * arms
  o.armFwdR = -0.55 * arms
}

/** Off the ground arched over the blow, down, off it again a little, and (on its feet) a low skid to a stop. */
function thrown(o: ReactionPose, t: number, tier: 'launch' | 'down', px: number, pz: number, a: Accent): void {
  const L = REACTION.launch
  const D = REACTION.down
  const flies = tier === 'launch'
  const air = flies ? L.air : D.air
  const hit = flies ? L.air : D.impact
  const hop = flies ? L.bounce : D.bounce
  o.lift = (flies ? L.height : D.height) * a.lift * arc(t, air) + (flies ? L.hop : D.hop) * a.bounce * arc(t - hit, hop)
  // the blow takes the middle along; the chest, the head and the limbs trail behind it
  const arch = swell(t, 0.1, hit)
  bend(o, arch, px, pz, 0.34, 0.26, 0.18)
  nod(o, swell(t - 0.03, 0.09, hit * 0.8), px, pz, 0.3)
  o.armOutL = 0.55 * swell(t - 0.02, 0.14, hit)
  o.armOutR = 0.7 * swell(t - 0.04, 0.14, hit)
  o.armFwdL = o.armFwdR = 0.3 * arch
  o.tuck = 0.35 * swell(t - 0.05, 0.16, hit)
  // the ground: the body folds over it, the head comes down after the chest, the elbows give
  const fold = swell(t - hit, 0.05, hop + 0.1)
  o.pitch += 0.18 * fold
  o.headPitch += 0.16 * swell(t - hit - 0.02, 0.05, hop + 0.08)
  o.elbow = 0.35 * fold
  if (!flies) return
  const skid = swell(t - L.air - L.bounce * 0.5, 0.1, TIME.launch - L.air - L.bounce * 0.5)
  o.drop = 0.07 * skid * a.sink
  o.footX = px * 0.1 * skid * a.skid
  o.footZ = pz * 0.13 * skid * a.skid
  if (a.spin) o.spin = Math.PI * 2 * a.spin * ease(t / L.air)
}

function accent(o: ReactionPose, t: number, end: number, tier: Tier, side: HitSide, a: Accent): void {
  const until = tier === 'down' ? REACTION.down.impact : end
  const k = swell(t, Math.min(0.06, until * 0.3), until) * (tier === 'light' ? 0.5 : 1)
  const way = side === 'right' ? 1 : -1
  o.twist += way * (a.turn * k + a.shiver * k * Math.sin(t * a.rate * Math.PI * 2))
  o.elbow += a.guard * k
}

function bend(o: ReactionPose, k: number, px: number, pz: number, pitch: number, roll: number, twist: number): void {
  o.pitch += pz * pitch * k - Math.abs(px) * pitch * 0.25 * k
  o.roll -= px * roll * k
  o.twist += px * twist * k
}
function nod(o: ReactionPose, k: number, px: number, pz: number, by: number): void {
  o.headPitch += pz * by * k
  o.headRoll -= px * by * 0.7 * k
  o.headTwist += px * by * 0.6 * k
}
