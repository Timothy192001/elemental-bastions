// Inner town: behind the wall of a base siege (Attack and Defend at the War Gate) stand houses instead of an empty yard, the
// same the walkable city is built of. Nothing on the page and nothing to press; the siege's rules are not touched. README.md.
import * as THREE from 'three'
import { createDistrict, type BuildingDistrict } from '../../bases/city-details/modular-buildings/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { architectureTheme } from '../../bases/integration/city-details/faction-architecture.ts'
import { Stage3, type Figure, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { CITY_NIGHT } from '../../game/city-look.ts'
import type { FeaturePlugin } from '../types.ts'
import { mendNormals } from './mend.ts'
import { TOWN, besideHouses, footprint, townCircles, townPlots, type Box, type Circle, type Plot } from './plots.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: { scene: THREE.Scene; heightAt: (x: number, z: number) => number; tier(): 'low' | 'medium' | 'high' }
  match: Pick<SiegeMatch, 'o' | 'ground'>
  figure(f: Figure, dt: number): void
}
type Host = Siege & Pick<Stage3, 'init' | 'draw' | 'circles' | 'dispose'>

/** The roofs of the base's own keep and smithy (`TONES` in stage3/siege-world.ts), so that all of it is one place. */
const ROOFS: Readonly<Record<FactionId, { roof: number; ridge: number }>> = {
  stone: { roof: 0x4a6c59, ridge: 0x66706a },
  tide: { roof: 0x2d5f8c, ridge: 0x9fc4d8 },
  flame: { roof: 0x5a2424, ridge: 0xb5623a },
  gale: { roof: 0x6a8296, ridge: 0xd9a23a },
}

/** One siege's town. */
interface Town { houses: BuildingDistrict; boxes: Box[]; look: number }

/** The lowest ground under a house: it sinks in a little rather than float. */
function footing(p: Plot, heightAt: Siege['h']['heightAt']): number {
  const b = footprint(p)
  let low = Infinity
  for (let i = 0; i <= 4; i++) for (let k = 0; k <= 4; k++) low = Math.min(low, heightAt(b.minX + ((b.maxX - b.minX) * i) / 4, b.minZ + ((b.maxZ - b.minZ) * k) / 4))
  return low - 0.03
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

/** Builds a town into every siege until `undo`. */
export function settle(): { undo: () => void; of: (s: Stage3) => BuildingDistrict | undefined } {
  const siege = Stage3.prototype as unknown as Host
  const towns = new Map<Host, Town>()
  const solid = new WeakMap<Host, Circle[]>()

  const leave = (s: Host): void => {
    towns.get(s)?.houses.dispose()
    towns.delete(s)
  }

  const undo = [
    // (with the rest of the siege's world, behind the loading screen: its shaders are made ready there)
    take(siege, 'init', (own) => function (this: Host) {
      own.call(this)
      const { h, match } = this
      const faction = match.o.defender
      const plots = townPlots(match.ground.layout)
      const houses = createDistrict({
        faction,
        theme: { ...architectureTheme(faction, 1).houses, ...ROOFS[faction] },
        lots: plots.map((p) => ({ ...p, y: footing(p, h.heightAt) })),
        ranges: TOWN.ranges[h.tier()],
      })
      houses.name = 'siege-inner-town'
      houses.traverse((o) => void (o instanceof THREE.Mesh && mendNormals(o.geometry)))
      h.scene.add(houses)
      towns.set(this, { houses, boxes: plots.map(footprint), look: 0 })
    }),
    take(siege, 'draw', (own) => function (this: Host, dt, camera, playing, shadow) {
      own.call(this, dt, camera, playing, shadow)
      const t = towns.get(this)
      if (!t) return
      if ((t.look -= dt) > 0) return
      t.look = TOWN.look
      t.houses.update(camera.position)
      // (the hour of the siege is set after its world is built)
      t.houses.setNight(CITY_NIGHT.value)
    }),
    // Now and then the rules lead somebody through a house (a squad sent to and fro, a foe at the hero's heels): they are seen
    // beside it, and stand where they stood for everything but the picture.
    take(siege, 'figure', (own) => function (this: Host, f, dt) {
      const t = towns.get(this)
      const { x, z } = f
      const moved = !!t && f.alive && besideHouses(t.boxes, f)
      own.call(this, f, dt)
      if (!moved) return
      f.x = x
      f.z = z
    }),
    take(siege, 'circles', (own) => function (this: Host) {
      let mine = solid.get(this)
      if (!mine) solid.set(this, (mine = townCircles(townPlots(this.match.ground.layout))))
      return own.call(this).concat(mine)
    }),
    take(siege, 'dispose', (own) => function (this: Host) {
      leave(this)
      own.call(this)
    }),
  ]
  return {
    of: (s) => towns.get(s as unknown as Host)?.houses,
    undo: () => {
      for (const f of undo.reverse()) f()
      for (const s of [...towns.keys()]) leave(s)
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-inner-town',
  label: 'Inner town',
  mount: () => settle().undo,
}

export default plugin
