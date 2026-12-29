// Soldier arms: in a base siege (Attack and Defend at the War Gate) the soldiers of both sides carry spears, swords and
// shields, bows and mauls by their role, from the walk-up to the end. Nothing on the page and nothing to press. README.md.
import { Color } from 'three'
import { FACTION_COLORS, FACTION_IDS, toElement, type FactionId } from '../../bases/core/index.ts'
import { Stage3, type Figure } from '../../bases/integration/stage3/index.ts'
import { Crowd } from '../../game/crowd.ts'
import { bakedOf, type Baked } from '../ai-soldier-realism-armies/refit.ts'
import type { FeaturePlugin } from '../types.ts'
import { Arms, HOW } from './arms.ts'
import { rankRole } from './rules.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: { crowd: Crowd; scene: { add(o: Arms['group']): unknown } }
  match: { o: Record<'attacker' | 'defender', FactionId> }
  figure(f: Figure, dt: number): void
}
type Host = Siege & Pick<Stage3, 'init' | 'draw' | 'dispose' | 'cutscene'>

/** The sides' colours in linear light. */
const DYES = Object.fromEntries(FACTION_IDS.map((f) => [f, Float32Array.from(new Color(FACTION_COLORS[f].main).toArray())])) as Readonly<Record<FactionId, Float32Array>>

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

/** The ranks' pace, for how they hold what they carry (m/s). */
const MARCH = 1.5
/** Was somebody at this place the last to be taken into this band? */
const lastAt = (b: Baked['bands'][number], x: number, z: number): boolean =>
  b.count > 0 && b.matrix.array[b.count * 16 - 4] === Math.fround(x) && b.matrix.array[b.count * 16 - 2] === Math.fround(z)

export function arm(): { arms: () => Arms | null; undo: () => void } {
  const undo: (() => void)[] = []
  const siege = Stage3.prototype as unknown as Host
  /** made with the first siege, kept for the next */
  let arms: Arms | null = null
  /** the side whose ranks the walk-up is putting into the crowd just now */
  let ranks: FactionId | null = null

  // built with the siege, behind the loading screen, and in the scene empty: no shader is made in the fight
  undo.push(take(siege, 'init', (own) => function (this: Host) {
    own.call(this)
    arms ??= new Arms()
    arms.clear()
    this.h.scene.add(arms.group)
  }))
  undo.push(take(siege, 'draw', (own) => function (this: Host, dt, camera, playing, shadow) {
    arms?.begin(dt)
    ranks = this.cutscene ? this.match.o.attacker : null
    own.call(this, dt, camera, playing, shadow)
    ranks = null
    arms?.end()
  }))
  undo.push(take(siege, 'figure', (own) => function (this: Host, f, dt) {
    const marching = ranks
    ranks = null
    const faction = f.side === 'attacker' ? this.match.o.attacker : this.match.o.defender
    // (a champion fights with their element)
    const b = arms && f.key > 0 ? bakedOf(this.h.crowd, toElement(faction)) : null
    const near = b ? b.bands[0].count : 0
    const far = b ? b.bands[1].count : 0
    own.call(this, f, dt)
    ranks = marching
    if (!b || !arms) return
    // (whoever is out of the picture was not taken in)
    const band = b.bands[0].count > near ? b.bands[0] : b.bands[1].count > far ? b.bands[1] : null
    if (!band) return
    const { how } = arms
    how[HOW.pace] = f.alive ? f.pace : 0
    how[HOW.swing] = f.alive ? f.swing : -1
    how[HOW.struck] = f.alive ? f.hitT : 9
    arms.carry(b, band, band.count - 1, f.key, f.role, DYES[faction])
  }))
  // the walk-up puts its ranks into the crowd itself; its soldiers are told apart by the seed of their size
  undo.push(take(Crowd.prototype, 'add', (own) => function (this: Crowd, id, x, y, z, yaw, scale, clip, t, r, g, b, legion, seed, fade) {
    if (!own.call(this, id, x, y, z, yaw, scale, clip, t, r, g, b, legion, seed, fade)) return false
    const baked = ranks && arms && seed !== undefined ? bakedOf(this, id) : null
    if (!baked || !ranks || !arms || seed === undefined) return true
    const band = lastAt(baked.bands[0], x, z) ? baked.bands[0] : baked.bands[1]
    const { how } = arms
    how[HOW.pace] = clip === 'idle' ? 0 : MARCH
    how[HOW.swing] = -1
    how[HOW.struck] = 9
    arms.carry(baked, band, band.count - 1, -1 - Math.round(seed * 1e6), rankRole(seed), DYES[ranks])
    return true
  }))
  undo.push(take(siege, 'dispose', (own) => function (this: Host) {
    arms?.clear()
    arms?.group.removeFromParent()
    own.call(this)
  }))

  return {
    arms: () => arms,
    undo: () => {
      for (const f of undo.reverse()) f()
      arms?.dispose()
      arms = null
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-soldier-arms',
  label: 'Soldier arms',
  mount: () => arm().undo,
}

export default plugin
