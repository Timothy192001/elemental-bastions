// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/road-bridges/road-bridges.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { distanceToPolygon, inPolygon, rectPolygon, starterBaseLayout, type Point } from '../../layout/index.ts'
import { archCurve, archOf, bridgeKey, buildBridge } from './bridge.ts'
import { lampSpots } from './furniture.ts'
import { buildCityRoadsAndBridges, dispose, gapCuts, makeHeightAt, planCityRoads, ROAD_THEMES, roadSolids, type CityRoadPlan } from './index.ts'
import { roadMaterialsAlive } from './material.ts'
import { outlines, overlaps, owners, signedArea, stations } from './ortho.ts'
import { drawPaving, planInlays } from './paving.ts'
import { roadRects } from './plan.ts'
import { gapRect, runRect } from './route.ts'
import { Shape } from './shape.ts'
import { drawSquares } from './square.ts'
import { medallionInlay } from './textures.ts'
import { ROAD_TIERS } from './types.ts'
import { deckHeight, deckLine } from './walk.ts'

/** Every site that can be walked to from the first square, on the paving alone, never through a solid. */
function walked(plan: CityRoadPlan): Set<string> {
  const height = makeHeightAt(plan)
  const shut = new Set<string>()
  for (const s of roadSolids(plan, lampSpots(plan).map((l) => ({ ...l, radius: 0.3 })))) {
    const xs = s.area.map((p) => p.x)
    const zs = s.area.map((p) => p.z)
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs) + 1; x++) for (let z = Math.floor(Math.min(...zs)); z <= Math.max(...zs) + 1; z++) {
      if (distanceToPolygon(s.area, x, z) < 0.35) shut.add(`${x},${z}`)
    }
  }
  const from = { x: Math.round(plan.plazas[0].x), z: Math.round(plan.plazas[0].z) }
  const seen = new Map([[`${from.x},${from.z}`, height(from.x, from.z)!]])
  const queue = [from]
  for (let p = queue.pop(); p; p = queue.pop()) {
    const y = seen.get(`${p.x},${p.z}`)!
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = { x: p.x + dx, z: p.z + dz }
      const key = `${q.x},${q.z}`
      if (seen.has(key) || shut.has(key)) continue
      const h = height(q.x, q.z)
      // A metre of steps climbs about half a metre.
      if (h === null || Math.abs(h - y) > 0.65) continue
      seen.set(key, h)
      queue.push(q)
    }
  }
  return new Set(plan.sites.filter((s) => {
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (seen.has(`${Math.round(s.x) + x},${Math.round(s.z) + z}`)) return true
    return false
  }).map((s) => s.id))
}

/** Every face looks the way its corners' light says it does. */
function facesRight(s: Shape, what: string): void {
  let wrong = 0
  for (let i = 0; i < s.idx.length; i += 3) {
    const [a, b, c] = [s.idx[i] * 3, s.idx[i + 1] * 3, s.idx[i + 2] * 3]
    const e = [0, 1, 2].map((k) => s.pos[b + k] - s.pos[a + k])
    const f = [0, 1, 2].map((k) => s.pos[c + k] - s.pos[a + k])
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
    if (Math.hypot(...n) < 1e-7) continue
    const light = [0, 1, 2].map((k) => s.nor[a + k] + s.nor[b + k] + s.nor[c + k])
    if (n[0] * light[0] + n[1] * light[1] + n[2] * light[2] < 0) wrong++
  }
  assert.equal(wrong, 0, `${what}: ${wrong} faces look the wrong way`)
  for (const list of [s.pos, s.nor, s.uv]) assert.ok(list.every(Number.isFinite), `${what}: a number is missing`)
}

// Outlines: two crossing roads make one ring of twelve corners; a ring road has a hole; the inside is on the left.
{
  const cross = outlines([{ minX: -10, maxX: 10, minZ: -2, maxZ: 2 }, { minX: -2, maxX: 2, minZ: -10, maxZ: 10 }])
  assert.equal(cross.length, 1)
  assert.equal(cross[0].length, 12)
  assert.equal(signedArea(cross[0]), 80 + 80 - 16)
  const ring = outlines([[-10, 10, -10, -6], [-10, 10, 6, 10], [-10, -6, -10, 10], [6, 10, -10, 10]].map(([minX, maxX, minZ, maxZ]) => ({ minX, maxX, minZ, maxZ })))
  assert.equal(ring.length, 2)
  assert.equal(ring.reduce((sum, l) => sum + signedArea(l), 0), 400 - 144)
  const outer = ring.filter((l) => signedArea(l) > 0)
  assert.deepEqual(owners([...outer, rectPolygon({ minX: -3, maxX: 3, minZ: -3, maxZ: 3 })], [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 50, z: 0 }]), [1, 0, -1])
}

for (const faction of FACTION_IDS) {
  for (let seed = 1; seed <= 8; seed++) {
    let below: CityRoadPlan | null = null
    for (const tier of ROAD_TIERS) {
      const name = `${faction} ${seed} tier ${tier}`
      const plan = planCityRoads({ faction, seed, tier })
      if (seed === 1) assert.deepEqual(plan, planCityRoads({ faction, seed, tier }), `${name}: the same every time`)
      assert.deepEqual(plan.unreached, [], `${name}: every site has a road`)

      // Nothing is built through a building, and only bridges cross a channel.
      const rects = roadRects(plan)
      for (const r of plan.runs) for (const b of plan.blocks) assert.ok(!overlaps(runRect(r), b, -0.03), `${name}: ${r.id} runs through ${b.id}`)
      for (const g of plan.gaps) for (const r of rects) assert.ok(!overlaps(gapRect(g), r), `${name}: a road lies in ${g.id}`)
      for (const r of plan.runs) for (const g of plan.gaps) {
        if (!overlaps(runRect(r), gapRect(g))) continue
        const over = plan.bridges.filter((b) => b.gap === g.id && b.axis === r.axis && Math.abs((r.axis === 'x' ? b.z : b.x) - r.at) < 0.01)
        assert.equal(over.length, 1, `${name}: ${r.id} needs one bridge over ${g.id}`)
        assert.ok(over[0].half >= r.half, `${name}: a bridge as wide as its road`)
      }
      for (const [i, a] of plan.bridges.entries()) for (const b of plan.bridges.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 9, `${name}: two bridges in one place`)

      // Squares keep off buildings and channels.
      for (const p of plan.plazas) {
        const area = { minX: p.x - p.radius - 2, maxX: p.x + p.radius + 2, minZ: p.z - p.radius - 2, maxZ: p.z + p.radius + 2 }
        for (const b of [...plan.blocks, ...gapCuts(plan)]) assert.ok(!overlaps(area, b), `${name}: ${p.id} stands on something`)
      }

      // Growing only adds: every road of the tier below is still there.
      if (below) {
        const height = makeHeightAt(plan)
        for (const r of below.runs) for (const t of [0.1, 0.5, 0.9]) {
          const at = r.from + (r.to - r.from) * t
          assert.ok(height(...((r.axis === 'x' ? [at, r.at] : [r.at, at]) as [number, number])) !== null, `${name}: ${r.id} is gone`)
        }
        assert.ok(plan.runs.length > below.runs.length)
      }
      below = plan

      // The paving is filled exactly: its triangles cover the outlines less their holes, once.
      const loops = outlines(rects).map((l) => ({ hole: signedArea(l) < 0, ring: stations(l, { inner: 1.7, outer: 4, steps: 3 }).slice(0, -1).map((p): Point => ({ x: p.x + p.mx * 0.72, z: p.z + p.mz * 0.72 })) }))
      const inlays = planInlays(plan)
      const rings = loops.filter((l) => !l.hole).map((l) => l.ring)
      for (const t of [...inlays.tracks.map((r) => ({ x: r.minX, z: r.minZ })), ...inlays.rosettes]) assert.ok(owners(rings, [t])[0] >= 0, `${name}: an inlay lies off the road`)
      const s = new Shape()
      drawPaving(s, plan, false)
      let flat = 0
      for (let i = 0; i < s.idx.length; i += 3) {
        const [a, b, c] = [s.idx[i], s.idx[i + 1], s.idx[i + 2]]
        if (![a, b, c].every((k) => s.pos[k * 3 + 1] === 0.06 && s.nor[k * 3 + 1] === 1)) continue
        flat += Math.abs((s.pos[b * 3] - s.pos[a * 3]) * (s.pos[c * 3 + 2] - s.pos[a * 3 + 2]) - (s.pos[c * 3] - s.pos[a * 3]) * (s.pos[b * 3 + 2] - s.pos[a * 3 + 2])) / 2
      }
      const disc = (r: number): number => 6 * r * r * Math.sin(Math.PI / 6)
      const want = loops.reduce((sum, l) => sum + signedArea(l.ring), 0) - inlays.tracks.reduce((sum, r) => sum + (r.maxX - r.minX) * (r.maxZ - r.minZ), 0) - inlays.rosettes.reduce((sum, r) => sum + disc(r.radius), 0)
      assert.ok(Math.abs(flat - want) < 1, `${name}: paving covers ${flat.toFixed(1)} of ${want.toFixed(1)} m2`)
      if (seed === 1) {
        facesRight(s, `${name} paving`)
        const q = new Shape()
        drawSquares(q, plan)
        facesRight(q, `${name} squares`)
      }
    }
  }

  // On foot from the first square to every door, over bridges and up steps.
  for (const tier of faction === 'tide' ? ROAD_TIERS : [5] as const) {
    const plan = planCityRoads({ faction, seed: 4, tier })
    const got = walked(plan)
    assert.deepEqual(plan.sites.filter((s) => !got.has(s.id)).map((s) => s.id), [], `${faction} tier ${tier}: doors out of reach`)
  }

  // Bridges: steps no higher than a stair, the arch clear of deck and water, every face right way out.
  const plan = planCityRoads({ faction, seed: 1, tier: 5 })
  assert.ok(plan.bridges.some((b) => b.stepped) && plan.bridges.some((b) => !b.stepped), 'both kinds of bridge')
  for (const b of new Map(plan.bridges.map((q) => [bridgeKey(q), q])).values()) {
    for (let t = -b.halfLength; t < b.halfLength; t += 0.05) assert.ok(Math.abs(deckHeight(b, t + 0.05) - deckHeight(b, t)) < 0.2, `${faction}: too high a step`)
    const arch = archOf(faction, b)
    for (let z = -arch.span; z <= arch.span; z += 0.1) {
      const under = arch.spring + (arch.crown - arch.spring) * archCurve(ROAD_THEMES[faction].bridge.arch, z / arch.span)
      assert.ok(under < deckLine(b, z) - 0.25, `${faction}: the arch comes through the deck`)
    }
    assert.ok(arch.spring > ROAD_THEMES[faction].gap.level, 'it springs clear of what runs below')
    for (const high of [true, false]) facesRight(buildBridge(faction, b, high), `${faction} bridge`)
  }
  let inlaid = 0
  for (let i = 0; i < 400; i++) inlaid += medallionInlay(faction, ((i % 20) - 9.5) / 10, (Math.floor(i / 20) - 9.5) / 10) / 400
  assert.ok(inlaid > 0.05 && inlaid < 0.5, `${faction} medallion`)
}

// The starter outpost: the roads lie on the base's own paths.
{
  const base = starterBaseLayout('stone', 9)
  const height = makeHeightAt(planCityRoads({ faction: 'stone', seed: 9, tier: 1 }))
  for (const p of base.paths) for (const t of [0.02, 0.5, 0.98]) assert.ok(height(p.start.x + (p.end.x - p.start.x) * t, p.start.z + (p.end.z - p.start.z) * t) !== null, p.id)
}
assert.notEqual(JSON.stringify(planCityRoads({ faction: 'gale', seed: 1, tier: 5 }).runs), JSON.stringify(planCityRoads({ faction: 'gale', seed: 2, tier: 5 }).runs), 'another seed, another city')

// A host's own city: the road goes round a building, over the channel once, and a shut-in door is reported.
{
  const plan = planCityRoads({
    faction: 'flame', seed: 0, tier: 2,
    plazas: [{ id: 'hub', x: 0, z: 0, radius: 7, lift: 0.45, since: 1 }],
    sites: [
      { id: 'far', x: 30, z: 40, yaw: Math.PI, since: 1 }, { id: 'near', x: -20, z: 5, yaw: Math.PI / 2, since: 1 },
      { id: 'shut-in', x: 60, z: 0, yaw: 0, since: 1 }, { id: 'later', x: -30, z: -20, yaw: 0, since: 3 },
    ],
    blocks: [
      { id: 'house', minX: 10, maxX: 20, minZ: -10, maxZ: 10, since: 1 },
      ...[[50, 70, -10, -5], [50, 70, 5, 10], [50, 55, -10, 10], [65, 70, -10, 10]].map(([minX, maxX, minZ, maxZ], i) => ({ id: `pen-${i}`, minX, maxX, minZ, maxZ, since: 1 as const })),
    ],
    gaps: [{ id: 'trench', start: { x: -80, z: 22 }, end: { x: 80, z: 22 }, half: 4, since: 1 }],
  })
  assert.deepEqual(plan.unreached, ['shut-in'])
  assert.equal(plan.bridges.length, 1)
  assert.equal(plan.sites.length, 3)
  const got = walked(plan)
  assert.ok(got.has('far') && got.has('near'))
  assert.equal(planCityRoads({ faction: 'tide', seed: 0, tier: 1, sites: [] }).runs.length, 0, 'an empty city has no roads')
}
assert.throws(() => planCityRoads({ faction: 'stone', seed: 1, tier: 1, trunks: [{ id: 'slant', kind: 'lane', start: { x: 0, z: 0 }, end: { x: 5, z: 5 }, since: 1 }] }))
assert.throws(() => planCityRoads({ faction: 'stone', seed: 1, tier: 6 as 5 }))

// The network itself: budget, growth, placing in the scene, and nothing left behind.
{
  let shapes = 0
  const made = THREE.BufferGeometry.prototype.setIndex
  THREE.BufferGeometry.prototype.setIndex = function (this: THREE.BufferGeometry, ...args) {
    shapes++
    this.addEventListener('dispose', () => shapes--)
    return made.apply(this, args)
  }
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(0, 2, 60)
  camera.updateMatrixWorld()
  for (const faction of FACTION_IDS) {
    const net = buildCityRoadsAndBridges({ faction, seed: 3, tier: 5 }, { quality: 'low' })
    const all = net.info().triangles
    net.update(1 / 60, camera)
    const { triangles, meshes } = net.info()
    assert.ok(meshes <= 10, `${meshes} meshes`)
    assert.ok(triangles < 150000 && triangles < all, `${faction}: ${triangles} triangles of ${all} on a phone`)
    net.dispose()
  }
  const a = buildCityRoadsAndBridges({ faction: 'tide', seed: 3, tier: 1 }, { quality: 'low' })
  const b = buildCityRoadsAndBridges({ faction: 'tide', seed: 3, tier: 1 }, { quality: 'low', offset: { x: 500, y: 2, z: -40, yaw: Math.PI / 2 } })
  assert.equal(roadMaterialsAlive(), 1, 'two cities of a faction share their textures')
  scene.add(a.root, b.root)
  // A quarter turn takes the way +z to +x.
  assert.ok(Math.abs(a.heightAt(0, 20)! + 2 - b.heightAt(520, -40)!) < 1e-9)
  assert.equal(b.heightAt(0, 20), null)
  assert.ok(b.solids().every((s) => s.area.every((p) => p.x > 400)))
  a.setTier(4)
  assert.equal(a.tier, 4)
  assert.equal(a.info().bridges, a.plan.bridges.length)
  const rail = a.solids().find((s) => s.id.includes('parapet'))!
  assert.ok(inPolygon(rail.area, rail.area[0].x / 2 + rail.area[2].x / 2, rail.area[0].z / 2 + rail.area[2].z / 2))
  a.dispose()
  a.dispose()
  assert.equal(scene.children.length, 1)
  dispose()
  assert.equal(scene.children.length, 0)
  assert.equal(roadMaterialsAlive(), 0)
  assert.equal(shapes, 0, 'every geometry given back')
  THREE.BufferGeometry.prototype.setIndex = made
}
console.log('road-bridges: ok')
