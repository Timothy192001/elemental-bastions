// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/outer-districts/outer-districts.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { inPolygon, inRect, polygonsOverlap, rectPolygon, type Polygon } from '../../layout/index.ts'
import {
  DISTRICT_INFO, DISTRICT_KINDS, GROUND_LIFT, buildDistrictStamp, composeOuterCityRing, dispose, footprintOf, planDistrictStamp, planOuterCityRing,
  type DistrictPlan, type OuterTier,
} from './index.ts'
import { cutGround } from './ground.ts'
import { DistrictKit, modelGeometry } from './kit.ts'
import { MODELS } from './models.ts'
import { patchHeight, planSolids } from './plan.ts'
import { areaMeets, fullOffset, itemArea, itemsOverlap, toLocal } from './place.ts'
import { SURFACE_COUNT, paintSurfaces } from './surfaces.ts'
import type { ModelId } from './types.ts'

const SEEDS = [0, 1, 2, 3, 17, 404, -9, 20261224]
const DENSITIES = [0, 0.35, 0.7, 1]
const count = (p: DistrictPlan, ...models: ModelId[]): number => p.items.filter((i) => models.includes(i.model)).length
const near = (a: number, b: number, e = 1e-6): boolean => Math.abs(a - b) <= e

// ---------- every stamp: whole, inside its plot, nothing in anything else ----------

const LEAST: Record<(typeof DISTRICT_KINDS)[number], (p: DistrictPlan) => boolean> = {
  'residential-quarter': (p) => count(p, 'cottage', 'townhouse', 'towerhouse', 'longhouse') >= 4 && count(p, 'well') === 1,
  'artisan-alley': (p) => count(p, 'workshop', 'atelier') >= 8 && count(p, 'kiln') >= 4 && count(p, 'arch') === 1,
  'canal-terrace': (p) => count(p, 'cottage', 'townhouse', 'towerhouse') >= 2 && count(p, 'spout') === 2 && p.falls.length === 2 && p.patches.some((q) => q.surface === 'fluid'),
  'monument-square': (p) => count(p, 'monument') === 1 && count(p, 'hall') >= 1 && count(p, 'colonnade') >= 2,
  'parade-ground': (p) => count(p, 'stand') === 1 && count(p, 'hall') === 2 && count(p, 'arch') === 1 && count(p, 'banner') >= 14,
}

let checked = 0
for (const kind of DISTRICT_KINDS) {
  for (const faction of FACTION_IDS) {
    for (const seed of SEEDS) {
      for (const density of DENSITIES) {
        const p = planDistrictStamp(kind, { faction, seed, density })
        const name = `${kind} ${faction} ${seed} ${density}`
        assert(LEAST[kind](p), `${name}: something it is known by is missing`)
        const plot = rectPolygon({ minX: -p.width / 2, maxX: p.width / 2, minZ: -p.depth / 2, maxZ: p.depth / 2 })
        for (let i = 0; i < p.items.length; i++) {
          const a = p.items[i]
          assert(itemArea(a).every((c) => inPolygon(plot, c.x, c.z) || near(Math.abs(c.x), p.width / 2) || near(Math.abs(c.z), p.depth / 2)), `${name}: ${a.model} leaves the plot`)
          for (let j = i + 1; j < p.items.length; j++) assert(!itemsOverlap(a, p.items[j]), `${name}: ${a.model} in ${p.items[j].model}`)
          const y = patchHeight(p.patches, a.x, a.z)
          assert(MODELS[a.model].solid.length === 0 || near(a.y, y ?? NaN), `${name}: ${a.model} floats or is sunk (${a.y} on ${y})`)
        }
        checked++
      }
    }
  }
}
assert.equal(checked, 640)

// ---------- walking: every front and every level can be reached, and nobody walks off an edge ----------

function walk(solids: readonly { area: Polygon }[], height: (x: number, z: number) => number | null, half: [number, number], start: [number, number], step: number) {
  const [w, d] = half
  const nx = Math.round((2 * w) / step)
  const nz = Math.round((2 * d) / step)
  const R = 0.4
  const free = new Uint8Array(nx * nz).fill(1)
  const at = (i: number, j: number): [number, number] => [-w + (i + 0.5) * step, -d + (j + 0.5) * step]
  for (const s of solids) {
    const xs = s.area.map((p) => p.x), zs = s.area.map((p) => p.z)
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - R + w) / step)), i1 = Math.min(nx - 1, Math.ceil((Math.max(...xs) + R + w) / step))
    const j0 = Math.max(0, Math.floor((Math.min(...zs) - R + d) / step)), j1 = Math.min(nz - 1, Math.ceil((Math.max(...zs) + R + d) / step))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const [x, z] = at(i, j)
      if (polygonsOverlap(rectPolygon({ minX: x - R, maxX: x + R, minZ: z - R, maxZ: z + R }), s.area)) free[j * nx + i] = 0
    }
  }
  const seen = new Uint8Array(nx * nz)
  const cell = (x: number, z: number): number => Math.min(nz - 1, Math.max(0, Math.floor((z + d) / step))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((x + w) / step)))
  const first = cell(...start)
  assert(free[first] && height(...start) !== null, 'the way in is blocked')
  const todo = [first]
  seen[first] = 1
  let drop = 0
  while (todo.length) {
    const c = todo.pop()!
    const i = c % nx
    const j = (c - i) / nx
    const y = height(...at(i, j))!
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = i + a, l = j + b
      if (k < 0 || l < 0 || k >= nx || l >= nz) continue
      const n = l * nx + k
      if (!free[n] || seen[n]) continue
      const yn = height(...at(k, l))
      if (yn === null) continue
      drop = Math.max(drop, Math.abs(yn - y))
      seen[n] = 1
      todo.push(n)
    }
  }
  return { drop, reached: (x: number, z: number, r: number): boolean => {
    for (let dz = -r; dz <= r; dz += step) for (let dx = -r; dx <= r; dx += step) if (Math.abs(x + dx) < w && Math.abs(z + dz) < d && seen[cell(x + dx, z + dz)]) return true
    return false
  } }
}

for (const kind of DISTRICT_KINDS) {
  for (const faction of FACTION_IDS) {
    for (const [seed, density] of [[1, 0.7], [17, 1], [404, 0]] as const) {
      const p = planDistrictStamp(kind, { faction, seed, density })
      const got = walk(planSolids(p, fullOffset(), kind), (x, z) => patchHeight(p.patches, x, z), [p.width / 2, p.depth / 2], [0, p.depth / 2 - 0.3], 0.25)
      const name = `${kind} ${faction} ${seed}`
      assert(got.drop < 0.45, `${name}: a drop of ${got.drop.toFixed(2)} m with nothing before it`)
      for (const it of p.items) {
        const m = MODELS[it.model]
        if (m.minor || !m.solid.length || m.w < 6 || it.model === 'tree') continue
        const out = m.d / 2 + 0.5
        assert(got.reached(it.x + Math.sin(it.yaw) * out, it.z + Math.cos(it.yaw) * out, 1.2), `${name}: nobody can get to the front of the ${it.model}`)
      }
      if (kind === 'artisan-alley') for (const k of p.items.filter((i) => i.model === 'kiln')) assert(got.reached(k.x, k.z, 3.2), `${name}: a yard is shut in`)
      if (kind !== 'canal-terrace') assert(got.reached(0, -p.depth / 2 + 0.3, 0.5), `${name}: no way through to the back`)
    }
  }
}

// ---------- the same, mirrored, moved, sparser ----------

for (const kind of DISTRICT_KINDS) {
  const base = { faction: 'tide', seed: 5 } as const
  const a = planDistrictStamp(kind, base)
  assert.deepEqual(a, planDistrictStamp(kind, base), 'the same config is the same district')
  assert.notEqual(JSON.stringify(a.items), JSON.stringify(planDistrictStamp(kind, { ...base, seed: 6 }).items))
  const m = planDistrictStamp(kind, { ...base, mirror: true })
  m.items.forEach((it, i) => assert(it.model === a.items[i].model && near(it.x, -a.items[i].x) && near(it.z, a.items[i].z) && near(it.yaw, -a.items[i].yaw)))
  for (let x = -19; x < 20; x += 2.3) for (let z = -25; z < 26; z += 2.3) assert.equal(patchHeight(m.patches, x, z), patchHeight(a.patches, -x, z))
  const amount = (density: number): number => SEEDS.reduce((n, seed) => n + planDistrictStamp(kind, { faction: 'tide', seed, density }).items.length, 0)
  assert(amount(1) !== amount(0), `${kind}: density changes nothing`)
}
assert.throws(() => planDistrictStamp('docks' as never, { faction: 'tide', seed: 1 }))
assert.throws(() => planDistrictStamp('monument-square', { faction: 'mist' as never, seed: 1 }))

// ---------- the ring ----------

for (const faction of FACTION_IDS) {
  for (const seed of [1, 8, 333]) {
    for (const coreHalf of [46, 60, 86, 126, 196]) {
      for (const mirror of [false, true]) {
        const offset = { x: 310, z: -90, yaw: 0.6 }
        const tiers = ([1, 2, 3, 4, 5] as const).map((tier) => planOuterCityRing({ faction, seed, tier, coreHalf, mirror, offset }))
        const at = (tier: OuterTier) => tiers[tier - 1]
        const full = at(5)
        const name = `ring ${faction} ${seed} ${coreHalf}`
        assert.equal(at(1).open.length, 0)
        assert.equal(full.open.length, full.slots.length)
        const areas = full.slots.map((s) => footprintOf(s.plan))
        // In the ring's own frame: clear of the city, inside the outer road, clear of each other.
        for (let i = 0; i < areas.length; i++) {
          const own = areas[i].map((p) => toLocal(full.offset, p.x, p.z))
          assert(!polygonsOverlap(own, rectPolygon({ minX: -coreHalf, maxX: coreHalf, minZ: -coreHalf, maxZ: coreHalf })), `${name}: ${full.slots[i].id} in the city`)
          assert(own.every((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) < full.outerHalf), `${name}: over the edge`)
          for (let j = i + 1; j < areas.length; j++) assert(!polygonsOverlap(areas[i], areas[j]), `${name}: ${full.slots[i].id} over ${full.slots[j].id}`)
          const plot = { minX: Math.min(...own.map((p) => p.x)), maxX: Math.max(...own.map((p) => p.x)), minZ: Math.min(...own.map((p) => p.z)), maxZ: Math.max(...own.map((p) => p.z)) }
          for (const items of full.street) for (const it of items) assert(!areaMeets(itemArea(it), plot), `${name}: a street ${it.model} in ${full.slots[i].id}`)
        }
        const things = full.street.flat()
        for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) assert(!itemsOverlap(things[i], things[j]), `${name}: street things collide`)
        // Each tier keeps what the one before it had, and each kind waits for its own.
        for (const t of [2, 3, 4, 5] as const) {
          const now = at(t)
          const before = at((t - 1) as OuterTier)
          assert(now.open.length > before.open.length, `${name}: tier ${t} brings nothing`)
          for (const s of before.open) assert.deepEqual(now.open.find((o) => o.id === s.id), s)
          for (const s of now.open) assert(DISTRICT_INFO[s.kind].unlock <= t)
        }
        for (const kind of DISTRICT_KINDS) assert(full.slots.some((s) => s.kind === kind), `${name}: no ${kind}`)
      }
    }
  }
}
assert.throws(() => planOuterCityRing({ faction: 'gale', seed: 1, tier: 3, coreHalf: 20 }))

// ---------- ground ----------

{
  const p = planDistrictStamp('canal-terrace', { faction: 'gale', seed: 3 })
  const { pieces } = cutGround(p.patches)
  const area = pieces.reduce((n, r) => n + (r.maxX - r.minX) * (r.maxZ - r.minZ), 0)
  assert(near(area, p.width * p.depth, 0.01), 'the ground covers its plot once, no more and no less')
  for (const r of pieces) assert.equal(patchHeight(p.patches, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2), r.patch.y)
  const holed = cutGround(p.patches, [{ minX: -5, maxX: 5, minZ: -5, maxZ: 5 }]).pieces
  assert(holed.every((r) => !inRect({ minX: -4.99, maxX: 4.99, minZ: -4.99, maxZ: 4.99 }, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2)))
}

// ---------- models fit the room the plans give them ----------

const size = new THREE.Vector3()
for (const faction of FACTION_IDS) {
  for (const id of Object.keys(MODELS) as ModelId[]) {
    const m = MODELS[id]
    const fine = modelGeometry(faction, id, true)
    const plain = modelGeometry(faction, id, false)
    for (const g of [fine, plain]) {
      const b = g.boundingBox!
      const over = Math.max(Math.max(-b.min.x, b.max.x) - m.w / 2, Math.max(-b.min.z, b.max.z) - m.d / 2, b.max.y - m.h)
      assert(over < 0.02, `${faction} ${id} is ${over.toFixed(2)} m bigger than its room (${b.getSize(size).toArray().map((v) => v.toFixed(1))})`)
      assert(!Array.from(g.getAttribute('position').array).some(Number.isNaN), `${faction} ${id}: broken corners`)
      // Every face is lit from the side it is seen from.
      const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), surf = g.getAttribute('aSurf')
      const [a, c, d, n, e, f] = Array.from({ length: 6 }, () => new THREE.Vector3())
      let wrong = 0
      for (let i = 0; i < pos.count; i += 3) {
        if (surf.getX(i) === 8) continue
        a.fromBufferAttribute(pos, i)
        e.subVectors(c.fromBufferAttribute(pos, i + 1), a)
        f.subVectors(d.fromBufferAttribute(pos, i + 2), a)
        if (e.cross(f).lengthSq() > 1e-10 && e.dot(n.fromBufferAttribute(nor, i)) < 0) wrong++
      }
      assert(wrong <= (pos.count / 3) * 0.01, `${faction} ${id}: ${wrong} faces inside out`)
    }
    const f = fine.getAttribute('position').count / 3
    const p = plain.getAttribute('position').count / 3
    assert(f < 9000, `${faction} ${id}: ${f} triangles`)
    assert(m.minor || p <= f * 0.8 || f < 400, `${faction} ${id}: plain ${p} of ${f}`)
  }
}

// ---------- pictures ----------

for (const faction of FACTION_IDS) {
  const s = paintSurfaces(faction, 32)
  assert.equal(s.layers, SURFACE_COUNT)
  assert.equal(s.colour.length, 32 * 32 * 4 * SURFACE_COUNT)
  for (let l = 0; l < SURFACE_COUNT; l++) {
    const part = s.colour.subarray(l * 4096, (l + 1) * 4096)
    assert(new Set(part.filter((_, i) => i % 4 === 0)).size > 6, `${faction}: surface ${l} is flat`)
  }
}

// ---------- in the scene ----------

{
  const scene = new THREE.Scene()
  const view = { quality: 'low' } as const
  const a = buildDistrictStamp('residential-quarter', { faction: 'stone', seed: 1, offset: { x: 100, y: 3, z: 20, yaw: 1 } }, view)
  const b = buildDistrictStamp('residential-quarter', { faction: 'stone', seed: 2, mirror: true, offset: { x: 200 } }, view)
  scene.add(a.root, b.root)
  assert(near(a.root.position.y, 3 + GROUND_LIFT))
  assert.equal(DistrictKit.count, 1, 'two districts of a faction share one kit')
  const find = (s: typeof a): THREE.InstancedMesh => s.root.children.find((c) => c.name === 'townhouse' || c.name === 'cottage') as THREE.InstancedMesh
  assert.equal(find(a).material, find(b).material)
  assert(near(a.heightAt(100, 20)!, 3) && a.heightAt(0, 0) === null)
  assert(a.solids().every((s) => s.height > 3))
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(100, 5, 20)
  camera.updateMatrixWorld()
  a.update(0.1, camera)
  const close = a.stats()
  camera.position.set(600, 5, 20)
  camera.updateMatrixWorld()
  a.update(0.1, camera)
  const far = a.stats()
  assert(far.triangles < close.triangles * 0.35 && far.drawCalls < close.drawCalls, `${JSON.stringify(close)} -> ${JSON.stringify(far)}`)
  dispose(a)
  dispose(a)
  assert.equal(DistrictKit.count, 1)
  assert.equal(scene.children.length, 1)
  dispose()
  assert.equal(DistrictKit.count, 0)
  assert.equal(scene.children.length, 0)
}
{
  const ring = composeOuterCityRing({ faction: 'flame', seed: 9, tier: 2 }, { quality: 'low' })
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(0, 3, 60)
  camera.updateMatrixWorld()
  const kept = [...ring.districts.values()]
  ring.setTier(5)
  assert(kept.every((k) => [...ring.districts.values()].includes(k)), 'an upgrade leaves standing districts alone')
  assert.equal(ring.districts.size, ring.plan.slots.length)
  ring.update(0.1, camera)
  const s = ring.stats()
  assert(s.triangles < 420_000 && s.drawCalls < 190, `ring: ${JSON.stringify(s)}`)
  assert(ring.heightAt(0, 0) === null && ring.heightAt(0, 50) === 0)
  // From the city's front street every district's way in is open.
  const got = walk(ring.solids(), (x, z) => ring.heightAt(x, z), [ring.plan.outerHalf, ring.plan.outerHalf], [0, 50], 0.5)
  for (const d of ring.districts.values()) {
    const o = d.plan.offset
    assert(got.reached(o.x + Math.sin(o.yaw) * 20, o.z + Math.cos(o.yaw) * 20, 2), `${d.plan.kind} cannot be reached`)
  }
  assert(got.drop < 0.65, `ring: a drop of ${got.drop}`)
  ring.setTier(1)
  assert.equal(ring.districts.size, 0)
  ring.dispose()
  assert.equal(DistrictKit.count, 0)
}

console.log('outer-districts: ok')
