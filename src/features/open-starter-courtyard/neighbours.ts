// Where the map's market really stands, and what three other features set down round the old one. (No drawing, so the
// test reads it as it is.)
import { cityMapFromLayout, type CityMap } from '../../bases/city-expansion/city-navigation/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { sideOf } from '../../bases/integration/city-details/plan.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { inOpen } from './yard-plan.ts'

/** The base that is walked now, if its open yard is what one sees. */
export type IsOpen = () => CityWorld | null

/** The map with its market where the stalls stand; the same map when it is there already. */
export function marketInCorner(city: CityMap): CityMap {
  if (!city.places.some((p) => p.kind === 'marketplace' && p.x === 0 && p.z === 0)) return city
  const real = cityMapFromLayout(starterBaseLayout(city.faction, city.seed)).places.find((p) => p.kind === 'marketplace')
  return real ? { ...city, places: city.places.map((p) => (p.kind === 'marketplace' ? { ...p, x: real.x, z: real.z, stand: real.stand, yaw: real.yaw } : p)) } : city
}

// --- other features, asked for by path: one that is gone, or has changed, is left as it is

const found: Readonly<Record<string, () => Promise<unknown>>> = import.meta.env
  ? import.meta.glob(['../marketplace-stalls/festoon.ts', '../city-blacksmith-market-props/yards.ts', '../city-npc-crowds/town.ts'])
  : {}

interface Yard { goods: readonly { x: number; z: number }[]; solids: readonly unknown[] }

export async function neighbours(isOpen: IsOpen, modules = found): Promise<() => void> {
  const undo: (() => void)[] = []
  const patch = async (path: string, name: string, method: string, make: (old: (...a: never[]) => unknown) => (this: never, ...a: never[]) => unknown): Promise<void> => {
    try {
      const m = (await modules[path]?.()) as Record<string, { prototype?: Record<string, unknown> }> | undefined
      const proto = m?.[name]?.prototype
      const old = proto?.[method]
      if (!proto || typeof old !== 'function') return
      const mine = make(old as (...a: never[]) => unknown)
      proto[method] = mine
      undo.push(() => { if (proto[method] === mine) proto[method] = old })
    } catch {
      // (no network: it stays as it was)
    }
  }
  const cleared = new WeakMap<object, Yard>()
  await Promise.all([
    // garlands between the old stalls' sign boards
    patch('../marketplace-stalls/festoon.ts', 'Festoon', 'show', (old) => function (this: never, view: string) {
      return (old as (v: string) => unknown).call(this, isOpen() && view === 'outpost' ? 'city' : view)
    } as never),
    // cloth, amphorae and barrels at their ends
    patch('../city-blacksmith-market-props/yards.ts', 'CityYards', 'now', (old) => function (this: never) {
      const yard = (old as () => Yard).call(this)
      if (!isOpen()) return yard
      let out = cleared.get(yard)
      if (!out) {
        const stays = yard.goods.map((g) => !inOpen(g.x, g.z))
        out = { goods: yard.goods.filter((_, i) => stays[i]), solids: yard.solids.filter((_, i) => stays[i]) }
        cleared.set(yard, out)
        cleared.set(out, out)
      }
      return out
    }),
    // the crowd gathers by the shops, not in the middle of the yard
    patch('../city-npc-crowds/town.ts', 'Town', 'look', (old) => function (this: { world: CityWorld }, shapes: unknown) {
      if (!isOpen()) return (old as (s: unknown) => unknown).call(this as never, shapes)
      const { world } = this
      this.world = atTheShops(world)
      try {
        return (old as (s: unknown) => unknown).call(this as never, shapes)
      } finally {
        this.world = world
      }
    } as never),
  ])
  return () => { for (const off of undo) off() }
}

const shops = new WeakMap<object, CityWorld>()
/** The same city, but its plaza's middle is said to be the market's forecourt. */
function atTheShops(world: CityWorld): CityWorld {
  let seen = shops.get(world)
  if (!seen) {
    const { plan } = world
    const zones = plan.layout.zones.map((z) => (z.id === 'spawn-plaza' ? { ...z, centre: { x: sideOf(plan.layout, 'marketplace') * 24, z: 9 } } : z))
    seen = Object.create(world, { plan: { value: { ...plan, layout: { ...plan.layout, zones } } } }) as CityWorld
    shops.set(world, seen)
  }
  return seen
}
