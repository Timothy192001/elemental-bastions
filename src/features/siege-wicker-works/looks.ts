// The works of one siege: two draws for each line, one material, nothing done in a frame.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { lines, spotsOf } from './rules.ts'
import { along, basket } from './shapes.ts'
import { pictures } from './weave.ts'

/** The earth of each land, dug up (linear light, laid over the painted earth). */
export const SOIL: Record<FactionId, readonly [number, number, number]> = {
  flame: [0.3, 0.2, 0.15],
  tide: [0.33, 0.29, 0.24],
  stone: [0.4, 0.29, 0.18],
  gale: [0.42, 0.34, 0.24],
}

export class Works {
  readonly group = new THREE.Group()
  private readonly own: { dispose(): void }[] = []

  constructor(old: THREE.InstancedMesh, defender: FactionId, seed: number, ground: (x: number, z: number) => number, low: boolean) {
    this.group.name = 'siege-wicker-works'
    const { map, normalMap } = pictures()
    const mat = new THREE.MeshStandardMaterial({ name: 'wicker-works', map, normalMap, vertexColors: true, roughness: 0.95, metalness: 0 })
    const one = basket(low, SOIL[defender])
    this.own.push(map, normalMap, mat, one)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3()
    const spin = new THREE.Quaternion(), e = new THREE.Euler(), upward = new THREE.Vector3(0, 1, 0), tone = new THREE.Color()
    for (const line of lines(spotsOf(old.instanceMatrix.array, old.count), seed)) {
      const shape = along(line, ground, seed, low, SOIL[defender])
      const bank = new THREE.Mesh(shape, mat)
      const row = new THREE.InstancedMesh(one, mat, line.baskets.length)
      line.baskets.forEach((b, i) => {
        q.setFromEuler(e.set(b.leanX, 0, b.leanZ)).multiply(spin.setFromAxisAngle(upward, b.yaw))
        row.setMatrixAt(i, m.compose(p.set(b.x, ground(b.x, b.z), b.z), q, k.set(b.wide, b.high, b.wide)))
        row.setColorAt(i, tone.setScalar(b.tone))
      })
      row.computeBoundingSphere()
      bank.name = 'earth and brushwood'
      row.name = 'wicker baskets'
      for (const o of [bank, row]) {
        o.receiveShadow = true
        // (the bank lies too flat to throw one that is seen)
        o.castShadow = !low && o === row
        o.matrixAutoUpdate = false
        this.group.add(o)
      }
      this.own.push(shape, row)
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.own) o.dispose()
    this.own.length = 0
  }
}
