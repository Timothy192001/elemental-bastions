// In a base siege the hero runs round stakes, sandbags and boulders instead of running on the spot against them. No button,
// nothing on the page. README.md.
//
// The game tells a body where its fighter wants to go (`MotionDrive.wish`) after it has worked out the speed and before it
// moves them: that is where the run is turned, so stride, lean, facing and camera follow it like any other turn.
import { Stage3, type Stage3Hero } from '../../bases/integration/stage3/index.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeaturePlugin } from '../types.ts'
import { ROUND, Things, WayRound } from './rules.ts'

interface Move { vx: number; vz: number; grounded: boolean; flying: boolean; dodgeT: number; dashT: number; slideT: number }
type Hero = Stage3Hero & { mv: Move; figure: { anim?: { animator: { motion?: MotionDrive | null } } | null } }
type Host = { h: { hero(): Hero | undefined } }

export function createWayRound(): FeaturePlugin & { enabled: boolean; readonly way: WayRound } {
  const way = new WayRound()
  let stage: Stage3 | null = null
  let things: Things | null = null
  let key = NaN
  let dt = 1 / 60

  const leave = (): void => {
    stage = things = null
    key = NaN
    way.clear()
  }

  const solids = (s: Stage3): Things => {
    if (!things || s.solidsKey !== key) {
      key = s.solidsKey
      things = new Things(s.circles(), s.targets().filter((t) => t.thing))
    }
    return things
  }

  const plugin = {
    id: 'siege-way-round',
    label: 'The hero runs round what stands in the way of a siege',
    enabled: true,
    /** For checks. */
    way,

    mount() {
      const offs = [
        around(Stage3.prototype, 'update', (update, on) => function (this: Stage3, seconds) {
          if (on()) {
            if (stage !== this) leave()
            stage = this
            dt = seconds
          }
          update.call(this, seconds)
        }),
        around(Stage3.prototype, 'dispose', (dispose) => function (this: Stage3) {
          if (stage === this) leave()
          dispose.call(this)
        }),
        around(MotionDrive.prototype, 'wish', (wish, on) => function (this: MotionDrive, x, z, sprint) {
          const p = on() && plugin.enabled && stage ? (stage as unknown as Host).h.hero() : undefined
          if (!stage || !p || p.figure.anim?.animator.motion !== this) return wish.call(this, x, z, sprint)
          const { mv } = p
          const speed = Math.sqrt(mv.vx * mv.vx + mv.vz * mv.vz)
          const free = p.alive && mv.grounded && !mv.flying && mv.dodgeT < 0 && mv.dashT < 0 && mv.slideT < 0
          if (!free || (x === 0 && z === 0) || speed < ROUND.slow) {
            way.clear()
            return wish.call(this, x, z, sprint)
          }
          if (!way.step(solids(stage), p.x, p.z, Math.atan2(mv.vx, mv.vz), Math.atan2(x, z), speed, dt)) return wish.call(this, x, z, sprint)
          const sin = Math.sin(way.way)
          const cos = Math.cos(way.way)
          mv.vx = sin * speed
          mv.vz = cos * speed
          wish.call(this, sin, cos, sprint)
        }),
      ]
      return () => {
        for (const off of offs) off()
        leave()
      }
    },
  }
  return plugin
}

export default createWayRound()
