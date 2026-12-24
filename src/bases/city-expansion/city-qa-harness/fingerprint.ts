// One number for how a city is built, to tell whether a seed gives the same city again and another seed another one.
import * as THREE from 'three'

/** Spread over a buffer rather than its first few numbers, so a change anywhere has a good chance to show. */
const SAMPLES = 96

export function cityFingerprint(root: THREE.Object3D): string {
  let h = 2166136261
  const add = (v: number): void => {
    // Rounded to a tenth of a millimetre; `| 0` keeps it a whole 32-bit number.
    h = Math.imul(h ^ (Math.round(v * 10_000) | 0), 16777619)
  }
  const sample = (a: ArrayLike<number>): void => {
    add(a.length)
    const step = Math.max(1, Math.floor(a.length / SAMPLES))
    for (let i = 0; i < a.length; i += step) add(a[i])
  }
  root.updateMatrixWorld(true)
  const toRoot = root.matrixWorld.clone().invert()
  const m = new THREE.Matrix4()
  root.traverse((o) => {
    const mesh = o as THREE.InstancedMesh
    const position = mesh.geometry?.getAttribute('position')
    if (!position) return
    for (const v of m.multiplyMatrices(toRoot, o.matrixWorld).elements) add(v)
    sample(position.array)
    if (mesh.isInstancedMesh) {
      add(mesh.count)
      sample(mesh.instanceMatrix.array.subarray(0, mesh.count * 16))
    }
  })
  return (h >>> 0).toString(16).padStart(8, '0')
}
