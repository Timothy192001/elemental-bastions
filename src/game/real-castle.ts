// The real castle keep on the far Earth capital (realism upgrade, Stage 3; rules and numbers in castle-plan.ts).
// Loaded after the menu, when the Ruined Plain's backdrop gets its real materials (real-backdrop.ts). Every part
// is merged per material into one mesh and drawn with the capital's own material for that role, given flat
// normals and its glTF colour as vertex colour, so the same shader programs serve it: nothing compiles when it
// arrives. Until it loads (or if it cannot), the old code-built palace stays.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { REAL_CASTLE, castlePieces, castleRole, type CastleRole } from './castle-plan.ts'

export class RealCastle {
  private meshes: THREE.Mesh[] = []
  private gone = false
  loaded = false

  constructor(private parts: THREE.Object3D[]) {}

  /** Start loading (once). Safe to call on any map: does nothing without the capital's palace. */
  async load(): Promise<void> {
    if (!REAL_CASTLE.on) return
    const palace = this.parts.filter((o) => o.userData.palaceAt)
    const at = palace[0]?.userData.palaceAt as { x: number; y: number; z: number } | undefined
    const scene = palace[0]?.parent
    if (!at || !scene) return
    const mats = this.materials()
    if (!mats) return
    try {
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      const files = [...new Set(castlePieces().map((p) => p.file))]
      const models = new Map(await Promise.all(files.map(async (f) => [f, (await loader.loadAsync(f)).scene] as const)))
      if (this.gone) return
      const byRole = new Map<CastleRole, THREE.BufferGeometry[]>()
      const place = new THREE.Matrix4()
      const col = new THREE.Color()
      for (const p of castlePieces()) {
        const root = models.get(p.file)!
        root.updateMatrixWorld(true)
        place.makeScale(p.scale, p.scale, p.scale).setPosition(at.x + p.x, at.y, at.z + p.z)
        root.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return
          const m = o.material as THREE.MeshStandardMaterial
          // the far copies are quantized (packed integers): unpack to floats before moving them hundreds of metres
          const src = o.geometry.getAttribute('position')
          const pos = new Float32Array(src.count * 3)
          for (let i = 0; i < src.count; i++) pos.set([src.getX(i), src.getY(i), src.getZ(i)], i * 3)
          let g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3))
          g.setIndex(o.geometry.getIndex())
          g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(place, o.matrixWorld))
          g = g.toNonIndexed() // flat faces: the far copy has no normals of its own
          g.computeVertexNormals()
          const own = REAL_CASTLE.colours[m.name || '']
          if (own !== undefined) col.setHex(own)
          else col.copy(m.color ?? col.setRGB(1, 1, 1))
          const n = g.getAttribute('position').count
          const c = new Float32Array(n * 3)
          for (let i = 0; i < n; i++) c.set([col.r, col.g, col.b], i * 3)
          g.setAttribute('color', new THREE.BufferAttribute(c, 3))
          const role = castleRole(m.name || '')
          byRole.set(role, [...(byRole.get(role) ?? []), g])
        })
      }
      for (const [role, list] of byRole) {
        const g = mergeGeometries(list, false)
        for (const l of list) l.dispose()
        if (!g) continue
        g.computeBoundingSphere()
        const mesh = new THREE.Mesh(g, mats[role])
        mesh.name = 'real-castle-' + role
        mesh.userData.onTerrain = true
        mesh.renderOrder = 1 // as the rest of the backdrop: after the sky sphere
        mesh.castShadow = mesh.receiveShadow = false
        scene.add(mesh)
        this.meshes.push(mesh)
      }
      for (const o of palace) o.visible = false
      this.loaded = true
    } catch (e) {
      console.warn('real castle: kept the old palace', e)
    }
  }

  /** The capital's material for each role (after real-backdrop.ts swapped them in). */
  private materials(): Record<CastleRole, THREE.Material> | null {
    const find = (key: string, v: string) => {
      const o = this.parts.find((p) => p.userData[key] === v && !p.userData.palaceAt && p instanceof THREE.Mesh && !(p instanceof THREE.InstancedMesh)) as THREE.Mesh | undefined
      return o?.material as THREE.Material | undefined
    }
    const stone = find('realRole', 'stone')
    const roof = find('realRole', 'roof')
    const plaster = find('realRole', 'plaster')
    const dark = find('castleRole', 'dark')
    return stone && roof && plaster && dark ? { stone, roof, plaster, dark } : null
  }

  info(): { loaded: boolean; meshes: number; triangles: number } {
    let t = 0
    for (const m of this.meshes) t += m.geometry.getAttribute('position').count / 3
    return { loaded: this.loaded, meshes: this.meshes.length, triangles: t }
  }

  /** Remove the keep (map switch). The materials belong to the backdrop. */
  dispose(): void {
    this.gone = true
    for (const m of this.meshes) {
      m.removeFromParent()
      m.geometry.dispose()
    }
    this.meshes = []
  }
}
