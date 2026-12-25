// What flies off the gate under a blow: slivers of timber, chips of stone, ice. One pooled instanced mesh.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import type { Wear } from './rules.ts'

const LIFE = 1.7
const GRAVITY = 11
const COLOR: Readonly<Record<Exclude<Wear, 'chip'>, readonly number[]>> = {
  splinter: [0xc39a68, 0x8a6238, 0x5a3d24], scorch: [0x2a211c, 0x5a3d24, 0x15100d], frost: [0xe6f7ff, 0x9fd4ec, 0xc8ecfa],
}

export class GateBits {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  live = 0
  private readonly most: number
  private readonly rnd: () => number
  /** per bit: position, velocity, spin (x, z), its rate, length, thickness, age */
  private readonly d: Float32Array
  private readonly stone: readonly number[]
  private next = 0
  private ready = false
  private readonly o = new THREE.Object3D()
  private readonly c = new THREE.Color()

  constructor(most: number, seed: number, stone: number) {
    this.stone = [stone]
    this.most = most
    this.rnd = makeRng(seed * 17 + 3)
    this.d = new Float32Array(most * 12)
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ name: 'siege-gate-breach-bits', roughness: 0.9, flatShading: true }), most)
    this.mesh.name = 'siege-gate-breach-bits'
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.o.scale.setScalar(0)
    this.o.updateMatrix()
    for (let i = 0; i < most; i++) {
      this.d[i * 12 + 11] = LIFE
      this.mesh.setMatrixAt(i, this.o.matrix)
      this.mesh.setColorAt(i, this.c.setHex(0xffffff))
    }
    this.mesh.onAfterRender = () => void (this.ready = true)
  }

  /** `n` of them from (x, y, z), thrown along (nx, nz). The oldest make room. */
  burst(kind: Wear, x: number, y: number, z: number, nx: number, nz: number, n: number): void {
    const { d, rnd } = this
    const wood = kind === 'splinter' || kind === 'scorch'
    for (let k = 0; k < n; k++) {
      const i = this.next
      this.next = (i + 1) % this.most
      const j = i * 12
      const v = 1.5 + rnd() * 3
      d[j] = x + (rnd() - 0.5) * 0.3
      d[j + 1] = y + (rnd() - 0.5) * 0.3
      d[j + 2] = z + nz * 0.08
      d[j + 3] = nx * v + (rnd() - 0.5) * 2.6
      d[j + 4] = 0.6 + rnd() * 2.8
      d[j + 5] = nz * v + (rnd() - 0.5) * 2.6 * Math.abs(nx)
      d[j + 6] = rnd() * 6
      d[j + 7] = rnd() * 6
      d[j + 8] = (rnd() - 0.5) * 22
      d[j + 9] = wood ? 0.07 + rnd() * 0.12 : 0.025 + rnd() * 0.05
      d[j + 10] = wood ? 0.012 + rnd() * 0.012 : 0.02 + rnd() * 0.035
      d[j + 11] = 0
      const tones = kind === 'chip' ? this.stone : COLOR[kind]
      this.mesh.setColorAt(i, this.c.setHex(tones[Math.floor(rnd() * tones.length)]).multiplyScalar(0.75 + rnd() * 0.3))
    }
    this.mesh.instanceColor!.needsUpdate = true
    this.live = this.most
  }

  step(dt: number): void {
    if (this.live && dt > 0) {
      const { d, o } = this
      this.live = 0
      for (let i = 0; i < this.most; i++) {
        const j = i * 12
        if (d[j + 11] >= LIFE) continue
        d[j + 11] = Math.min(LIFE, d[j + 11] + dt)
        const left = LIFE - d[j + 11]
        if (left > 0) this.live++
        const rest = d[j + 10]
        if (d[j + 1] > rest || d[j + 4] > 0) {
          d[j + 4] -= GRAVITY * dt
          d[j] += d[j + 3] * dt
          d[j + 1] += d[j + 4] * dt
          d[j + 2] += d[j + 5] * dt
          d[j + 6] += d[j + 8] * dt
          d[j + 7] += d[j + 8] * 0.6 * dt
          if (d[j + 1] <= rest) {
            // (one low hop, then it lies)
            d[j + 1] = rest
            d[j + 4] = d[j + 4] < -3 ? d[j + 4] * -0.25 : 0
            d[j + 3] *= 0.4
            d[j + 5] *= 0.4
            d[j + 8] *= 0.3
          }
        }
        const k = Math.min(1, left / 0.35)
        o.position.set(d[j], d[j + 1], d[j + 2])
        o.rotation.set(d[j + 6], 0, d[j + 7])
        o.scale.set(d[j + 9] * k, d[j + 10] * k, d[j + 10] * k)
        o.updateMatrix()
        this.mesh.setMatrixAt(i, o.matrix)
      }
      this.mesh.instanceMatrix.needsUpdate = true
    }
    this.mesh.visible = this.live > 0 || !this.ready
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
