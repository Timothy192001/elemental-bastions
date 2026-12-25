// See-through surfaces with two sides are drawn twice by three.js, back then front, and each time it takes the material for
// a new one: its shader is looked up by a key of some sixty parts, twice a draw, every frame, as garbage too. That order
// matters only where a surface hides what is behind it. Glows, rings, smoke and beams (`depthWrite` off) do not: one draw.
import * as THREE from 'three'

export class SinglePass {
  /** those changed here; weak, so a city that is gone is let go of */
  private readonly mine = new WeakSet<THREE.Material>()
  changed = 0

  /** Every such material under `root`, also of what is not shown yet: best before its first draw, as another shader. */
  sweep(root: THREE.Object3D): void {
    root.traverse(this.look)
  }

  /** As it was. */
  undo(root: THREE.Object3D): void {
    root.traverse(this.back)
  }

  private readonly look = (o: THREE.Object3D): void => {
    const m = (o as THREE.Mesh).material
    if (!m) return
    if (!Array.isArray(m)) this.one(m)
    else for (let i = 0; i < m.length; i++) this.one(m[i])
  }

  private one(m: THREE.Material): void {
    // (a `ShaderMaterial` has one pass unless it was given two on purpose)
    if (m.forceSinglePass || !m.transparent || m.side !== THREE.DoubleSide || m.depthWrite || (m as THREE.ShaderMaterial).isShaderMaterial) return
    m.forceSinglePass = true
    this.mine.add(m)
    this.changed++
  }

  private readonly back = (o: THREE.Object3D): void => {
    const m = (o as THREE.Mesh).material
    for (const one of Array.isArray(m) ? m : m ? [m] : []) if (this.mine.delete(one)) one.forceSinglePass = false
  }
}
