// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/character/secondary-motion/secondary-motion.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { STYLES } from '../terms.ts'
import { BREEZE, HAIR_BONE, MOTION, STRANDS, SecondaryRig, Strand, addHairBone, breezeAt, clampSpring, makeSpring, softLimit, stepSpring, strandFor, type StrandKind } from './index.ts'

const KINDS = Object.keys(STRANDS) as StrandKind[]
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`)

// ---- the spring: the same at every frame rate, never faster than it was pushed
{
  const run = (fps: number, seconds: number): number[] => {
    const s = makeSpring()
    const at: number[] = []
    for (let i = 1; i <= fps * seconds; i++) {
      stepSpring(s, i / fps <= 0.5 ? 1 : 0, 10, 0.3, 1 / fps)
      if (i % (fps / 10) === 0) at.push(s.x)
    }
    return at
  }
  const [a, b, c] = [30, 60, 120].map((f) => run(f, 4))
  a.forEach((x, i) => {
    near(x, b[i], 1e-9, `30 and 60 fps at ${(i + 1) / 10} s`)
    near(x, c[i], 1e-9, `30 and 120 fps at ${(i + 1) / 10} s`)
  })
  assert.ok(Math.max(...a.map(Math.abs)) < 1.5, 'it overshoots, but no further than a damped spring does')
  near(a[a.length - 1], 0, 1e-3, 'it comes to rest')
}
// stiff, hardly damped, at frames far too long for it: an ordinary integrator explodes here
for (const fps of [5, 15, 30, 60]) {
  const s = makeSpring()
  s.v = 50
  let most = 0
  for (let i = 0; i < fps * 30; i++) {
    stepSpring(s, 0, 90, 0.05, 1 / fps)
    most = Math.max(most, Math.abs(s.x))
  }
  assert.ok(most <= 50 / 90 + 1e-6, `${fps} fps: energy never grows (${most})`)
  near(s.x, 0, 1e-6, `${fps} fps: at rest`)
}
// no time, time backwards: nothing moves
{
  const s = { x: 0.3, v: 2 }
  for (const dt of [0, -1, NaN]) stepSpring(s, 1, 10, 0.3, dt)
  assert.deepEqual(s, { x: 0.3, v: 2 })
}

// ---- limits
{
  const s = { x: 3, v: 5 }
  clampSpring(s, -0.1, 0.5)
  assert.deepEqual(s, { x: 0.5, v: 0 }, 'stopped at the end')
  s.v = -2
  clampSpring(s, -0.1, 0.5)
  assert.deepEqual(s, { x: 0.5, v: -2 }, 'free to swing back')
  s.x = -9
  clampSpring(s, -0.1, 0.5)
  assert.deepEqual(s, { x: -0.1, v: 0 })
  for (const bad of [NaN, Infinity]) {
    s.x = bad
    clampSpring(s, -0.1, 0.5)
    assert.deepEqual(s, { x: 0, v: 0 }, 'a broken number is put right')
  }
  near(softLimit(0.01, -0.1, 0.5), 0.01, 1e-4, 'small swings are left as they are')
  assert.ok(softLimit(1e9, -0.1, 0.5) <= 0.5 && softLimit(-1e9, -0.1, 0.5) >= -0.1)
  assert.equal(softLimit(-1, 0, 0.5), 0)
}
for (const k of KINDS) {
  const p = STRANDS[k]
  assert.ok(p.into <= 0.06 && p.into < p.out / 4, `${k}: hardly anything toward the body`)
  assert.ok(p.damp > 0.2 && p.damp < 1, `${k}: damped`)
}

// ---- a strand carried about. The body faces +z; this one hangs at its back.
const OUT = [0, 0, -1]
const SIDE = [-1, 0, 0]
const DOWN = [0, -1, 0]
const STILL = [0, 0, 0]
type Path = (t: number) => { at: number[]; turn?: number }
/** Carry a strand along a path; `turn`: the body turned over forward (radians), about the hips. */
function carry(kind: StrandKind, fps: number, seconds: number, path: Path, air = STILL): { at: { out: number; side: number }[]; most: number; least: number; wide: number } {
  const s = new Strand(kind)
  const at = []
  let [most, least, wide] = [0, 0, 0]
  const rot = (v: number[], a: number): number[] => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)]
  for (let i = 0; i <= Math.round(fps * seconds); i++) {
    const p = path(i / fps)
    const a = p.turn ?? 0
    const arm = rot([0, -0.5, -0.15], a)
    s.step(1 / fps, p.at.map((x, k) => x + arm[k]), rot(OUT, a), SIDE, rot(DOWN, a), air)
    assert.ok(Number.isFinite(s.out.x) && Number.isFinite(s.side.x), `${kind} at ${fps} fps: a number`)
    most = Math.max(most, s.out.x)
    least = Math.min(least, s.out.x)
    wide = Math.max(wide, Math.abs(s.side.x))
    at.push({ out: s.out.x, side: s.side.x })
  }
  return { at, most, least, wide }
}
const run: Path = (t) => ({ at: [0, 1, 7 * Math.max(0, t - 0.2)] })
const jump: Path = (t) => ({ at: [0, 1 + Math.max(0, 6 * t - 9.8 * t * t), 0] })
const backflip: Path = (t) => ({ at: [0, 1 + Math.max(0, 5 * t - 7.6 * t * t), -3 * Math.min(t, 0.66)], turn: -Math.PI * 2 * Math.min(1, t / 0.66) })
const sideflip: Path = (t) => ({ at: [4 * Math.min(t, 0.66), 1 + Math.max(0, 5 * t - 7.6 * t * t), 0] })
const kick: Path = (t) => ({ at: [0, 1 + 0.5 * Math.max(0, Math.sin(t * 12)), 0.7 * Math.max(0, Math.sin(t * 12))] })
const mad: Path = (t) => ({ at: [Math.sin(t * 91) * 1.2, 1 + Math.cos(t * 133), Math.sin(t * 77)], turn: t * 40 })

for (const kind of KINDS) {
  const p = STRANDS[kind]
  for (const [name, path] of Object.entries({ run, jump, backflip, sideflip, kick, mad }))
    for (const fps of [30, 60]) {
      const r = carry(kind, fps, 2, path, name === 'mad' ? [80, -60, 90] : STILL)
      assert.ok(r.most <= p.out && r.least >= -p.into && r.wide <= p.side, `${kind}, ${name}, ${fps} fps: within its limits`)
    }
  // a run: trails behind, and the frame rate makes no difference to see (half a degree or two)
  const [a, b] = [carry(kind, 30, 2, run), carry(kind, 60, 2, run)]
  assert.ok(a.at[45].out > p.out * 0.2, `${kind}: trails behind a runner (${a.at[45].out})`)
  a.at.forEach((x, i) => i > 12 && near(x.out, b.at[i * 2].out, 0.12 * p.out + 0.005, `${kind}: a run at 30 and at 60 fps, ${i / 30} s`))
  // and at rest again
  const stop = carry(kind, 60, 6, (t) => ({ at: [0, 1, 7 * Math.min(1, t)] }))
  assert.ok(stop.most > 0.01, `${kind}: moved`)
  near(stop.at[stop.at.length - 1].out, 0, 0.002, `${kind}: hangs still in still air`)
}
// a jump and a kick can be seen in a robe's hem and in the hair; a side flip throws them sideways
for (const kind of ['hem', 'sash', 'hair', 'cloak'] as const) {
  for (const path of [jump, kick, backflip]) assert.ok(carry(kind, 60, 1, path).most > 0.02, `${kind} answers`)
  assert.ok(carry(kind, 60, 1, sideflip).wide > 0.03, `${kind} answers to the side`)
}

// ---- teleports, respawns, pauses, broken numbers
for (const kind of KINDS)
  for (const fps of [30, 60]) {
    const s = new Strand(kind)
    const go = (x: number, z: number, dt = 1 / fps): void => s.step(dt, [x, 1, z], OUT, SIDE, DOWN, STILL)
    for (let i = 0; i < fps; i++) go(0, (i / fps) * 7)
    assert.ok(s.out.x > 0)
    go(300, -80)
    assert.equal(s.out.x, 0, `${kind}: at rest where it was put`)
    go(300, -80)
    near(s.out.x, 0, 1e-3, `${kind}: and it stays so: the leap was no push`)
    for (let i = 0; i < fps; i++) go(300, -80 + (i / fps) * 7)
    go(300, -73, MOTION.pause + 0.1)
    assert.equal(s.out.x, 0, `${kind}: a pause starts it afresh`)
    for (let i = 0; i < fps; i++) go(300, -73 + (i / fps) * 7)
    go(NaN, 0)
    assert.equal(s.out.x, 0)
    go(0, 0)
    go(0, 0.05)
    assert.ok(Number.isFinite(s.out.x), `${kind}: broken numbers do not stay`)
    // the fastest the game carries anybody is no teleport
    s.reset()
    for (let i = 0; i < fps; i++) go(0, (i / fps) * 25)
    assert.ok(s.out.x > 0.01, `${kind}: a dash is not a leap`)
  }

// ---- each style's own air
{
  const a = [0, 0, 0]
  const power = Object.fromEntries(STYLES.map((s) => {
    let sum = 0
    for (let t = 0; t < 20; t += 0.05) {
      breezeAt(s, t, 1, a)
      const v = Math.hypot(...a)
      assert.ok(v < 5, `${s}: a breeze`)
      sum += v / 400
    }
    return [s, sum]
  }))
  assert.ok(power.gale > power.flame && power.flame > power.stone, 'wind moves Gale the most, Stone the least')
  assert.ok(BREEZE.stone.weight > BREEZE.gale.weight)
}

// ---- on a body
assert.deepEqual(strandFor('skirt_back_r')?.kind, 'robe')
assert.deepEqual(['hem_front_l', 'hood', 'cloak_02', 'sash_l', HAIR_BONE, 'spine_01'].map((n) => strandFor(n)?.kind ?? null), ['hem', 'hood', 'cloak', 'sash', 'hair', null])

function body(): { root: THREE.Group; bones: THREE.Bone[]; meshes: THREE.SkinnedMesh[]; bone: (n: string) => THREE.Bone } {
  const root = new THREE.Group()
  const bones: THREE.Bone[] = []
  const add = (name: string, parent: THREE.Object3D, x: number, y: number, z = 0): THREE.Bone => {
    const b = new THREE.Bone()
    b.name = name
    b.position.set(x, y, z)
    parent.add(b)
    bones.push(b)
    return b
  }
  const hips = add('pelvis', root, 0, 0.95)
  const head = add('Head', hips, 0, 0.65)
  for (const [s, x] of [['l', 0.1], ['r', -0.1]] as const) {
    const thigh = add(`thigh_${s}`, hips, x, 0)
    const calf = add(`calf_${s}`, thigh, 0, -0.42)
    for (const f of ['front', 'back']) {
      add(`skirt_${f}_${s}`, thigh, 0, 0, f === 'front' ? 0.08 : -0.08)
      add(`hem_${f}_${s}`, calf, 0, 0, f === 'front' ? 0.08 : -0.08)
    }
  }
  root.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton(bones)
  const mesh = (name: string, points: number[][], joint: number): THREE.SkinnedMesh => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(points.flatMap(() => [joint, 0, 0, 0]), 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(points.flatMap(() => [1, 0, 0, 0]), 4))
    const m = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial())
    m.name = name
    root.add(m)
    m.bind(skeleton, new THREE.Matrix4())
    return m
  }
  const hair: number[][] = []
  for (let i = 0; i < 60; i++) hair.push([Math.sin(i) * (0.08 + (i % 6) * 0.01), 1.65 + (i % 5) * 0.02, -0.02 + Math.cos(i) * (0.08 + (i % 6) * 0.01)])
  const meshes = [mesh('Hair_Short', hair, bones.indexOf(head)), mesh('Body', [[0, 1, 0.1], [0, 1.2, 0.1], [0.1, 1, 0.1]], 0)]
  return { root, bones, meshes, bone: (n) => root.getObjectByName(n) as THREE.Bone }
}

// hair: a bone of its own, and not a hair out of place
{
  const b = body()
  const shape = (): THREE.Vector3[] => {
    b.root.updateMatrixWorld(true)
    const m = b.meshes[0]
    return Array.from({ length: 60 }, (_, i) => m.getVertexPosition(i, new THREE.Vector3()))
  }
  const before = shape()
  assert.ok(addHairBone(b.meshes))
  assert.ok(!addHairBone(b.meshes), 'only once')
  shape().forEach((p, i) => assert.ok(p.distanceTo(before[i]) < 1e-6, 'the same head of hair'))
  assert.equal(b.meshes[0].skeleton, b.meshes[1].skeleton, 'still one skeleton for the whole body')
  const w = b.meshes[0].geometry.getAttribute('skinWeight')
  for (let i = 0; i < 60; i++) near(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i), 1, 1e-6, 'weights add up')
  b.bone(HAIR_BONE).rotateX(0.2)
  const moved = shape().map((p, i) => p.distanceTo(before[i]))
  assert.ok(Math.max(...moved) > 0.005 && Math.min(...moved) < 1e-6 && Math.max(...moved) < 0.04, 'the tips move, the roots do not')
}

// the rig: it adds to whatever pose it finds, never to its own swing of the frame before
{
  const b = body()
  addHairBone(b.meshes)
  const rig = SecondaryRig.find(b.root, 'tide')!
  assert.equal(rig.count, 9)
  const mine = rig.swings.map((s) => b.bone(s.name))
  const pose = mine.map((_, i) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.05 * i))
  const angle = (): number => Math.max(...mine.map((m, i) => m.quaternion.angleTo(pose[i])))
  for (const posed of [true, false]) {
    // `posed`: the animation writes the bones every frame; else they are left as they were (a body the clips do not move)
    mine.forEach((m, i) => m.quaternion.copy(pose[i]))
    rig.reset()
    let most = 0
    for (let i = 0; i < 600; i++) {
      if (posed) mine.forEach((m, k) => m.quaternion.copy(pose[k]))
      b.root.position.z += 7 / 60
      b.root.updateMatrixWorld(true)
      rig.update(1 / 60, { x: 3, z: 1 })
      most = Math.max(most, angle())
    }
    assert.ok(most > 0.08 && most < 0.45, `swings, and does not wind itself up (${most})`)
    rig.reset()
    if (!posed) near(angle(), 0, 1e-6, 'reset puts the pose back')
  }
  // cloth goes behind a runner: the back panel's end moves back, away from the legs
  for (let i = 0; i < 60; i++) {
    b.root.position.z += 7 / 60
    b.root.updateMatrixWorld(true)
    rig.update(1 / 60, { x: 0, z: 0 })
  }
  const back = b.bone('hem_back_l')
  b.root.updateMatrixWorld(true)
  const low = back.localToWorld(new THREE.Vector3(0, -0.3, 0)).sub(back.getWorldPosition(new THREE.Vector3()))
  assert.ok(low.z < -0.02, `the hem at the back trails (${low.z})`)
  const front = rig.swings.find((s) => s.name === 'hem_front_l')!
  assert.ok(front.out >= -STRANDS.hem.into, 'the one in front is held off the shins')
  // put somewhere else
  b.root.position.set(200, 0, -90)
  b.root.updateMatrixWorld(true)
  rig.update(1 / 60, { x: 0, z: 0 })
  assert.ok(rig.swings.every((s) => s.out === 0 && s.side === 0), 'a respawn: everything hangs')
}
// bones another system swings are left to it, and a body without any of this is no trouble
{
  const b = body()
  b.bone('hem_back_l').userData.hang = {}
  b.bone('skirt_back_l').userData.cloth = true
  assert.equal(SecondaryRig.find(b.root, 'stone')!.count, 6)
  assert.equal(SecondaryRig.find(new THREE.Group(), 'stone'), null)
}
console.log('secondary-motion: ok')
