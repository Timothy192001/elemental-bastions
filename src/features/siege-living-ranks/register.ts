// Living ranks: the hundreds of background soldiers in an Attack siege are real soldiers once you are near them, with a face,
// cloth and arms, where siege-bf-crowd-soldiers drew faceless dolls in one flat colour. Looks only: no buttons, nothing on
// the page, and no number of the siege is changed. README.md.
import { toElement } from '../../bases/core/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import type { Ranks } from '../siege-bf-crowd-soldiers/ranks.ts'
import type { FeaturePlugin } from '../types.ts'
import { dress } from './cloth.ts'
import { Living, type Stage } from './living.ts'

/** The ranks' own file, loaded with the first siege; without it there is nobody to bring to life. */
const FROM = '../siege-bf-crowd-soldiers/ranks.ts'
const siblings: Record<string, () => Promise<{ Ranks?: typeof Ranks }>> = import.meta.env ? import.meta.glob<{ Ranks?: typeof Ranks }>('../siege-bf-crowd-soldiers/ranks.ts') : {}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

export function enliven(): { undo: () => void; living: () => Living | null; ready: Promise<void> | null; load: () => Promise<void> } {
  const undo: (() => void)[] = []
  let live = true
  let broken = false
  /** the siege that is drawing its soldiers at this moment */
  let stage: Stage3 | null = null
  let living: Living | null = null
  let of: Ranks | null = null
  let loading: Promise<void> | null = null

  const load = (): Promise<void> => (loading ??= (async () => {
    const Kin = (await siblings[FROM]?.())?.Ranks
    if (!Kin || !live) return
    undo.push(take(Kin.prototype, 'update', (own) => function (this: Ranks, dt, camera, tier, still) {
      const s = stage as unknown as Stage | null
      const ready = s && !broken && stage!.side === 'attacker' && s.h.crowd.ready(toElement(stage!.match.o.attacker)) && s.h.crowd.ready(toElement(stage!.match.o.defender))
      if (!ready) return own.call(this, dt, camera, tier, still)
      if (of !== this) {
        of = this
        living = new Living(this.posts)
        dress(this.sides[0], stage!.match.o.attacker)
        dress(this.sides[1], stage!.match.o.defender)
        this.root.userData.living = living // (for the lab)
      }
      const l = living!
      const { time } = this as unknown as { time: number }
      try {
        l.draw(s, time + (still ? 0 : dt), dt, camera, tier, still)
      } catch (e) {
        broken = true
        console.error('siege-living-ranks: the ranks stay as they were.', e)
      }
      own.call(this, dt, camera, tier, still)
      l.done(this.contact)
    }))
  })().catch((e) => console.warn('siege-living-ranks: the ranks stay as they were.', e)))

  undo.push(take(Stage3.prototype, 'init', (own) => function (this: Stage3) {
    if (this.side === 'attacker') void load()
    own.call(this)
  }))
  undo.push(take(Stage3.prototype, 'draw', (own) => function (this: Stage3, dt, camera, playing, shadow) {
    stage = this
    try {
      own.call(this, dt, camera, playing, shadow)
    } finally {
      stage = null
    }
  }))
  // a punch or kick of the hero's fells those of the enemy's ranks it meets
  undo.push(take(Stage3.prototype, 'blow', (own) => function (this: Stage3, x, z, yaw, reach, minDot, damage, knock, most) {
    const n = own.call(this, x, z, yaw, reach, minDot, damage, knock, most)
    if (this.side === 'attacker' && this.match.stage === 'outer') living?.struck(x, z, yaw, reach, minDot, most - n)
    return n
  }))
  undo.push(take(Stage3.prototype, 'dispose', (own) => function (this: Stage3) {
    living = of = null
    own.call(this)
  }))

  return {
    living: () => living,
    get ready() { return loading },
    load,
    undo: () => {
      live = false
      living = of = null
      for (const f of undo.reverse()) f()
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-living-ranks',
  label: 'Living ranks',
  modes: ['siege'],
  mount: () => enliven().undo,
}

export default plugin
