// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/cloth-flow.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { ClothFlow, FLOW, LOOSE_BONE, Trail, flowStep, looseCloth, markLoose } from './cloth-flow.ts'

const ZERO = { x: 0, y: 0, z: 0 }
const K = FLOW.sleeve
const size = (o: { x: number; y: number; z: number }): number => Math.hypot(o.x, o.y, o.z)

// ---- a point on a spring ----
for (const hz of [30, 60, 144]) {
  const t = new Trail()
  const at = { x: 0, y: 1, z: 0 }
  const step = (vx: number, seconds: number): number => {
    let most = 0
    for (let i = 0; i < seconds * hz; i++) {
      at.x += vx / hz
      t.update(1 / hz, at, ZERO, K.speed, K.damp, 0.05)
      most = Math.max(most, size(t.off))
    }
    return most
  }
  step(0, 0.2)
  assert.equal(size(t.off), 0, 'at rest it hangs where it hangs')
  const off = step(3, 0.1)
  assert.ok(off > 0.01 && off <= 0.05 + 1e-9, `${hz} Hz: it stays behind, on its leash (${off.toFixed(3)})`)
  assert.ok(t.off.x < 0, 'behind')
  step(3, 1.2)
  assert.ok(size(t.off) < 0.004, 'an even pace: it is carried along')
  let over = 0
  for (let i = 0; i < 0.4 * hz; i++) {
    t.update(1 / hz, at, ZERO, K.speed, K.damp, 0.05)
    over = Math.max(over, t.off.x)
  }
  assert.ok(over > 0.01, `${hz} Hz: on a stop it swings on (${over.toFixed(3)})`)
  step(0, 1.5)
  assert.ok(size(t.off) < 1e-3, 'and comes to rest')
  at.x += 50
  t.update(1 / hz, at, ZERO, K.speed, K.damp, 0.05)
  assert.equal(size(t.off), 0, 'put somewhere else, it is simply there')
}
{
  const t = new Trail()
  for (let i = 0; i < 200; i++) t.update(1 / 60, ZERO, { x: 0.02, y: 0, z: 0 }, K.speed, K.damp, 0.05)
  assert.ok(Math.abs(t.off.x - 0.02) < 1e-3, 'air holds it to one side')
}

// ---- the folds ----
{
  let [p, a] = [0, 0]
  const run = (air: number, hips: number, s: number): number => {
    const from = p
    for (let i = 0; i < s * 60; i++) [p, a] = flowStep(p, a, 1 / 60, air, hips)
    return (p - from) / s
  }
  const slow = run(0, 0, 3)
  assert.ok(Math.abs(a - FLOW.still) < 0.02, 'still air: a little life')
  const fast = run(4, 6, 2)
  assert.ok(a > 0.8 && a <= 1 && fast > slow * 2, 'a run: strong and quick')
  run(0, 0, 0.3)
  assert.ok(a > 0.5, 'it takes a while to settle')
}

// ---- on a body ----
for (const n of ['skirt_front_l', 'hem_back_r', 'sleeve_l', 'cuff_r', 'hood', 'sash_pelvis', 'skirt_thigh_l']) assert.ok(LOOSE_BONE.test(n), n)
for (const n of ['pelvis', 'thigh_l', 'Head', 'hand_r', 'spine_01']) assert.ok(!LOOSE_BONE.test(n), n)
{
  const root = new THREE.Group()
  const bones = ['pelvis', 'upperarm_l', 'sleeve_l', 'cuff_l'].map((name) => Object.assign(new THREE.Bone(), { name }))
  const [hips, arm, sleeve, cuff] = bones
  root.add(hips)
  hips.position.y = 1
  hips.add(arm)
  arm.position.set(0.2, 0.4, 0)
  arm.add(sleeve)
  sleeve.add(cuff)
  cuff.position.set(0.25, 0, 0)
  const mesh = (name: string, joint: number, x: number, mat: THREE.Material): THREE.SkinnedMesh => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([x, 1.4, 0, x, 1.3, 0, x + 0.1, 1.3, 0], 3))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([joint, 0, 0, 0, joint, 0, 0, 0, joint, 0, 0, 0], 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 0.6, 0.4, 0, 0, 1, 0, 0, 0], 4))
    const m = new THREE.SkinnedMesh(g, mat)
    m.name = name
    root.add(m)
    return m
  }
  const cloth = new THREE.MeshBasicMaterial()
  const meshes = [mesh('Sleeve', 2, 0.3, cloth), mesh('Cuff', 3, 0.5, cloth), mesh('Tunic', 0, 0, cloth), mesh('Skin', 1, 0.2, new THREE.MeshBasicMaterial())]
  root.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton(bones)
  for (const m of meshes) m.bind(skeleton)
  looseCloth(skeleton, meshes)
  const loose = meshes.map((m) => m.geometry.getAttribute('aLoose') as THREE.BufferAttribute | undefined)
  assert.ok(loose[0] && loose[0].getX(0) === 1 && Math.abs(loose[0].getX(1) - 0.6) < 0.01, 'as loose as its bones')
  assert.ok(loose[2] && loose[2].getX(0) === 0, 'the same cloth, held tight: marked, so that the two can be joined')
  assert.ok(!loose[3], 'skin is not cloth')
  assert.ok(!markLoose(meshes[3].geometry, bones.map((b) => b.name)))
  assert.ok(sleeve.userData.flowTip && cuff.userData.flowTip && !arm.userData.flowTip)

  root.userData.flowU = { value: new THREE.Vector2() }
  const flow = ClothFlow.find(root)!
  assert.ok(flow, 'something hangs on it')
  const air = new THREE.Vector3()
  const worst = { sleeve: 0, cuff: 0 }
  for (let i = 0; i < 240; i++) {
    // the arm swings; the clip writes the bones anew each frame
    arm.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.sin(i / 9) * 0.9)
    sleeve.quaternion.identity()
    cuff.quaternion.identity()
    root.updateMatrixWorld(true)
    flow.update(1 / 60, air)
    worst.sleeve = Math.max(worst.sleeve, 2 * Math.acos(Math.min(1, Math.abs(sleeve.quaternion.w))))
    worst.cuff = Math.max(worst.cuff, 2 * Math.acos(Math.min(1, Math.abs(cuff.quaternion.w))))
  }
  assert.ok(worst.sleeve > 0.03 && worst.sleeve <= FLOW.sleeve.most * 1.02, `the sleeve comes after the arm (${worst.sleeve.toFixed(3)})`)
  assert.ok(worst.cuff > 0.03 && worst.cuff <= FLOW.cuff.most * 1.02, `the cuff after the sleeve (${worst.cuff.toFixed(3)})`)
  assert.ok(root.userData.flowU.value.y > 0, 'and folds go through it')
  assert.equal(ClothFlow.find(new THREE.Group()), null, 'nothing loose, nothing to do')
}
console.log('cloth-flow: ok')
