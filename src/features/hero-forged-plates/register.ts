// The sculpted gear (src/features/astra-sculpted-fighter-gear) is hammered metal, grained leather and waxed lacquer, in the
// base and in every match. It had one colour and one gloss a piece, so the sun turned shoulder plates into white lamps.
// Looks only; nothing on the page. README.md.
import type * as THREE from 'three'
import { swap } from '../arena-combat-balance/listen.ts'
import { Armoury, type Stage } from '../astra-sculpted-fighter-gear/wear.ts'
import type { FeaturePlugin } from '../types.ts'
import { forge, forgedTexture } from './surface.ts'

/** The step of `Armoury` in which a fighter's gear is made, hung on the body and given to the compiler. */
type Wear = (this: unknown, lod: object, root: unknown, body: unknown, built: unknown, design: string, el: string, stage: Stage) => void

const texture: { value: THREE.Texture | null } = { value: null }
/** 1 while the feature is on; 0 gives the plain gear back without a new program. */
export const strength = { value: 0 }

const plugin: FeaturePlugin = {
  id: 'hero-forged-plates',
  label: 'Forged armour plates',
  mount() {
    const made = (texture.value = forgedTexture())
    strength.value = 1
    const undo = swap(Armoury.prototype as unknown as { wear: Wear }, 'wear', own => function (this: unknown, lod, root, body, built, design, el, stage) {
      const { renderer } = stage
      const finish = (mesh: THREE.Object3D): void => forge((mesh as THREE.SkinnedMesh).material as THREE.MeshStandardMaterial, texture, strength)
      // In a match the program is made off the main thread while the gear waits unseen: the surface has to be there by then.
      const through = renderer && ({
        compileAsync: (mesh: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene) => {
          finish(mesh)
          return renderer.compileAsync(mesh, camera, scene)
        },
      } as unknown as THREE.WebGLRenderer)
      own.call(this, lod, root, body, built, design, el, { renderer: through, camera: stage.camera, scene: stage.scene })
      // (the walkable base compiles its own as it first draws)
      const d = (this as { worn: WeakMap<object, { mesh: THREE.SkinnedMesh }> }).worn.get(lod)
      if (d) finish(d.mesh)
    })
    return () => {
      undo()
      strength.value = 0
      made.dispose()
    }
  },
}

export default plugin
