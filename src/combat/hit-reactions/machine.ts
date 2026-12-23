// Which reaction a fighter is in (pure): one small clock per body. `hit` answers a blow, `step` moves the clock on and says
// what happened on the way (`beats`), `pose` is what the body adds this moment.
import type { HitSide } from '../../game/react.ts'
import { RANK, REACTION, TIME, type Essence, type GetUp, type Tier } from './config.ts'
import { CHANNELS, clearPose, makePose, reactionPose, type ReactionPose } from './pose.ts'

export type Phase = 'ready' | 'recoil' | 'skid' | 'recover' | 'air' | 'bounce' | 'lie' | 'rise'
/** `strike`: the blow; `impact`: the body meets the ground; `skid`: it slides; `up`: the get-up begins; `ready`: over */
export type Beat = 'strike' | 'impact' | 'skid' | 'up' | 'ready'

export interface Blow {
  tier: Tier
  side: HitSide
  essence: Essence | null
}

/** How hard a blow is answered. `weight`: hurt.ts; `staggered`, `floored`: what the game's rules made of it. */
export function tierOf(weight: number, staggered: boolean, floored: boolean): Tier {
  if (floored) return 'down'
  if (staggered && weight >= REACTION.weight.launch) return 'launch'
  return staggered || weight >= REACTION.weight.medium ? 'medium' : 'light'
}

/** Kip-up or roll: Stone leaves nobody the spring for a kip-up, Gale has them on their toes, and otherwise they take turns. */
export function getUpFor(essence: Essence | null, nth: number): GetUp {
  if (essence === 'stone') return 'roll'
  if (essence === 'gale') return 'kipup'
  return nth % 2 === 0 ? 'kipup' : 'roll'
}

export function phaseOf(tier: Tier, t: number): Phase {
  if (t < 0 || t >= TIME[tier]) return 'ready'
  if (tier === 'light') return t < TIME.light * 0.4 ? 'recoil' : 'recover'
  if (tier === 'medium') return t < 0.07 ? 'recoil' : t < 0.2 ? 'skid' : 'recover'
  if (tier === 'launch') {
    const L = REACTION.launch
    return t < L.air ? 'air' : t < L.air + L.bounce ? 'bounce' : 'skid'
  }
  const D = REACTION.down
  return t < D.impact ? 'air' : t < D.impact + D.bounce ? 'bounce' : t < REACTION.rise.from ? 'lie' : 'rise'
}

/** Whether a fighter floored `downT` s ago (-1: standing) is in the part of the get-up that cannot be hit. */
export function gettingUpSafely(downT: number): boolean {
  const { from, safe } = REACTION.rise
  return downT >= from && downT < from + safe
}

/** The second of the recorded back-roll that is on `t` s after the knockdown: over the shoulders quickly, then up. */
export function rollAt(t: number): number {
  const R = REACTION.roll
  const u = Math.min(1, Math.max(0, (t - REACTION.rise.from) / (TIME.down - REACTION.rise.from)))
  return u < R.share ? R.from + (R.feet - R.from) * (u / R.share) : R.feet + (R.to - R.feet) * ((u - R.share) / (1 - R.share))
}

const BEATS: Record<Tier, readonly (readonly [number, Beat])[]> = {
  light: [[0, 'strike'], [TIME.light, 'ready']],
  medium: [[0, 'strike'], [0.07, 'skid'], [TIME.medium, 'ready']],
  launch: [[0, 'strike'], [REACTION.launch.air, 'impact'], [REACTION.launch.air + REACTION.launch.bounce, 'skid'], [TIME.launch, 'ready']],
  down: [[0, 'strike'], [REACTION.down.impact, 'impact'], [REACTION.rise.from, 'up'], [TIME.down, 'ready']],
}

export class ReactionMachine {
  /** what it is answering, null: nothing */
  blow: Blow | null = null
  t = 0
  getUp: GetUp = 'kipup'
  /** what happened in the last `hit` and `step` */
  readonly beats: Beat[] = []
  private floors = 0
  private said = 0
  private k = 1
  private readonly now = makePose()
  // what was left of the last reaction as this one took over, and for how long that has been fading
  private readonly left = makePose()
  private leftT = Infinity

  get phase(): Phase {
    return this.blow ? phaseOf(this.blow.tier, this.t) : 'ready'
  }
  /** still moving the body (a reaction, or the last of one that was taken over) */
  get active(): boolean {
    return this.blow !== null || this.leftT < REACTION.takeOver
  }
  get invulnerable(): boolean {
    return this.blow?.tier === 'down' && gettingUpSafely(this.t)
  }

  /** A blow lands. False: the body is still busy with a harder one. */
  hit(b: Blow): boolean {
    const had = this.blow
    if (had && RANK[b.tier] < RANK[had.tier] && this.t < TIME[had.tier] * REACTION.hold) return false
    // nothing but another knockdown means anything to a body on the ground
    if (had?.tier === 'down' && b.tier !== 'down') return false
    if (had) this.keep()
    this.blow = b
    this.t = 0
    this.said = 0
    this.k = 1
    if (b.tier === 'down') this.getUp = getUpFor(b.essence, this.floors++)
    this.tell()
    return true
  }

  /** `acting`: the fighter is doing something else already (a move, a dodge). `downT`: the game's own clock of a knockdown
   *  (-1: standing), which counts instead of this one's. */
  step(dt: number, acting = false, downT?: number): void {
    this.beats.length = 0
    this.leftT += dt
    const b = this.blow
    if (!b) return
    if (b.tier === 'down' && downT !== undefined) this.t = downT < 0 ? (this.t > 0 ? TIME.down : 0) : Math.max(this.t, downT)
    else this.t += dt
    const want = !acting ? 1 : b.tier === 'light' ? REACTION.underMove : 0
    this.k += (want - this.k) * (1 - Math.exp(-dt / REACTION.release))
    this.tell()
    if (this.t >= TIME[b.tier] || (want === 0 && this.k < 0.02)) this.blow = null
  }

  /** What the body adds now. */
  pose(out: ReactionPose): ReactionPose {
    if (this.blow) reactionPose(this.blow.tier, this.t, this.blow.side, this.blow.essence, out)
    else clearPose(out)
    const l = this.leftT < REACTION.takeOver ? 1 - this.leftT / REACTION.takeOver : 0
    for (const c of CHANNELS) out[c] = out[c] * this.k + this.left[c] * l
    return out
  }

  reset(): void {
    this.blow = null
    this.leftT = Infinity
    this.beats.length = 0
  }

  private keep(): void {
    this.pose(this.now)
    for (const c of CHANNELS) this.left[c] = this.now[c]
    // (a turn half done goes on the short way)
    this.left.spin = Math.atan2(Math.sin(this.now.spin), Math.cos(this.now.spin))
    this.leftT = 0
  }

  private tell(): void {
    const list = BEATS[this.blow!.tier]
    while (this.said < list.length && this.t >= list[this.said][0] - 1e-9) this.beats.push(list[this.said++][1])
  }
}
