// The gate's marks in a base siege (War Gate, Attack and Defend): cracks, fire and frost lie on the doors and go up with them,
// and no longer hang in the open gateway. Looks only: nothing on the page, no rule of the siege is touched. README.md.
import * as THREE from 'three'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import type { BreachVisuals } from '../../bases/siege/breach-visuals/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { GateMarks, breachesOf, clearDecals } from './marks.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: { scene: THREE.Scene }
  world: { breaches: BreachVisuals; doorMesh: THREE.Mesh | null }
}
type Host = Siege & Pick<Stage3, 'init' | 'draw' | 'dispose' | 'match'>

interface On { marks: GateMarks; box: Host['match']['walls']['parts'][number]['box']; decals: THREE.InstancedMesh | null; wait: number }

/** The other feature's group, its cracks first in it; it comes up some frames after the siege, or never. */
const DECALS = 'siege-wall-damage'
/** Frames between two looks for it. */
const LOOK = 30

function seek(scene: THREE.Scene, on: On): void {
  if (on.decals?.parent?.parent) return
  on.decals = null
  if (on.wait-- > 0) return
  on.wait = LOOK
  for (const o of scene.children) if (o.name === DECALS && o.children[0] instanceof THREE.InstancedMesh) on.decals = o.children[0]
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<K extends 'init' | 'draw' | 'dispose'>(name: K, make: (own: Host[K]) => (this: Host, ...a: never[]) => unknown): () => void {
  const of = Stage3.prototype as unknown as Record<K, unknown>
  const own = of[name]
  const mine = (of[name] = make(own as Host[K]))
  return () => {
    if (of[name] === mine) of[name] = own
  }
}

/** Sees to the gate of every siege until `undo`. */
export function settle(): { undo: () => void; of: (s: object) => GateMarks | undefined } {
  const live = new Map<object, On>()
  const leave = (s: object): void => {
    live.get(s)?.marks.dispose()
    live.delete(s)
  }
  const undo = [
    // (with the rest of the siege's world, behind the loading screen: its program is made there)
    take('init', (own) => function (this: Host) {
      own.call(this)
      try {
        const { breaches, doorMesh } = this.world
        const gate = this.match.walls.parts.find((p) => p.kind === 'gate')
        if (!doorMesh || !gate) return
        live.set(this, { marks: new GateMarks(breachesOf(breaches), doorMesh), box: gate.box, decals: null, wait: 0 })
      } catch (e) {
        console.warn('siege-gate-marks: this gate keeps the marks it had.', e)
      }
    }),
    take('draw', (own) => function (this: Host, ...a: Parameters<Host['draw']>) {
      own.apply(this, a)
      const on = live.get(this)
      if (!on) return
      on.marks.follow()
      seek(this.h.scene, on)
      if (on.decals) clearDecals(on.decals, on.box)
    } as never),
    take('dispose', (own) => function (this: Host) {
      leave(this)
      own.call(this)
    }),
  ]
  return {
    of: (s) => live.get(s)?.marks,
    undo: () => {
      for (const f of undo.reverse()) f()
      for (const s of [...live.keys()]) leave(s)
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-gate-marks',
  label: 'Marks on the siege gate',
  mount: () => settle().undo,
}

export default plugin
