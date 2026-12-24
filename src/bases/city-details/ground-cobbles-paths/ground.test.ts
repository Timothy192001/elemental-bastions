// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/ground-cobbles-paths/ground.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { distanceToPolygon, inPolygon, isWalkable, polygonsOverlap, starterBaseLayout } from '../../layout/index.ts'
import {
  BRIDGE,
  CANAL,
  GROUND_THEMES,
  PLAZA,
  canalSpan,
  cityGroundPlan,
  cityHeight,
  citySolids,
  createCityGroundLayout,
  createCobbleRoadSegment,
  createElementalCanal,
  createPlazaMedallion,
  groundTheme,
  librariesInUse,
  plazaPlan,
  plazaRuns,
  toLocal,
  toWorld,
  type GroundPiece,
} from './index.ts'
import { cobblePattern, mosaicShapes, mosaicTone } from './patterns.ts'
import { paintCobbles, paintMosaic } from './pictures.ts'

const low = { quality: 'low' } as const

// ---------- patterns and pictures ----------
for (const cut of ['round', 'wave', 'hex', 'slab'] as const) {
  const p = cobblePattern(cut, 9)
  const a = { id: 0, edge: 0 }
  const b = { id: 0, edge: 0 }
  for (let i = 0; i < 200; i++) {
    const x = (i * 0.37) % p.tile
    const z = (i * 0.61) % p.tile
    p.at(x, z, a)
    p.at(x + p.tile, z - p.tile, b)
    assert.ok(a.id === b.id && Math.abs(a.edge - b.edge) < 1e-6, `${cut} repeats without a seam`)
  }
  for (const c of p.cells) {
    p.at(c.x, c.z, a)
    assert.equal(a.id, c.id, `${cut}: a stone's middle is on that stone`)
    for (const [dx, dz] of c.outline) {
      p.at(c.x + dx * 0.9, c.z + dz * 0.9, a)
      assert.equal(a.id, c.id, `${cut}: a stone's outline is its own`)
    }
  }
}
for (const f of FACTION_IDS) {
  const t = GROUND_THEMES[f]
  const pic = paintCobbles(t, 64)
  assert.deepEqual(pic.color, paintCobbles(t, 64).color, `${f} paints the same every time`)
  assert.equal(pic.glow !== null, f === 'flame', 'only Flame has lit seams')
  let up = 0
  for (let i = 2; i < pic.normal.length; i += 4) up += pic.normal[i] / (pic.normal.length / 4)
  assert.ok(up > 170 && up < 254, `${f} has relief, not noise (${up})`)
  const shapes = mosaicShapes(t.design)
  const seen = new Set<number>()
  for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) seen.add(mosaicTone(shapes, i / 60, j / 60))
  assert.equal(seen.size, 4, `${f}'s mosaic shows all four colours`)
  assert.equal(paintMosaic(t, 4, 32).height, 64)
}

// ---------- the plan ----------
for (const [x, z] of [[3, 4], [-7, 2]]) {
  const p = { x: 5, z: -2, yaw: 0.7 }
  const [a, b] = toLocal(p, ...toWorld(p, x, z))
  assert.ok(Math.hypot(a - x, b - z) < 1e-9)
}
const open = plazaPlan()
assert.equal(plazaRuns(open).length, 4)
const turned = plazaRuns(open).reduce((s, [a, b]) => s + b - a, 0) + open.openings.reduce((s, o) => s + o.half * 2, 0)
assert.ok(Math.abs(turned - Math.PI * 2) < 1e-6, 'balustrades and flights go once round')

for (const f of FACTION_IDS) {
  for (let seed = 0; seed < 25; seed++) {
    const base = starterBaseLayout(f, seed)
    const plan = cityGroundPlan(f, seed, GROUND_THEMES[f].channel)
    assert.deepEqual(plan, cityGroundPlan(f, seed, GROUND_THEMES[f].channel))
    assert.equal(plan.canals.length, 2)
    assert.equal(plan.bridges.length, 4, 'every street has its bridge')
    const solids = citySolids(plan)

    // canals keep off the plaza and out of every zone
    for (const c of plan.canals) {
      const half = canalSpan(c.width) / 2
      assert.ok(Math.abs(c.x - plan.plaza.x) - half > plan.plaza.radius, `${f} ${seed}: the canal clears the plaza`)
      const area = [{ x: c.x - half, z: -39 }, { x: c.x + half, z: -39 }, { x: c.x + half, z: 39 }, { x: c.x - half, z: 39 }]
      for (const z of base.zones) assert.ok(!polygonsOverlap(area, z.area), `${f} ${seed}: the canal keeps out of ${z.id}`)
    }
    // nobody who works, waits or arrives here stands in something
    for (const s of [base.spawn, ...base.npcs, ...base.interactions]) for (const q of solids) assert.ok(distanceToPolygon(q.area, s.x, s.z) > 0.4, `${f} ${seed}: ${s.id} is clear of ${q.id}`)
    // every path can be walked from end to end, on the level: no step higher than a stair
    for (const p of base.paths) {
      const dx = p.end.x - p.start.x
      const dz = p.end.z - p.start.z
      const n = Math.ceil(Math.hypot(dx, dz) / 0.1)
      let last = cityHeight(plan, p.start.x, p.start.z)
      for (let i = 1; i <= n; i++) {
        const x = p.start.x + (dx * i) / n
        const z = p.start.z + (dz * i) / n
        assert.ok(isWalkable(base, x, z))
        for (const q of solids) assert.ok(!inPolygon(q.area, x, z) && distanceToPolygon(q.area, x, z) > 0.45, `${f} ${seed}: ${p.id} is clear of ${q.id}`)
        const h = cityHeight(plan, x, z)
        assert.ok(h >= 0 && Math.abs(h - last) <= PLAZA.rise + 1e-6, `${f} ${seed}: ${p.id} climbs ${(h - last).toFixed(2)} m at ${x.toFixed(1)}, ${z.toFixed(1)}`)
        last = h
      }
    }
  }
}

// ---------- the pieces ----------
const box = new THREE.Box3()
/** Every number is real, faces look the way their normals do, and nothing is empty. */
function check(p: GroundPiece, name: string): void {
  assert.ok(p.stats.triangles > 100 && p.stats.drawCalls === p.group.children.length, name)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const n = new THREE.Vector3()
  for (const o of p.group.children) {
    const g = (o as THREE.Mesh).geometry
    const pos = g.getAttribute('position')
    assert.ok(pos.count > 0 && Array.from(pos.array).every(Number.isFinite), `${name} ${o.name}: positions`)
    assert.ok(g.boundingSphere === null || Number.isFinite(g.boundingSphere.radius))
    const nrm = g.getAttribute('normal')
    if (!nrm || !g.index) continue
    assert.ok(Array.from(nrm.array).every(Number.isFinite), `${name} ${o.name}: normals`)
    let wrong = 0
    for (let i = 0; i < g.index.count; i += 3) {
      const [i0, i1, i2] = [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)]
      a.fromBufferAttribute(pos, i0)
      b.fromBufferAttribute(pos, i1).sub(a)
      c.fromBufferAttribute(pos, i2).sub(a)
      b.cross(c)
      if (b.lengthSq() > 1e-14 && b.dot(n.fromBufferAttribute(nrm, i0)) < 0) wrong++
    }
    assert.equal(wrong, 0, `${name} ${o.name}: ${wrong} faces look inward`)
  }
}

/** What a piece is, as numbers: two alike pieces give the same. */
function print(p: GroundPiece): string {
  return p.group.children
    .map((o) => {
      const m = o as THREE.InstancedMesh
      const at = m.isInstancedMesh ? m.instanceMatrix.array : m.geometry.getAttribute('position').array
      let h = at.length
      for (let i = 0; i < at.length; i++) h = (Math.imul(h, 31) + Math.round(at[i] * 1000)) | 0
      return `${o.name}:${h}`
    })
    .join(' ')
}

for (const f of FACTION_IDS) {
  const road = createCobbleRoadSegment(f, 4, { ...low, length: 10, width: 5 })
  check(road, `${f} road`)
  box.setFromObject(road.group)
  assert.ok(box.max.z < 5.1 && box.min.z > -5.1 && box.max.x < 2.6 && box.max.y < 0.2, `${f}'s road keeps to its size`)
  assert.ok(road.heightAt(0, 0) > road.heightAt(1.8, 0) && road.heightAt(0, 6) === 0, 'the road is cambered, and ends')

  const plaza = createPlazaMedallion(f, 4, low)
  check(plaza, `${f} plaza`)
  assert.ok(Math.abs(plaza.heightAt(0, 0) - 3 * PLAZA.rise) < 1e-9 && plaza.heightAt(0, 20) === 0)
  assert.ok(plaza.solids.length > 0)
  const flat = createPlazaMedallion(f, 4, { ...low, steps: 0, balustrade: false })
  assert.ok(flat.heightAt(0, 0) === 0 && flat.solids.length === 0)
  assert.ok(box.setFromObject(flat.group).max.y < 0.08, 'a plaza without steps lies level')

  const canal = createElementalCanal(f, 4, { ...low, bridges: [{ z: 2 }] })
  check(canal, `${f} canal`)
  assert.ok(canal.group.children.some((o) => o.name === 'cd-fluid'), `${f}'s channel runs`)
  assert.ok(canal.heightAt(0, -4) < -0.3 && Math.abs(canal.heightAt(0, 2) - BRIDGE.rise) < 1e-9 && canal.heightAt(1.2, -4) === CANAL.copingTop)
  assert.equal(canal.solids.some((s) => inPolygon(s.area, 0, 2)), false, 'the bridge can be crossed')
  assert.ok(canal.solids.some((s) => inPolygon(s.area, 0, -4)), 'the channel cannot')

  const city = createCityGroundLayout(f, 4, low)
  check(city, `${f} city`)
  assert.ok(city.stats.drawCalls <= 14, `${f}'s city takes ${city.stats.drawCalls} draw calls`)
  assert.ok(city.stats.triangles < 65000, `${f}'s city on Low has ${city.stats.triangles} triangles`)
  const twin = createCityGroundLayout(f, 4, low)
  const other = createCityGroundLayout(f, 5, low)
  assert.equal(print(city), print(twin), 'the same seed gives the same city')
  assert.notEqual(print(city), print(other), 'another seed another')
  const mat = (p: GroundPiece): THREE.Material => (p.group.children.find((o) => o.name === 'cd-dressed') as THREE.Mesh).material as THREE.Material
  assert.equal(mat(city), mat(twin), 'cities of one skin share their materials')
  assert.equal(librariesInUse(), 1, 'one skin in memory')

  // moving: water, bells and glow run on, once however many pieces share them
  const glow = (city.group.children.find((o) => o.name === 'cd-glow') as THREE.Mesh).material as THREE.MeshStandardMaterial
  const before = print(city)
  const shine = glow.emissiveIntensity
  for (let i = 0; i < 30; i++) for (const p of [city, twin]) p.update(1 / 30)
  assert.notEqual(glow.emissiveIntensity, shine, 'the glow breathes')
  assert.equal(print(city) !== before, f === 'gale', 'only the bells swing')
  assert.equal(print(city), print(twin))
  city.update(NaN)

  for (const p of [road, plaza, flat, canal, city, twin, other]) {
    p.dispose()
    p.dispose()
    assert.equal(p.group.children.length, 0)
  }
  assert.equal(librariesInUse(), 0, 'nothing stays behind')
  const budget = createCityGroundLayout(f, 4)
  assert.ok(budget.stats.triangles < 90000, `${f}'s city on Medium has ${budget.stats.triangles} triangles`)
  console.log(`  ${f}: ${budget.stats.triangles} triangles, ${budget.stats.drawCalls} draw calls on Medium`)
  budget.dispose()
}

// a map's own skin: new data, no new code
const skin = groundTheme('tide', { channel: 'stream', palette: { trim: 0x123456 } })
assert.equal(skin.palette.trim, 0x123456)
assert.equal(skin.palette.moss, GROUND_THEMES.tide.palette.moss, 'what it leaves out stays')
const dressed = createElementalCanal('tide', 1, { ...low, theme: { channel: 'stream', palette: { trim: 0x123456 } } })
assert.equal(dressed.theme.channel, 'stream')
dressed.dispose()
assert.throws(() => createCobbleRoadSegment('nobody' as never, 1))
assert.throws(() => createCobbleRoadSegment('stone', NaN))

console.log('city ground: ok')
