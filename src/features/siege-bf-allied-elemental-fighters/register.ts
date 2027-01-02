import { joinSieges, Stage3, type Followers, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { FeaturePlugin } from '../types.ts'
import { Company, type Bay, type Ranks } from './company.ts'
import { Looks } from './looks.ts'

interface Sibling {
  Army?: new (...args: never[]) => Ranks
  trenchSegments?: (m: SiegeMatch) => readonly Bay[]
}
const siblings: Record<string, Sibling> = import.meta.env
  ? import.meta.glob(['../astra-siege-grand-army-tactics/army.ts', '../siege-bf-trench-lines/register.ts'], { eager: true }) : {}
const Army = siblings['../astra-siege-grand-army-tactics/army.ts']?.Army
const segments = siblings['../siege-bf-trench-lines/register.ts']?.trenchSegments

interface Stage { h: Stage3Host; followers: Followers[] }
interface Field { company: Company; looks?: Looks; called: boolean }

const plugin: FeaturePlugin = {
  id: 'siege-bf-allied-elemental-fighters',
  label: 'Allied elemental fighters',
  modes: ['siege'],
  mount(ctx) {
    const fields = new Map<SiegeMatch, Field>()
    const leave = joinSieges(m => {
      if (ctx.mode !== 'siege' || m.o.player !== 'attacker') return null
      const company = new Company(m)
      fields.set(m, { company, called: false })
      return company
    })
    function clear(m: SiegeMatch) {
      const field = fields.get(m)
      if (!field) return
      field.company.dispose()
      field.looks?.dispose()
      fields.delete(m)
    }

    const stage = Stage3.prototype
    const world = SiegeWorld.prototype
    const { init, strike, draw } = stage
    const { dispose } = world
    const start = stage.init = function (this: Stage3) {
      init.call(this)
      const field = fields.get(this.match)
      if (!field) return
      const { h, followers } = this as unknown as Stage
      if (Army) for (const f of followers) if (f instanceof Army) field.company.ranks = f
      if (segments) field.company.trenches(segments(this.match))
      field.looks = new Looks(field.company, h)
    }
    const assist = stage.strike = function (this: Stage3, target, damage, knock, x, z, stun) {
      const hit = strike.call(this, target, damage, knock, x, z, stun)
      const field = fields.get(this.match)
      if (hit && field) {
        field.company.beside(typeof target === 'number' ? target : target.id)
        if (field.company.rallies > 0 && !field.called) {
          field.called = true
          const h = (this as unknown as Stage).h
          if (h.speaks()) h.announce('Elemental fighters join your attack!')
        }
      }
      return hit
    }
    // After the world and troop passes, still inside Crowd.begin / end.
    const show = stage.draw = function (this: Stage3, dt, camera, playing, shadow) {
      draw.call(this, dt, camera, playing, shadow)
      fields.get(this.match)?.looks?.draw(dt, camera, shadow)
    }
    const end = world.dispose = function (this: SiegeWorld) {
      clear((this as unknown as { match: SiegeMatch }).match)
      dispose.call(this)
    }
    return () => {
      leave()
      for (const m of fields.keys()) clear(m)
      if (stage.init === start) stage.init = init
      if (stage.strike === assist) stage.strike = strike
      if (stage.draw === show) stage.draw = draw
      if (world.dispose === end) world.dispose = dispose
    }
  },
}
export default plugin
