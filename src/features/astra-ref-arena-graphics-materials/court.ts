// The chunks of a court all use one material. Its shader already reads a colour scan,
// relief, and a mask for the broken edges and pools. Only change the mix of those inputs.
import { MeshStandardMaterial, Vector3, type IUniform, type Object3D } from 'three'
import type { CourtStone } from '../../game/arena-set.ts'

const stoneTint = {
  // Linear multipliers. The flagstone scan is darker and redder than the granite.
  flagstone: new Vector3(2.12, 2.17, 2.04),
  granite: new Vector3(1.03, 0.99, 0.92),
}

export class Court {
  private readonly group: Object3D
  private readonly material: MeshStandardMaterial
  private readonly previous: MeshStandardMaterial['onBeforeCompile']
  private readonly stone: CourtStone
  private tint: Vector3 | null = null
  private mix: Vector3 | null = null
  private lush: IUniform<number> | null = null
  private readonly original = new Vector3()
  private dust = 0
  private moss = 0
  private green = 0
  private active = false
  private disposed = false

  constructor(group: Object3D, material: MeshStandardMaterial, stone: CourtStone) {
    this.material = material
    this.stone = stone
    this.previous = material.onBeforeCompile
    // No change to shader source or program key. Other finishes still recognise the
    // ground, including the one that adds mica to it later in the load.
    material.onBeforeCompile = this.compile
    this.group = group
    group.addEventListener('removed', this.removed)
  }
  private readonly removed = (): void => this.dispose()

  private readonly compile: MeshStandardMaterial['onBeforeCompile'] = (shader, renderer) => {
    this.previous.call(this.material, shader, renderer)
    if (this.disposed) return
    const u = shader.uniforms
    const tint = u.uCourtTint?.value
    const mix = u.uCourtMix?.value
    if (!(tint instanceof Vector3 && mix instanceof Vector3 && u.uLush)) return
    // A second program (e.g. after a context restore) shares the same uniforms.
    if (this.tint === tint && this.mix === mix && this.lush === u.uLush) return
    this.tint = tint
    this.original.copy(tint)
    this.mix = mix
    this.dust = mix.x
    this.moss = mix.y
    this.lush = u.uLush
    this.green = u.uLush.value
    this.set(this.active)
  }

  set(on: boolean): void {
    if (this.disposed) return
    this.active = on
    if (!this.tint || !this.mix || !this.lush) return
    this.lush.value = on ? Math.max(0.82, this.green) : this.green
    // Keep the river bed as earth. On stone, clear the dust off the high faces
    // and keep moss in the joints. The pool mask and wet roughness stay intact.
    if (this.stone === 'cracked') return
    this.tint.copy(on ? stoneTint[this.stone] : this.original)
    this.mix.x = this.dust * (on ? 0.22 : 1)
    this.mix.y = this.moss * (on ? 0.64 : 1)
  }

  dispose(): void {
    this.set(false)
    this.disposed = true
    this.group.removeEventListener('removed', this.removed)
    if (this.material.onBeforeCompile === this.compile) this.material.onBeforeCompile = this.previous
  }
}
