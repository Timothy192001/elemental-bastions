// Soft blob shadows under fighters (look plan Step 7.3): on Low there is no shadow map, so every fighter,
// crowd soldier and horde soldier gets a dark soft disc on the ground instead. One instanced mesh, one draw.
// It stays in the scene at every tier (with nothing to draw when off), so its shader is compiled with the
// rest and turning Low on mid-match never compiles anything (CLAUDE.md, phone speed).
import * as THREE from 'three'
import { surfaceAt } from './terrain.ts'
import { blobLook } from './sun-shadow.ts'

const MAX = 1024

function blobTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.45, 'rgba(255,255,255,0.8)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class BlobShadows {
  private readonly mesh: THREE.InstancedMesh
  private readonly alpha: THREE.InstancedBufferAttribute
  private readonly m = new THREE.Matrix4()
  private n = 0
  /** drawn this frame (for tests) */
  drawn = 0
  on = false
  /** look plan Step 16.2: real shadows are on, so draw the small faint contact shadows instead */
  contact = false

  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(2, 2)
    geo.rotateX(-Math.PI / 2)
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1)
    this.alpha.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aBlob', this.alpha)
    // darkens what is under it: ground x (1 - strength), the same in any light (like ground-marks.ts)
    const mat = new THREE.MeshBasicMaterial({
      map: blobTexture(),
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    })
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aBlob;\nvarying float vBlob;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlob = aBlob;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vBlob;')
        .replace('#include <map_fragment>', 'diffuseColor.a *= texture2D(map, vMapUv).a * vBlob;')
    }
    mat.customProgramCacheKey = () => 'eb-blob'
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.count = 0
    scene.add(this.mesh)
  }

  begin(): void {
    this.n = 0
  }

  /** A fighter of `size` at (x, z), `height` m above the ground. */
  add(x: number, z: number, size: number, height: number): void {
    if (!this.on || this.n >= MAX) return
    const b = blobLook(size, height, this.contact)
    if (b.alpha <= 0.01) return
    const y = surfaceAt(x, z) + 0.04
    this.m.makeScale(b.radius, 1, b.radius).setPosition(x, y, z)
    this.mesh.setMatrixAt(this.n, this.m)
    this.alpha.setX(this.n, b.alpha)
    this.n++
  }

  end(): void {
    this.mesh.count = this.n
    this.drawn = this.n
    if (this.n > 0) {
      this.mesh.instanceMatrix.needsUpdate = true
      this.alpha.needsUpdate = true
    }
  }

  clear(): void {
    this.n = 0
    this.mesh.count = 0
    this.drawn = 0
  }
}
