// Everything the plugin adds to one walkable city. Made once, behind the city's loading page; after that it has nothing to do
// in a frame, for the city's own clock, wind and light move it (air.ts).
import * as THREE from 'three'
import type { CityAtmosphere } from '../../bases/city-details/lighting-atmosphere/index.ts'
import type { CityScene } from '../../bases/city-details/district-composer/index.ts'
import type { CityPerimeter } from '../../bases/city-details/walls-gates-towers/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { LIFE } from '../../bases/integration/city-details/living-city.ts'
import { airOf, type Pool } from './air.ts'
import { makeBirds } from './birds.ts'
import { makeDrift } from './drift.ts'
import { makeClouds, makeStreamers } from './gale.ts'
import { BUDGET, CALM, driftCount, SMOKE_HAZE, type AmbientQuality } from './looks.ts'
import { emberSpecks, findFlues, moteSpecks, smokePlan, spraySpecks, streamerSpots, sunlitYards, type Spot } from './places.ts'

export type World = Pick<CityWorld, 'scene' | 'plan' | 'quality'>

/** Its parts that no method hands out. */
interface Inside {
  air: Pick<CityAtmosphere, 'smoke'>
  outer: Pick<CityScene, 'group' | 'plan'>
  districts: Partial<Record<string, { root: THREE.Object3D; walls: Pick<CityPerimeter, 'walkways'> | null }>>
}

const VIEWS = ['outpost', 'city'] as const

/** The outer quarter's chimneys, from its stone. */
export function fluesOf({ group, plan }: Inside['outer']): Spot[] {
  const trim = group.children.find((o): o is THREE.Mesh => o.name === 'city-trim' && o instanceof THREE.Mesh)
  return trim ? findFlues(trim.geometry.getAttribute('position').array, plan.districts.flatMap((d) => d.plots)) : []
}

export class AmbientLife {
  /** Over the whole land, also while the walls are defended: birds and high cloud. Its leaving the scene ends the rest. */
  readonly sky = new THREE.Group()
  readonly meshes: THREE.Mesh[] = []
  readonly flues: number
  gone = false

  constructor(world: World, quality: AmbientQuality, calm: boolean) {
    const { air, outer, districts } = world as unknown as Inside
    const { faction, seed, places, layout } = world.plan
    const budget = BUDGET[quality]
    const pace = calm ? CALM.pace : 1
    const count = driftCount(quality, calm)
    this.sky.name = 'faction-ambient-life'
    const put = (parent: THREE.Object3D, mesh: Pool | THREE.Mesh): void => {
      this.meshes.push(mesh)
      parent.add(mesh)
    }
    try {
      // The outer quarter goes while the walls are defended, and what hangs in it with it: a raid needs the draw calls.
      const flues = fluesOf(outer)
      this.flues = flues.length
      const smoke = air.smoke(smokePlan(flues, budget.flues, budget.far, seed), budget.puffs, seed + 877)
      smoke.raycast = () => undefined
      put(outer.group, smoke)
      const u = airOf(smoke)
      // (reads the city's own number each time it is drawn, so there is still nothing to do in a frame)
      ;(smoke.material as THREE.ShaderMaterial).uniforms = { ...u, uFogK: { get value() { return u.uFogK.value * SMOKE_HAZE } } }
      put(this.sky, makeBirds(faction, seed, budget.birds, u, pace))
      if (faction === 'flame') put(outer.group, makeDrift('ember', emberSpecks(places.fires, places.vents, count, seed), u, pace))
      if (faction === 'stone') put(outer.group, makeDrift('mote', moteSpecks(sunlitYards(layout.zones, seed), count, seed), u, pace))
      if (faction === 'gale') put(this.sky, makeClouds(budget.clouds, u, pace, seed))
      // The two districts' walls differ in height; only the one that is walked is drawn.
      for (const view of VIEWS) {
        const d = districts[view]
        if (!d?.walls) continue
        const { walkways } = d.walls
        if (faction === 'tide') put(d.root, makeDrift('spray', spraySpecks(walkways, count, seed), u, pace))
        if (faction === 'gale') put(d.root, makeStreamers(streamerSpots(walkways, LIFE[world.quality].every, budget.streamers), u, pace, seed))
      }
    } catch (e) {
      this.free()
      throw e
    }
    // (a city that is closed empties its scene)
    this.sky.addEventListener('removed', this.free)
    world.scene.add(this.sky)
  }

  /** Draw calls and triangles in what is shown now, and how many of each: for checks. */
  info() {
    const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent))
    const drawn = this.meshes.filter(shown)
    const copies = (m: THREE.Mesh): number => (m.geometry as THREE.InstancedBufferGeometry).instanceCount
    return {
      calls: drawn.length,
      triangles: drawn.reduce((n, { geometry: g }, i) => n + ((g.index?.count ?? g.getAttribute('position').count) / 3) * copies(drawn[i]), 0),
      flues: this.flues,
      parts: Object.fromEntries(drawn.map((m) => [(m.material as THREE.Material).name, copies(m)])),
    }
  }

  private readonly free = (): void => {
    if (this.gone) return
    this.gone = true
    this.sky.removeEventListener('removed', this.free)
    for (const m of this.meshes) {
      m.removeFromParent()
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
    }
  }

  dispose(): void {
    this.sky.removeFromParent()
    this.free()
  }
}
