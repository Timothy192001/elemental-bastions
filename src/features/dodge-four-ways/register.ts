// A dodge goes the way it is sent: over the shoulder forward or to a side, over the hands backward, and up again on guard.
// It was the same upright spin for all four. Every fighter in every match mode. Looks only: how far, how long and when a
// fighter can be hit stay the game's. No button, nothing on the page. README.md.
import { MotionDrive } from '../../game/motion-drive.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeaturePlugin } from '../types.ts'
import { layOnGround } from './floor.ts'
import { TIME, clipTime, wayOf, type Way } from './rules.ts'
import { MoveRunner, show, shownOf, type Move, type Shown } from './seam.ts'

/** One body's dodge. */
interface Roll {
  serial: number
  way: Way
  readonly shown: Shown
}

export function createDodgeFourWays(): FeaturePlugin {
  return {
    id: 'dodge-four-ways',
    label: 'A dodge goes the way it is sent',

    mount() {
      let on = true
      const rolls = new WeakMap<MotionDrive, Roll>()
      /** The move the game asked for last: it does so for each fighter right before it moves their body. */
      let asked: Move | null = null
      const offs = [
        swap(MoveRunner.prototype, 'state', (own) => function (this: MoveRunner, id) {
          return (asked = own.call(this, id))
        }),
        swap(MotionDrive.prototype, 'update', (own) => function (this: MotionDrive, dt, s) {
          const move = asked
          asked = null
          const told = shownOf(s)
          if (!on || !told || move?.id !== 'dodge' || move.serial !== told.serial) return own.call(this, dt, s)
          const { body, place } = this
          const { lib } = body
          let roll = rolls.get(this)
          if (!roll) rolls.set(this, (roll = { serial: NaN, way: 'dash.f', shown: { clip: '', t: 0, serial: 0, lift: 0 } }))
          if (roll.serial !== told.serial) {
            roll.serial = told.serial
            roll.way = wayOf(move.dirX, move.dirZ, place.yaw)
          }
          const { shown, way } = roll
          // (the spin, or the same one turned about for a dodge to the left)
          const spin = told.clip === 'dodge.spin' ? lib.get('dodge.spin') : lib.named(told.clip)
          if (!spin || !lib.real(way)) return own.call(this, dt, s)
          shown.clip = way
          shown.t = clipTime(told.t, spin.clip.duration, lib.get(way).clip.duration)
          shown.serial = told.serial
          // (the game puts a hop under the spin; a roll has what it needs in itself)
          shown.lift = 0
          shown.legs = told.legs
          shown.lean = told.lean
          show(s, shown)
          try {
            own.call(this, dt, s)
          } finally {
            show(s, told)
          }
          const { graph } = body
          if (dt > 0 && s.alive && shown.t < TIME.land && layOnGround(graph.pose, body.rest) > 0) body.write(graph.pose, graph.loose)
        }),
      ]
      return () => {
        on = false
        for (const off of offs.reverse()) off()
      }
    },
  }
}

export default createDodgeFourWays()
