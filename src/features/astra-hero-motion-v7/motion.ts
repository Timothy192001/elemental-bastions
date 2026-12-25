import type { CaptainState } from '../../game/captain.ts'
import type { ChargeElement, ChargeView } from '../../game/hold-charge.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { clamp, ramp } from '../../game/motion-math.ts'
import { turnBone } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'

// Radians. Stone braces forward, Tide coils, Flame drives through, Gale opens wide.
const style = {
  stone: { brace: .095, coil: .038, drive: .085, open: .058 },
  tide:  { brace: .035, coil: .115, drive: .055, open: .09 },
  flame: { brace: .065, coil: .078, drive: .125, open: .04 },
  gale:  { brace: .018, coil: .09, drive: .045, open: .15 },
}

// Only numeric IDs survive a tick. No scene references or allocations on pool misses.
const WIDTH = 11
const ID = 0, AGE = 1, HITS = 2, RECOIL = 3
const PITCH = 4, YAW = 5, ROLL = 6, OPEN = 7, HOLD = 8, BLOWS = 9, RELEASE = 10
export class MotionLayer {
  readonly slots = new Float64Array(40 * WIDTH)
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
        casting: boolean, detail: number, charge?: ChargeView): void {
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

    const ease = strike > .1 || recoil > .1 ? snap : k
    pitch = a[i + PITCH] += (clamp(pitch, -.13, .14) * detail - a[i + PITCH]) * ease
    yaw = a[i + YAW] += (clamp(yaw, -.13, .13) * detail - a[i + YAW]) * ease
    roll = a[i + ROLL] += (clamp(roll, -.1, .1) * detail - a[i + ROLL]) * ease
    const spread = a[i + OPEN] += (clamp(open, 0, .16) * detail - a[i + OPEN]) * ease
    if (Math.abs(pitch) + Math.abs(yaw) + Math.abs(roll) + spread < .0005) return
    turnBone(p, BONE.spine1, 1, 0, 0, pitch * .45)
    turnBone(p, BONE.spine2, 1, 0, 0, pitch * .55)
    turnBone(p, BONE.spine2, 0, 0, 1, roll)
    turnBone(p, BONE.spine3, 0, 1, 0, yaw)
    turnBone(p, BONE.neck, 0, 1, 0, -.75 * yaw)
    turnBone(p, BONE.neck, 1, 0, 0, -.65 * pitch)
    turnBone(p, BONE.armL, 0, 0, 1, spread)
    turnBone(p, BONE.armR, 0, 0, 1, -spread)
  }
}
