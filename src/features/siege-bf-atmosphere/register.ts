// Battlefield atmosphere: the player's own attack on a base at the War Gate gets a war's air from the walk-up to the end:
// smoke columns over fires beyond the hills, in the base and off the field's flanks, embers, low banks of haze that set the
// base back from the field, dust over the fighting files and off marching boots, far impacts, ash on the wind, crows
// wheeling overhead, and towering cloud banks round the sky lit by its sun. Looks only: no button, nothing on the page,
// nothing in the siege's rules. Defend, the city's raids and every other mode are left as they are. See README.md.
import { joinSieges, Stage3, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { turned } from '../../bases/integration/stage3/ground.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { FeaturePlugin } from '../types.ts'
import { Atmosphere, Looks } from './layers.ts'
import type { Plot, Spot } from './rules.ts'
import { askSiblings, fightFronts } from './siblings.ts'

/** What is read of a siege (private there). */
interface Field {
  h: Stage3Host
  world: SiegeWorld
  match: SiegeMatch
  side: string
}

/** The base's buildings that burn: not its citadel, gate or plaza, where the fight is thickest. */
const BURNING = ['workshop', 'training-ground', 'marketplace', 'arena']

/** The siege as the rules see it, once its field is laid (after the long road's changes). */
export function plotOf(m: SiegeMatch, h: Pick<Stage3Host, 'heightAt' | 'surfaceAt'>): Plot {
  const f = m.ground.field
  const burning: Spot[] = []
  for (const id of BURNING) {
    const z = m.ground.layout.zones.find((q) => q.id === id)
    // (a little off the zone's middle, among its buildings)
    if (z) burning.push({ x: turned(z.centre.x) + 2.5, z: turned(z.centre.z) + 3 })
  }
  return {
    seed: m.o.seed | 0, faceZ: f.wall.faceZ, campMinZ: f.camp.minZ, campMaxZ: f.camp.maxZ, minX: f.bounds.minX, maxX: f.bounds.maxX,
    burning, fronts: fightFronts(f, h.surfaceAt).spots, ground: h.heightAt,
  }
}

/** What runs now, for checks. */
export const live: { air: Atmosphere | null } = { air: null }

const plugin: FeaturePlugin = {
  id: 'siege-bf-atmosphere',
  label: 'Battlefield atmosphere',
  modes: ['siege'],
  mount(ctx) {
    void askSiblings()
    let looks: Looks | null = null
    let match: SiegeMatch | null = null
    let field: Field | null = null
    const clear = (): void => {
      live.air?.dispose()
      live.air = null
      field = null
    }
    // (only the player's own attack: a Defend gets nobody here, and no atmosphere)
    const leave = joinSieges((m) => {
      if (m.o.player !== 'attacker') return null
      match = m
      return { figures: [], step() {}, info: () => (m === match && live.air ? live.air.info() : {}) }
    })
    const stage = Stage3.prototype, world = SiegeWorld.prototype
    const { init, ready } = stage
    const { update, dispose } = world
    const start: Stage3['init'] = function (this: Stage3) {
      init.call(this)
      if (this.match !== match || this.side !== 'attacker') return
      clear()
      const at = this as unknown as Field
      try {
        looks ??= new Looks()
        const air = new Atmosphere(looks, at.h, plotOf(at.match, at.h), at.match.o.defender, at.match.figures())
        at.world.root.add(air.group)
        live.air = air
        field = at
      } catch (e) {
        console.warn('siege-bf-atmosphere: this siege keeps its plain air.', e)
        clear()
      }
    }
    const prepare: Stage3['ready'] = async function (this: Stage3) {
      await ready.call(this)
      const air = live.air
      if (!air || field !== (this as unknown as Field)) return
      try {
        await air.compile(ctx.renderer, ctx.camera, ctx.scene)
      } catch (e) {
        console.warn('siege-bf-atmosphere: its programs are made on the first frame instead.', e)
      }
    }
    const draw: SiegeWorld['update'] = function (this: SiegeWorld, dt, camera, gate) {
      update.call(this, dt, camera, gate)
      const air = live.air, at = field
      if (!air || !at || this !== at.world) return
      const shown = ctx.mode === 'siege'
      air.group.visible = shown
      if (shown) air.update(dt, camera, at.h.tier(), at.h.reduceMotion(), at.match.stage !== 'outer', ctx.paused)
    }
    const end: SiegeWorld['dispose'] = function (this: SiegeWorld) {
      if (this === field?.world) clear()
      dispose.call(this)
    }
    stage.init = start
    stage.ready = prepare
    world.update = draw
    world.dispose = end
    return () => {
      leave()
      clear()
      match = null
      looks?.dispose()
      looks = null
      // (only if nobody has laid themselves over them since)
      if (stage.init === start) stage.init = init
      if (stage.ready === prepare) stage.ready = ready
      if (world.update === draw) world.update = update
      if (world.dispose === end) world.dispose = dispose
    }
  },
}

export default plugin
