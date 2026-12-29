// The dust and smoke of battered walls, in the War Gate's sieges and in the raid on the walkable city: soft and lit instead of
// see-through balls with facets, and blocks of the wall's own stone at its foot. Looks only, nothing on the page. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { heightAt } from '../../game/terrain.ts'
import type { SiegeWallDamageVisuals } from '../siege-wall-damage/visuals.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Tier } from './rules.ts'
import type { WallSmoke, WallSmokeOptions } from './smoke.ts'

type Proto = Pick<SiegeWallDamageVisuals, 'update' | 'dispose'>

/**
 * Lays itself over the walls' visuals, whichever are made from now on or are there already: `make` is asked once for each.
 * What throws in here is left out for that fight, which then looks as it did. Returns what takes it all off again.
 */
export function overWalls(proto: Proto, make: (on: SiegeWallDamageVisuals) => WallSmoke): { undo(): void; all: ReadonlyMap<object, WallSmoke | null> } {
  const { update, dispose } = proto
  const all = new Map<SiegeWallDamageVisuals, WallSmoke | null>()
  const drawn: Proto['update'] = function (this: SiegeWallDamageVisuals, dt, reduceMotion) {
    let mine = all.get(this)
    if (mine === undefined) {
      try {
        mine = make(this)
      } catch (e) {
        mine = null
        console.warn('siege-wall-smoke is off for this fight.', e)
      }
      all.set(this, mine)
    }
    mine?.step(dt)
    update.call(this, dt, reduceMotion)
  }
  const ended: Proto['dispose'] = function (this: SiegeWallDamageVisuals) {
    all.get(this)?.dispose()
    all.delete(this)
    dispose.call(this)
  }
  proto.update = drawn
  proto.dispose = ended
  return {
    all,
    undo() {
      // (only if nobody has laid themselves over it since)
      if (proto.update === drawn) proto.update = update
      if (proto.dispose === ended) proto.dispose = dispose
      for (const [on, mine] of all) {
        mine?.dispose()
        all.set(on, null)
      }
    },
  }
}

let mounted: object | null = null
let laid: ReturnType<typeof overWalls> | null = null
let loading = false
let wait = 0

function options(ctx: FeatureContext): WallSmokeOptions {
  if (ctx.mode === 'siege') {
    const m = ctx.hook<SiegeMatch>('siegeMatch')
    return { faction: m.o.defender, tier: ctx.hook<{ tier: Tier }>('perfInfo').tier, parts: m.walls.parts, ground: heightAt, eye: ctx.camera }
  }
  const { faction, quality } = ctx.hook<{ faction: WallSmokeOptions['faction']; quality: Tier }>('cityInfo')
  return { faction, tier: quality, parts: ctx.hook<CityDefense>('cityRaid').city.walls.parts, ground: () => 0 }
}

/** Fetched with the first fight at a wall, as the damage itself is. */
function lay(ctx: FeatureContext): void {
  const token = mounted
  loading = true
  Promise.all([import('../siege-wall-damage/visuals.ts'), import('./smoke.ts')]).then(([walls, { WallSmoke }]) => {
    if (token && mounted === token) laid ??= overWalls(walls.SiegeWallDamageVisuals.prototype, (on) => new WallSmoke(on, options(ctx)))
  }).catch((e) => {
    wait = 5
    console.warn('siege-wall-smoke could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

const plugin: FeaturePlugin & { readonly smokes: readonly (WallSmoke | null)[] } = {
  id: 'siege-wall-smoke',
  label: 'Siege wall smoke',

  mount() {
    mounted = {}
    return () => {
      mounted = null
      laid?.undo()
      laid = null
      wait = 0
    }
  },

  update(ctx, dt) {
    if (laid || loading || (wait -= dt) > 0) return
    if (ctx.mode === 'siege' ? ctx.phase !== 'menu' : ctx.mode === 'city' && ctx.hook<CityDefense | null>('cityRaid')) lay(ctx)
  },

  /** For checks. */
  get smokes() {
    return laid ? [...laid.all.values()] : []
  },
}

export default plugin
