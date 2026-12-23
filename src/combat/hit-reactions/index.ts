// Hit reactions, knockback and get-ups for every captain. The game calls `animateWithReactions` where it moved the body on
// before; everything else is in this folder (README.md).
import type { CaptainAnimator, CaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import { ReactionBody } from './body.ts'
import { ESSENCE_OF, REACTION, TIME, type Essence, type Tier } from './config.ts'
import { reactionDust, type DustKit } from './dust.ts'
import { ReactionMachine, rollAt, tierOf } from './machine.ts'
import { makePose } from './pose.ts'

export { gettingUpSafely } from './machine.ts'

interface Reacting {
  body: ReactionBody | null
  machine: ReactionMachine
  hits: number
  staggers: number
  downT: number
  /** which roll this knockdown ends in, for the move that shows it (0: it is a kip-up) */
  roll: number
  /** flinches so far: they are this folder's alone, the clip under them (three quarters of a second of it) is not wanted */
  flinches: number
}
const all = new WeakMap<CaptainAnimator, Reacting>()
const pose = makePose()
let rolls = 0

/** The reaction a body is in, for tests and the lab. */
export function reactionOf(a: CaptainAnimator): ReactionMachine | null {
  return all.get(a)?.machine ?? null
}
export function reactionBody(a: CaptainAnimator): ReactionBody | null {
  return all.get(a)?.body ?? null
}

/**
 * Move a captain on by `dt`, reactions and all: in place of `animator.update(dt, s)`.
 * `at`: where the fighter stands. `by`: the element of whoever hit them last. `fx`: where the dust goes (null: none).
 */
export function animateWithReactions(animator: CaptainAnimator, root: ConstructorParameters<typeof CaptainAnimator>[0], dt: number, s: CaptainState, at: { x: number; z: number }, by: () => ElementId | undefined, fx: DustKit | null): void {
  if (dt <= 0) return animator.update(dt, s)
  let r = all.get(animator)
  if (!r) {
    // a body that has just come to this fighter shows none of their old hits
    r = { body: ReactionBody.of(root), machine: new ReactionMachine(), hits: s.hits, staggers: s.staggers, downT: s.downT, roll: 0, flinches: 0 }
    all.set(animator, r)
  }
  const { machine: m, body } = r
  body?.undo()
  if (s.hits < r.hits) r.flinches = 0 // (counting from the start again)

  const down = s.downT >= 0
  const acting = !down && !s.staggered && (s.comboStep >= 0 || s.dodging || s.dashT >= 0 || !!s.cast || !!s.bend || !!s.flying || s.blocking || s.charging || s.jumped || s.doubleJumped || s.flipped)
  // (floored again on the ground: the game's clock starts over)
  const floored = down && (r.downT < 0 || s.downT < r.downT)
  if (!floored) m.step(dt, acting, s.downT)
  else m.step(dt, acting)
  const staggered = s.staggers > r.staggers
  let fresh: Tier | null = null
  if (!s.alive) m.reset()
  else if (floored || staggered || s.hits > r.hits) {
    const tier = tierOf(s.hitWeight, staggered, floored)
    const el = by()
    const essence: Essence | null = el ? ESSENCE_OF[el] : null
    if (m.hit({ tier, side: s.hitSide, essence })) fresh = tier
    if (tier === 'light') r.flinches += s.hits - r.hits
    if (floored) r.roll = fresh && m.getUp === 'roll' ? ++rolls : 0
  }
  r.hits = s.hits
  r.staggers = s.staggers
  r.downT = s.downT

  // the recorded motion under it
  const hits = s.hits
  s.hits -= r.flinches
  const rec = animator.motion
  if (rec && down && r.roll > 0 && s.downT >= REACTION.rise.from) {
    // the get-up the library plays by itself is the kip-up: a roll is shown as a move on the game's clock instead
    const { downT, bend } = s
    s.downT = -1
    s.bend = { clip: REACTION.roll.clip, t: rollAt(downT), serial: -r.roll, lift: 0 }
    animator.update(dt, s)
    s.downT = downT
    s.bend = bend
  } else animator.update(dt, s)
  s.hits = hits
  // (by itself the library answers every stagger from the front by going over backwards: that is a launch, not a stagger)
  if (rec && staggered && fresh === 'medium' && s.hitSide === 'front') rec.body.event({ kind: 'play', role: 'hit.front', seconds: Math.max(TIME.medium * 1.6, s.staggerLen) })

  if (fx && m.beats.length + (m.phase === 'skid' ? 1 : 0) > 0) reactionDust(m, dt, s, at, fx)
  if (!m.active || !body || !s.alive) return
  const planted = s.grounded && (m.blow?.tier === 'light' || m.blow?.tier === 'medium' || (m.blow?.tier === 'launch' && m.phase === 'skid'))
  m.pose(pose)
  // (the game throws them up a little itself)
  pose.lift = Math.max(0, pose.lift - s.height)
  body.apply(pose, planted)
}
