// Soldier helms: in a base siege (Attack and Defend at the War Gate) every soldier of both armies wears a helm that tells their
// role by its outline and their side by its colours, from the walk-up to the end. Nothing on the page. README.md.
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { Stage3, type Figure } from '../../bases/integration/stage3/index.ts'
import { Crowd } from '../../game/crowd.ts'
import { bakedOf, type Baked } from '../ai-soldier-realism-armies/refit.ts'
import type { FeaturePlugin } from '../types.ts'
import { Helms } from './helms.ts'
import { dressOf, rankRole } from './rules.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: { crowd: Crowd; scene: { add(o: Helms['group']): unknown } }
  match: { o: Record<'attacker' | 'defender', FactionId> }
  figure(f: Figure, dt: number): void
}
type Host = Siege & Pick<Stage3, 'init' | 'draw' | 'dispose' | 'cutscene'>

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

/** Was somebody at this place the last to be taken into this list? */
const lastAt = (b: Baked['bands'][number], x: number, z: number): boolean =>
  b.count > 0 && b.matrix.array[b.count * 16 - 4] === Math.fround(x) && b.matrix.array[b.count * 16 - 2] === Math.fround(z)

export function helm(): { helms: () => Helms | null; undo: () => void } {
  const siege = Stage3.prototype as unknown as Host
  /** made with the first siege, kept for the next */
  let helms: Helms | null = null
  /** the walk-up is putting its ranks into the crowd just now */
  let ranks = false
  /** a siege has put its soldiers into the crowd, which has not sent them off yet */
  let due = false

  const undo = [
    // built with the siege, behind the loading screen, and in the scene empty: no shader is made in the fight
    take(siege, 'init', (own) => function (this: Host) {
      own.call(this)
      const { attacker, defender } = this.match.o
      helms ??= new Helms()
      helms.clear()
      helms.colours(dressOf('attacker', attacker, defender), dressOf('defender', attacker, defender))
      this.h.scene.add(helms.group)
      // (the heads are read now, not in the first picture)
      for (const f of [attacker, defender]) {
        const b = bakedOf(this.h.crowd, toElement(f))
        if (b) helms.headsOf(b)
      }
    }),
    take(siege, 'draw', (own) => function (this: Host, dt, camera, playing, shadow) {
      helms?.begin()
      ranks = !!this.cutscene
      own.call(this, dt, camera, playing, shadow)
      ranks = false
      due = true
    }),
    take(siege, 'figure', (own) => function (this: Host, f, dt) {
      const walkUp = ranks
      ranks = false
      const defends = f.side === 'defender'
      // (a champion shows their face)
      const b = helms && f.key > 0 ? bakedOf(this.h.crowd, toElement(defends ? this.match.o.defender : this.match.o.attacker)) : null
      const near = b ? b.bands[0].count : 0
      const far = b ? b.bands[1].count : 0
      own.call(this, f, dt)
      ranks = walkUp
      if (!b || !helms) return
      // (whoever is out of the picture was not taken in)
      const band = b.bands[0].count > near ? b.bands[0] : b.bands[1].count > far ? b.bands[1] : null
      if (band) helms.note(b, band, band.count - 1, f.role, defends)
    }),
    // the walk-up puts its ranks into the crowd itself; its soldiers are told apart by the seed of their size
    take(Crowd.prototype, 'add', (own) => function (this: Crowd, id, x, y, z, yaw, scale, clip, t, r, g, b, legion, seed, fade) {
      if (!own.call(this, id, x, y, z, yaw, scale, clip, t, r, g, b, legion, seed, fade)) return false
      const baked = ranks && helms && seed !== undefined ? bakedOf(this, id) : null
      if (!baked || !helms || seed === undefined) return true
      const band = lastAt(baked.bands[0], x, z) ? baked.bands[0] : baked.bands[1]
      helms.note(baked, band, band.count - 1, rankRole(seed), false)
      return true
    }),
    take(Crowd.prototype, 'end', (own) => function (this: Crowd) {
      own.call(this)
      if (due) helms?.end()
      due = false
    }),
    take(siege, 'dispose', (own) => function (this: Host) {
      helms?.clear()
      helms?.group.removeFromParent()
      due = false
      own.call(this)
    }),
  ]

  return {
    helms: () => helms,
    undo: () => {
      for (const f of undo.reverse()) f()
      helms?.dispose()
      helms = null
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-soldier-helms',
  label: 'Soldier helms',
  mount: () => helm().undo,
}

export default plugin
