import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { distanceToPolygon, isWalkable, rectPolygon } from '../../layout/index.ts'
import { hewn, shaft } from './masonry.ts'
import { SURFACES, makeCourses, paintSurface } from './surfaces.ts'
import {
  PLAN,
  STONE_MODULES,
  TIER_LOOKS,
  buildStoneCitySkin,
  planStoneCity,
  resolveStoneTheme,
  sharedSurfaces,
  wearStone,
  type StoneTier,
} from './index.ts'

const TIERS: readonly StoneTier[] = [1, 2, 3, 4, 5]

// ---- Theme: seeded, leaning to a faction, and what is asked for outright wins.
assert.deepEqual(resolveStoneTheme({ seed: 4, tier: 3 }), resolveStoneTheme({ seed: 4, tier: 3 }))
assert.notEqual(resolveStoneTheme({ seed: 4, tier: 3 }).granite, resolveStoneTheme({ seed: 5, tier: 3 }).granite)
for (let i = 1; i < 5; i++) assert.ok(resolveStoneTheme({ seed: 4, tier: TIERS[i] }).wallHeight > resolveStoneTheme({ seed: 4, tier: TIERS[i - 1] }).wallHeight, 'walls grow')
assert.equal(new Set(FACTION_IDS.map((faction) => resolveStoneTheme({ seed: 4, tier: 3, faction }).accent)).size, 4)
const asked = resolveStoneTheme({ seed: 4, tier: 3, variations: { granite: 0x123456, mossiness: 7, wallHeight: undefined } })
assert.equal(asked.granite, 0x123456)
assert.equal(asked.mossiness, 1, 'held in range')
assert.ok(asked.wallHeight > 4, 'undefined changes nothing')

// ---- Plan: nothing it adds stands on a zone or path, or in anything else; higher tiers only add.
for (const faction of FACTION_IDS) {
  for (let seed = 0; seed < 25; seed++) {
    for (const tier of TIERS) {
      const plan = planStoneCity(seed, tier, faction)
      const where = `${faction} ${seed} tier ${tier}`
      const { layout } = plan
      const { inner } = layout.walls
      assert.equal(plan.pillars.length % 2, 0)
      assert.ok(plan.pillars.length >= Math.min(4, TIER_LOOKS[tier].pillars), `pillars, ${where}`)
      assert.equal(plan.arches.length, TIER_LOOKS[tier].arches, where)
      assert.ok(plan.kilns.length >= 1 && plan.planters.length >= 4, `kilns and planters, ${where}`)
      assert.deepEqual(plan.halls.map((h) => h.id), ['smithy', 'gate-tower-left', 'gate-tower-right', 'keep'])
      for (const c of plan.colliders) {
        for (const p of c.area) {
          assert.ok(p.x >= inner.minX - 1e-6 && p.x <= inner.maxX + 1e-6 && p.z >= inner.minZ - 1e-6 && p.z <= inner.maxZ + 1e-6, `${c.id} inside, ${where}`)
          assert.ok(!isWalkable(layout, p.x, p.z, 0), `${c.id} is off the ways, ${where}`)
        }
        for (const s of [layout.spawn, ...layout.npcs, ...layout.interactions]) assert.ok(distanceToPolygon(c.area, s.x, s.z) > 0.6, `${c.id} clear of ${s.id}, ${where}`)
      }
      // Whatever stands free leaves room to walk round it.
      const free = [...plan.kilns.map((k) => [k, PLAN.kilnRadius] as const), ...plan.planters.map((k) => [k, PLAN.planterRadius] as const)]
      free.forEach(([a, ra], i) => {
        for (const [b, rb] of free.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= ra * a.scale + rb * b.scale + 1, where)
        for (const c of plan.corners) assert.ok(distanceToPolygon(rectPolygon(c.levels[0].rect), a.x, a.z) >= ra + 0.8, where)
      })
    }
  }
}
assert.deepEqual(planStoneCity(9, 4), planStoneCity(9, 4))

// ---- Surfaces: repeatable, tiling without a seam, with real relief.
for (const course of makeCourses(6, 4, 0.3, 3)) for (let i = 1; i < 4; i++) assert.ok(course.joints[i] > course.joints[i - 1])
for (const id of SURFACES) {
  const n = 64
  const s = paintSurface(id, n)
  assert.ok(s.color.length === n * n * 4 && s.normal.length === n * n * 4 && s.orm.length === n * n * 4)
  assert.ok(s.mean.every((m) => m > 0.02 && m < 1.2), `${id} mean ${s.mean}`)
  if (id === 'leaves') continue
  // The step across the seam is no bigger than the steps inside.
  const step = (a: number, b: number): number => {
    let sum = 0
    for (let y = 0; y < n; y++) sum += Math.abs(s.color[(y * n + a) * 4] - s.color[(y * n + b) * 4]) + Math.abs(s.color[(a * n + y) * 4] - s.color[(b * n + y) * 4])
    return sum
  }
  let most = 0
  for (let x = 0; x + 1 < n; x++) most = Math.max(most, step(x, x + 1))
  assert.ok(step(n - 1, 0) <= most * 1.15, `${id} tiles`)
  let lean = 0
  for (let i = 0; i < n * n; i++) lean += Math.hypot(s.normal[i * 4] - 127.5, s.normal[i * 4 + 1] - 127.5) / 127.5
  if (id !== 'moss') assert.ok(lean / (n * n) > 0.01, `${id} has relief`)
}

// ---- Shapes: closed, facing outward, the size asked for.
const volume = (g: THREE.BufferGeometry): number => {
  const p = g.getAttribute('position')
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  let v = 0
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6
  return v
}
for (const grid of [undefined, 0.5]) {
  const g = hewn(2, 1, 1.5, { material: 'monolith', bevel: 0.06, grid })
  const v = volume(g)
  assert.ok(v > 2.85 && v < 3, `a block's volume ${v}`)
  g.computeBoundingBox()
  assert.ok(Math.abs((g.boundingBox?.max.x ?? 0) - 1) < 1e-6)
  assert.equal(grid ? 1 : 0, g.getAttribute('position').count / 3 > 44 ? 1 : 0)
}
const drum = volume(shaft([[0, 0], [0, 1], [2, 1], [2, 0]], { material: 'clay', sides: 40 }))
assert.ok(Math.abs(drum - Math.PI * 2) < 0.1, `a drum's volume ${drum}`)

// ---- The city itself.
const meshes = (root: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = []
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) out.push(o)
  })
  return out
}
const triangles = (root: THREE.Object3D): number =>
  meshes(root).reduce((sum, m) => sum + ((m.geometry.index ?? m.geometry.getAttribute('position')).count / 3) * (m instanceof THREE.InstancedMesh ? m.count : 1), 0)
/** Everything a build is made of, as one number per mesh. */
const print = (root: THREE.Object3D): string[] =>
  meshes(root).map((m) => {
    const p = m.geometry.getAttribute('position').array
    let sum = 0
    for (let i = 0; i < p.length; i++) sum += p[i] * ((i % 97) + 1)
    if (m instanceof THREE.InstancedMesh) m.instanceMatrix.array.forEach((v, i) => (sum += v * ((i % 89) + 1)))
    return `${m.name} ${sum.toFixed(3)}`
  })

for (const tier of TIERS) {
  const skin = buildStoneCitySkin({ seed: 7, tier, textureSize: 16 })
  assert.deepEqual(Object.keys(skin.modules).sort(), [...STONE_MODULES].sort())
  assert.ok(meshes(skin.group).length <= 75, `tier ${tier} draws ${meshes(skin.group).length}`)
  const all = triangles(skin.group)
  const inside = all - triangles(skin.modules.ramparts ?? new THREE.Group())
  assert.ok(all < 250_000 && inside < 200_000, `tier ${tier}: ${all} triangles, ${inside} from inside`)
  for (const m of meshes(skin.group)) {
    for (const key of ['position', 'normal', 'uv', 'color']) {
      const a = m.geometry.getAttribute(key)
      assert.ok(a && a.count > 0, `${m.name} has ${key}`)
      for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) throw new Error(`${m.name} ${key} is broken`)
    }
  }
  // Nothing on the walls sticks out into the yard further than a body's own width keeps clear.
  const { inner } = skin.plan.layout.walls
  const v = new THREE.Vector3()
  const at = new THREE.Matrix4()
  for (const m of meshes(skin.modules.walls ?? skin.group)) {
    const p = m.geometry.getAttribute('position')
    for (let k = 0; k < (m instanceof THREE.InstancedMesh ? m.count : 1); k++) {
      if (m instanceof THREE.InstancedMesh) m.getMatrixAt(k, at)
      else at.identity()
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(at)
        if (v.y > 2.6) continue
        const into = Math.min(v.x - inner.minX, inner.maxX - v.x, v.z - inner.minZ, inner.maxZ - v.z)
        if (into > 0.45) throw new Error(`${m.name} sticks out ${into}`)
      }
    }
  }
  skin.update(1 / 60)
  skin.dispose()
}
assert.equal(sharedSurfaces(), 0, 'the last city frees the textures')

// Twins are twins, neighbours are not; both share their textures.
const a = buildStoneCitySkin({ seed: 3, tier: 4, textureSize: 16 })
const held = sharedSurfaces()
const b = buildStoneCitySkin({ seed: 3, tier: 4, textureSize: 16 })
const c = buildStoneCitySkin({ seed: 4, tier: 4, textureSize: 16, faction: 'tide' })
assert.equal(sharedSurfaces(), held)
assert.equal(a.materials.granite.map, c.materials.granite.map)
assert.deepEqual(print(a.group), print(b.group))
assert.notEqual(print(a.group).join(), print(c.group).join())

// A part left out changes none of the others, and takes its colliders with it.
const some = buildStoneCitySkin({ seed: 3, tier: 4, textureSize: 16, variations: { modules: ['walls', 'pillars'] } })
assert.deepEqual(some.group.children.map((g) => g.name), ['stone-walls', 'stone-pillars'])
assert.deepEqual(print(some.group), print(a.group).filter((l) => /^stone-(walls|pillars)-/.test(l)))
assert.ok(some.colliders.length > 0 && some.colliders.every((s) => s.id.startsWith('pillar')))
some.dispose()

// From inside the walls the back and side ramparts are not drawn, wherever the city was put down.
const scene = new THREE.Scene()
scene.add(a.group)
a.group.position.set(300, 5, -40)
a.group.rotation.y = 1
a.group.updateMatrixWorld(true)
const cam = new THREE.PerspectiveCamera()
const look = (x: number, y: number, z: number): boolean | undefined => {
  cam.position.copy(a.group.localToWorld(new THREE.Vector3(x, y, z)))
  cam.updateMatrixWorld()
  a.update(0.016, cam)
  return a.modules.ramparts?.visible
}
assert.equal(look(5, 2, 5), false)
assert.equal(look(5, 30, 5), true)
assert.equal(look(60, 2, 5), true)

// Somebody else's meshes can wear the stone, and get their own clothes back.
const plain = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())
const old = plain.material
const undress = wearStone(plain, a.materials, () => 'granite')
assert.ok((plain.material as THREE.Material) instanceof THREE.MeshStandardMaterial)
assert.equal((plain.material as THREE.Material).vertexColors, false)
undress()
assert.equal(plain.material, old)

// Tearing down: off the scene, once is enough, and the others live on.
a.dispose()
a.dispose()
assert.equal(scene.children.length, 0)
assert.equal(sharedSurfaces(), held)
a.update(1, cam)
b.dispose()
c.dispose()
assert.equal(sharedSurfaces(), 0)

console.log('stone city: ok')
