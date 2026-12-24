// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/enemy-fortress-presets/model/model.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { ENEMY_FORTRESSES, buildEnemyFortress, type EnemyFortress, type FortressModel } from '../index.ts'

/** What is drawn now: how many triangles, and how high they reach within a box of the ground plan. */
function drawn(m: FortressModel, box?: { minX: number; maxX: number; minZ: number; maxZ: number }): { triangles: number; top: number } {
  let triangles = 0
  let top = -Infinity
  m.group.updateMatrixWorld(true)
  const v = new THREE.Vector3()
  m.group.traverseVisible((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return
    const { index, attributes, drawRange } = mesh.geometry
    const n = index ? Math.min(index.count, drawRange.count) : 0
    triangles += n / 3
    if (!box) return
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(attributes.position, index!.getX(i)).applyMatrix4(mesh.matrixWorld)
      if (v.x > box.minX && v.x < box.maxX && v.z > box.minZ && v.z < box.maxZ) top = Math.max(top, v.y)
    }
  })
  return { triangles, top }
}

/** The middle of a gap: towers beside it lean over its edges. */
function middle(r: { minX: number; maxX: number; minZ: number; maxZ: number }): typeof r {
  const [x, z, w, d] = [(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2, (r.maxX - r.minX) * 0.25, (r.maxZ - r.minZ) * 0.25]
  return { minX: x - w, maxX: x + w, minZ: z - d, maxZ: z + d }
}

function check(fort: EnemyFortress): void {
  const model = buildEnemyFortress(fort, { detail: 'lite', textureSize: 64 })
  const first = model.stats()
  assert.ok(first.triangles < 260_000, `${fort.id}: ${first.triangles} triangles`)
  assert.ok(first.drawCalls < 90, `${fort.id}: ${first.drawCalls} draw calls`)
  let lights = 0
  model.group.traverse((o) => {
    if ((o as THREE.Light).isLight) lights++
    const at = (o as THREE.Mesh).geometry?.attributes.position
    if (at) for (let i = 0; i < at.array.length; i++) if (!Number.isFinite(at.array[i])) throw new Error(`${fort.id}: a corner that is no number in ${o.name}`)
  })
  assert.equal(lights, 0, 'a new light would make every shader compile again')

  // A wall comes down where its gap is, only there, and goes back up as it was.
  const wall = fort.walls.find((w) => w.id === 'front-left-1')!
  const gap = middle(wall.gap!)
  const other = fort.walls.find((w) => w.id === 'left-3')!
  const whole = drawn(model, gap).top
  const beside = drawn(model, middle(other.gap!)).top
  assert.ok(whole >= wall.height - 0.5, `${fort.id}: the wall stands ${whole} m high`)
  model.setBroken(wall.id, true)
  assert.ok(drawn(model, gap).top < 1.6, `${fort.id}: the breach is open, ${drawn(model, gap).top}`)
  assert.equal(drawn(model, middle(other.gap!)).top, beside)
  model.setBroken(wall.id, true)
  model.setBroken(wall.id, false)
  assert.equal(drawn(model, gap).top, whole)

  // A tower falls to its stump.
  const tower = fort.towers.reduce((a, b) => (b.ring === 'outer' && b.height > a.height ? b : a))
  const spot = { minX: tower.x - 1, maxX: tower.x + 1, minZ: tower.z - 1, maxZ: tower.z + 1 }
  assert.ok(drawn(model, spot).top > tower.y + tower.height - 1)
  model.setBroken(tower.id, true)
  assert.ok(drawn(model, spot).top < tower.y + tower.height - 1, `${fort.id}: ${tower.id} of ${tower.height} m still reaches ${drawn(model, spot).top}`)
  model.setBroken(tower.id, false)

  // Every part has a whole look and a ruin; all down and up again leaves nothing behind.
  const calls = model.stats().drawCalls
  for (const p of fort.parts) {
    const before = drawn(model).triangles
    model.setBroken(p.id, true)
    assert.notEqual(drawn(model).triangles, before, `${fort.id}: ${p.id} looks no different broken`)
  }
  for (const p of fort.parts) model.setBroken(p.id, false)
  assert.deepEqual(model.stats(), first)
  assert.equal(model.stats().drawCalls, calls)
  model.setGate('war-gate', 1)
  model.setGate('inner-gate', 0.5)
  model.update(2)
  assert.throws(() => model.setBroken('nothing', true))
  model.dispose()
  assert.equal(model.group.parent, null)
  console.log(`${fort.id}: ${first.triangles} triangles, ${first.drawCalls} draw calls (lite)`)
}

for (const fort of Object.values(ENEMY_FORTRESSES)) check(fort)
console.log('enemy fortress models: ok')
