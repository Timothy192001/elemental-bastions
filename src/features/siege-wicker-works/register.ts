// Wicker works: the breastworks along an attacked base's last lines are baskets of woven willow packed with earth, behind a
// bank, where they were one smooth drum over and over. Looks only: nothing on the page, no number of the siege. README.md.
import type * as THREE from 'three'
import { Stage3, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { Works } from './looks.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: Pick<Stage3Host, 'surfaceAt' | 'tier'>
  world: { root: THREE.Group }
  match: SiegeMatch
}
type Host = Siege & Pick<Stage3, 'ready' | 'draw' | 'dispose'>

/** The old breastworks (siege-bf-crowd-soldiers), or null while there are none. Makes nothing: it is asked in a frame. */
export function oldWorks(root: THREE.Object3D): THREE.InstancedMesh | null {
  for (let i = root.children.length - 1; i >= 0; i--) {
    const ranks = root.children[i]
    if (ranks.name !== 'siege-bf-crowd-soldiers') continue
    for (let j = ranks.children.length - 1; j >= 0; j--) {
      if (ranks.children[j].name === 'trench breastworks') return ranks.children[j] as THREE.InstancedMesh
    }
  }
  return null
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<K extends 'ready' | 'draw' | 'dispose'>(name: K, make: (own: Host[K]) => unknown): () => void {
  const of = Stage3.prototype as unknown as Record<K, unknown>
  const own = of[name]
  const mine = (of[name] = make(own as Host[K]))
  return () => {
    if (of[name] === mine) of[name] = own
  }
}

/** Builds the works in every siege until `undo`. */
export function settle(): { undo: () => void; of: (s: object) => Works | null | undefined } {
  /** null: this siege keeps its old ones */
  const built = new Map<object, { works: Works; old: THREE.InstancedMesh; count: number } | null>()
  const build = (s: Siege): void => {
    if (built.has(s)) return
    const old = oldWorks(s.world.root)
    if (!old) return
    built.set(s, null)
    try {
      const works = new Works(old, s.match.o.defender, s.match.o.seed, s.h.surfaceAt, s.h.tier() === 'low')
      built.set(s, { works, old, count: old.count })
      // Under the old ones, so that they are shown and hidden with the ranks they belong to.
      old.add(works.group)
      works.group.updateMatrixWorld(true)
      old.count = 0
    } catch (e) {
      console.warn('siege-wicker-works: this siege keeps its old breastworks.', e)
    }
  }
  const leave = (s: object): void => {
    const b = built.get(s)
    built.delete(s)
    if (!b) return
    b.works.dispose()
    b.old.count = b.count
  }
  const undo = [
    // (with the rest of the siege's world, behind the loading screen: the programs are made there)
    take('ready', (own) => async function (this: Host) {
      await own.call(this)
      if (this.match.o.player === 'attacker') build(this)
    }),
    // (an instant rematch has no loading screen, and its ranks come a moment later)
    take('draw', (own) => function (this: Host, dt: number, camera: THREE.Camera, playing: boolean, shadow: boolean) {
      if (this.match.o.player === 'attacker') build(this)
      ;(own as (...a: unknown[]) => void).call(this, dt, camera, playing, shadow)
    }),
    take('dispose', (own) => function (this: Host) {
      leave(this)
      own.call(this)
    }),
  ]
  return {
    of: (s) => built.get(s)?.works,
    undo: () => {
      for (const f of undo.reverse()) f()
      for (const s of [...built.keys()]) leave(s)
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-wicker-works',
  label: 'Wicker works',
  modes: ['siege'],
  mount: () => settle().undo,
}

export default plugin
