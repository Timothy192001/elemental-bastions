// The floor the boots are told of is the floor that is drawn: rays straight down onto the outer quarter's own meshes.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { composeCityScene } from '../../city-details/district-composer/index.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { FLAT_FLOOR, cityFloor } from './floor.ts'
import { outerQuarter } from './plan.ts'

assert.equal(FLAT_FLOOR.drawn(3, 50), 0)
for (const [faction, density] of [...FACTION_IDS.map((f) => [f, 'low'] as const), ['stone', 'medium'] as const, ['stone', 'high'] as const]) {
  const scene = composeCityScene(outerQuarter(faction, 1, density))
  const floor = cityFloor(scene.plan.roads, density)
  scene.group.updateMatrixWorld(true)
  const drawn: THREE.Object3D[] = []
  scene.group.traverse((o) => { if (/^city-(road|ground|trim)$/.test(o.name)) drawn.push(o) })
  assert.ok(drawn.length >= 3, 'its floor is found')
  const ray = new THREE.Raycaster()
  const down = new THREE.Vector3(0, -1, 0)
  const at = (x: number, z: number): number => ray.set(new THREE.Vector3(x, 0.3, z), down) ?? ray.intersectObjects(drawn, true)[0]?.point.y ?? 0
  let raised = 0
  // the street from the gate, the lane, and where they meet
  for (const [x0, x1, z0, z1] of [[-3.4, 3.4, 40.6, 65], [-26, 26, 65.6, 70.4]])
    for (let x = x0; x <= x1; x += 0.37) for (let z = z0; z <= z1; z += 0.43) {
      const [want, got] = [at(x, z), floor.drawn(x, z)]
      // (a kerb stone's rounded ends and joints are its own)
      if (want > 0.09 || got > 0.09) continue
      raised += got > 0.02 ? 1 : 0
      assert.ok(Math.abs(want - got) < 0.012, `${faction} ${density} at ${x.toFixed(2)}, ${z.toFixed(2)}: drawn ${want.toFixed(3)}, told ${got.toFixed(3)}`)
    }
  assert.ok(raised > 200, 'streets were walked')
  // a kerb is there, and is stepped over by the boots, not by the body
  assert.ok(floor.drawn(3, 50.5) > 0.1 && at(3, 50.5) > 0.1, 'kerb')
  let last = floor.body(-5, 50.5)
  for (let x = -5; x <= 5; x += 0.065) {
    const h = floor.body(x, 50.5)
    assert.ok(Math.abs(h - last) < 0.012, 'the body goes up softly')
    last = h
  }
  // inside the walls it is flat
  for (const [x, z] of [[0, 0], [0, 30], [5, 20], [-20, -10]]) assert.equal(floor.drawn(x, z) + floor.body(x, z), 0)
  scene.dispose()
}
console.log('city floor: all good')
