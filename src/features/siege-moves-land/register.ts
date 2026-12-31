// The hero's special moves fell the enemy's ranks round them in an Attack siege, as their punches and kicks do. Before, a
// fireball, a wave or a slam went through them as if nobody were there. Nothing on the page, no button. README.md.
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeaturePlugin } from '../types.ts'
import { Extras, isRanks } from './ranks.ts'
import { MoveRunner, inside, type Inside } from './seam.ts'
import { Sweep } from './sweep.ts'

/** What is read of the siege: the ranks say who they are on the group they are drawn in. */
interface Field { readonly world?: { readonly root: { readonly children: readonly { readonly userData: Record<string, unknown> }[] } } }

const plugin: FeaturePlugin = {
  id: 'siege-moves-land',
  label: 'Special moves fell the ranks round the hero',

  mount() {
    const sweep = new Sweep()
    let stage: Stage3 | null = null
    let extras: Extras | null = null
    let broken = false
    /** how long this tick is: `gather` is not told */
    let tick = 0

    const forget = (): void => {
      extras?.land()
      extras = null
    }
    /** The ranks of this siege, while the battle is before the wall. They come and go by themselves, so they are asked for each time. */
    const ranks = (): Extras | null => {
      if (broken || !stage || stage.side !== 'attacker' || stage.match.stage !== 'outer') {
        if (extras) forget()
        return null
      }
      const all = (stage as unknown as Field).world?.root.children
      let now: unknown = null
      if (all) for (let i = 0; i < all.length; i++) if (all[i].userData.living) now = all[i].userData.living
      if (extras && extras.ranks !== now) forget()
      if (!extras && isRanks(now)) extras = new Extras(now, stage.match.ground.field)
      return extras
    }
    /** Something of the player's runs: those of the ranks who are near, or null. */
    const met = (r: Inside): Extras | null => {
      if (!stage || !r.isOpen || !r.sides.length) return null
      const e = ranks()
      const { body } = r.sides[0].f
      return e && e.look(body.x, body.z) > 0 ? e : null
    }
    const fail = (e: unknown): void => {
      broken = true
      forget()
      console.warn('siege-moves-land: special moves pass the ranks by again.', e)
    }
    /** (whatever goes wrong here, the move itself goes on) */
    const leave = (r: Inside, e: Extras): void => {
      try {
        sweep.leave(r, e)
      } catch (x) {
        fail(x)
      }
    }
    const moves = MoveRunner.prototype
    const offs = [
      // (for the test hook `siegeInfo`: how many have been felled, and where those stand who can be)
      joinSieges((m) => (m.o.player === 'attacker' ? {
        figures: [], step() {},
        info: () => ({ id: plugin.id, felled: extras?.felled ?? 0, near: extras?.bodies.slice(0, extras.count).map((b) => [+b.x.toFixed(1), +b.z.toFixed(1)]) ?? [] }),
      } : null)),
      around(Stage3.prototype, 'init', (own) => function (this: Stage3) {
        forget()
        broken = false
        stage = this
        own.call(this)
      }),
      around(Stage3.prototype, 'dispose', (own) => function (this: Stage3) {
        if (stage === this) {
          forget()
          stage = null
        }
        own.call(this)
      }),
      // what goes off at once: as a move reaches its mark, and as a Ground Pound comes down
      around(moves, 'drive', (own, on) => function (this: MoveRunner, a, stick, live, dt) {
        const r = inside(this)
        const e = on() && live ? met(r) : null
        if (!e) return own.call(this, a, stick, live, dt)
        sweep.join(r, e)
        try {
          return own.call(this, a, stick, live, dt)
        } finally {
          leave(r, e)
        }
      }),
      around(moves, 'pound', (own, on) => function (this: MoveRunner, a) {
        const r = inside(this)
        const e = on() ? met(r) : null
        if (e) sweep.join(r, e)
        try {
          own.call(this, a)
        } finally {
          if (e) leave(r, e)
        }
      }),
      // (what a charged move lets go runs over the bodies before the game's own step does; that one begins with `gather`)
      around(moves, 'step', (own, on) => function (this: MoveRunner, dt) {
        const r = inside(this)
        const e = on() && dt > 0 ? met(r) : null
        tick = dt
        if (e) sweep.join(r, e)
        try {
          own.call(this, dt)
        } finally {
          if (e) leave(r, e)
        }
        sweep.tick(dt)
        extras?.step(dt)
      }),
      around(moves as unknown as Inside, 'gather', (own, on) => function (this: Inside) {
        if (on() && extras) try {
          leave(this, extras)
          const { body } = this.sides[0].f
          if (sweep.under(this.world, body.id) && extras.look(body.x, body.z) > 0) sweep.pass(this.world, body, tick, extras)
        } catch (e) {
          fail(e)
        }
        own.call(this)
      }),
    ]
    return () => {
      for (const off of offs.reverse()) off()
      forget()
      stage = null
    }
  },
}

export default plugin
