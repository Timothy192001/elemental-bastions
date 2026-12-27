import * as THREE from 'three'
import type { ElementId } from '../../game/elements.ts'
import { Dust, LIFE, LINKS, Sash } from './physics.ts'

const THREAD: Record<ElementId, number> = { fire: 0xc2212e, water: 0x207cbd, earth: 0x478450, air: 0xf3bc61 }

export class Ribbon {
  private readonly position = new THREE.BufferAttribute(new Float32Array((LINKS + 1) * 9), 3).setUsage(THREE.DynamicDrawUsage)
  readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, vertexColors: true,
  }))
  readonly sash = new Sash()

  constructor() {
    const indices: number[] = []
    const colors: number[] = []
    // A dark fold down one side, a narrow bright selvedge and a band near the tip.
    for (let i = 0; i <= LINKS; i++) {
      const k = i === LINKS - 1 ? 1.55 : 1
      colors.push(0.54, 0.48, 0.42, k, k, k, 1.8, 1.6, 1.1)
      if (i === LINKS) break
      const a = i * 3
      indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4)
    }
    this.mesh.geometry.setAttribute('position', this.position)
    this.mesh.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    this.mesh.geometry.setIndex(indices)
    this.mesh.frustumCulled = false
    this.mesh.name = 'sprint-sash'
  }

  dress(element: ElementId): void {
    this.mesh.material.color.setHex(THREAD[element])
    this.sash.reset()
  }

  step(dt: number, pelvis: THREE.Object3D, yaw: number, vx: number, vz: number): void {
    const m = pelvis.matrixWorld.elements
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    const knot = this.sash.anchor
    knot.x = m[12] + 0.13 * cos - 0.14 * sin
    knot.y = m[13] + 0.065
    knot.z = m[14] - 0.13 * sin - 0.14 * cos
    this.sash.step(dt, vx, vz)
    const p = this.sash.points
    // Carry the width axis down the strip, keeping it normal to the next link.
    let wx = cos, wy = 0, wz = -sin
    for (let i = 0; i <= LINKS; i++) {
      const a = i * 3
      const b = i === LINKS ? a - 3 : a + 3
      const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]
      const dot = (x * wx + y * wy + z * wz) / (x * x + y * y + z * z)
      wx -= dot * x
      wy -= dot * y
      wz -= dot * z
      const width = (0.049 - 0.022 * i / LINKS) / (Math.sqrt(wx * wx + wy * wy + wz * wz) || 1)
      wx *= width
      wy *= width
      wz *= width
      this.position.setXYZ(a, p[a] - wx, p[a + 1] - wy, p[a + 2] - wz)
      this.position.setXYZ(a + 1, p[a] + wx * 0.8, p[a + 1] + wy * 0.8, p[a + 2] + wz * 0.8)
      this.position.setXYZ(a + 2, p[a] + wx, p[a + 1] + wy, p[a + 2] + wz)
    }
    this.position.needsUpdate = true
  }
}

export class Puffs extends Dust {
  readonly mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 at;
      varying float opacity;
      void main() {
        at = uv * 2.0 - 1.0;
        opacity = instanceMatrix[2].z;
        vec4 eye = modelViewMatrix * instanceMatrix[3];
        eye.xy += position.xy * vec2(instanceMatrix[0].x, instanceMatrix[1].y);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying vec2 at;
      varying float opacity;
      void main() {
        float falloff = max(0.0, 1.0 - dot(at, at));
        gl_FragColor = vec4(0.64, 0.49, 0.33, opacity * falloff * falloff);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), this.slots.length)
  private readonly matrix = new THREE.Matrix4()

  constructor() {
    super()
    this.mesh.name = 'sprint-dust'
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.count = 0
  }

  step(dt: number): void {
    let count = 0
    for (let i = 0; i < this.slots.length; i++) {
      const p = this.slots[i]
      if (p.age >= LIFE) continue
      const t = p.age / LIFE
      const w = p.size * (0.36 + t)
      const h = w * (0.34 + 0.28 * t)
      this.matrix.makeScale(w, h, 0.45 * (1 - t) * (1 - t))
      this.matrix.setPosition(p.x + p.age * p.vx, p.y + h * 0.5, p.z + p.age * p.vz)
      this.mesh.setMatrixAt(count++, this.matrix)
      p.age += dt
    }
    this.mesh.count = count
    this.mesh.visible = count > 0
    if (count) this.mesh.instanceMatrix.needsUpdate = true
  }
}
