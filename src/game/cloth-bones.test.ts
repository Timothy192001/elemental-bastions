// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/cloth-bones.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { ClothRig, addClothBones } from './cloth-bones.ts'

/** Two legs and a coat to the shins, hung on the legs or (`own`) on cloth bones lying the other way round on them. */
function figure(own: boolean): { root: THREE.Group; coat: THREE.SkinnedMesh; skeleton: () => THREE.Skeleton } {
  const root = new THREE.Group()
  const bones: THREE.Bone[] = []
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, flip = false): THREE.Bone => {
    const b = new THREE.Bone()
    b.name = name
    b.position.set(x, y, 0)
    if (flip) b.quaternion.set(1, 0, 0, 0)
    parent.add(b)
    bones.push(b)
    return b
  }
  const hips = bone('pelvis', root, 0, 1)
  for (const [s, x] of [['l', 0.1], ['r', -0.1]] as const) {
    const thigh = bone(`thigh_${s}`, hips, x, 0)
    const calf = bone(`calf_${s}`, thigh, 0, -0.5)
    if (own) {
      bone(`skirt_front_${s}`, thigh, 0, 0, true)
      bone(`hem_front_${s}`, calf, 0, 0, true)
    }
  }
  const at = (n: string): number => bones.findIndex((b) => b.name === n)
  const pos: number[] = []
  const joints: number[] = []
  const weights: number[] = []
  for (const s of ['l', 'r']) for (let y = 0.95; y > 0.2; y -= 0.05) {
    pos.push(s === 'l' ? 0.15 : -0.15, y, 0.1)
    joints.push(at(`${y > 0.5 ? (own ? 'skirt_front' : 'thigh') : own ? 'hem_front' : 'calf'}_${s}`), at('pelvis'), 0, 0)
    weights.push(0.9, 0.1, 0, 0)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4))
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
  const coat = new THREE.SkinnedMesh(g)
  coat.name = 'Coat'
  root.add(coat)
  root.updateMatrixWorld(true)
  coat.bind(new THREE.Skeleton(bones))
  return { root, coat, skeleton: () => coat.skeleton }
}
const spots = (f: ReturnType<typeof figure>): THREE.Vector3[] => {
  f.root.updateMatrixWorld(true)
  return Array.from({ length: f.coat.geometry.getAttribute('position').count }, (_, i) => f.coat.getVertexPosition(i, new THREE.Vector3()))
}
const furthest = (a: THREE.Vector3[], b: THREE.Vector3[]): number => a.reduce((m, p, i) => Math.max(m, p.distanceTo(b[i])), 0)

const went: number[] = []
for (const own of [false, true]) {
  const f = figure(own)
  const before = spots(f)
  assert.ok(addClothBones(f.skeleton(), [f.coat]) >= 4, `the coat hangs on swinging bones (own bones: ${own})`)
  assert.ok(furthest(before, spots(f)) < 1e-5, 'and looks as it was made while nothing swings')
  assert.equal(addClothBones(f.skeleton(), [f.coat]), 0, 'only once')
  // the body sets off along +z: the hem stays behind
  const rig = ClothRig.find(f.root)!
  const air = new THREE.Vector3()
  let late = 0
  for (let i = 0; i < 12; i++) {
    f.root.position.z += i * 0.01
    f.root.updateMatrixWorld(true)
    rig.update(1 / 60, air)
    f.coat.skeleton.update()
    const hem = f.coat.getVertexPosition(before.length - 1, new THREE.Vector3())
    late = Math.min(late, hem.z - before[before.length - 1].z)
  }
  assert.ok(late < -0.01, `the hem trails by ${(late * 100).toFixed(1)} cm (own bones: ${own})`)
  went.push(late)
}
// a coat that its clips swing too is swung less on top of that
assert.ok(went[1] > went[0] * 0.75 && went[1] < went[0] * 0.25, `${went}`)

// a body that goes over in a flip leaves the hem behind; it swings on as the turn ends, and hangs still again
{
  const f = figure(false)
  addClothBones(f.skeleton(), [f.coat])
  const rig = ClothRig.find(f.root)!
  const air = new THREE.Vector3()
  const flip = { axis: new THREE.Vector3(1, 0, 0), rate: 0, up: 1 }
  const inv = new THREE.Matrix4()
  const hem = (): THREE.Vector3 => {
    f.root.updateMatrixWorld(true)
    rig.update(1 / 60, air, flip)
    f.coat.skeleton.update()
    // (as the body itself sees it)
    return f.coat.getVertexPosition(14, new THREE.Vector3()).applyMatrix4(inv.copy(f.coat.matrixWorld).invert().multiply(f.root.matrixWorld))
  }
  const still = hem()
  let most = 0
  for (let i = 0; i < 40; i++) {
    const ang = (i / 40) * Math.PI * 2
    f.root.rotation.x = ang
    flip.rate = (Math.PI * 2) / (40 / 60)
    flip.up = Math.cos(ang)
    most = Math.max(most, hem().distanceTo(still))
  }
  assert.ok(most > 0.05 && most < 0.5, `the hem is left behind by ${(most * 100).toFixed(0)} cm`)
  f.root.rotation.x = 0
  flip.rate = 0
  flip.up = 1
  for (let i = 0; i < 120; i++) hem()
  assert.ok(hem().distanceTo(still) < 0.01, 'and hangs still again')
}
console.log('cloth-bones ok')
