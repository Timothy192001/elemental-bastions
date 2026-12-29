// Defending a base at the War Gate: the gate's doors go up for the hero, and now the hero can walk out through them. The rules
// took the gate for shut in Lockdown, however it was drawn: every defense began before an open gateway that nobody could pass.
// Nothing on the page, nothing to press. README.md.
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { low } from '../ov83-gatehouse-portcullis/rules.ts'
import { Portcullis } from '../ov83-gatehouse-portcullis/siege.ts'
import type { FeaturePlugin } from '../types.ts'
import { atThreshold, inGateway, mayPass } from './rules.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege { side: 'attacker' | 'defender'; match: SiegeMatch; world?: { doors: number } }
/** A portcullis, as the last tick left it: hanging in the way, and with the hero under it. */
interface Iron { low: boolean; caught: boolean }
type Circles = ReturnType<Stage3['circles']>
type Blows = Record<'blows' | 'stepChampions', (this: SiegeMatch, dt: number) => void>

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (own: T[K]) => T[K]): () => void {
  const own = of[name]
  const mine = (of[name] = make(own))
  return () => {
    if (of[name] === mine) of[name] = own
  }
}

/** Opens the gate of every siege to its defending hero until the function it returns is called. */
export function settle(): () => void {
  const irons = new WeakMap<SiegeMatch, Iron>()
  const ironLow = (m: SiegeMatch): boolean => irons.get(m)?.low ?? false
  const caught = (m: SiegeMatch): boolean => irons.get(m)?.caught ?? false
  const passes = (s: Siege): boolean => {
    const h = s.match.hero
    return s.side === 'defender' && !!h?.up && mayPass(s.world?.doors ?? 0, ironLow(s.match), caught(s.match))
  }
  const key = Object.getOwnPropertyDescriptor(Stage3.prototype, 'solidsKey')!
  const wide: PropertyDescriptor = {
    configurable: true,
    get(this: Stage3) {
      const k = key.get!.call(this) as number
      // (odd: the gate's own solids are left out. The siege says so itself during a sally, and for a hero who comes home)
      return k % 2 || !passes(this as unknown as Siege) ? k : k + 1
    },
  }
  Object.defineProperty(Stage3.prototype, 'solidsKey', wide)

  // Soldiers and champions strike only at who is on their own side of the wall's face. A hero in the open gateway, near enough to
  // strike them, counts as standing on the sill, or they would have to take it without an answer.
  const sill = (own: Blows['blows']): Blows['blows'] => function (dt) {
    const h = this.o.player === 'defender' && this.stage === 'outer' ? this.hero : null
    if (!h?.up || !atThreshold(h) || ironLow(this)) return own.call(this, dt)
    const { z } = h
    h.z = FACE - 0.01
    try {
      own.call(this, dt)
    } finally {
      h.z = z
    }
  }
  const match = SiegeMatch.prototype as unknown as Blows
  const undo = [
    take(Portcullis.prototype, 'step', (own) => function (this: Portcullis, dt) {
      own.call(this, dt)
      let i = irons.get(this.match)
      if (!i) irons.set(this.match, (i = { low: false, caught: false }))
      const down = this.live && low(this.iron)
      const h = this.match.hero
      // (caught: in the gateway as it came down, and not out of it since. Who only leans on the shut gate is not)
      i.caught = down && (!i.low || i.caught) && !!h?.up && inGateway(h)
      i.low = down
    }),
    take(Stage3.prototype, 'circles', (own) => function (this: Stage3): Circles {
      const out = own.call(this)
      const { side, match: m } = this as unknown as Siege
      // (the iron came down with the hero under it: they do not go out through it. For who is outside the portcullis sees to that)
      if (side === 'defender' && caught(m)) for (let x = -4.5; x <= 4.5; x++) out.push({ x, z: FACE + 0.5, r: 0.7 })
      return out
    }),
    take(match, 'blows', sill),
    take(match, 'stepChampions', sill),
  ]
  return () => {
    for (const f of undo.reverse()) f()
    if (Object.getOwnPropertyDescriptor(Stage3.prototype, 'solidsKey')?.get === wide.get) Object.defineProperty(Stage3.prototype, 'solidsKey', key)
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-open-gate',
  label: 'Open War Gate',
  mount: () => settle(),
}

export default plugin
