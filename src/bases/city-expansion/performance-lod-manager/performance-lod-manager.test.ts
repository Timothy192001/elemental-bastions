// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/performance-lod-manager/performance-lod-manager.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {
  BUDGET, CITY_TIERS, CityLodController, FrameBudgetMonitor, InstancedPropBatcher, LOD, LOD_RANGES, createCityPerformance, deviceBudget, easeRanges,
  kindFromModels, partsOf, presence, type CityTier, type FrameBudgetOptions, type LodRanges, type PropSpot,
} from './index.ts'

// ---- ranges: each tier reaches less far than the one before; presence falls evenly and never rises with distance
for (let i = 1; i < CITY_TIERS.length; i++) {
  const [a, b] = [LOD_RANGES[CITY_TIERS[i - 1]], LOD_RANGES[CITY_TIERS[i]]]
  for (const k of Object.keys(a) as (keyof LodRanges)[]) assert.ok(b[k] < a[k], k)
}
let was = 1
for (let d = 0; d <= 60; d += 0.05) {
  const k = presence(d, 50)
  assert.ok(k <= was && was - k < 0.09, `no jump at ${d}`)
  if (d < 50 * (1 - LOD.fade)) assert.equal(k, 1)
  was = k
}
assert.equal(presence(50, 50), 0)
assert.equal(presence(1e6, Infinity), 1)
assert.equal(presence(0, 0), 0)
const eased = { ...LOD_RANGES.high }
let steps = 0
while (easeRanges(eased, 'mobile', 1 / 60)) steps++
assert.deepEqual(eased, LOD_RANGES.mobile)
assert.ok(steps > 60 && steps < 240, `eases over a second or more (${steps} frames)`)

// ---- the monitor
interface Run { m: FrameBudgetMonitor; changes: { at: number; tier: CityTier }[]; play(seconds: number, frame: (tier: CityTier) => number): void }
function run(o: FrameBudgetOptions): Run {
  const m = new FrameBudgetMonitor(o)
  let t = 0
  const changes: Run['changes'] = []
  m.onChange((tier) => changes.push({ at: t, tier }))
  return {
    m, changes,
    play(seconds, frame) {
      for (const end = t + seconds; t < end;) {
        const dt = frame(m.tier) / 1000
        t += dt
        m.frame(dt)
      }
    },
  }
}
// a good device holds its tier through jitter, single slow frames, a load and a hidden tab
const good = run({ start: 'high' })
let n = 0
good.play(120, () => (++n % 90 === 0 ? 45 : n % 700 === 0 ? 3000 : 16.7 + Math.sin(n) * 2))
assert.equal(good.changes.length, 0)
// ... and rises to the best from the middle, one tier, not at once
const rise = run({ start: 'medium' })
rise.play(60, () => 16.7)
assert.deepEqual(rise.changes.map((c) => c.tier), ['high'])
assert.ok(rise.changes[0].at > BUDGET.upFor)
// a phone never goes over `best`
const phone = run({ start: 'mobile', best: 'medium' })
phone.play(120, () => 8.3)
assert.deepEqual(phone.changes.map((c) => c.tier), ['medium'])
// a device too slow for `high` comes down in a few seconds, tier by tier, and what it can hold it keeps
const slow = run({ start: 'high' })
slow.play(8, (t) => ({ high: 34, medium: 25, mobile: 16 })[t])
assert.deepEqual(slow.changes.map((c) => c.tier), ['medium', 'mobile'])
assert.ok(slow.changes[1].at - slow.changes[0].at > BUDGET.settle, 'one step is judged before the next')
// one that holds `medium` only does not see-saw: the tries grow rarer
const edge = run({ start: 'high' })
edge.play(600, (t) => (t === 'high' ? 28 : 16.6))
const tries = edge.changes.filter((c) => c.tier === 'high').map((c) => c.at)
assert.ok(edge.changes.length <= 12, `${edge.changes.length} changes in ten minutes`)
for (let i = 2; i < tries.length; i++) assert.ok(tries[i] - tries[i - 1] > (tries[i - 1] - tries[i - 2]) * 1.5 || tries[i] - tries[i - 1] > BUDGET.upMost)
// 30 frames a second whatever is drawn: the city keeps its looks, and the tries to do better grow rarer too
const capped = run({ start: 'high' })
capped.play(12, () => 33.3)
assert.equal(capped.m.tier, 'high')
assert.ok(Math.abs(capped.m.fps - 30) < 1)
capped.play(600, () => 33.3)
assert.ok(capped.changes.length <= 15, `${capped.changes.length}`)
// a tier by hand stays; let go, it is the frames' again
const hand = run({ start: 'medium', best: 'medium' })
hand.m.lock('high')
hand.play(20, () => 50)
assert.equal(hand.m.tier, 'high')
hand.m.lock(null)
assert.equal(hand.m.tier, 'medium', 'back within its bounds')
hand.play(6, (t) => (t === 'mobile' ? 16 : 40))
assert.equal(hand.m.tier, 'mobile')
for (const bad of [NaN, 0, -1, Infinity]) hand.m.frame(bad)
assert.ok(Number.isFinite(hand.m.fps))
assert.equal(deviceBudget().start, 'medium')

// ---- the batcher
const box = (s: number, h = s): THREE.BufferGeometry => new THREE.BoxGeometry(s, h, s).translate(0, h / 2, 0)
const wood = new THREE.MeshStandardMaterial()
const fire = new THREE.MeshBasicMaterial()
const kinds = {
  torch: { near: [{ geometry: box(0.2, 2), material: wood }, { geometry: box(0.1), material: fire, shadow: false }], far: [{ geometry: box(0.2, 2), material: wood }] },
  crate: { near: [{ geometry: box(1), material: wood }], reach: 'micro' as const },
  merlon: { near: [{ geometry: box(1.2), material: wood }], reach: 'structure' as const },
}
const spots: PropSpot[] = []
for (let i = 0; i < 1500; i++) spots.push({ kind: ['torch', 'crate', 'merlon'][i % 3], x: (i % 40) * 6 - 117, z: Math.floor(i / 40) * 6 - 111, yaw: i, tint: i % 3 === 1 ? 0xff8800 : undefined })
const batch = new InstancedPropBatcher({ kinds, spots })
const meshes = batch.group.children as THREE.InstancedMesh[]
assert.equal(meshes.length, 5, 'one mesh for each kind, level and part')
const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 500)
const look = (x: number, z: number, tx: number, tz: number): void => {
  camera.position.set(x, 1.7, z)
  camera.lookAt(tx, 1.7, tz)
  camera.updateMatrixWorld()
}
look(0, 0, 0, -10)
const R = LOD_RANGES.medium
batch.update(camera, R)
const named = (m: string): THREE.InstancedMesh[] => meshes.filter((o) => o.name === m)
/** Everything drawn: its place and size, and whether it is among the casters. */
function drawn(m: THREE.InstancedMesh): { x: number; z: number; size: number; d: number; casts: boolean }[] {
  const full = m.count
  m.onBeforeShadow(null as never, m as never, camera, camera, m.geometry, m.material as THREE.Material, null as never)
  const casting = m.count
  m.onAfterShadow(null as never, m as never, camera, camera, m.geometry, m.material as THREE.Material, null as never)
  assert.equal(m.count, full, 'the shadow pass leaves the count as it was')
  return Array.from({ length: full }, (_, i) => {
    const e = m.instanceMatrix.array.slice(i * 16, i * 16 + 16)
    return { x: e[12], z: e[14], size: Math.hypot(e[0], e[1], e[2]), d: Math.hypot(e[12] - camera.position.x, camera.position.y, e[14] - camera.position.z), casts: i < casting }
  })
}
const slackest = 3
for (const p of drawn(named('crate:near')[0])) assert.ok(p.d < R.micro + slackest && p.size > 0 && p.size < 1.0001)
for (const p of drawn(named('torch:near')[0])) assert.ok(p.d < R.detail + slackest)
for (const p of drawn(named('torch:far')[0])) assert.ok(p.d > R.detail && p.d < R.prop + slackest)
for (const m of meshes) for (const p of drawn(m)) {
  assert.equal(p.casts, p.d < R.shadow + slackest && (p.casts || p.d < R.shadow), 'casters are the near ones')
  if (p.z > camera.position.z + 25) assert.ok(p.casts, 'what is behind the camera and casts nothing is left out')
}
// everything in the picture is there: nothing the camera sees in range has been culled
const crates = drawn(named('crate:near')[0])
const seen = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse))
for (const s of spots) {
  if (s.kind !== 'crate' || !seen.containsPoint(new THREE.Vector3(s.x, 0.5, s.z)) || Math.hypot(s.x, 1.7, s.z) > R.micro) continue
  assert.ok(crates.some((p) => Math.abs(p.x - s.x) < 1e-3 && Math.abs(p.z - s.z) < 1e-3), `crate at ${s.x}, ${s.z}`)
}
assert.ok(drawn(named('merlon:near')[0]).some((p) => p.d > 100), 'the wall tops never go')
assert.equal(named('torch:near')[1].castShadow, false, 'a flame throws no shadow')
assert.ok(named('crate:near')[0].instanceColor && !named('merlon:near')[0].instanceColor)
const part = batch.stats()
assert.ok(part.drawCalls <= 5 && part.drawn < 1500 && part.casting < part.drawn)
// a still camera sends nothing; a step does; only what is drawn is sent
const version = (): number => meshes.reduce((v, m) => v + m.instanceMatrix.version, 0)
const before = version()
batch.update(camera, R)
look(0.2, 0, 0.2, -10)
batch.update(camera, R)
assert.equal(version(), before)
look(8, 5, 0, -10)
batch.update(camera, R)
assert.ok(version() > before)
for (const m of meshes) if (m.count) assert.deepEqual(m.instanceMatrix.updateRanges, [{ start: 0, count: m.count * 16 }])
// phones: no shadows, less of everything, the same meshes
batch.update(camera, LOD_RANGES.high)
const high = batch.stats()
batch.update(camera, LOD_RANGES.mobile)
const mobile = batch.stats()
assert.equal(mobile.casting, 0)
assert.ok(meshes.every((m) => !m.castShadow))
assert.ok(mobile.triangles < high.triangles)
assert.deepEqual(batch.group.children, meshes)
// the group may stand and turn anywhere
batch.group.position.set(500, 3, -200)
batch.group.rotation.y = 1.1
batch.group.updateMatrixWorld()
const spun = new THREE.Object3D()
batch.group.add(camera)
look(8, 5, 0, -10)
camera.updateWorldMatrix(true, false)
batch.update(camera, R)
batch.group.remove(camera)
batch.group.position.set(0, 0, 0)
batch.group.rotation.y = 0
look(8, 5, 0, -10)
const moved = batch.stats()
batch.update(camera, LOD_RANGES.high)
batch.update(camera, R)
const home = batch.stats()
assert.ok(Math.abs(moved.drawn - home.drawn) <= 3, `${moved.drawn} ${home.drawn}`)
assert.throws(() => new InstancedPropBatcher({ kinds, spots: [{ kind: 'toString', x: 0, z: 0 }] }))
batch.group.add(spun)

// ---- models into parts
const stall = new THREE.Group()
stall.position.set(40, 0, 0) // (its own place does not count)
for (const x of [-1, 1]) {
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2, 0.1), wood)
  post.position.set(x, 1, 0)
  stall.add(post)
}
stall.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 1), fire))
const parts = partsOf(stall)
assert.equal(parts.length, 2)
parts[0].geometry.computeBoundingBox()
assert.ok(Math.abs(parts[0].geometry.boundingBox!.min.x + 1.05) < 1e-6 && Math.abs(parts[0].geometry.boundingBox!.max.y - 2) < 1e-6)
let freed = 0
const kind = kindFromModels(stall)
for (const p of kind.near) p.geometry.addEventListener('dispose', () => freed++)
const stalls = new InstancedPropBatcher({ kinds: { stall: kind }, spots: [{ kind: 'stall', x: 0, z: 0 }] })
stalls.dispose()
stalls.dispose()
assert.equal(freed, 2)
const twisted = new THREE.Mesh(new THREE.BoxGeometry(), wood)
twisted.scale.x = -1
assert.throws(() => partsOf(new THREE.Group().add(twisted)))

// ---- the controller
const scene = new THREE.Scene()
const pot = new THREE.Mesh(box(0.5), wood)
pot.position.set(0, 0, -30)
pot.scale.setScalar(2)
const house = new THREE.Group()
const wall = new THREE.Mesh(box(6), wood)
const pane = new THREE.Mesh(box(1), wood)
wall.castShadow = true
house.add(wall, pane)
house.position.set(0, 0, -40)
scene.add(pot, house)
scene.updateMatrixWorld()
const lod = new CityLodController('high')
lod.addObject(pot)
lod.addShadow(house)
const calls: [number, number][] = []
lod.addAnimated({ x: 0, z: -30, update: (dt, amount) => calls.push([dt, amount]) })
lod.addBatch(batch)
look(0, 0, 0, -10)
lod.update(1 / 60, camera)
assert.ok(pot.visible && pot.scale.x === 2 && wall.castShadow)
// down to `mobile`: the pot shrinks away over many frames, never a jump
lod.setTier('mobile')
let last = 2
let frames = 0
while (pot.visible && frames < 600) {
  frames++
  lod.update(1 / 60, camera)
  if (!pot.visible) break
  assert.ok(pot.scale.x <= last && last - pot.scale.x < 0.6)
  last = pot.scale.x
}
assert.ok(frames > 10 && frames < 200, `${frames} frames`)
for (let i = 0; i < 200; i++) lod.update(1 / 60, camera)
assert.deepEqual(lod.ranges, LOD_RANGES.mobile)
assert.equal(wall.castShadow, false)
// what moves is put to rest once, then left alone
assert.equal(calls[calls.length - 1][1], 0)
const resting = calls.length
for (let i = 0; i < 30; i++) lod.update(1 / 60, camera)
assert.equal(calls.length, resting)
assert.equal(lod.stats().moving, 0)
// near by it moves again, at a third of the frames, and no time is lost
look(0, -14, 0, -30)
lod.update(1 / 60, camera)
const at = calls.length
for (let i = 0; i < 60; i++) lod.update(1 / 60, camera)
assert.equal(calls.length - at, 20)
assert.ok(Math.abs(calls.slice(at).reduce((t, c) => t + c[0], 0) - 1) < 0.06)
assert.ok(pot.visible && pot.scale.x === 2)
assert.ok(lod.stats().props === 1500 && lod.stats().tier === 'mobile')
look(0, 100, 0, -10)
lod.update(1 / 60, camera)
assert.equal(pot.visible, false)
lod.dispose()
assert.ok(pot.visible && pot.scale.x === 2 && wall.castShadow && !pane.castShadow, 'left as it was found')

// ---- both together
const city = createCityPerformance({ start: 'high' })
city.lod.addBatch(batch)
for (let i = 0; i < 200; i++) city.update(0.04, camera)
assert.ok(city.lod.tier !== 'high' && city.lod.tier === city.monitor.tier)
city.dispose()
batch.dispose()

console.log('performance-lod-manager ok')
