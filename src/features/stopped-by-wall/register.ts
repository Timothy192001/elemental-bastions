// Sprint into a wall at home and the hero catches themselves on it: they brake over the last steps, both hands go up, the elbows
// give, and they push off and stand. They used to run into the stone, a knee through it, and stop dead. README.md.
import { BaseHero } from '../../bases/hero/index.ts'
import { BaseWalker, WALKER } from '../../bases/walker/index.ts'
import type { Shape } from '../../bases/walker/collide.ts'
import type { FeaturePlugin } from '../types.ts'
import { WallArms } from './arms.ts'
import { CATCH, Catch, mayRun, wallAhead, type Ahead } from './rules.ts'

/** Whoever walked last: the hero is posed right after their walker. */
const last: { walker: BaseWalker | null; hands: Catch | null } = { walker: null, hands: null }

const plugin: FeaturePlugin = {
  id: 'stopped-by-wall',
  label: 'Catch yourself on a wall',
  onModeChange() { last.walker = last.hands = null },

  mount() {
    let on = true
    const walkers = new WeakMap<BaseWalker, Catch>()
    const bodies = new WeakMap<BaseHero, WallArms | null>()
    const ahead: Ahead = { off: 0, nx: 0, nz: 1 }
    const walk = BaseWalker.prototype
    const hero = BaseHero.prototype
    const { update } = walk
    const pose = hero.update

    const walked: BaseWalker['update'] = function (this: BaseWalker, dt, input) {
      if (!on || !(dt > 0)) return update.call(this, dt, input)
      let hands = walkers.get(this)
      if (!hands) walkers.set(this, (hands = new Catch()))
      last.walker = this
      last.hands = hands
      const { state } = this
      const { mv } = state
      const { moveX, moveY } = input
      const speed = Math.sqrt(mv.vx * mv.vx + mv.vz * mv.vz)
      let coming = false
      if (speed > CATCH.from) {
        const dx = mv.vx / speed
        const dz = mv.vz / speed
        // (as far as it takes to brake, and then some)
        if (wallAhead((this as unknown as { shapes: readonly Shape[] }).shapes, state.x, state.z, dx, dz, 3, CATCH.low, ahead)) {
          const { nx, nz, off } = ahead
          const into = -(mv.vx * nx + mv.vz * nz)
          if (into > CATCH.square * speed && into > CATCH.from - 0.5) {
            coming = true
            if (hands.met >= 0) hands.end()
            hands.nx = nx
            hands.nz = nz
            hands.px = state.x - off * nx
            hands.pz = state.z - off * nz
            const go = Math.max(0, off - WALKER.radius) / into
            hands.sx = state.x + mv.vx * go
            hands.sz = state.z + mv.vz * go
            const time = dt < WALKER.frameMost ? dt : WALKER.frameMost
            const may = mayRun(off - WALKER.radius - into * time)
            if (into > may) {
              // only what goes into the wall is taken away: along it they are as quick as ever
              mv.vx += (into - may) * nx
              mv.vz += (into - may) * nz
              const sin = Math.sin(this.orbit.yaw)
              const cos = Math.cos(this.orbit.yaw)
              let wx = (moveY * sin - moveX * cos) * state.pace
              let wz = (moveY * cos + moveX * sin) * state.pace
              const more = -(wx * nx + wz * nz) - may
              if (more > 0) {
                wx += more * nx
                wz += more * nz
                input.moveX = (wz * sin - wx * cos) / state.pace
                input.moveY = (wx * sin + wz * cos) / state.pace
              }
            }
          }
        }
      }
      if (hands.met < 0) hands.coming = coming || (hands.coming && speed > 1.2)
      try {
        update.call(this, dt, input)
      } finally {
        input.moveX = moveX
        input.moveY = moveY
      }
      hands.step(dt, (state.x - hands.px) * hands.nx + (state.z - hands.pz) * hands.nz, -(mv.vx * hands.nx + mv.vz * hands.nz), WALKER.radius)
    }

    const posed: BaseHero['update'] = function (this: BaseHero, dt, level) {
      if (!on || !(dt > 0)) return pose.call(this, dt, level)
      let arms = bodies.get(this)
      arms?.lift()
      pose.call(this, dt, level)
      const { walker, hands } = last
      if (!walker || !hands || (hands.up <= 0 && !arms)) return
      const { x, z } = this.root.position
      if (Math.abs(x - walker.state.x) + Math.abs(z - walker.state.z) > 1e-3) return
      if (arms === undefined) bodies.set(this, (arms = WallArms.of(this.captain.root)))
      arms?.lay(this.root, hands)
    }
    walk.update = walked
    hero.update = posed
    return () => {
      on = false
      // (somebody who wrapped them later keeps these, which now only pass on)
      if (walk.update === walked) walk.update = update
      if (hero.update === posed) hero.update = pose
    }
  },
}

export default plugin
