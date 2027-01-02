// Pull the stick round in the walkable base and the hero turns round on their feet: they slow down, come round on the boot they
// stand on, going the way they face, and push off again. They used to be sent back the other way at once and slid there while
// the body was still turning. Nothing on the page. README.md.
import { BaseWalker, WALKER } from '../../bases/walker/index.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { GAIT, Legs } from '../../game/motion-legs.ts'
import type { FeaturePlugin } from '../types.ts'
import { NEARER, carry, stays, swivel, type Aim, type Hold, type Reach } from './feet.ts'
import { TURN, Turn, wrap } from './rules.ts'

const plugin: FeaturePlugin = {
  id: 'base-about-turn',
  label: 'Turn round on your feet',

  mount() {
    let on = true
    const turns = new WeakMap<BaseWalker, Turn>()
    /** whoever has just walked, until their body is posed, which comes right after */
    let walker: BaseWalker | null = null
    /** the body being posed is on its way round */
    let round = false

    const proto = BaseWalker.prototype
    const drive = MotionDrive.prototype
    const legs = Legs.prototype as unknown as { hold: Hold; aim: Aim; reachDown: Reach }
    const { update } = proto
    const { update: pose } = drive
    const { hold, aim, reachDown } = legs

    const walked: BaseWalker['update'] = function (this: BaseWalker, dt, input) {
      if (!on || !(dt > 0)) return update.call(this, dt, input)
      let turn = turns.get(this)
      if (!turn) turns.set(this, (turn = new Turn()))
      walker = this
      turn.tick(dt)
      const { moveX, moveY, sprint } = input
      const push = Math.min(1, Math.sqrt(moveX * moveX + moveY * moveY))
      if (!(push > TURN.stick)) {
        turn.on = false
        return update.call(this, dt, input)
      }
      const { state } = this
      const { mv } = state
      const cam = this.orbit.yaw
      let sin = Math.sin(cam)
      let cos = Math.cos(cam)
      // (`stickToWorld` of the walker, as an angle)
      const wish = Math.atan2(moveY * sin - moveX * cos, moveY * cos + moveX * sin)
      const speed = Math.sqrt(mv.vx * mv.vx + mv.vz * mv.vz)
      if (!turn.ask(state.yaw, wish, speed, -state.turnRate, sprint)) return update.call(this, dt, input)
      const time = dt < WALKER.frameMost ? dt : WALKER.frameMost
      const was = state.yaw
      turn.step(time, wish, push * WALKER.speed * (sprint ? WALKER.sprint : 1), sprint)
      // What the walker is handed is a body that already goes the way it faces, and a stick pushed that way.
      const pace = Math.max(WALKER.speed, turn.speed / push)
      state.pace = pace
      mv.vx = turn.speed * Math.sin(turn.way)
      mv.vz = turn.speed * Math.cos(turn.way)
      sin = Math.sin(cam - turn.way)
      cos = Math.cos(cam - turn.way)
      input.moveX = (sin * turn.speed) / pace
      input.moveY = (cos * turn.speed) / pace
      try {
        update.call(this, dt, input)
      } finally {
        input.moveX = moveX
        input.moveY = moveY
      }
      state.yaw = turn.way
      state.turnRate = -wrap(turn.way - was) / time
      state.pace = pace
    }

    const posed: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
      const w = walker
      const { place } = this
      if (on && w && s.calm === true && Math.abs(place.x - w.state.x) + Math.abs(place.z - w.state.z) < 1e-3) {
        round = turns.get(w)!.round
        walker = null
      }
      try {
        pose.call(this, dt, s)
      } finally {
        round = false
      }
    }
    const held: Hold = function (this: Legs, f, i, w, wx, wz, wa, sole, stretched) {
      if (!round || w.kind !== GAIT) return hold.call(this, f, i, w, wx, wz, wa, sole, stretched)
      swivel(f, wa)
      if (!this.stands(i ? 0 : 1) && stays(this, f, wx, wz, stretched)) return
      hold.call(this, f, i, w, f.x + (wx - f.x) * NEARER, f.z + (wz - f.z) * NEARER, wa, sole, stretched)
    }
    const aimed: Aim = function (this: Legs, i, f, w, x, z, under) {
      if (round && w.kind === GAIT) carry(this, f, i, w)
      aim.call(this, i, f, w, x, z, under)
    }
    // (it brings a free boot down in a sprint's long flight; the one that is carried round is up on purpose)
    const reached: Reach = function (this: Legs, slow) { reachDown.call(this, slow || round) }

    proto.update = walked
    drive.update = posed
    legs.hold = held
    legs.aim = aimed
    legs.reachDown = reached
    return () => {
      on = false
      walker = null
      // (somebody who wrapped them later keeps these, which now only pass on)
      if (proto.update === walked) proto.update = update
      if (drive.update === posed) drive.update = pose
      if (legs.hold === held) legs.hold = hold
      if (legs.aim === aimed) legs.aim = aim
      if (legs.reachDown === reached) legs.reachDown = reachDown
    }
  },
}

export default plugin
