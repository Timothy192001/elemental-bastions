import { Material, MeshStandardMaterial, Vector3, type Texture, type WebGLProgramParametersWithUniforms as Shader } from 'three'
import type { CaptainLod } from '../../game/captain.ts'
import { detailMap } from '../astra-character-realism/textures.ts'
import { complexion, iris, strands } from './shaders.ts'

type Parts = ReturnType<CaptainLod['parts']>
type Finish = (shader: Shader) => void
const light = '#include <lights_physical_fragment>'

export class Surfaces {
  private tile?: Texture
  private readonly undo = new Map<Material, () => void>()
  readonly detail = { value: 1 }
  readonly time = { value: 0 }

  apply(parts: Parts): void {
    const eyes = parts.find(p => (p.mesh.material as Material).userData?.heroEyes)
    const skin = parts.find(p => (p.mesh.material as Material).userData?.heroSkin)
    const eye = eyes?.mesh.material, face = skin?.mesh.material
    if (!(eye instanceof MeshStandardMaterial && face instanceof MeshStandardMaterial)
        || !eye.map || !face.map || this.undo.has(eye)) return
    const g = eyes!.geo
    if (!g.boundingBox) g.computeBoundingBox()
    const box = g.boundingBox!
    const y = (box.min.y + box.max.y)*500
    const name = eyes!.mesh.parent?.name ?? ''
    const mouth = name.startsWith('earth') ? 76 : name.startsWith('water') ? 71 : name.startsWith('air') ? 67 : 69
    const origin = new Vector3(box.max.x*1000-13, y, mouth)

    const fine = this.detail.value !== 0
    this.patch(face, fine ? 'skin-fine' : 'skin', sh => {
      if (!sh.uniforms.uPores) return
      if (fine && sh.fragmentShader.includes('vec4 pore = texture2D(uPores, vMapUv * 12.0);')) {
        sh.uniforms.uPores.value = this.tile ??= detailMap(false)
      }
      sh.uniforms.uFaceOrigin = { value: origin }
      complexion(sh, fine)
    })
    this.patch(eye, 'eyes', sh => {
      sh.fragmentShader = sh.fragmentShader.replace(light, '{\n' + iris + '\n}\n' + light)
    })
    for (const { mesh } of parts) {
      const hair = mesh.material
      if (hair instanceof MeshStandardMaterial && hair.name === 'hair' && hair.map) {
        this.patch(hair, 'hair', sh => {
          sh.uniforms.uFaceDetail = this.detail
          sh.fragmentShader = 'uniform float uFaceDetail;\n' + sh.fragmentShader
            .replace(light, 'if (uFaceDetail > 0.0) ' + strands + '\n' + light)
        })
      }
    }
  }

  patch(mat: Material, kind: string, finish: Finish): void {
    if (this.undo.has(mat)) return
    const before = mat.onBeforeCompile, oldKey = mat.customProgramCacheKey
    const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
    let live = true
    const compile: Material['onBeforeCompile'] = (sh, renderer) => {
      before.call(mat, sh, renderer)
      if (live) finish(sh)
    }
    const key = () => (base ?? oldKey.call(mat)) + (live ? '|astra-face-' + kind : '')
    const restore = () => {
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
    this.undo.set(mat, restore)
    mat.needsUpdate = true
  }

  dispose(): void {
    for (const restore of this.undo.values()) restore()
    this.tile?.dispose()
  }
}
