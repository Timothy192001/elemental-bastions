// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/flora-foliage/flora.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, makeRng } from '../../core/index.ts'
import { isWalkable, starterBaseLayout } from '../../layout/index.ts'
import { growTree } from './growth.ts'
import { courtyardSite, createCityFloraSystem, FLORA_THEMES, planFlora, siteFromLayout } from './index.ts'
import { picturesInUse } from './materials.ts'
import { coverage, leafLevels, paintLeaves, paintSurface } from './surfaces.ts'

// ---- Growth: tapered wood, leaves off the ground, never the same tree twice.
for (const f of FACTION_IDS) {
  const h = FLORA_THEMES[f].tree
  for (let seed = 0; seed < 25; seed++) {
    const t = growTree(h, makeRng(seed))
    assert(t.height > 3.5 && t.height < 10, `${f} ${seed}: ${t.height} m high`)
    assert(t.spread > 1.8 && t.spread < 7.5, `${f} ${seed}: ${t.spread} m wide`)
    for (const l of t.limbs) for (let i = 1; i < l.radii.length; i++) assert(l.radii[i] <= l.radii[i - 1] + 1e-9, `${f}: a limb thickens on its way out`)
    for (const s of t.strands) assert(s.length < 0.7 || s.y - s.length > 0.8, `${f}: a strand hangs to ${s.y - s.length}`)
  }
  assert.deepEqual(growTree(h, makeRng(4)), growTree(h, makeRng(4)))
  assert.notEqual(JSON.stringify(growTree(h, makeRng(4))), JSON.stringify(growTree(h, makeRng(5))))
}

// ---- Placement: the same seed the same city, everything out of the way of whoever walks there.
for (const f of FACTION_IDS) {
  for (let seed = 0; seed < 6; seed++) {
    const layout = starterBaseLayout(f, seed)
    const site = siteFromLayout(layout)
    const plan = planFlora({ faction: f, seed }, site)
    assert.deepEqual(plan, planFlora({ faction: f, seed }))
    assert(plan.trees.length >= 10, `${f} ${seed}: ${plan.trees.length} trees`)
    assert(plan.accents.length >= 5 && plan.planters.length >= 8 && plan.boulders.length >= 10 && plan.ivy.length >= 14, `${f} ${seed}: thin`)
    for (const t of plan.trees) assert(!isWalkable(layout, t.x, t.z, 0), `${f} ${seed}: a tree where people walk`)
    for (const spot of [layout.spawn, ...layout.npcs, ...layout.interactions]) {
      for (const p of [...plan.trees, ...plan.planters, ...plan.boulders]) assert(Math.hypot(p.x - spot.x, p.z - spot.z) > 1, `${f} ${seed}: something on ${spot.id}`)
    }
    for (let i = 0; i < plan.trees.length; i++) for (let k = 0; k < i; k++) assert(Math.hypot(plan.trees[i].x - plan.trees[k].x, plan.trees[i].z - plan.trees[k].z) >= 6)
    for (const v of plan.ivy) assert(v.high < v.y && Math.abs(v.z) <= 40 && Math.abs(v.x) <= 37)
    // A phone gets less clutter, but the same trees in the same places.
    const low = planFlora({ faction: f, seed }, site, 'low')
    assert.deepEqual(low.trees, plan.trees)
    assert.deepEqual(low.planters, plan.planters)
    assert(low.pebbles.length < plan.pebbles.length)
  }
  assert.notEqual(JSON.stringify(planFlora({ faction: f, seed: 1 })), JSON.stringify(planFlora({ faction: f, seed: 2 })))
}
const court = courtyardSite(14, 18, 5, 5)
for (const f of FACTION_IDS) {
  const p = planFlora({ faction: f, seed: 3 }, court)
  assert(p.trees.length >= 3 && p.planters.length >= 2 && p.ivy.length > 0)
  for (const t of [...p.trees, ...p.planters, ...p.boulders]) assert(Math.abs(t.x) > 2.5 && Math.abs(t.z) > 2.5, 'something in the court\'s street')
}

// ---- Pictures: far leaves keep as much of their cover as near ones; bark and rock repeat without a seam.
{
  const sheet = paintLeaves(FLORA_THEMES.flame, 64)
  const levels = leafLevels(sheet, sheet.color, true)
  for (let c = 0; c < 8; c++) {
    const full = coverage(levels[0], c)
    assert(full > 0.08 && full < 0.97, `cell ${c} covers ${full}`)
    assert(Math.abs(coverage(levels[2], c) - full) < 0.08, `cell ${c} goes from ${full} to ${coverage(levels[2], c)}`)
  }
  for (const kind of ['rock', 'plated', 'smooth', 'ridged', 'charred'] as const) {
    const n = 64
    const s = paintSurface(kind, n)
    const jump = (a: number, b: number): number => { let d = 0; for (let y = 0; y < n; y++) d += Math.abs(s.color[(y * n + a) * 4] - s.color[(y * n + b) * 4]); return d / n }
    let usual = 0
    for (let x = 1; x < n; x++) usual = Math.max(usual, jump(x - 1, x))
    assert(jump(n - 1, 0) <= usual * 1.15, `${kind} shows its seam`)
    assert.equal(s.glow !== null, kind === 'charred')
  }
}

// ---- The system.
for (const f of FACTION_IDS) {
  for (const detail of ['low', 'high'] as const) {
    const s = createCityFloraSystem({ faction: f, seed: 7, detail })
    const { drawCalls, triangles } = s.info()
    assert(drawCalls <= 15, `${f} ${detail}: ${drawCalls} draw calls`)
    assert(triangles < (detail === 'low' ? 75000 : 160000), `${f} ${detail}: ${triangles} triangles`)
    for (const o of s.group.children) {
      const m = o as THREE.InstancedMesh
      assert(m.isInstancedMesh, `${m.name} is not instanced`)
      assert((m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial)
      for (const a of ['position', 'normal', 'uv', 'color']) assert((m.geometry.getAttribute(a).array as Float32Array).every(Number.isFinite), `${m.name} ${a}`)
      assert((m.instanceMatrix.array as Float32Array).every(Number.isFinite), `${m.name} matrices`)
    }
    s.dispose()
  }
}

{
  const parent = new THREE.Scene()
  const height = (x: number, z: number): number => x * 0.05 + z * 0.02
  const a = createCityFloraSystem({ faction: 'gale', seed: 9, detail: 'low', groundAt: height })
  const b = createCityFloraSystem({ faction: 'gale', seed: 9, detail: 'low', groundAt: height })
  parent.add(a.group, b.group)
  assert.equal(picturesInUse(), 1, 'two districts of one faction share their pictures')

  const loose = a.group.getObjectByName('flora-loose-leaves') as THREE.InstancedMesh
  const same = b.group.getObjectByName('flora-loose-leaves') as THREE.InstancedMesh
  const before = Array.from(loose.instanceMatrix.array)
  assert.deepEqual(before, Array.from(same.instanceMatrix.array))
  const still = a.group.getObjectByName('flora-tree-0-leaves') as THREE.InstancedMesh
  const trees = Array.from(still.instanceMatrix.array)
  for (let i = 0; i < 600; i++) {
    a.update(1 / 60, 1.5)
    b.update(1 / 60, 1.5)
    const m = loose.instanceMatrix.array
    // (the ground where a leaf began: it lands on that level, within what the slope rises over its flight)
    for (let k = 0; k < loose.count; k++) assert(m[k * 16 + 13] > -4 && m[k * 16 + 13] < 9)
  }
  assert.notEqual(JSON.stringify(before), JSON.stringify(Array.from(loose.instanceMatrix.array)), 'leaves drift')
  assert.deepEqual(Array.from(loose.instanceMatrix.array), Array.from(same.instanceMatrix.array))
  assert.deepEqual(trees, Array.from(still.instanceMatrix.array), 'trees stay where they stand: the shader bends them')
  assert(a.info().wind > 1.45, 'the wind gets up')

  // A calm eases in, odd frame times do no harm.
  const t = a.info().time
  a.update(NaN)
  a.update(-1)
  assert.equal(a.info().time, t)
  a.update(60)
  assert(a.info().time < t + 0.3, 'one long frame is not a jump')
  for (let i = 0; i < 600; i++) a.update(1 / 60, 0)
  assert(a.info().wind < 0.01)

  // Everything it made goes, once; what the other still uses stays.
  let freed = 0
  const kinds = new Set<{ addEventListener(type: 'dispose', f: () => void): void }>()
  for (const o of a.group.children as THREE.InstancedMesh[]) kinds.add(o.geometry).add(o.material as THREE.Material)
  for (const k of kinds) k.addEventListener('dispose', () => { freed++ })
  a.dispose()
  a.dispose()
  a.update(1)
  assert.equal(freed, kinds.size)
  assert.equal(a.group.parent, null)
  assert.equal(picturesInUse(), 1)
  b.dispose()
  assert.equal(picturesInUse(), 0)
}

{
  // Any map can bring its own site, wind and colours.
  const s = createCityFloraSystem({
    faction: 'tide', seed: 2, detail: 'low', site: court, wind: { x: 0, z: 3 }, shadows: false,
    theme: { drifting: 0, tree: { strands: 0 }, colors: { rock: 0x222222 } },
  })
  assert(s.colliders.length > 5)
  for (const c of s.colliders) assert(Math.abs(c.x) - c.r > 2 && Math.abs(c.z) - c.r > 2, `${c.kind} reaches into the street`)
  assert(s.group.children.every((o) => !o.castShadow))
  s.update(0.016)
  s.dispose()
}

console.log('flora-foliage: ok')
