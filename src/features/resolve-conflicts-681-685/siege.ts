import { toElement } from '../../bases/core/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import type { Ranks } from '../siege-bf-crowd-soldiers/ranks.ts'
import { swap } from './swap.ts'
import { dress } from './cloth.ts'
import { Living, type Stage } from './living.ts'

/** The ranks' own file, loaded with the first siege; without it there is nobody to bring to life. */
const FROM = '../siege-bf-crowd-soldiers/ranks.ts'
const siblings: Record<string, () => Promise<{ Ranks?: typeof Ranks }>> = import.meta.env ? import.meta.glob<{ Ranks?: typeof Ranks }>('../siege-bf-crowd-soldiers/ranks.ts') : {}

export function enliven(): { undo: () => void; living: () => Living | null; ready: Promise<void> | null; load: () => Promise<void> } {
  const undo: (() => void)[] = []
  let live = true
  let broken = false
  /** the siege that is drawing its soldiers at this moment */
  let stage: Stage3 | null = null
  let living: Living | null = null
  let ranks: Ranks | null = null
  let owner: Stage3 | null = null
  const colours: (() => void)[] = []
  const release = (): void => {
    living?.restore()
    if (ranks) delete ranks.root.userData.living
    while (colours.length) colours.pop()!()
    living = ranks = owner = null
  }
  let loading: Promise<void> | null = null

  const load = (): Promise<void> => (loading ??= (async () => {
    const Kin = (await siblings[FROM]?.())?.Ranks
    if (!Kin || !live) return
    undo.push(swap(Kin.prototype, 'update', (own) => function (this: Ranks, dt, camera, tier, still) {
      const current = stage
      if (!live || !current || broken || current.side !== 'attacker') return own.call(this, dt, camera, tier, still)
      const s = current as unknown as Stage
      const { attacker, defender } = current.match.o
      if (!s.h.crowd.ready(toElement(attacker)) || !s.h.crowd.ready(toElement(defender))) {
        return own.call(this, dt, camera, tier, still)
      }
      try {
        if (!living || ranks !== this || owner !== current) {
          release()
          owner = current
          ranks = this
          living = new Living(this.posts)
          colours.push(dress(this.sides[0], attacker))
          colours.push(dress(this.sides[1], defender))
          this.root.userData.living = living
        }
        const { time } = this as unknown as { time: number }
        living.draw(s, time + (still ? 0 : dt), dt, camera, tier, still)
      } catch (e) {
        broken = true
        release()
        console.warn('resolve-conflicts-681-685: using the original ranks.', e)
        return own.call(this, dt, camera, tier, still)
      }
      try {
        own.call(this, dt, camera, tier, still)
      } finally {
        living.done(this.contact)
      }
    }))
  })().catch((e) => console.warn('resolve-conflicts-681-685: the ranks stay as they were.', e)))

  undo.push(swap(Stage3.prototype, 'init', (own) => function (this: Stage3) {
    if (live && this.side === 'attacker') {
      broken = false
      void load()
    }
    own.call(this)
  }))
  undo.push(swap(Stage3.prototype, 'draw', (own) => function (this: Stage3, dt, camera, playing, shadow) {
    stage = this
    try {
      own.call(this, dt, camera, playing, shadow)
    } finally {
      stage = null
    }
  }))
  // a punch or kick of the hero's fells those of the enemy's ranks it meets
  undo.push(swap(Stage3.prototype, 'blow', (own) => function (this: Stage3, x, z, yaw, reach, minDot, damage, knock, most) {
    const n = own.call(this, x, z, yaw, reach, minDot, damage, knock, most)
    if (this === owner && this.match.stage === 'outer') living?.struck(x, z, yaw, reach, minDot, most - n)
    return n
  }))
  undo.push(swap(Stage3.prototype, 'dispose', (own) => function (this: Stage3) {
    if (owner === this) release()
    own.call(this)
  }))

  return {
    living: () => living,
    get ready() { return loading },
    load,
    undo: () => {
      live = false
      release()
      for (const f of undo.reverse()) f()
    },
  }
}
