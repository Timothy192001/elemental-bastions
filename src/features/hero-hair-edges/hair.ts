// Which heads get the thin ends, which the stubble, and how both are taken off again.
import { Material, type MeshStandardMaterial, type SkinnedMesh } from 'three'
import { NEAR, addFringe, hasTips, isCropped } from './fringe.ts'
import { cropHair } from './shader.ts'

/** What is needed of a `CaptainLod`. */
export interface Head {
  level: number
  parts(): readonly { mesh: SkinnedMesh }[]
}

/** A forge fighter's hair (brows and lashes lie on the same material). */
export function isHair(m: unknown): m is MeshStandardMaterial {
  const mat = m as MeshStandardMaterial | undefined
  return !!mat?.isMeshStandardMaterial && mat.name === 'hair' && !!mat.map
}

export class HairEdges {
  /** false: no blended ends (the Low quality) */
  soft = true
  private readonly undo = new Map<Material, () => void>()
  private readonly fringes = new WeakMap<object, SkinnedMesh>()

  /** how many materials wear the stubble now */
  get size(): number {
    return this.undo.size
  }

  dress(head: Head, parts: ReturnType<Head['parts']>): void {
    for (const { mesh } of parts) {
      const mat = mesh.material
      if (!isHair(mat)) continue
      if (isCropped(mesh.geometry)) this.crop(mat)
      if (!this.fringes.has(head) && hasTips(mesh.geometry)) {
        const fringe = addFringe(mesh, mat)
        this.fringes.set(head, fringe)
        const gone = (): void => {
          mat.removeEventListener('dispose', gone)
          fringe.removeFromParent()
          ;(fringe.material as Material).dispose()
          this.fringes.delete(head)
          this.off.delete(gone)
        }
        mat.addEventListener('dispose', gone)
        this.off.add(gone)
        this.level(head)
      }
    }
  }

  /** A head's level of detail was set. Nothing is made here: it runs for everybody in every frame. */
  level(head: Head): void {
    const fringe = this.fringes.get(head)
    if (!fringe) return
    const show = this.soft && head.level <= NEAR
    if (fringe.visible !== show) fringe.visible = show
  }

  private readonly off = new Set<() => void>()

  private crop(mat: MeshStandardMaterial): void {
    if (this.undo.has(mat)) return
    const { onBeforeCompile: before, customProgramCacheKey: oldKey } = mat
    // (a material that was never given a key goes by the text of its patch: ours would hide that)
    const text = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
    let live = true
    const compile: Material['onBeforeCompile'] = (sh, renderer) => {
      before.call(mat, sh, renderer)
      if (live) cropHair(sh)
    }
    const key = (): string => (text ?? oldKey.call(mat)) + (live ? '|hair-crop' : '')
    const restore = (): void => {
      live = false
      if (mat.onBeforeCompile === compile) mat.onBeforeCompile = before
      if (mat.customProgramCacheKey === key) mat.customProgramCacheKey = oldKey
      mat.removeEventListener('dispose', restore)
      this.undo.delete(mat)
      mat.needsUpdate = true
    }
    mat.onBeforeCompile = compile
    mat.customProgramCacheKey = key
    mat.addEventListener('dispose', restore)
    mat.needsUpdate = true
    this.undo.set(mat, restore)
  }

  dispose(): void {
    for (const gone of [...this.off]) gone()
    for (const restore of [...this.undo.values()]) restore()
  }
}
