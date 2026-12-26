// Small signs of life in the starter base's courtyard: a brazier's sparks at the end of the small market, wind in the wall
// banners, dust under the townsfolk's feet, and people humming in their faction's own voice. Nothing on the page.
// See README.md.
import type { LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import { CityAudioEngine } from '../../bases/city-expansion/city-audio/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY, sideOf } from '../../bases/integration/city-details/plan.ts'
import { buildShapes } from '../../bases/walker/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Brazier } from './brazier.ts'
import { swayWalls } from './cloth.ts'
import { TownDust } from './dust.ts'
import { Hum } from './hum.ts'
import { SWAY, brazierSpot } from './rules.ts'

/** The Citadel's level, 1 to 10: a base that cannot be read is a starter's. */
function levelOf(ctx: FeatureContext): number {
  try {
    const { profile } = ctx.hook<{ profile?: { levels?: Record<string, number> } }>('baseInfo')
    return Math.max(1, Math.min(10, Math.floor(profile?.levels?.['citadel-vault'] ?? 1)))
  } catch {
    return 1
  }
}

/** One walkable base's courtyard. Made while the city is still behind its loading page, so its shaders are compiled there. */
export class Courtyard {
  readonly world: CityWorld
  readonly brazier: Brazier | null
  readonly dust: TownDust | null
  readonly banners: number
  private readonly wind = { value: 0 }
  private readonly pace: number
  private readonly player = { x: 0, z: 0 }
  private readonly undo: (() => void)[] = []

  constructor(world: CityWorld, level: number, calm: boolean) {
    this.world = world
    this.pace = calm ? SWAY.calm : 1
    const { plan, quality, scene } = world
    const { layout, seed, faction } = plan
    const { inner } = layout.walls
    const { outpost } = world['districts']
    const cloth = outpost.walls && swayWalls(outpost.walls.group, inner, this.wind)
    this.banners = cloth?.banners ?? 0
    if (cloth) this.undo.push(cloth.off)
    const spot = brazierSpot(sideOf(layout, 'marketplace'), buildShapes(world.colliders()), [...plan.waypoints, ...plan.points])
    this.brazier = spot && new Brazier(spot, quality, seed, CITY_QUALITY[quality].shadows)
    if (this.brazier) {
      const { brazier } = this
      outpost.root.add(brazier.group)
      outpost.solids.push(brazier.solid)
      this.undo.push(() => {
        const i = outpost.solids.indexOf(brazier.solid)
        if (i >= 0) outpost.solids.splice(i, 1)
        brazier.dispose()
      })
    }
    this.dust = TownDust.make(scene, faction, quality, inner, level)
    if (this.dust) this.undo.push(() => this.dust?.dispose())
  }

  /** The yard is what one sees and walks: not the Giant City, not the raid on the walls. */
  get here(): boolean {
    return this.world.view === 'outpost'
  }

  walked(people: LivingCitizensSystem, dt: number): void {
    if (this.here) this.dust?.walk(people.citizens, dt, this.player)
  }

  /** Each frame of the city; allocates nothing. */
  update(dt: number, player: { x: number; z: number }): void {
    this.player.x = player.x
    this.player.z = player.z
    this.dust?.update(dt)
    if (!this.here) return
    this.wind.value = (this.wind.value + dt * this.pace) % SWAY.loop
    this.brazier?.update(dt, this.pace)
  }

  info() {
    const at = this.brazier?.solid
    return {
      here: this.here, banners: this.banners, steps: this.dust?.steps ?? -1, crackles: this.brazier?.sparks.strikes ?? 0, wind: this.wind.value,
      brazier: at?.kind === 'box' ? { x: (at.minX + at.maxX) / 2, z: (at.minZ + at.maxZ) / 2 } : null,
    }
  }

  dispose(): void {
    for (const off of this.undo.splice(0).reverse()) off()
  }
}

let yard: Courtyard | null = null
let hum: Hum | null = null

const plugin: FeaturePlugin & { readonly yard: Courtyard | null; readonly hum: Hum | null } = {
  id: 'base-ambient-life',
  label: 'Base ambient life',

  mount(ctx) {
    let live = true
    const undo: (() => void)[] = []
    /** Somebody may have wrapped a method again after us: then theirs stays, and ours only passes on. */
    const wrap = <T extends object, K extends keyof T>(on: T, name: K, make: (old: T[K]) => T[K]): void => {
      const old = on[name]
      const mine = (on[name] = make(old))
      undo.push(() => { if (on[name] === mine) on[name] = old })
    }
    /** These run inside the city's own frame, which must never stop: what fails is given up for this visit. */
    const leave = (e?: unknown): void => {
      if (e) console.error('base ambient life', e)
      const was = yard
      yard = null
      try {
        was?.dispose()
      } catch (more) {
        console.error('base ambient life', more)
      }
    }
    let peopled = false

    wrap(CityWorld.prototype, 'build', (build) => async function (this: CityWorld, rest) {
      const whole = await build.call(this, rest)
      // (on a visit nobody walks this yard)
      if (!whole || !live || ctx.mode === 'visit') return whole
      leave()
      try {
        yard = new Courtyard(this, levelOf(ctx), getSettings().reduceMotion)
        const { citizens } = this['districts'].outpost
        // (the class of the townsfolk's system is not handed out. Crowds that other features add are of it too)
        if (citizens && !peopled) {
          peopled = true
          wrap(Object.getPrototypeOf(citizens) as LivingCitizensSystem, 'update', (update) => function (this: LivingCitizensSystem, dt, at) {
            update.call(this, dt, at)
            if (!live || !yard || ctx.mode !== 'city') return
            try {
              yard.walked(this, dt)
            } catch (e) {
              leave(e)
            }
          })
        }
      } catch (e) {
        leave(e)
      }
      return whole
    })
    wrap(CityWorld.prototype, 'update', (update) => function (this: CityWorld, dt, player, camera, renderer) {
      update.call(this, dt, player, camera, renderer)
      if (!live || yard?.world !== this) return
      try {
        yard.update(dt, player)
      } catch (e) {
        leave(e)
      }
    })
    wrap(CityWorld.prototype, 'dispose', (dispose) => function (this: CityWorld) {
      if (yard?.world === this) leave()
      dispose.call(this)
    })
    let mute = false
    wrap(CityAudioEngine.prototype, 'update', (update) => function (this: CityAudioEngine, dt, ear) {
      update.call(this, dt, ear)
      const graph = this['graph']
      if (!live || mute || !graph) return
      try {
        if (!hum?.in(graph)) hum = new Hum(this, graph)
        hum.update(!!yard?.here && ctx.mode === 'city')
      } catch (e) {
        mute = true
        console.error('base ambient life: nobody hums', e)
      }
    })
    return () => {
      live = false
      leave()
      hum?.dispose()
      hum = null
      for (const off of undo.reverse()) off()
    }
  },

  onModeChange(ctx, mode) {
    // back from the base's own screens, where the Citadel may have paved more of the yard
    if (mode === 'city' && yard?.dust) yard.dust.level = levelOf(ctx)
  },

  /** What is out now, for checks. */
  get yard() {
    return yard
  },
  get hum() {
    return hum
  },
}

export default plugin
