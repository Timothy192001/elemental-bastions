// Boulders on the field of a base siege (Attack and Defend at the War Gate) that look like stone. The rocks stand where the
// siege put them and are as wide and as high: only what is drawn changes. Nothing on the page, nothing to press. README.md.
import * as THREE from 'three'
import { Stage3, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { rockMaterial } from '../../game/earth-visuals.ts'
import type { FeaturePlugin } from '../types.ts'
import { BoulderLooks } from './looks.ts'
import { rockAt, stonesFor, type Rock } from './rules.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: Pick<Stage3Host, 'scene' | 'heightAt' | 'tier'>
  world: { root: THREE.Group }
  match: SiegeMatch
}
type Host = Siege & Pick<Stage3, 'init' | 'dispose'>

/** The siege's own rocks: of the game's rock, and the only such meshes that are looked for before they are drawn (what
 *  comes and goes in the fight never is). */
export function oldRocks(root: THREE.Object3D): THREE.InstancedMesh[] {
  return root.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && o.material === rockMaterial() && o.frustumCulled && o.count > 0)
}

export interface Laid { looks: BoulderLooks; old: THREE.InstancedMesh[]; rocks: Rock[] }

export function lay(s: Siege): Laid | null {
  const old = oldRocks(s.world.root)
  const rocks = old.flatMap((m) => Array.from({ length: m.count }, (_, i) => rockAt(m.instanceMatrix.array, i)))
  if (!rocks.length) {
    console.warn('siege-field-boulders: the rocks of the field were not found.')
    return null
  }
  const looks = new BoulderLooks(stonesFor(rocks, s.match.o.seed, s.h.heightAt), s.match.o.defender, s.h.tier())
  s.h.scene.add(looks.group)
  looks.group.updateMatrixWorld(true)
  for (const m of old) m.visible = false
  return { looks, old, rocks }
}

/** Lays boulders in every siege until `undo`. */
export function settle(): { undo: () => void; of: (s: object) => Laid | undefined } {
  const fields = new Map<object, Laid>()
  const leave = (s: object): void => {
    const f = fields.get(s)
    if (!f) return
    fields.delete(s)
    f.looks.dispose()
    for (const m of f.old) m.visible = true
  }
  const P = Stage3.prototype as unknown as { init: Host['init']; dispose: Host['dispose'] }
  const { init, dispose } = P
  // (with the rest of the siege's world, behind the loading screen: its program is made there)
  const begin = (P.init = function (this: Host) {
    init.call(this)
    try {
      const f = lay(this)
      if (f) fields.set(this, f)
    } catch (e) {
      console.warn('siege-field-boulders: this siege keeps its old rocks.', e)
    }
  })
  const end = (P.dispose = function (this: Host) {
    leave(this)
    dispose.call(this)
  })
  return {
    of: (s) => fields.get(s),
    undo: () => {
      if (P.init === begin) P.init = init
      if (P.dispose === end) P.dispose = dispose
      for (const s of [...fields.keys()]) leave(s)
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-field-boulders',
  label: 'Field boulders',
  mount: () => settle().undo,
}

export default plugin
