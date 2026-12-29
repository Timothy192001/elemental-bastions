// The wall of a besieged base (Attack and Defend at the War Gate) runs on from hill to hill. It stopped in a straight cut in the
// open field, a few steps from where the hero can walk. Looks, and solid where the hero can touch it; nothing on the page, and
// the siege's rules are not touched. README.md.
import * as THREE from 'three'
import { Stage3, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { Circle } from '../../bases/integration/stage3/ground.ts'
import type { FeaturePlugin } from '../types.ts'
import { LongWall, evenStones } from './looks.ts'
import { inTheWay, longCircles, ownDrums } from './plan.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: { scene: THREE.Scene }
  world: { root: THREE.Object3D; stoneMat?: THREE.Material }
  match: Pick<SiegeMatch, 'o' | 'ground'>
}
type Host = Siege & Pick<Stage3, 'init' | 'circles' | 'dispose'>

/** How far down what grew in the wall's way is put (m). */
const DOWN = 40

/** Sinks what grows where the wall goes. The function it returns lets it grow again. */
export function clearWay(scene: THREE.Object3D): () => void {
  const was: { mesh: THREE.InstancedMesh; at: number[] }[] = []
  const shift = (mesh: THREE.InstancedMesh, at: readonly number[], by: number): void => {
    for (const i of at) mesh.instanceMatrix.array[i * 16 + 13] += by
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }
  for (const o of scene.children) {
    const mesh = o as THREE.InstancedMesh
    if (!mesh.isInstancedMesh || !mesh.userData.onTerrain) continue
    const a = mesh.instanceMatrix.array
    const at: number[] = []
    for (let i = 0; i < mesh.count; i++) if (inTheWay(a[i * 16 + 12], a[i * 16 + 14])) at.push(i)
    if (!at.length) continue
    shift(mesh, at, -DOWN)
    was.push({ mesh, at })
  }
  return () => {
    for (const { mesh, at } of was) shift(mesh, at, DOWN)
  }
}

/** Builds the long wall into every siege until `undo`. */
export function settle(): { undo: () => void; of: (s: object) => LongWall | undefined } {
  const P = Stage3.prototype as unknown as Pick<Host, 'init' | 'circles' | 'dispose'>
  const { init, circles, dispose } = P
  const all = new Map<object, { wall: LongWall; leave: () => void }>()
  const solid: readonly Circle[] = longCircles()
  const leave = (s: object): void => {
    const one = all.get(s)
    all.delete(s)
    one?.leave()
  }
  // (with the rest of the siege's world, behind the loading screen)
  const begin = (P.init = function (this: Host) {
    init.call(this)
    const { stoneMat, root } = this.world
    if (!stoneMat) {
      console.warn('siege-long-wall: the stone of the siege was not found, its wall stays short.')
      return
    }
    const drums = ownDrums(this.match.ground.field.turrets)
    for (const o of root.children) if (o instanceof THREE.Mesh && o.material === stoneMat) evenStones(o.geometry, drums)
    const wall = new LongWall(this.match.o.defender, stoneMat)
    const grow = clearWay(this.h.scene)
    this.h.scene.add(wall.group)
    all.set(this, {
      wall,
      leave: () => {
        wall.dispose()
        grow()
      },
    })
  })
  const round = (P.circles = function (this: Host) {
    const out = circles.call(this)
    return all.has(this) ? out.concat(solid) : out
  })
  const end = (P.dispose = function (this: Host) {
    leave(this)
    dispose.call(this)
  })
  return {
    of: (s) => all.get(s)?.wall,
    undo: () => {
      if (P.init === begin) P.init = init
      if (P.circles === round) P.circles = circles
      if (P.dispose === end) P.dispose = dispose
      for (const s of [...all.keys()]) leave(s)
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-long-wall',
  label: 'The besieged wall runs on to the hills',
  mount: () => settle().undo,
}

export default plugin
