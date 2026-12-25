import { CITY_GAIT, gaitMix } from '../../bases/hero/walk.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { ChargeElement, ChargeView } from '../../game/hold-charge.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { clamp, ramp, wrap } from '../../game/motion-math.ts'
import { placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'

// Radians. Stone braces forward, Tide coils, Flame drives through, Gale opens wide.
const style = {
  stone: { brace: .095, coil: .038, drive: .085, open: .058 },
  tide:  { brace: .035, coil: .115, drive: .055, open: .09 },
  flame: { brace: .065, coil: .078, drive: .125, open: .04 },
  gale:  { brace: .018, coil: .09, drive: .045, open: .15 },
}

// Work in the forward plane. A small pitch correction preserves the existing
// hinge axis, wrist roll and lateral sleeve clearance even at full sprint.
const DEG = Math.PI / 180
const COUNT = BONE.handR + 1
function guide(p: Pose, pos: Float32Array, arm: number, fore: number, hand: number,
               upper: number, flex: number, weight: number) {
  const u = Math.atan2(pos[fore * 3 + 2] - pos[arm * 3 + 2], pos[arm * 3 + 1] - pos[fore * 3 + 1])
  const f = Math.atan2(pos[hand * 3 + 2] - pos[fore * 3 + 2], pos[fore * 3 + 1] - pos[hand * 3 + 1])
  const shoulder = clamp(upper * DEG, -.97, .5)
  const elbow = clamp(flex * DEG, .22, 1.65)
  turnBone(p, arm, 1, 0, 0, weight * clamp(u - shoulder, -.3, .3))
  turnBone(p, fore, 1, 0, 0, weight * clamp(wrap(f - u) - elbow, -.28, .28))
}

// Only numeric IDs survive a tick. No scene references or allocations on pool misses.
const WIDTH = 14
const ID = 0, AGE = 1, SPEED = 2, LEAD = 3, LOAD = 4, HITS = 5, RECOIL = 6
const PITCH = 7, YAW = 8, ROLL = 9, OPEN = 10, HOLD = 11, BLOWS = 12, RELEASE = 13
export class MotionLayer {
  readonly slots = new Float64Array(40 * WIDTH)
  readonly mix = { move: 0, jog: 0, run: 0 }
  readonly joints = { pos: new Float32Array(COUNT * 3), turn: new Float32Array(COUNT * 4) }
  private clock = 0

  clear() {
    this.slots.fill(0)
    this.clock = 0
  }

  forget(id: number) {
    for (let i = 0; i < this.slots.length; i += WIDTH)
      if (this.slots[i + ID] === id + 1) this.slots[i + AGE] = 0
  }

  apply(body: MotionBody, s: CaptainState, dt: number, faction: ChargeElement,
        casting: boolean, forward: number, detail: number, charge?: ChargeView, city = false): void {
    const id = body.root.id + 1
    if (!s.alive || !s.grounded || s.downT >= 0 || s.dodging || s.dashT >= 0 ||
        s.sliding || s.flying || s.pounding || s.crouching || detail <= 0) {
      this.forget(body.root.id)
      return
    }
    const a = this.slots
    let i = 0
    for (let j = 0; j < a.length; j += WIDTH) {
      if (a[j + ID] === id) { i = j; break }
      if (a[j + AGE] < a[i + AGE]) i = j
    }
    if (a[i + ID] !== id || !a[i + AGE]) {
      a.fill(0, i, i + WIDTH)
      a[i + ID] = id
      a[i + HITS] = s.hits
      a[i + BLOWS] = charge?.blows ?? 0
    }
    a[i + AGE] = ++this.clock
    const g = body.graph
    const p = g.pose
    const k = 1 - Math.exp(-dt * 18)
    const snap = 1 - Math.exp(-dt * 42)
    if (s.hits > a[i + HITS]) a[i + RECOIL] = .45 + .55 * clamp(s.hitWeight, 0, 1)
    a[i + HITS] = s.hits
    const recoil = a[i + RECOIL]
    a[i + RECOIL] *= Math.exp(-dt * 16)
    if (charge && charge.blows !== a[i + BLOWS]) {
      a[i + BLOWS] = charge.blows
      a[i + RELEASE] = 1
    }
    const held = !s.staggered && !s.stunned && (charge?.on || s.charging)
    const hold = a[i + HOLD] += ((held ? .55 + .45 * (charge?.level ?? 1) : 0) - a[i + HOLD]) * (held ? k : snap)
    let strike = a[i + RELEASE]
    a[i + RELEASE] *= Math.exp(-dt * 10)
    let wind = 0
    const shown = g.shown
    if (casting && !held && shown.clip && shown.clip.strike > 0) {
      const at = shown.clip.strike
      const t = shown.t
      wind = ramp(t, 0, at * .48) * (1 - ramp(t, at * .62, at))
      strike = ramp(t, at * .68, at) * (1 - ramp(t, at + .025, at + .24))
    }
    if (s.stunned || s.staggered || s.blocking || recoil > .1) wind = strike = 0
    const f = style[charge?.on ? charge.el : charge && strike > .01 && !casting ? charge.thrownEl : faction]
    const side = s.comboStep >= 0 && s.comboStep % 2 === 0 ? -1 : 1
    let pitch = f.brace * hold - .045 * wind + f.drive * strike + (s.hitSide === 'back' ? .105 : -.105) * recoil
    let yaw = side * f.coil * (wind + .68 * hold - strike)
    let roll = (s.hitSide === 'left' ? 1 : s.hitSide === 'right' ? -1 : 0) * recoil * .095
    const open = f.open * (hold + .7 * wind + .45 * strike) + recoil * .065

    // CityWalk already solved shoulders and trunk from knee lead. Only combat may overlay that pose.
    const walking = !city && !held && !casting && !s.blocking && !s.staggered && !s.stunned &&
      recoil < .04 && strike < .02 && CITY_GAIT.states.test(g.state)
    const speed = a[i + SPEED] += ((walking ? clamp(s.speed, 0, 9) : 0) - a[i + SPEED]) * k
    const m = gaitMix(speed, this.mix)
    const legs = (g as FullGraph).legs
    if (!legs) return
    const lead = clamp((legs.balls[5] - legs.balls[2]) / body.rest.leg, -1, 1)
    a[i + LEAD] += (lead - a[i + LEAD]) * (1 - Math.exp(-dt * 26))
    const load = Number(legs.feet[0].held) - Number(legs.feet[1].held)
    a[i + LOAD] += (load - a[i + LOAD]) * k
    let arms = 0
    if (walking && m.move > 0) {
      // Carry weight over the support foot without touching the solved leg chain.
      pitch += m.move * (.016 + .028 * m.jog + .055 * m.run) * forward
      yaw -= m.move * a[i + LEAD] * (.05 + .055 * m.run)
      roll -= m.move * a[i + LOAD] * (.028 - .012 * m.run)
      arms = m.move * detail * ramp(forward, .25, .9) * (.42 + .32 * m.run)
    }
    const ease = strike > .1 || recoil > .1 ? snap : k
    pitch = a[i + PITCH] += (clamp(pitch, -.13, .14) * detail - a[i + PITCH]) * ease
    yaw = a[i + YAW] += (clamp(yaw, -.13, .13) * detail - a[i + YAW]) * ease
    roll = a[i + ROLL] += (clamp(roll, -.1, .1) * detail - a[i + ROLL]) * ease
    const spread = a[i + OPEN] += (clamp(open, 0, .16) * detail - a[i + OPEN]) * ease
    if (Math.abs(pitch) + Math.abs(yaw) + Math.abs(roll) + spread + arms < .0005) return
    turnBone(p, BONE.spine1, 1, 0, 0, pitch * .45)
    turnBone(p, BONE.spine2, 1, 0, 0, pitch * .55)
    turnBone(p, BONE.spine2, 0, 0, 1, roll)
    turnBone(p, BONE.spine3, 0, 1, 0, yaw)
    turnBone(p, BONE.neck, 0, 1, 0, -.75 * yaw)
    turnBone(p, BONE.neck, 1, 0, 0, -.65 * pitch)
    turnBone(p, BONE.armL, 0, 0, 1, spread)
    turnBone(p, BONE.armR, 0, 0, 1, -spread)
    if (arms > .001) {
      const pos = placeJoints(this.joints, p, body.rest, COUNT).pos
      const walk = CITY_GAIT.walk, jog = CITY_GAIT.jog, run = CITY_GAIT.run
      const w = 1 - m.jog - m.run
      const middle = walk.middle * w + jog.middle * m.jog + run.middle * m.run
      const amplitude = walk.swing * w + jog.swing * m.jog + run.swing * m.run
      const close = walk.close * w + jog.close * m.jog + run.close * m.run
      const reach = CITY_GAIT.lead * (.78 + .06 * m.run)
      const l = a[i + LEAD]
      const swing = l / Math.sqrt(l * l + reach * reach)
      const flex = walk.elbow * w + jog.elbow * m.jog + run.elbow * m.run + walk.ends * w * swing * swing
      guide(p, pos, BONE.armL, BONE.foreL, BONE.handL,
        middle + amplitude * swing, flex + close * swing, arms)
      guide(p, pos, BONE.armR, BONE.foreR, BONE.handR,
        middle - amplitude * swing, flex - close * swing, arms)
    }
  }
}
