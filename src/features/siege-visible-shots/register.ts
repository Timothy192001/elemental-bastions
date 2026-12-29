// Every shot of a base siege's ranged soldiers can be seen, those at your hero above all, and reads as its element. Looks only:
// nothing on the page, nothing to press, and not a number of the siege is changed. See README.md.
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { FeaturePlugin } from '../types.ts'
import { Thrown, draw, land } from './show.ts'
import { take, watchShots, type Aim } from './watch.ts'

/** What is wrapped of the siege's world (private there; the test says so if it goes). */
interface Shots {
  volleys(this: SiegeWorld, dt: number): void
}

const plugin: FeaturePlugin = {
  id: 'siege-visible-shots',
  label: 'Shots you can see in a siege',

  mount() {
    const thrown = new Thrown()
    /** the siege on the screen: others (simulations) are nobody's business here */
    let on: SiegeMatch | null = null
    const told: Record<Aim, number> = { hero: 0, champion: 0, wall: 0, turret: 0 }
    const undo = [
      // (nobody comes along: it says which siege is on, and tells its `info` what was shown, for lab/check.cjs)
      joinSieges((m) => {
        on = m
        thrown.clear()
        told.hero = told.champion = told.wall = told.turret = 0
        return { figures: [], step() {}, info: () => ({ id: plugin.id, ...told }) }
      }),
      watchShots((m, s) => {
        if (m !== on) return
        thrown.add(s)
        told[s.aim]++
      }),
      take(SiegeWorld.prototype as unknown as Shots, 'volleys', (own) => function (dt) {
        thrown.fly(this)
        land(this, dt)
        own.call(this, dt)
        draw(this)
      }),
      take(Stage3.prototype, 'dispose', (own) => function (this: Stage3) {
        on = null
        thrown.clear()
        own.call(this)
      }),
    ]
    return () => {
      for (const f of undo.reverse()) f()
    }
  },
}

export default plugin
