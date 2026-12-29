// The War Gate of a base siege (Attack and Defend) is hewn oak and forged iron: doors, portcullis, chains, gantry and winch
// were plain coloured blocks, the winch with bright cubes for handles. Looks only: nothing on the page, nothing to press, and
// neither the siege's rules nor how the gate moves are touched. README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { FeaturePlugin } from '../types.ts'
import { dressDoors, over, type Dressed, type Looks, type World } from './dress.ts'

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<K extends 'buildWalls' | 'dispose'>(of: World, name: K, make: (own: World[K]) => World[K]): () => void {
  const own = of[name]
  const mine = (of[name] = make(own))
  return () => {
    if (of[name] === mine) of[name] = own
  }
}

/** Dresses the gate of every siege until `undo`. `load`: brings the portcullis's looks (10 KB). */
export function settle(load: () => Promise<{ PortcullisLooks: { prototype: unknown } }>): { undo: () => void; doors: (w: object) => Dressed | undefined } {
  const live = new Map<object, Dressed>()
  let whose: readonly [FactionId, number] = ['stone', 0]
  let on = true
  let asked = false
  let bare: (() => void) | null = null
  const leave = (w: object): void => {
    live.get(w)?.dispose()
    live.delete(w)
  }
  const bring = (): void => {
    if (asked) return
    asked = true
    load().then(({ PortcullisLooks }) => {
      if (on) bare = over(PortcullisLooks.prototype as Looks, () => whose)
    }).catch((e) => {
      asked = false // (asked for again with the next siege)
      console.warn('siege-gate-timber: the portcullis stays as it was.', e)
    })
  }
  // (at once and not with the first siege: the portcullis fetches the same file then, and hung there undressed until the fight
  // began, so that a shader was made in it)
  bring()
  const world = SiegeWorld.prototype as unknown as World
  const undo = [
    take(world, 'buildWalls', (own) => function (this: World, tone) {
      own.call(this, tone)
      whose = [this.match.o.defender, this.d.tier === 'low' ? 1 : 0]
      bring()
      try {
        const d = dressDoors(this, whose[1])
        if (d) live.set(this, d)
      } catch (e) {
        console.warn('siege-gate-timber: these doors stay as they were.', e)
      }
    }),
    take(world, 'dispose', (own) => function (this: World) {
      leave(this)
      own.call(this)
    }),
  ]
  return {
    doors: (w) => live.get(w),
    undo: () => {
      on = false
      for (const f of undo.reverse()) f()
      for (const w of [...live.keys()]) leave(w)
      bare?.()
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-gate-timber',
  label: 'Siege gate timber',
  mount: () => settle(() => import('../ov83-gatehouse-portcullis/looks.ts')).undo,
}

export default plugin
