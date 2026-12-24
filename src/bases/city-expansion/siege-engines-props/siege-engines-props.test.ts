import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { BATTERING_RAM, CATAPULT, PLUME_TIME, WallBreachDebris, createBatteringRam, createElementalCatapult, type SiegeTier } from './index.ts'
import { RAM_SWING, crumbleDelay, heapHeight, makeCatapult, makeRam, fireCatapult, plumeLevel, recoilAt, stepCatapult, stepRamSwing, strikeRam } from './rules.ts'

const DT = 1 / 60
/** By every corner, instances too (`Box3.setFromObject` only turns their boxes). */
function boxOf(root: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3(), v = new THREE.Vector3(), m = new THREE.Matrix4()
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    const mesh = o as THREE.InstancedMesh
    if (!mesh.isMesh) return
    const p = mesh.geometry.getAttribute('position')
    for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
      if (mesh.isInstancedMesh) mesh.getMatrixAt(k, m)
      else m.identity()
      m.premultiply(mesh.matrixWorld)
      for (let i = 0; i < p.count; i++) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(m))
    }
  })
  return box
}
const small = { textureSize: 64 }

// The ram: one blow a strike, at the same moment whatever the frame rate, the log never jumping.
for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
  const s = makeRam()
  assert.ok(strikeRam(s))
  assert.ok(!strikeRam(s), 'one blow at a time')
  let blows = 0, at = 0, was = s.angle
  for (let t = dt; t < 6; t += dt) {
    if (stepRamSwing(s, dt)) {
      blows++
      at = t
      assert.ok(Math.abs(s.angle - RAM_SWING.contact) < 0.06, `lands at the gate, ${s.angle}`)
    }
    assert.ok(Math.abs(s.angle - was) / dt < 5.5, `no jump: ${(s.angle - was) / dt} rad/s`)
    assert.ok(s.angle >= RAM_SWING.back - 1e-6 && s.angle <= RAM_SWING.contact + 1e-6)
    was = s.angle
  }
  assert.equal(blows, 1)
  assert.ok(Math.abs(at - 1.67) < 0.05, `${at}`)
  assert.equal(s.phase, 'rest')
}

// The catapult: one shot a throw, and wound down again by itself.
{
  const s = makeCatapult()
  assert.ok(fireCatapult(s))
  assert.ok(!fireCatapult(s))
  let shots = 0, was = s.arm
  for (let t = 0; t < 5; t += DT) {
    if (stepCatapult(s, DT)) shots++
    assert.ok(Math.abs(s.arm - was) < 0.25)
    was = s.arm
  }
  assert.equal(shots, 1)
  assert.equal(s.phase, 'ready')
  assert.equal(s.load, 1)
  const r = { buck: 0, slide: 0 }
  recoilAt(0.12, r)
  assert.ok(r.buck > 0.3 && r.slide > 0.95)
  recoilAt(3, r)
  assert.deepEqual(r, { buck: 0, slide: 0 })
}

assert.ok(crumbleDelay(0, 0.2) < crumbleDelay(0.9, 0.2) && crumbleDelay(0, 0.2) < crumbleDelay(0, 1))
assert.equal(plumeLevel(0), 1)
assert.equal(plumeLevel(PLUME_TIME), 0)
assert.ok(heapHeight(0, 0, 3) > 1 && heapHeight(3.2, 0, 3) === 0, 'the middle of a wall gap is clear')

const BUDGET: Record<SiegeTier, { engine: number; debris: number }> = { low: { engine: 6000, debris: 12000 }, medium: { engine: 26000, debris: 20000 }, high: { engine: 26000, debris: 30000 } }

for (const faction of FACTION_IDS) for (const tier of ['low', 'high'] as const) {
  const scene = new THREE.Scene()
  // the ram stands on the ground, fits its own measures, and its head reaches where it says
  const ram = createBatteringRam({ faction, tier, ...small })
  scene.add(ram.group)
  const box = boxOf(ram.group)
  assert.ok(Math.abs(box.min.y) < 0.04, `${faction} ram on the ground: ${box.min.y}`)
  assert.ok(box.max.y < BATTERING_RAM.height + 0.35 && box.max.x < BATTERING_RAM.width / 2 + 0.25, `${faction} ram ${box.max.toArray()}`)
  ram.group.position.set(10, 2, 5)
  ram.group.rotation.y = Math.PI / 2
  ram.group.updateMatrixWorld()
  ram.strike()
  const tip = new THREE.Vector3()
  let landed = 0
  for (let t = 0; t < 3; t += DT) if (ram.update(DT)) {
    landed++
    scene.updateMatrixWorld()
    ram.tip(tip)
  }
  assert.equal(landed, 1)
  assert.ok(Math.abs(tip.x - 10 - BATTERING_RAM.reach) < 0.12 && Math.abs(tip.z - 5) < 0.01, `${faction} ram tip ${tip.toArray()}`)
  const a = ram.info()
  assert.ok(a.triangles < BUDGET[tier].engine && a.calls <= 13, `${faction} ${tier} ram ${JSON.stringify(a)}`)

  // the catapult's shot comes down where it was aimed, from wherever the engine stands
  const cat = createElementalCatapult({ faction, tier, ...small })
  scene.add(cat.group)
  const cb = boxOf(cat.group)
  assert.ok(Math.abs(cb.min.y) < 0.05 && cb.max.y < CATAPULT.height + 0.25, `${faction} catapult ${cb.min.y} ${cb.max.y}`)
  cat.group.position.set(-4, 1, 3)
  cat.group.rotation.y = 0.7
  const target = new THREE.Vector3(20, 5, 32)
  assert.ok(cat.fire(target))
  let out = 0, down = 0
  const from = new THREE.Vector3()
  for (let t = 0; t < 7; t += DT) {
    const e = cat.update(DT)
    if (e.released) {
      out++
      cat.bowl(from)
      assert.ok(from.y > 3, 'let go from up high')
    }
    if (e.landed) {
      down++
      assert.ok(e.at.distanceTo(target) < 0.01, `${faction} shot landed at ${e.at.toArray()}`)
    }
  }
  assert.deepEqual([out, down], [1, 1])
  assert.ok(cat.fire(), 'wound down again')
  const c = cat.info()
  assert.ok(c.triangles < BUDGET[tier].engine && c.calls <= 14, `${faction} ${tier} catapult ${JSON.stringify(c)}`)

  // breaches: everything comes to rest on the ground, the way through clears, many of them stay in budget
  const ground = (x: number, z: number): number => 0.3 * Math.sin(x * 0.1) + 0.1 * Math.cos(z * 0.1)
  const debris = new WallBreachDebris(scene, { faction, tier, ground, ...small })
  debris.breach({ x: 0, z: 40, width: 6.4, outX: 0, outZ: 1, element: faction })
  assert.ok(debris.info().triangles < BUDGET[tier].debris, `${faction} ${tier} debris ${debris.info().triangles}`)
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3()
  const each = (put: (name: string) => void): void => {
    for (const m of debris.group.children as THREE.InstancedMesh[]) for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, M)
      M.decompose(P, Q, S)
      if (S.x > 1e-3) put(m.name)
    }
  }
  for (let t = 0; t < 14; t += DT) debris.update(DT)
  assert.equal(debris.info().moving, 0, 'all at rest')
  let left = 0
  each((name) => {
    assert.ok([P.x, P.y, P.z].every(Number.isFinite))
    if (name === 'breach-mound') return
    assert.ok(P.y > ground(P.x, P.z) - 0.05, `${name} not under the ground: ${P.y}`)
    left++
    if (Math.abs(P.x) < 1 && Math.abs(P.z - 40) < 3) assert.ok(S.y < 0.7, `${name} in the way through`)
  })
  assert.ok(left > 15, 'the heaps stay')
  const calls = debris.info().calls
  debris.breach({ x: 0, z: -40, width: 10, outX: 0, outZ: -1, kind: 'gate', element: null })
  for (let i = 0; i < 10; i++) {
    debris.breach({ x: 37, z: i * 7 - 30, width: 6.4, outX: 1, outZ: 0, element: 'gale' })
    debris.hit(1, 2, 3, 0, 1, 'flame')
    debris.update(DT)
  }
  for (let t = 0; t < 14; t += DT) debris.update(DT)
  assert.ok(calls <= 6 && debris.info().calls <= 6)
  assert.equal(debris.info().moving, 0)
  debris.clear()
  assert.equal(debris.info().pieces, 0)

  debris.dispose()
  ram.dispose()
  cat.dispose()
  assert.equal(scene.children.length, 0, 'nothing left behind')
}
console.log('siege engines and breach debris: ok')
