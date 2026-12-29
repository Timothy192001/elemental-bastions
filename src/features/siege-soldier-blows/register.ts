// Soldier blows: in a base siege (Attack and Defend at the War Gate) the soldiers of both armies fight with their element's
// whole chain, punches, kicks and finisher, by their role. Nothing on the page and nothing to press. README.md.
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { Stage3, type Figure } from '../../bases/integration/stage3/index.ts'
import type { Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { bakedOf, gaitsOf, type Baked } from '../ai-soldier-realism-armies/refit.ts'
import type { FeaturePlugin } from '../types.ts'
import { takeBlows, type Blow, type Striker } from './bake.ts'
import { strikerFor } from './striker.ts'
import { Turns } from './turns.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: { crowd: Crowd }
  match: { o: Record<'attacker' | 'defender', FactionId> }
  figure(f: Figure, dt: number): void
}
type Host = Siege & Pick<Stage3, 'init' | 'draw' | 'dispose'>

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
/** How often (ms) it is looked whether the soldiers have their stride, and how many times: a minute. */
const STRIDE = { every: 250, looks: 240 } as const

/** Lets the page draw whenever it has been kept waiting for more than a moment (ms). */
function breather(moment = 6): () => Promise<void> {
  let from = performance.now()
  return async () => {
    if (performance.now() - from < moment) return
    await wait(0)
    from = performance.now()
  }
}

/** Has the soldiers fight so until `undo`. `who` makes the fighter whose blows are taken down. */
export function teach(who: (el: ElementId) => Promise<Striker | null> = strikerFor): { undo: () => void; learned: (crowd: Crowd, el: ElementId) => Promise<readonly Blow[] | null> } {
  const siege = Stage3.prototype as unknown as Host
  const turns = new Turns()
  const known = new WeakMap<Baked, readonly Blow[]>()
  const under = new WeakMap<Baked, Promise<readonly Blow[] | null>>()
  let live = true

  // Only the two armies that meet learn it, once, as their siege begins: behind the loading screen and in the walk-up. The
  // other elements' soldiers stay as small as they are.
  const learn = async (crowd: Crowd, el: ElementId): Promise<readonly Blow[] | null> => {
    if (!(await crowd.prepare(el))) return null
    const b = bakedOf(crowd, el)
    if (!b) return null
    // (their stride comes first: it puts the texture together anew, and on a slow phone it may be on its way still)
    for (let i = 0; live && !gaitsOf(b); i++) {
      if (i >= STRIDE.looks) return null
      await wait(STRIDE.every)
    }
    if (!live) return null
    let p = under.get(b)
    if (!p) {
      p = (async () => {
        const s = await who(el)
        const blows = s && live ? await takeBlows(b, el, s, breather()) : null
        if (blows) known.set(b, blows)
        return blows
      })().catch((e) => {
        console.warn(`Soldier blows: ${el} keeps its one punch`, e)
        return null
      })
      under.set(b, p)
    }
    return p
  }

  const undo = [
    take(siege, 'init', (own) => function (this: Host) {
      own.call(this)
      turns.clear()
      const { attacker, defender } = this.match.o
      const { crowd } = this.h
      void learn(crowd, toElement(attacker)).then(() => learn(crowd, toElement(defender)))
    }),
    take(siege, 'draw', (own) => function (this: Host, dt, camera, playing, shadow) {
      turns.begin()
      own.call(this, dt, camera, playing, shadow)
    }),
    // For as long as one soldier is drawn, the crowd's `punch` is the blow they are at. Whoever draws them (march.ts, stage3.ts)
    // and whatever is put in their hands goes by it, and the siege's own clock is given back as it was.
    take(siege, 'figure', (own) => function (this: Host, f, dt) {
      const el = f.key > 0 ? toElement(f.side === 'attacker' ? this.match.o.attacker : this.match.o.defender) : null
      const b = el && bakedOf(this.h.crowd, el)
      const blows = b && known.get(b)
      if (!el || !b || !blows) return own.call(this, f, dt)
      const step = turns.next(f, el, dt)
      const { swing } = f
      if (step < 0) {
        // (a quick blow is over before the siege's clock is)
        f.swing = -1
        own.call(this, f, dt)
      } else {
        const { spans, dur } = b
        const span = spans.punch
        const long = dur.punch
        spans.punch = blows[step].span
        dur.punch = blows[step].dur
        f.swing = turns.shown[0]
        own.call(this, f, dt)
        spans.punch = span
        dur.punch = long
      }
      f.swing = swing
    }),
    take(siege, 'dispose', (own) => function (this: Host) {
      turns.clear()
      own.call(this)
    }),
  ]
  return {
    learned: learn,
    undo: () => {
      live = false
      for (const f of undo.reverse()) f()
      turns.clear()
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-soldier-blows',
  label: 'Soldier blows',
  mount: () => teach().undo,
}

export default plugin
