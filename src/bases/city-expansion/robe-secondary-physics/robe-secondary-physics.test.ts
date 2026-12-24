// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/robe-secondary-physics/robe-secondary-physics.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import {
  BODY, CITY_WINDS, ClothChainBuilder, RAMPART_WIND, ROBE_LINKS, RobeMotion, SOLVER, WindRampartField, rampartExposure, type ClothSpringChains,
} from './index.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} against ${b}`)

// ---- the solver: one panel of two links behind a leg, carried about
interface Rig {
  s: ClothSpringChains
  pose(x: number, y: number, z: number, yaw?: number, pitch?: number): void
}
const CLEAR = 0.1
function panel(): Rig {
  const b = new ClothChainBuilder()
  const { first } = b.chain({ links: [ROBE_LINKS.skirt, ROBE_LINKS.hem] })
  const leg = b.capsule(CLEAR)
  b.avoid(first + 1, leg)
  b.avoid(first + 2, leg)
  const s = b.build()
  const e = new THREE.Euler()
  const v = new THREE.Vector3()
  const set = (to: Float64Array, i: number, x: number, y: number, z: number, at?: readonly number[]): void => {
    v.set(x, y, z).applyEuler(e)
    to[i] = v.x + (at?.[0] ?? 0)
    to[i + 1] = v.y + (at?.[1] ?? 0)
    to[i + 2] = v.z + (at?.[2] ?? 0)
  }
  return {
    s,
    pose(x, y, z, yaw = 0, pitch = 0) {
      e.set(pitch, yaw, 0, 'YXZ')
      const at = [x, y, z]
      set(s.target, 0, 0, 0, -0.04, at)
      set(s.target, 3, 0, -0.32, -0.13, at)
      set(s.target, 6, 0, -0.55, -0.17, at)
      set(s.capsule, 0, 0, 0.05, 0, at)
      set(s.capsule, 3, 0, -0.9, 0, at)
      set(s.out, 0, 0, 0, -1)
      set(s.side, 0, 1, 0, 0)
      set(s.down, 0, 0, -1, 0)
    },
  }
}
const lengthOf = (a: Float64Array, i: number): number => Math.hypot(a[i + 3] - a[i], a[i + 4] - a[i + 1], a[i + 5] - a[i + 2])
/** how far the hem is behind its place in the pose (+z is ahead) */
const behind = (s: ClothSpringChains): number => s.target[8] - s.position[8]

// left alone it hangs exactly where the clip has it
{
  const { s, pose } = panel()
  for (let i = 0; i < 120; i++) {
    pose(3, 1, 2)
    s.step(1 / 60)
  }
  for (let i = 0; i < 9; i++) near(s.position[i], s.target[i], 1e-9, 'at rest')
}

/** Off at 5 m/s after 0.2 s, a stop at 1.4 s: the hem every 0.1 s. */
function run(fps: number): number[] {
  const { s, pose } = panel()
  const seen: number[] = []
  let z = 0
  let v = 0
  for (let f = 1; f <= 2.6 * fps + 1e-6; f++) {
    const t = f / fps
    const dt = 1 / fps
    const to = t > 0.2 && t < 1.4 ? 5 : 0
    const v2 = to + (v - to) * Math.exp(-9 * dt)
    z += to * dt + (v - v2) / 9 + 0 * v
    v = v2
    pose(0, 1, z)
    s.step(dt)
    if (Math.abs((t * 10) % 1) < 1e-6 || Math.abs((t * 10) % 1 - 1) < 1e-6) seen.push(behind(s))
  }
  return seen
}
{
  const at60 = run(60)
  assert.ok(Math.max(...at60.slice(2, 13)) > 0.05, `streams behind a run: ${at60.map((x) => x.toFixed(3))}`)
  assert.ok(Math.max(...at60.slice(2, 13)) < 0.35, 'but stays a robe')
  assert.ok(Math.min(...at60.slice(13, 20)) < at60[12] - 0.05, 'comes home, and past, at the stop')
  near(at60[at60.length - 1], 0, 0.012, 'still again a second later')
  // the same swing whatever the screen's rate
  for (const fps of [30, 120]) run(fps).forEach((x, i) => near(x, at60[i], 0.022, `${fps} frames a second, ${(i + 1) / 10} s`))
}

// whatever is done to it: links keep their length, it stays out of the leg, within reach and finite
{
  const { s, pose } = panel()
  let deep = 0
  let long = 0
  let far = 0
  for (let f = 0; f < 1800; f++) {
    const t = f / 60
    // running in circles, going over in flips, kicking, in a storm that turns about
    pose(Math.sin(t * 2.2) * 3, 1 + Math.abs(Math.sin(t * 3)), Math.cos(t * 1.7) * 3, t * 5, t % 4 > 3 ? (t % 1) * Math.PI * 2 : Math.sin(t * 8) * 0.5)
    s.air[0] = Math.sin(t) * 14
    s.air[2] = Math.cos(t * 1.3) * 14
    s.step(1 / 60)
    for (const i of [0, 3]) long = Math.max(long, Math.abs(lengthOf(s.position, i) / lengthOf(s.target, i) - 1))
    const c = s.capsule
    const line = new THREE.Line3(new THREE.Vector3(c[0], c[1], c[2]), new THREE.Vector3(c[3], c[4], c[5]))
    for (const i of [3, 6]) {
      const p = new THREE.Vector3(s.position[i], s.position[i + 1], s.position[i + 2])
      deep = Math.max(deep, CLEAR - line.closestPointToPoint(p, true, new THREE.Vector3()).distanceTo(p))
    }
    far = Math.max(far, s.offset(2))
  }
  assert.ok(deep < 0.02, `never deep in the leg: ${deep}`)
  assert.ok(long < 0.08, `never stretched: ${long}`)
  assert.ok(far > 0.08 && far < 0.4, `swings, within reach: ${far}`)
}

// a turn on the spot throws it out
{
  const { s, pose } = panel()
  let out = 0
  for (let f = 0; f < 90; f++) {
    pose(0, 1, 0, f > 20 ? (f - 20) * 0.16 : 0)
    s.step(1 / 60)
    out = Math.max(out, Math.hypot(s.position[6], s.position[8]) - Math.hypot(s.target[6], s.target[8]))
  }
  assert.ok(out > 0.015, `flares in a spin: ${out}`)
}

// put somewhere else, a pause, nonsense: at rest at once
{
  const { s, pose } = panel()
  const shake = (): void => {
    for (let f = 0; f < 30; f++) {
      pose(0, 1, Math.sin(f) * 0.1)
      s.step(1 / 60)
    }
    assert.ok(s.offset(2) > 0.001)
  }
  shake()
  pose(20, 1, 0)
  s.step(1 / 60)
  assert.equal(s.offset(2), 0, 'a teleport')
  shake()
  s.step(SOLVER.pause + 0.1)
  assert.equal(s.offset(2), 0, 'a pause')
  shake()
  s.target[4] = NaN
  s.step(1 / 60)
  assert.ok(s.position.every(Number.isFinite), 'nonsense is not drawn')
  pose(0, 1, 0)
  s.step(1 / 60)
  s.step(1 / 60)
  near(s.offset(2), 0, 1e-9, 'and forgotten')
}

// ---- the wind
{
  const H = 7
  near(rampartExposure(0, H), RAMPART_WIND.yard, 1e-9, 'the yard is in the lee')
  near(rampartExposure(H, H), 1, 1e-9, 'the walk is not')
  let last = 0
  for (let y = 0; y <= 30; y += 0.25) {
    const e = rampartExposure(y, H)
    assert.ok(e >= last && e <= 1 + RAMPART_WIND.climbMost, 'more the higher')
    last = e
  }
  /** mean and spread of the air over half a minute */
  const over = (f: WindRampartField, y: number): { mean: number; spread: number; up: number } => {
    const out = [0, 0, 0]
    const all: number[] = []
    let up = 0
    for (let i = 0; i < 1800; i++) {
      f.update(1 / 60)
      f.sample(4, y, 9, 0, out)
      all.push(Math.hypot(out[0], out[2]))
      up += out[1] / 1800
    }
    const mean = all.reduce((a, b) => a + b, 0) / all.length
    return { mean, spread: Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / all.length), up }
  }
  const at = (weather: keyof typeof CITY_WINDS, y: number, strength = 0, reduceMotion = false) => over(new WindRampartField({ weather, strength, reduceMotion, wallHeight: H }), y)
  for (const w of [...FACTION_IDS, 'clear'] as const) {
    const [yard, wall, siege] = [at(w, 0), at(w, H), at(w, H, 1)]
    assert.ok(wall.mean > yard.mean * 2 && wall.spread > yard.spread * 2, `${w}: more wind and more gusts on the wall`)
    assert.ok(siege.mean > wall.mean * 1.5, `${w}: more in a storm`)
    assert.ok(wall.up > yard.up, `${w}: the wall throws it up`)
    assert.ok(siege.mean < 16, `${w}: a wind, not a blast`)
    assert.ok(at(w, H, 1, true).spread < siege.spread / 2, `${w}: calmer for reduced motion`)
  }
  assert.ok(at('gale', H).mean > at('tide', H).mean && at('tide', H).mean > at('clear', H).mean, 'Gale, then Tide, blow hardest')
  // another weather eases in
  const f = new WindRampartField({ weather: 'clear', reduceMotion: true })
  const v = [0, 0, 0]
  f.sample(0, H, 0, 0, v)
  const before = Math.hypot(v[0], v[2])
  f.setWeather('gale', 1)
  f.update(1 / 60)
  f.sample(0, H, 0, 0, v)
  assert.ok(Math.hypot(v[0], v[2]) < before + 0.5, 'no jump')
}

// ---- on a skeleton named and measured like the fighters'
function body(o: { sash?: boolean } = {}): { root: THREE.Group; bone: Map<string, THREE.Bone> } {
  const bone = new Map<string, THREE.Bone>()
  const at = new Map<string, THREE.Vector3>()
  const add = (name: string, parent: string | null, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone()
    b.name = name
    const p = new THREE.Vector3(x, y, z)
    b.position.copy(p).sub(parent ? at.get(parent)! : new THREE.Vector3())
    if (parent) bone.get(parent)!.add(b)
    bone.set(name, b)
    at.set(name, p)
    return b
  }
  add('root', null, 0, 0, 0)
  add('pelvis', 'root', 0, 0.95, -0.04)
  add('spine_03', 'pelvis', 0, 1.31, -0.04)
  add('neck_01', 'spine_03', 0, 1.5, -0.04)
  add('Head', 'neck_01', 0, 1.6, -0.04)
  add('hood', 'Head', 0, 1.6, -0.04)
  add('hair_sway', 'Head', 0, 1.68, -0.05)
  for (const [s, x] of [['l', 0.11], ['r', -0.11]] as const) {
    add(`thigh_${s}`, 'pelvis', x, 0.97, -0.04)
    add(`calf_${s}`, `thigh_${s}`, x, 0.54, -0.04)
    add(`foot_${s}`, `calf_${s}`, x, 0.09, -0.09)
    for (const p of ['front', 'back']) {
      add(`skirt_${p}_${s}`, `thigh_${s}`, x, 0.97, -0.04)
      add(`hem_${p}_${s}`, `calf_${s}`, x, 0.97, -0.04)
    }
  }
  add('skirt_skirt_back_l', 'skirt_back_l', 0, 0.95, -0.04).userData.cloth = { kind: 'skirt', side: 1 }
  if (o.sash !== false) add('sash_skirt_front_r', 'skirt_front_r', 0, 0.95, -0.04).userData.cloth = { kind: 'sash', side: -1 }
  const root = new THREE.Group()
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
  root.add(bone.get('root')!, mesh)
  root.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton([...bone.values()]))
  return { root, bone }
}
const where = (b: THREE.Object3D, p: readonly [number, number, number]): THREE.Vector3 => {
  b.updateWorldMatrix(true, false)
  return new THREE.Vector3(...p).applyMatrix4(b.matrixWorld)
}

{
  const { root, bone } = body()
  let resets = 0
  const robe = RobeMotion.find(root, { faction: 'gale', instead: { reset: () => void resets++ } })!
  assert.ok(robe, 'finds the robe')
  assert.equal(robe.count, 11, 'four panels of two, hood, hair, one tail')
  const hem = bone.get('hem_back_l')!
  const twin = bone.get('skirt_skirt_back_l')!
  const rest = { q: hem.quaternion.clone(), p: hem.position.clone() }
  let most = 0
  let sash = 0
  let gap = 0
  const step = (z: number): void => {
    root.position.z = z
    root.updateMatrixWorld(true)
    twin.quaternion.set(0.5, 0.5, 0.5, 0.5) // (what the lighter layer left there)
    robe.update(1 / 60)
  }
  for (let f = 0; f < 240; f++) {
    step(f * 0.08)
    // the end of the hem, against where the unswung leg would have it; and the two bones still meet at the knee
    const end = where(hem, [0.02, -0.55, -0.16])
    most = Math.max(most, bone.get('pelvis')!.getWorldPosition(new THREE.Vector3()).z - end.z - 0.16)
    gap = Math.max(gap, where(hem, [0.02, -0.32, -0.12]).distanceTo(where(bone.get('skirt_back_l')!, [0.02, -0.32, -0.12])))
    sash = Math.max(sash, 2 * Math.acos(Math.min(1, Math.abs(bone.get('sash_skirt_front_r')!.quaternion.w))))
    assert.ok(twin.quaternion.w === 1, 'nothing swings twice')
  }
  assert.equal(resets, 240, 'the layer it replaces is kept at rest')
  assert.ok(most > 0.03 && most < 0.35, `the hem streams: ${most}`)
  assert.ok(gap < 1e-6, `the coat does not come apart at the knee: ${gap}`)
  assert.ok(sash > 0.1 && sash < 1.1, `so does the sash: ${sash}`)
  // a clip that does not write the bones: our turns never pile up, and `reset` gives them back
  robe.reset()
  assert.ok(hem.quaternion.angleTo(rest.q) < 1e-6 && hem.position.distanceTo(rest.p) < 1e-9, 'the pose is given back')
  robe.enabled = false
  step(0)
  assert.ok(hem.quaternion.angleTo(rest.q) < 1e-6 && twin.quaternion.w === 0.5, 'off is off')
}

// on the wall in Gale's weather more moves than in the yard
{
  const flutter = (y: number): number => {
    const { root } = body()
    root.position.y = y
    root.updateMatrixWorld(true)
    const robe = RobeMotion.find(root, { faction: 'gale', wind: new WindRampartField({ weather: 'gale' }) })!
    let sum = 0
    for (let i = 0; i < 1200; i++) {
      robe.wind.update(1 / 60)
      robe.update(1 / 60)
      for (const s of robe.swings) if (/hem|sash/.test(s.name)) sum += s.off
    }
    return sum
  }
  assert.ok(flutter(7) > flutter(0) * 1.5, 'the ramparts are windy')
}

// no robe, no layer
{
  const root = new THREE.Group()
  const bones = [new THREE.Bone()]
  bones[0].name = 'pelvis'
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
  root.add(bones[0], mesh)
  mesh.bind(new THREE.Skeleton(bones))
  assert.equal(RobeMotion.find(root, { faction: 'stone' }), null)
  assert.equal(RobeMotion.find(new THREE.Group(), { faction: 'stone' }), null)
}

// no garbage of ours: no object, array or vector a frame. (What is left are numbers that V8 puts on the heap for a moment
// when a function it did not fold into its caller returns one: 0.3 to 2.2 kB a frame, by what it folded on that run. So
// the limit is a coarse one: two objects a bone and frame, about 5 kB, are over it; a single small one may not be.)
{
  const heap = (globalThis as unknown as { process?: { memoryUsage(): { heapUsed: number } } }).process
  const { root } = body()
  const robe = RobeMotion.find(root, { faction: 'tide' })!
  const go = (n: number): void => {
    for (let i = 0; i < n; i++) {
      root.position.z += 0.05
      root.updateMatrixWorld(true)
      robe.update(1 / 60)
    }
  }
  go(4000)
  // (many short goes and the middle one: a collection falls into few of them, and shows as less than nothing)
  const each: number[] = []
  for (let k = 0; heap && k < 60; k++) {
    const before = heap.memoryUsage().heapUsed
    go(200)
    const more = (heap.memoryUsage().heapUsed - before) / 200
    if (more >= 0) each.push(more)
  }
  const usual = each.sort((x, y) => x - y)[each.length >> 1]
  assert.ok(!heap || (each.length > 20 && usual < 3500), `allocates ${usual} bytes a frame (${each.length} goes)`)
}

// what is set must make sense
for (const [name, p] of Object.entries(ROBE_LINKS)) {
  assert.ok(p.damp > 0 && p.damp < 1 && p.into < p.out && p.side <= p.out, name)
  assert.ok(p.speed / SOLVER.farRate < 0.5, `${name} is steady at the slower rate`)
}
assert.ok(BODY.rest < 1)
console.log('robe-secondary-physics: ok')
