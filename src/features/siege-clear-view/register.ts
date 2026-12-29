// A clear view of the fight: in a base siege whoever stands between the camera and the hero, or fills the picture from beside the
// camera, is seen through while they are there. Nothing on the page and nothing to press. README.md.
//
// `Stage3.draw` puts the soldiers into the crowd and the crowd sends them off in `end`: between the two each one's place is
// known, and the crowd's shader already has a share of a soldier to leave out (it cross-fades with the full captains by it).
// So there is no new mesh, material, light or shader here.
import type { InstancedMesh } from 'three'
import { toElement } from '../../bases/core/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { SEE } from '../../game/see-through.ts'
import { bakedOf } from '../ai-soldier-realism-armies/refit.ts'
import type { FeaturePlugin } from '../types.ts'
import { Sight } from './rules.ts'

const sight = new Sight()

/** Everybody of an element who is in the picture (`Crowd` keeps a list for the near bodies and one for the far). */
function clear(crowd: Crowd, el: ElementId, own: boolean): void {
  const baked = bakedOf(crowd, el)
  if (!baked) return
  const { bands } = baked
  for (let b = 0; b < bands.length; b++) {
    const { matrix, fade, count } = bands[b]
    sight.soldiers(matrix.array, count, own, fade.array as Float32Array)
  }
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-clear-view',
  label: 'Clear view in a siege',

  mount(ctx) {
    let live = true
    /** the siege that has just put its soldiers into the crowd */
    let drawn: Stage3 | null = null
    let pennants: InstancedMesh | undefined

    const undo = [
      take(Stage3.prototype, 'draw', (own) => function (this: Stage3, dt, camera, playing, shadow) {
        own.call(this, dt, camera, playing, shadow)
        // (the walk-up is filmed)
        drawn = live && !this.cutscene ? this : null
      }),
      take(Crowd.prototype, 'end', (own) => function (this: Crowd) {
        const siege = drawn
        drawn = null
        // `SEE`: the camera's place and the hero's chest, on while the player looks through the game's own camera
        if (siege && SEE.on.value > 0.5) {
          const a = SEE.a.value
          const b = SEE.b.value
          sight.look(a.x, a.y, a.z, b.x, b.y, b.z)
          const { o } = siege.match
          const mine = toElement(siege.side === 'attacker' ? o.attacker : o.defender)
          const theirs = toElement(siege.side === 'attacker' ? o.defender : o.attacker)
          clear(this, mine, true)
          if (theirs !== mine) clear(this, theirs, false)
          if (!pennants?.parent) pennants = ctx.scene.getObjectByName('squad-pennants') as InstancedMesh | undefined
          if (pennants && sight.pennants(pennants.instanceMatrix.array as Float32Array, pennants.count)) pennants.instanceMatrix.needsUpdate = true
        }
        own.call(this)
      }),
    ]
    return () => {
      live = false
      drawn = null
      for (const f of undo.reverse()) f()
    }
  },
}

export default plugin
