import { DynamicDrawUsage, InstancedMesh, Mesh, Matrix4, MeshBasicMaterial, PlaneGeometry, type Object3D } from 'three'

const capacity = 320
interface Source { root: Object3D; width: number; depth: number; soldier: boolean }

// One soft footprint for each visible actor or heavy prop. Both near and far
// batches participate, with the live instance count deciding which owns it.
export class Contacts {
  private readonly sources: Source[] = []
  private boots = false
  private readonly matrix = new Matrix4()
  private readonly stamp = new Matrix4()
  readonly mesh = new InstancedMesh(new PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new MeshBasicMaterial({
      color: 0x21140e, transparent: true, opacity: 0.31, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }), capacity)

  constructor() {
    const m = this.mesh
    m.name = 'courtyard-contact'
    m.frustumCulled = false
    m.count = 0
    m.instanceMatrix.setUsage(DynamicDrawUsage)
    m.material.customProgramCacheKey = () => 'astra-art-v3-contact'
    m.material.onBeforeCompile = sh => {
      sh.vertexShader = 'varying vec2 vFoot;\n' + sh.vertexShader.replace('#include <uv_vertex>',
        '#include <uv_vertex>\nvFoot = uv*2.0-1.0;')
      sh.fragmentShader = 'varying vec2 vFoot;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
        float fall = max(0.0,1.0-dot(vFoot,vFoot));
        diffuseColor.a *= fall*fall*fall;
        #include <opaque_fragment>`)
    }
  }

  reset(): void {
    this.sources.length = 0
    this.boots = false
  }

  watch(root: Object3D): void {
    if (root.name === 'hero-boot-contact') this.boots = true
    let width = 0, depth = 0, soldier = false
    if (/^base-hero-(flame|tide|stone|gale)$/.test(root.name)) {
      width = 1.15
      depth = 0.89
    } else if (root.parent?.name === 'marketplace-stalls' && root.children[0] instanceof Mesh
        && root.children[0].material?.name === 'stall-solid') {
      width = 5.2
      depth = 3.4
    } else if (root instanceof InstancedMesh) {
      const name = root.name
      soldier = root.parent?.name === 'wall-defense-garrison' && root.parent.children[0] === root
      if (soldier || /^citizens-(merchant|smith|guard|recruit|villager)(-far)?$/.test(name)) {
        width = 1.24
        depth = 0.98
      } else if (/^street-props-(market-stall|well|coal-hearth)-/.test(name)) {
        width = 4.6
        depth = 3.25
      } else if (/^street-props-(crates|bench|weapon-rack|quench-trough)-/.test(name)) {
        width = 2.6
        depth = 1.38
      } else if (/^street-props-(barrel|anvil|armor-rack)-/.test(name)) {
        width = 1.49
        depth = 1.36
      }
    }
    if (width) this.sources.push({ root, width, depth, soldier })
  }

  draw(): void {
    let count = 0
    const { matrix, stamp, mesh } = this
    for (let i = 0; i < this.sources.length && count < capacity; i++) {
      const { root, width, depth, soldier } = this.sources[i]
      // A hero with individual sole shadows needs no second stamp.
      if (this.boots && root.name.startsWith('base-hero-')) continue
      let top = root
      while (top.visible && top.parent) top = top.parent
      if (top !== mesh.parent) continue
      const batch = root instanceof InstancedMesh ? root : null
      const n = batch ? batch.count : 1
      for (let j = 0; j < n && count < capacity; j++) {
        if (batch) {
          batch.getMatrixAt(j,matrix)
          matrix.premultiply(root.matrixWorld)
        } else matrix.copy(root.matrixWorld)
        const e = matrix.elements
        // Discard pitch and roll so a moving guard cannot tip the decal.
        const y = soldier && Math.abs(e[13]) < 0.19 ? 0 : e[13]
        stamp.set(e[0]*width,0,-e[2]*depth,e[12],
          0,1,0,y+0.012,
          e[2]*width,0,e[0]*depth,e[14],
          0,0,0,1)
        mesh.setMatrixAt(count++,stamp)
      }
    }
    mesh.count = count
    if (count) mesh.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.reset()
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
