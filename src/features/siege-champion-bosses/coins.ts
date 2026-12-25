// The bounty as it is seen: a handful of coins that spring from a fallen champion and settle on the road. One draw call
// while they lie there, none otherwise.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'

export const COINS = { most: 18, life: 3.6, gravity: 15 } as const

export class CoinBurst {
  readonly mesh: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>
  private readonly rnd = makeRng(907)
  private readonly list = Array.from({ length: COINS.most }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, turn: 0, spin: 0 }))
  private age: number = COINS.life
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.17, 0.045, 14), new THREE.MeshStandardMaterial({ name: 'champion-coins', color: 0xffc84a, emissive: 0x7a4a08, metalness: 0.7, roughness: 0.3 }), COINS.most)
    this.mesh.name = 'champion-coins'
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }

  burst(x: number, z: number, y: number, coins: number): void {
    this.age = 0
    this.mesh.count = Math.min(COINS.most, 3 + coins)
    this.mesh.visible = true
    const { rnd } = this
    for (const c of this.list) {
      const a = rnd() * Math.PI * 2
      const v = 1.2 + rnd() * 2.6
      Object.assign(c, { x, y, z, vx: Math.sin(a) * v, vy: 4.5 + rnd() * 3.5, vz: Math.cos(a) * v, turn: rnd() * 6, spin: 6 + rnd() * 9 })
    }
  }

  update(dt: number): void {
    if (this.age >= COINS.life) return
    this.age += dt
    if (this.age >= COINS.life) return void (this.mesh.visible = false)
    const size = Math.min(1, (COINS.life - this.age) / 0.5)
    for (let i = 0; i < this.mesh.count; i++) {
      const c = this.list[i]
      c.vy -= COINS.gravity * dt
      c.x += c.vx * dt
      c.y += c.vy * dt
      c.z += c.vz * dt
      c.turn += c.spin * dt
      if (c.y < 0.06) {
        c.y = 0.06
        const hop = c.vy < -2
        c.vy = hop ? -c.vy * 0.38 : 0
        c.vx *= hop ? 0.55 : 0
        c.vz *= hop ? 0.55 : 0
        if (!hop) c.turn = c.spin = 0
      }
      this.mesh.setMatrixAt(i, this.m.compose(this.p.set(c.x, c.y, c.z), this.q.setFromEuler(this.e.set(c.turn, c.turn * 0.4, 0)), this.s.setScalar(size)))
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
