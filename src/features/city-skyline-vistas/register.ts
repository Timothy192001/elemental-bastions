// A horizon for each faction round the walkable city (also when visited or defended) and the arenas: fire mountains,
// fjords, mesas, alps. No controls, nothing on the page. See README.md.
import { FACTION_IDS, toFaction, type FactionId } from '../../bases/core/types.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CLEAR } from './looks.ts'
import { Stand } from './stand.ts'

/** Whose land an arena lies in: a siege's defender's, else the player's (as `faction-sky.ts` chooses the sky). */
export function arenaFaction(map: string, side: FactionId): FactionId {
  return FACTION_IDS.find((f) => map === `base-siege-${f}`) ?? side
}

let step: (() => void) | null = null

function mount(ctx: FeatureContext): () => void {
  // the city: put up while it is built, behind its own loading page, so its shaders are compiled with all the others
  const cities = new Set<Stand>()
  const proto = CityWorld.prototype
  const { build } = proto
  let live = true
  const raised: CityWorld['build'] = async function (this: CityWorld, rest) {
    const whole = await build.call(this, rest)
    if (!whole || !live) return whole
    const stand = Stand.in(this.scene, this.plan.faction)
    if (stand) {
      cities.add(stand)
      // a city empties its scene when it is closed: the vista goes with it, whoever closes it
      stand.vista.group.addEventListener('removed', () => {
        if (cities.delete(stand)) stand.dispose()
      })
    }
    return whole
  }
  proto.build = raised

  // the arenas share one scene, whose land is built anew behind the loading screen before a match begins
  const field = Stand.in(ctx.scene, toFaction(ctx.element), CLEAR.arena)
  let phase = ''
  let mode = ''
  let element = ''
  step = () => {
    if (!field || (ctx.phase === phase && ctx.mode === mode && ctx.element === element)) return
    phase = ctx.phase
    mode = ctx.mode
    element = ctx.element
    const { map } = ctx.hook<{ map: string }>('mapInfo')
    field.vista.show(arenaFaction(map, toFaction(ctx.element)))
    field.clearHills()
  }

  return () => {
    live = false
    step = null
    if (proto.build === raised) proto.build = build
    for (const stand of [...cities]) {
      cities.delete(stand)
      stand.dispose()
    }
    field?.dispose()
  }
}

const plugin: FeaturePlugin = {
  id: 'city-skyline-vistas',
  label: 'City skyline vistas',
  mount,
  update() {
    step?.()
  },
}

export default plugin
