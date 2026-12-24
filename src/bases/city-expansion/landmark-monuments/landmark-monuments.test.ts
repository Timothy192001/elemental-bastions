import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { BUILDING_IDS, MAX_LEVEL, getBuildingStats } from '../../economy/upgrades/index.ts'
import { inPolygon } from '../../layout/index.ts'
import { FINE_RANGE } from './landmark.ts'
import { LANDMARKS, applyLandmarkBuff, buildFactionLandmark, landmarkBuff, landmarkLevel, placeSolids, type FactionLandmark, type LandmarkLevel } from './index.ts'
import { noiseBytes, surfaceSetsAlive } from './surfaces.ts'

// ---------- when it opens, and what it gives ----------

for (const n of [0, 1, 3, 3.9, NaN, -Infinity]) assert.equal(landmarkLevel(n), null, `locked at ${n}`)
assert.equal(landmarkLevel(4), 4)
assert.equal(landmarkLevel(5), 5)
assert.equal(landmarkLevel(10), 5)
assert.equal(new Set(FACTION_IDS.map((f) => LANDMARKS[f].name)).size, 4)
assert.equal(new Set(FACTION_IDS.map((f) => LANDMARKS[f].buff.building)).size, 4, 'each strengthens something else')

for (const f of FACTION_IDS) {
  assert.equal(landmarkBuff(f, 3), null)
  const four = landmarkBuff(f, 4)!
  const five = landmarkBuff(f, 5)!
  assert.ok(five.multiplier > four.multiplier && four.multiplier > 1, `${f}: better when finished`)
  assert.ok(five.multiplier <= 1.1, `${f}: a subtle buff`)
  assert.match(five.text, /^\+8% [a-z ]+$/)
  let touched = 0
  for (const building of BUILDING_IDS) for (let level = 1; level <= MAX_LEVEL; level++) {
    const before = getBuildingStats(building, level)
    const frozen = JSON.stringify(before)
    const after = applyLandmarkBuff(building, before, five)
    assert.equal(JSON.stringify(before), frozen, 'the stats given are left alone')
    assert.deepEqual(applyLandmarkBuff(building, before, null), before)
    for (const [stat, v] of Object.entries(after) as [string, number][]) {
      const was = (before as unknown as Record<string, number>)[stat]
      if (building === five.building && stat === five.stat) {
        assert.ok(v > was && Math.abs(v / was - five.multiplier) < 0.01, `${f} ${building} ${level} ${stat}: ${was} -> ${v}`)
        assert.ok(!Number.isInteger(was) || was < 10 || Number.isInteger(v), 'whole amounts stay whole')
        touched++
      } else assert.equal(v, was, `${f} leaves ${building} ${stat} alone`)
    }
  }
  assert.equal(touched, MAX_LEVEL, `${f}: the stat it names is there`)
}

// ---------- the landmarks ----------

const camera = new THREE.PerspectiveCamera()

/** Every solid mesh's corners, in the landmark's own metres. */
function* corners(l: FactionLandmark): Generator<{ name: string; v: THREE.Vector3 }> {
  l.group.updateMatrixWorld(true)
  const v = new THREE.Vector3(), m = new THREE.Matrix4()
  const meshes: THREE.Mesh[] = []
  l.group.traverse((o) => { if (o instanceof THREE.Mesh && !o.userData.puffs) meshes.push(o) })
  for (const o of meshes) {
    const p = o.geometry.getAttribute('position') as THREE.BufferAttribute
    const n = o instanceof THREE.InstancedMesh ? o.count : 1
    for (let i = 0; i < n; i++) {
      m.copy(o.matrixWorld)
      if (o instanceof THREE.InstancedMesh) { const t = new THREE.Matrix4(); o.getMatrixAt(i, t); m.multiply(t) }
      for (let k = 0; k < p.count; k++) yield { name: (o.material as THREE.Material).name, v: v.fromBufferAttribute(p, k).applyMatrix4(m) }
    }
  }
}

function print(l: FactionLandmark): string {
  let a = 0, b = 0, n = 0
  for (const { v } of corners(l)) { a += v.x * 3 + v.y * 5 + v.z * 7; b += Math.abs(v.x * v.z); n++ }
  return `${n} ${a.toFixed(3)} ${b.toFixed(3)}`
}

const build = (faction: FactionId, seed: number, level: LandmarkLevel = 5, quality: 'low' | 'high' = 'low'): FactionLandmark =>
  buildFactionLandmark({ faction, seed, level, quality })

for (const f of FACTION_IDS) {
  for (const level of [4, 5] as const) {
    const l = build(f, 3, level)
    assert.equal(l.level, level)
    assert.equal(l.height, LANDMARKS[f].height[level])
    let top = 0, wide = 0, bad = 0
    for (const { v, name } of corners(l)) {
      if (!Number.isFinite(v.x + v.y + v.z)) bad++
      top = Math.max(top, v.y)
      if (!/wind|cloth/.test(name)) wide = Math.max(wide, Math.hypot(v.x, v.z))
    }
    assert.equal(bad, 0, `${f} ${level}: no broken corners`)
    assert.ok(Math.abs(top - l.height) < 4, `${f} ${level}: stands ${top.toFixed(1)} m, says ${l.height}`)
    assert.ok(wide <= l.radius + 0.6, `${f} ${level}: reaches ${wide.toFixed(1)} m, says ${l.radius}`)
    assert.ok(l.height > 40, 'seen over a 17 m capital wall')
    const low = l.info()
    assert.ok(low.triangles < 72000, `${f} ${level} low: ${low.triangles} triangles`)
    assert.ok(low.meshes <= 36, `${f} ${level} low: ${low.meshes} meshes`)
    l.dispose()
  }

  // The same seed gives the same landmark; another seed a sibling of it.
  const a = build(f, 11), again = build(f, 11), other = build(f, 12)
  const one = print(a)
  assert.equal(print(again), one, `${f}: seed 11 twice`)
  assert.ok(print(other) !== one, `${f}: seed 12 differs`)
  const mat = (l: FactionLandmark): Set<string> => {
    const s = new Set<string>()
    l.group.traverse((o) => { if (o instanceof THREE.Mesh && !o.userData.puffs) s.add((o.material as THREE.Material).uuid) })
    return s
  }
  assert.deepEqual([...mat(a)].sort(), [...mat(again)].sort(), `${f}: two of them share their materials`)

  // It moves, with nothing broken by odd steps.
  for (const dt of [0.016, 0, -1, NaN, 30]) a.update(dt)
  for (let i = 0; i < 40; i++) a.update(0.1)
  assert.ok(print(a) !== one, `${f}: something turns or swings`)

  // Fine detail goes from afar and comes back, whatever the host's scale.
  const fine = a.group.getObjectByName('fine')!
  a.group.scale.setScalar(0.5)
  a.group.position.set(100, 0, 0)
  camera.position.set(100, 5, FINE_RANGE.low * 0.5 + 5)
  camera.updateMatrixWorld()
  a.update(0.016, camera)
  assert.equal(fine.visible, false)
  camera.position.set(100, a.height * 0.5, 15)
  camera.updateMatrixWorld()
  a.update(0.016, camera)
  assert.equal(fine.visible, true)

  // The unlock: from under the ground to where it belongs, once.
  let done = 0
  other.reveal(1, () => done++)
  let top = -Infinity
  for (const { v } of corners(other)) top = Math.max(top, v.y)
  assert.ok(top < 2, `${f}: starts under the ground (${top.toFixed(1)})`)
  for (let i = 0; i < 30; i++) other.update(0.05)
  assert.equal(done, 1)
  assert.ok(other.group.children[0].position.length() === 0, `${f}: stands where it was put`)

  // Given back once, however often it is asked; the others go on.
  const scene = new THREE.Scene()
  scene.add(a.group)
  let freed = 0
  a.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.addEventListener('dispose', () => freed++) })
  const meshes = a.info().meshes
  a.dispose()
  a.dispose()
  a.update(0.1)
  assert.equal(freed, meshes, `${f}: every shape is freed`)
  assert.equal(scene.children.length, 0)
  assert.equal(surfaceSetsAlive(), 1, `${f}: its materials live on in the others`)
  again.dispose()
  other.dispose()
  assert.equal(surfaceSetsAlive(), 0, `${f}: nothing is left`)
}

const high = FACTION_IDS.map((f) => build(f, 1, 5, 'high'))
for (const l of high) {
  const i = l.info()
  assert.ok(i.triangles < 115000 && i.meshes <= 38, `${l.faction} high: ${i.triangles} triangles, ${i.meshes} meshes`)
  assert.ok(l.lights.length > 0 && l.lights.every((o) => o.y > 0 && o.radius > 0))
  l.dispose()
}

// ---------- what stops a walker ----------

const arch = build('stone', 5)
const hit = (solids: ReturnType<typeof placeSolids>, x: number, z: number): boolean =>
  solids.some((s) => s.kind === 'poly' && inPolygon(s.points.map(([px, pz]) => ({ x: px, z: pz })), x, z))
const here = placeSolids(arch.solids, 0, 0)
for (let z = -22; z <= 22; z += 0.5) for (const x of [-4, 0, 4]) assert.ok(!hit(here, x, z), `one walks through the arch (${x}, ${z})`)
assert.ok(hit(here, 13, 0) && hit(here, -13, 0), 'but not through its piers')
// Turned a quarter, moved and doubled: the way through now runs along x.
const there = placeSolids(arch.solids, 200, -50, Math.PI / 2, 2)
assert.ok(!hit(there, 200, -50) && !hit(there, 230, -50))
assert.ok(hit(there, 200, -50 - 26) && hit(there, 200, -50 + 26))
arch.dispose()
for (const f of ['tide', 'flame', 'gale'] as const) {
  const l = build(f, 5)
  assert.ok(hit(placeSolids(l.solids, 0, 0), 0, 0), `${f} is solid`)
  l.dispose()
}

// ---------- the rest ----------

assert.throws(() => buildFactionLandmark({ faction: 'moon' as FactionId }))
assert.equal(surfaceSetsAlive(), 0)
for (const seed of [undefined, NaN, -7, 3.7, 1e12]) buildFactionLandmark({ faction: 'tide', seed, level: 4, quality: 'low' }).dispose()

// The noise tiles: across its edge it changes no more than inside.
const N = 256
const bytes = noiseBytes(N)
let inside = 0, across = 0
for (let y = 0; y < N; y++) {
  inside += Math.abs(bytes[(y * N + 100) * 4] - bytes[(y * N + 101) * 4])
  across += Math.abs(bytes[(y * N + N - 1) * 4] - bytes[y * N * 4])
}
assert.ok(across < inside * 2.5 + N, `noise tiles: ${across} v ${inside}`)

console.log('landmark monuments: ok')
