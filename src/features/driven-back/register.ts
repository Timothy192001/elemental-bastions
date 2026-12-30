// A fighter driven back by a blow catches themselves with steps instead of being drawn over the ground on standing legs. Every full
// fighter, in every mode. No button, nothing on the page: how far and how fast they are driven is the game's. See README.md.
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { Legs } from '../../game/motion-legs.ts'
import type { FeaturePlugin } from '../types.ts'
import { DRIVEN } from './rules.ts'
import { Steps, type Foot } from './steps.ts'

/** What is known of one fighter from tick to tick. */
class Seen {
  guardHits = Infinity
  speed = Infinity
  /** they were driven, and are not at rest yet */
  coming = false
  readonly steps = new Steps()
}

/** The clip that throws them over backwards by itself is on: its feet are in the air. */
const thrown = (drive: MotionDrive): boolean => {
  const g = drive.body.graph as unknown as { act: { on: boolean }; actKind: string }
  return g.act.on && g.actKind === 'knockback'
}

/** On their feet, not walking by themselves (`speed` is their own pace, without the shove), and doing nothing that has the legs. */
const stands = (s: CaptainState, playing: string): boolean =>
  s.alive && s.grounded && s.speed < DRIVEN.own && s.downT < 0 && s.comboStep < 0 && !s.cast && !playing && !s.dodging && !s.dodged && s.dashT < 0 && !s.sliding && !s.flying && !s.pounding && !s.charging

type Hold = (this: Legs, f: Foot, i: number, w: unknown, wx: number, wz: number, wa: number, sole: number, stretched: number) => void
type Aim = (this: Legs, i: number, f: Foot, w: unknown, x: number, z: number, under: number) => void

const plugin: FeaturePlugin = {
  id: 'driven-back',
  label: 'Driven back in steps',
  mount() {
    let live = true
    const all = new WeakMap<MotionDrive, Seen>()
    /** the fighter whose turn it is, and whether they are free to step */
    let now: Seen | null = null
    let body: MotionDrive | null = null
    let may = false
    let dt = 0
    const drive = MotionDrive.prototype
    const { update, reset } = drive
    const legs = Legs.prototype as unknown as { update: Legs['update']; hold: Hold; aim: Aim }
    const { update: move, hold, aim } = legs

    const boots = CaptainAnimator.prototype
    const { groundBoots } = boots

    const driven: MotionDrive['update'] = function (this: MotionDrive, step, s) {
      if (!live || step <= 0) return update.call(this, step, s)
      let seen = all.get(this)
      if (!seen) all.set(this, (seen = new Seen()))
      // (light blows are kept from the body's own counter, `src/combat/hit-reactions`: being hurt and being shoved are not. A frame
      // may be longer than somebody is hurt for)
      const { vx, vz } = this.place
      const speed = Math.sqrt(vx * vx + vz * vz)
      if (s.hurt || s.guardHits > seen.guardHits || speed - seen.speed > DRIVEN.shove) seen.steps.armed = DRIVEN.armed
      seen.guardHits = s.guardHits
      seen.speed = speed
      now = seen
      body = this
      may = stands(s, this.playing)
      // (nobody tells the body of a duellist where they want to go, so it takes the way they are driven for a walk)
      const { steps } = seen
      if (steps.on || (steps.armed > 0 && speed > DRIVEN.from)) seen.coming = true
      else if (!may || speed < DRIVEN.rest) seen.coming = false
      if (may && seen.coming && !s.staggered) this.place.wishX = this.place.wishZ = 0
      try {
        update.call(this, step, s)
      } finally {
        now = body = null
      }
    }
    const again: MotionDrive['reset'] = function (this: MotionDrive) {
      const seen = all.get(this)
      if (seen) {
        seen.steps.stop(null)
        seen.guardHits = seen.speed = Infinity
      }
      reset.call(this)
    }
    const moved: Legs['update'] = function (this: Legs, pose, step, place, w) {
      if (now) {
        dt = step
        if (thrown(body!)) {
          now.steps.stop(this)
          now.coming = false
        } else now.steps.plan(this, step, place, w, may)
      }
      move.call(this, pose, step, place, w)
    }
    const held: Hold = function (this: Legs, f, i, w, wx, wz, wa, sole, stretched) {
      if (now?.steps.on) now.steps.hold(i, f, dt, sole)
      else hold.call(this, f, i, w, wx, wz, wa, sole, stretched)
    }
    const aimed: Aim = function (this: Legs, i, f, w, x, z, under) {
      if (now?.steps.on) now.steps.aim(i, f)
      aim.call(this, i, f, w, x, z, under)
    }
    // The game draws the whole body down until the lower boot is on the floor. While neither stands (thrown back by a hard blow) that
    // would take the step off again, so it finds the floor as much higher as they are over it
    let floor: CaptainState['groundAt'] = null
    let base = 0
    let hover = 0
    const under = (x: number, z: number): number => (floor ? floor(x, z) : base) + hover
    const grounded: CaptainAnimator['groundBoots'] = function (this: CaptainAnimator, seconds, s) {
      hover = (live && this.motion && all.get(this.motion)?.steps.hover) || 0
      if (!hover) return groundBoots.call(this, seconds, s)
      floor = s.groundAt
      base = s.baseY
      s.groundAt = under
      try {
        groundBoots.call(this, seconds, s)
      } finally {
        s.groundAt = floor
      }
    }
    drive.update = driven
    drive.reset = again
    legs.update = moved
    legs.hold = held
    legs.aim = aimed
    boots.groundBoots = grounded
    return () => {
      live = false
      // (whoever wrapped them after us keeps an empty shell)
      if (drive.update === driven) drive.update = update
      if (drive.reset === again) drive.reset = reset
      if (legs.update === moved) legs.update = move
      if (legs.hold === held) legs.hold = hold
      if (legs.aim === aimed) legs.aim = aim
      if (boots.groundBoots === grounded) boots.groundBoots = groundBoots
    }
  },
}

export default plugin
