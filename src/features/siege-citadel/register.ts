// The Citadel: what a base siege (War Gate, Attack and Defend) is fought for is a real keep, seen over the wall from the far end of
// the roads, instead of a hut with two lids. Its banners roll up as it is taken, and the winner's come down in their place.
// Looks only: nothing on the page, nothing to press, and the siege's rules are not touched. README.md.
import type * as THREE from 'three'
import { Stage3, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import { zoneState } from '../../bases/siege/inner/index.ts'
import { CITY_NIGHT } from '../../game/city-look.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Citadel } from './looks.ts'
import { cornerCircles } from './plan.ts'

type Solids = SiegeMatch['ground']['layout']['solids']
/** What is read of the siege's world (private there; the test says so if it changes). */
interface World {
  root: THREE.Group
  d: { heightAt(x: number, z: number): number; tier: 'low' | 'medium' | 'high' }
  match: Pick<SiegeMatch, 'o' | 'inner' | 'result'> & { ground: { layout: { solids: Solids } } }
  buildTown(tone: object): void
  setTier(tier: World['d']['tier']): void
  update(dt: number, camera: THREE.Camera, sallied: boolean): void
  dispose(): void
}
interface Live { citadel: Citadel; tier: World['d']['tier']; wind: number }

/** Where the hut's door was: the height the core hangs by. */
const DOOR = { x: 0, z: 26 } as const

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (own: T[K]) => T[K]): () => void {
  const own = of[name]
  const mine = (of[name] = make(own))
  return () => {
    if (of[name] === mine) of[name] = own
  }
}

/** Builds a keep into every siege until `undo`. `ready`: is given each new one, still behind the loading screen. */
export function settle(ready: (c: Citadel) => void = () => {}): { undo: () => void; of: (w: object) => Citadel | undefined } {
  const live = new Map<object, Live>()
  const leave = (w: object): void => {
    live.get(w)?.citadel.dispose()
    live.delete(w)
  }
  const world = SiegeWorld.prototype as unknown as World
  const corners = cornerCircles()
  const undo = [
    take(world, 'buildTown', (own) => function (this: World, tone) {
      const { layout } = this.match.ground
      const { solids } = layout
      try {
        const citadel = new Citadel(this.match.o.defender, this.match.o.attacker, this.d.heightAt(DOOR.x, DOOR.z))
        this.root.add(citadel.root)
        // (asked once a siege: the settings are copied each time)
        live.set(this, { citadel, tier: this.d.tier, wind: getSettings().reduceMotion ? 0 : 1 })
        ready(citadel)
        // the hut is left out of what is drawn; it stays in the plan, which is what stops everybody
        layout.solids = solids.filter((s) => s.id !== 'keep')
      } catch (e) {
        leave(this)
        console.warn('siege-citadel: this siege keeps its hut.', e)
      }
      try {
        own.call(this, tone)
      } finally {
        layout.solids = solids
      }
    }),
    take(world, 'setTier', (own) => function (this: World, tier) {
      own.call(this, tier)
      const on = live.get(this)
      if (on) on.tier = tier
    }),
    take(world, 'update', (own) => function (this: World, dt, camera, sallied) {
      own.call(this, dt, camera, sallied)
      const on = live.get(this)
      if (!on) return
      const { inner, result } = this.match
      on.citadel.look(camera.position, on.tier)
      // (the hour of a siege is set after its world is built)
      on.citadel.lights(CITY_NIGHT.value)
      on.citadel.step(inner && !result ? zoneState(inner, 'citadel').progress : 0, result?.winner === 'attacker', dt, on.wind)
    }),
    take(world, 'dispose', (own) => function (this: World) {
      leave(this)
      own.call(this)
    }),
    take(Stage3.prototype, 'circles', (own) => function (this: Stage3) {
      const all = own.call(this)
      return live.has((this as unknown as { world: object }).world) ? all.concat(corners) : all
    }),
  ]
  return {
    of: (w) => live.get(w)?.citadel,
    undo: () => {
      for (const f of undo.reverse()) f()
      for (const w of [...live.keys()]) leave(w)
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-citadel',
  label: 'Citadel',
  mount(ctx) {
    // (its pictures go to the graphics card at once, not when a nearer model is first shown in the fight)
    return settle((c) => {
      for (const t of c.pictures()) ctx.renderer.initTexture(t)
    }).undo
  },
}

export default plugin
