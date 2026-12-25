import assert from 'node:assert/strict'
import * as THREE from 'three'
import { INSTANCE_CELL, splitInstances } from './instance-cells.ts'

const N = 400
const geo = new THREE.DodecahedronGeometry(1, 0)
const mat = new THREE.MeshStandardMaterial()
const mesh = new THREE.InstancedMesh(geo, mat, N)
const m = new THREE.Matrix4()
const c = new THREE.Color()
const spot = (i: number): [number, number] => [((i * 37) % 240) - 120, ((i * 91) % 233) - 116]
for (let i = 0; i < N; i++) {
  const [x, z] = spot(i)
  mesh.setMatrixAt(i, m.makeScale(1 + (i % 3), 1, 1).setPosition(x, i / 100, z))
  mesh.setColorAt(i, c.setRGB(i / N, 0.5, 0.25))
}
mesh.castShadow = true
mesh.receiveShadow = true
mesh.name = 'stones'
mesh.userData.onTerrain = true

const parts = splitInstances(mesh)
assert.ok(parts.length > 4 && parts.length <= 25, `${parts.length} cells`)
// every copy once, just as it was, with its own colour
const seen = new Set<number>()
for (const p of parts) {
  assert.equal(p.geometry, geo)
  assert.equal(p.material, mat)
  assert.equal(p.name, 'stones')
  assert.ok(p.castShadow && p.receiveShadow && p.userData.onTerrain)
  assert.ok(p.boundingSphere!.radius < INSTANCE_CELL.size, 'a bound of its own')
  for (let i = 0; i < p.count; i++) {
    p.getMatrixAt(i, m)
    const was = Math.round(m.elements[13] * 100)
    seen.add(was)
    const [x, z] = spot(was)
    assert.deepEqual([m.elements[0], m.elements[12], m.elements[14]], [1 + (was % 3), x, z])
    p.getColorAt(i, c)
    assert.ok(Math.abs(c.r - was / N) < 1e-6)
  }
}
assert.equal(seen.size, N)

// a camera (or a phone's shadow box) sees a part of them, not all
const cam = new THREE.PerspectiveCamera(58, 844 / 390, 0.1, 700)
cam.position.set(0, 3, 0)
cam.updateMatrixWorld()
const view = new THREE.Frustum().setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
const drawn = parts.filter((p) => view.intersectsObject(p)).reduce((n, p) => n + p.count, 0)
assert.ok(drawn > 0 && drawn < N * 0.7, `${drawn} of ${N} drawn`)

// a handful is left as it is
const few = new THREE.InstancedMesh(geo, mat, 3)
for (let i = 0; i < 3; i++) few.setMatrixAt(i, m.makeTranslation(i * 100, 0, 0))
assert.deepEqual(splitInstances(few), [few])
console.log('instance-cells: ok', parts.length, 'cells,', drawn, 'of', N, 'copies in view')
