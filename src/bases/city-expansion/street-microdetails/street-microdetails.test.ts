// node --experimental-strip-types --disable-warning=ExperimentalWarning <this file>
import assert from 'node:assert/strict'
import { FACTION_IDS, makeRng } from '../../core/index.ts'
import {
  boundsOf, distanceToPolygon, distanceToSegment, inPolygon, isWalkable, polygonsOverlap, rectPolygon, starterBaseLayout, type Point,
} from '../../layout/index.ts'
import * as THREE from 'three'
import { FACTION_PROPS, HEAD_ROOM, MICRO_PROP_IDS, MICRO_PROPS, VARIANTS } from './catalog.ts'
import { COURTYARD_GROUPS } from './courtyardDressing.ts'
import { dressDistricts, MICRO_QUALITY, StreetMicroDetails } from './dressing.ts'
import { microGeometry } from './factionMicroProps.ts'
import { microSolids, offsetPoint, SCATTER, scatterDistricts, scatterMicroDetails, siteFromLayout } from './scatter.ts'
import type { DressingSite, MicroSolid } from './types.ts'

const VERBOSE = !!(globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.VERBOSE
/** Triangles in one prop. */
const NEAR_MOST = 3200
const FAR_MOST = 720

// ---------- the props ----------

assert.equal(MICRO_PROP_IDS.length, 24)
for (const f of FACTION_IDS) assert.equal(FACTION_PROPS[f].length, 6)

for (const id of MICRO_PROP_IDS) {
  const info = MICRO_PROPS[id]
  for (let v = 0; v < VARIANTS; v++) for (const near of [true, false]) {
    const g = microGeometry(id, v, near)
    const name = `${id}/${v}/${near ? 'near' : 'far'}`
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), fx = g.getAttribute('aFx')
    const tris = g.index!.count / 3
    if (VERBOSE) console.log(name, tris, g.boundingBox!.min.toArray().map((x) => x.toFixed(2)).join(), g.boundingBox!.max.toArray().map((x) => x.toFixed(2)).join())
    assert.ok(tris > 20 && tris <= (near ? NEAR_MOST : FAR_MOST), `${name}: ${tris} triangles`)
    for (const a of Object.values(g.attributes)) for (const x of a.array) if (!Number.isFinite(x)) assert.ok(false, `${name}: a broken number`)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), sway = Math.abs(fx.getZ(i))
      const at = `${name} at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`
      assert.ok(y > -0.05 && y <= info.height + 0.01, `${at}: height`)
      assert.ok(Math.abs(x) <= info.reach.hw + 0.01 && Math.abs(z) <= info.reach.hd + 0.01, `${at}: outside its reach`)
      // The wind moves a thing at most about 1.2 times its share.
      if (info.role === 'flat') assert.ok(y <= 0.06, `${at}: something to trip over`)
      else if (y - sway * 0.3 < HEAD_ROOM) {
        assert.ok(info.solids.some((b) => Math.abs(x - b.x) <= b.hw + 0.02 && Math.abs(z - b.z) <= b.hd + 0.02), `${at}: stands outside its solid box`)
      }
    }
    // Every face looks the way its normals do.
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3()
    for (let i = 0; i < g.index!.count; i += 3) {
      const [i0, i1, i2] = [g.index!.getX(i), g.index!.getX(i + 1), g.index!.getX(i + 2)]
      a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1).sub(a); c.fromBufferAttribute(p, i2).sub(a)
      m.fromBufferAttribute(n, i0)
      m.x += n.getX(i1) + n.getX(i2); m.y += n.getY(i1) + n.getY(i2); m.z += n.getZ(i1) + n.getZ(i2)
      assert.ok(b.cross(c).dot(m) >= -1e-9, `${name}: face ${i / 3} inside out`)
    }
  }
}

for (const f of FACTION_IDS) for (const g of COURTYARD_GROUPS[f]) {
  for (const m of g.members) {
    assert.equal(MICRO_PROPS[m.prop].faction, f, `${g.id}: ${m.prop}`)
    assert.ok(MICRO_PROPS[m.prop].solids.length <= 1, `${g.id}: ${m.prop} has more than one solid part`)
  }
  // Nothing in a group stands in something else of it.
  const boxes = g.members.map((m) => microSolids([{ prop: m.prop, variant: 0, x: m.x, y: 0, z: m.z, yaw: m.yaw ?? 0, stretch: 1, scale: m.scale ?? 1, tone: 1 }])[0]).filter(Boolean)
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(!polygonsOverlap(a.area, b.area), `${g.id}: two things in one place`)))
}

// ---------- the scatter ----------

const STEP = 0.5
const BODY = 0.5

/** Cells a walker can stand in, and what can be reached from `from`. */
function walk(ok: (x: number, z: number) => boolean, half: number, from: Point): { open: Set<number>; reached: Set<number>; key: (x: number, z: number) => number } {
  const n = Math.round((half * 2) / STEP) + 1
  const key = (x: number, z: number): number => Math.round((z + half) / STEP) * n + Math.round((x + half) / STEP)
  const open = new Set<number>()
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (ok(i * STEP - half, j * STEP - half)) open.add(j * n + i)
  const reached = new Set<number>([key(from.x, from.z)])
  const queue = [...reached]
  while (queue.length) {
    const k = queue.pop()!
    for (const d of [1, -1, n, -n]) if (open.has(k + d) && !reached.has(k + d)) { reached.add(k + d); queue.push(k + d) }
  }
  return { open, reached, key }
}

const near = (s: MicroSolid, x: number, z: number, r: number): boolean => distanceToPolygon(s.area, x, z) < r

let most = 0, least = Infinity
const seen = new Set<string>()
for (const faction of FACTION_IDS) {
  for (let seed = 1; seed <= 14; seed++) {
    const layout = starterBaseLayout(faction, seed)
    const site = siteFromLayout(layout)
    const plan = scatterMicroDetails(site, { faction, seed, density: seed % 3 ? undefined : 1 })
    const name = `${faction} base ${seed}`
    assert.deepEqual(scatterMicroDetails(site, { faction, seed, density: seed % 3 ? undefined : 1 }), plan, `${name}: not the same twice`)
    assert.ok(JSON.stringify(scatterMicroDetails(site, { faction, seed: seed + 1000 })) !== JSON.stringify(plan), `${name}: the seed does nothing`)
    most = Math.max(most, plan.length); least = Math.min(least, plan.length)
    for (const p of plan) { assert.equal(MICRO_PROPS[p.prop].faction, faction); seen.add(p.prop) }
    const solids = microSolids(plan)
    for (const s of solids) {
      for (const path of layout.paths) for (const c of s.area) assert.ok(distanceToSegment(path.start, path.end, c.x, c.z) >= path.width / 2, `${name}: ${s.id} on ${path.id}`)
      for (const o of layout.solids) assert.ok(!polygonsOverlap(s.area, o.area), `${name}: ${s.id} in ${o.id}`)
      for (const k of site.keepClear!) assert.ok(distanceToPolygon(s.area, k.x, k.z) >= k.radius - 1e-3, `${name}: ${s.id} too near something in use`)
    }
    solids.forEach((a, i) => solids.slice(i + 1).forEach((b) => assert.ok(!polygonsOverlap(a.area, b.area), `${name}: ${a.id} in ${b.id}`)))
    // Whatever could be reached before still can be, wherever there is still room to stand.
    if (seed > 6) continue
    const before = walk((x, z) => isWalkable(layout, x, z), 40, layout.spawn)
    const after = walk((x, z) => isWalkable(layout, x, z) && !solids.some((s) => near(s, x, z, BODY)), 40, layout.spawn)
    // A cell squeezed in behind a prop against the edge of its square is no place to get to.
    let lost = 0
    for (const c of after.open) if (before.reached.has(c) && !after.reached.has(c)) lost++
    assert.ok(lost <= before.reached.size * 0.01, `${name}: ${lost} cells cut off`)
    for (const i of layout.interactions) {
      if (before.reached.has(before.key(i.x, i.z))) assert.ok(after.reached.has(after.key(i.x, i.z)), `${name}: cannot get to ${i.id}`)
    }
  }
}
assert.ok(least >= 25, `a base with only ${least} props`)
assert.ok(most <= 260, `a base with ${most} props`)
assert.equal(seen.size, 24, `never used: ${MICRO_PROP_IDS.filter((p) => !seen.has(p))}`)

// A made-up district: houses either side of a street given only as an area, a yard and a market.
function district(seed: number): DressingSite {
  const r = makeRng(seed)
  const box = (x: number, z: number, w: number, d: number): Point[] => rectPolygon({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 })
  const solids = []
  const keepClear = []
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const z = -14 + i * 14, w = 6 + r() * 2
    solids.push({ area: box(side * (5 + w / 2), z, w, 8 + r() * 2), lean: true })
    keepClear.push({ x: side * 4.6, z, radius: 1.6 })
  }
  return {
    areas: [
      { id: 'street', kind: 'street', area: box(0, 0, 10, 48) },
      { id: 'yard', kind: 'courtyard', area: box(24, 0, 16, 20) },
      { id: 'market', kind: 'market', area: box(-24, 0, 16, 24) },
    ],
    solids, keepClear,
    bounds: { minX: -34, maxX: 34, minZ: -24, maxZ: 24 },
  }
}
for (const faction of FACTION_IDS) for (let seed = 1; seed <= 25; seed++) {
  const site = district(seed)
  const plan = scatterMicroDetails(site, { faction, seed })
  const solids = microSolids(plan)
  assert.ok(plan.length >= 20, `${faction} district ${seed}: ${plan.length} props`)
  for (const s of solids) {
    // The street's own lane: 60% of its width.
    for (const c of s.area) if (inPolygon(site.areas[0].area, c.x, c.z)) assert.ok(Math.abs(c.x) >= 3, `${faction} district ${seed}: in the lane`)
    for (const o of site.solids!) assert.ok(!polygonsOverlap(s.area, o.area), `${faction} district ${seed}: in a house`)
  }
  const area = site.areas[1].area, b = boundsOf(area)
  const ok = (x: number, z: number): boolean => inPolygon(area, x, z) && !solids.some((s) => near(s, x, z, BODY))
  const free = [...Array(400)].map((_, i) => ({ x: Math.round((b.minX + 1 + (i % 20) * 0.7) / STEP) * STEP, z: Math.round((b.minZ + 1 + Math.floor(i / 20) * 0.9) / STEP) * STEP })).find((p) => ok(p.x, p.z))!
  const w = walk(ok, 40, free)
  assert.ok(w.reached.size >= w.open.size * 0.98, `${faction} yard ${seed}: ${w.open.size - w.reached.size} of ${w.open.size} cells cut off`)
}

// Moving a district moves its dressing and changes nothing else.
{
  const site = district(3), offset = { x: 120, y: 2, z: -40, yaw: 1.1 }
  const here = scatterMicroDetails(site, { faction: 'gale', seed: 9 }), there = scatterMicroDetails(site, { faction: 'gale', seed: 9, offset })
  assert.equal(here.length, there.length)
  here.forEach((p, i) => {
    const q = offsetPoint(p, offset)
    assert.ok(Math.hypot(q.x - there[i].x, q.z - there[i].z) < 0.01 && there[i].y === p.y + 2)
  })
  const a = microSolids(here), b = microSolids(there)
  a.forEach((s, i) => s.area.forEach((p, k) => { const q = offsetPoint(p, offset); assert.ok(Math.hypot(q.x - b[i].area[k].x, q.z - b[i].area[k].z) < 0.01) }))
}
assert.equal(scatterMicroDetails(district(1), { faction: 'tide', seed: 1, density: 0 }).length, 0)
{
  // Copies of one stamp differ, and a spot on a slope gets its height.
  const twice = scatterDistricts([{ site: district(1) }, { site: district(1), offset: { x: 100 } }], { faction: 'stone', seed: 4 })
  const first = twice.filter((p) => p.x < 50), second = twice.filter((p) => p.x >= 50).map((p) => ({ ...p, x: p.x - 100 }))
  assert.ok(JSON.stringify(first) !== JSON.stringify(second))
  const hill = scatterMicroDetails({ ...district(1), heightAt: (x) => x * 0.1 }, { faction: 'stone', seed: 4 })
  for (const p of hill) assert.ok(Math.abs(p.y - p.x * 0.1) < 0.01)
}
// Anything goes in without breaking: nothing at all, a street at an angle, a tiny yard.
for (const faction of FACTION_IDS) {
  assert.deepEqual(scatterMicroDetails({ areas: [] }, { faction, seed: 1 }), [])
  const c = Math.cos(0.6), s = Math.sin(0.6)
  const slanted = rectPolygon({ minX: -4, maxX: 4, minZ: -20, maxZ: 20 }).map((p) => ({ x: p.x * c + p.z * s, z: -p.x * s + p.z * c }))
  const plan = scatterMicroDetails({ areas: [{ id: 'a', kind: 'street', area: slanted }] }, { faction, seed: 2 })
  assert.ok(plan.length > 4)
  for (const q of microSolids(plan)) for (const p of q.area) assert.ok(Math.abs(p.x * c - p.z * s) >= 2.4, `${faction}: in a slanted lane`)
  scatterMicroDetails({ areas: [{ id: 'b', kind: 'courtyard', area: rectPolygon({ minX: 0, maxX: 2, minZ: 0, maxZ: 2 }) }] }, { faction, seed: 1, density: 1 })
}

// ---------- drawing ----------

{
  const small = MICRO_QUALITY.low.texture
  ;(MICRO_QUALITY.low as { texture: number }).texture = 8
  const districts = Array.from({ length: 8 }, (_, i) => ({ site: district(i + 1), offset: { x: (i % 4) * 70, z: Math.floor(i / 4) * 50 } }))
  let worst = { calls: 0, triangles: 0 }
  for (const faction of FACTION_IDS) {
    const d = dressDistricts(districts, { faction, seed: 5, quality: 'low' })
    const cam = new THREE.PerspectiveCamera(60, 844 / 390, 0.1, 300)
    for (let i = 0; i < 24; i++) {
      cam.position.set((i % 4) * 70 + 1, 3, -20 + Math.floor(i / 4) * 12)
      cam.lookAt(cam.position.x + Math.sin(i), 1.2, cam.position.z + Math.cos(i) * 5)
      d.update(i, cam)
      const s = d.stats()
      worst = { calls: Math.max(worst.calls, s.calls), triangles: Math.max(worst.triangles, s.triangles) }
    }
    // Turned to the sky there is nothing to draw.
    cam.position.set(0, 60, 0); cam.lookAt(0, 200, 1)
    d.update(1, cam)
    assert.equal(d.stats().drawn, 0)
    const again = new StreetMicroDetails({ faction, placements: d.placements, quality: 'low' })
    d.dispose(); d.dispose()
    assert.equal(again.stats().drawn, d.placements.length)
    again.dispose()
  }
  console.log(`  eight districts on a phone, worst view: ${worst.calls} calls, ${Math.round(worst.triangles)} triangles`)
  assert.ok(worst.calls <= 24 && worst.triangles <= 90000, JSON.stringify(worst))
  ;(MICRO_QUALITY.low as { texture: number }).texture = small
  assert.throws(() => new StreetMicroDetails({ faction: 'tide', placements: [{ prop: 'silk-sail', variant: 0, x: 0, y: 0, z: 0, yaw: 0, stretch: 1, scale: 1, tone: 1 }], quality: 'low' }))
}
console.log(`street-microdetails: ok (gap ${SCATTER.gap} m, ${least}-${most} props in a starter base)`)
