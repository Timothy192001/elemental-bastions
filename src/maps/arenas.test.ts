// Map Forge arenas: the format's checks, the ground recipe, where things stand, and that every arena in
// src/maps/arenas can be fought in. Reads the same files the game ships.
import { arenaStarts, entranceSpot, NO_STARTS } from './spawns.ts'
import assert from 'node:assert/strict'
// @ts-expect-error node's types are not part of this project (tsconfig "types": [])
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import type { BufferAttribute } from 'three'
import { arenaMapDef } from './arena-def.ts'
import { planBatches } from './forge/assets/render/budget.ts'
import { ASSET_CATALOG } from './forge/assets/catalog.ts'
import { GENERATORS } from './forge/assets/generators/library.ts'
import { Heightfield } from './forge/runtime/heightfield.ts'
import { arenaProblems, isProcedural, SCANS, type ArenaManifest, type HeightFeature } from './format.ts'
import { layoutArena, placeSpots, solidCircles } from './layout.ts'
import { createRng } from './forge/assets/core/rng.ts'
import { applyFeature, bakeRecipe, emberAt, layerWeights, lineDistance, turnBetween } from './recipe.ts'
import { chunkLines, strideAt, terrainGeometries } from './render/terrain.ts'
import type { ForgeArena } from './types.ts'
import { MAP_DEFS } from '../game/map-defs.ts'
import { mapProblem, registerMap, useMap, arenaHeart } from '../game/maps.ts'
import { normalizeSetup, modeOnMap } from '../game/modes.ts'
import { heightAt, surfaceAt } from '../game/terrain.ts'
import { BASE_POS } from '../game/elements.ts'

const root = new URL('./arenas/', import.meta.url)
const text = (url: URL): string => readFileSync(url, 'utf8') as string
const ids = (readdirSync(root) as string[]).filter((d) => existsSync(new URL(`${d}/map-manifest.json`, root)))
const arenas = new Map<string, ArenaManifest>(ids.map((d) => [d, JSON.parse(text(new URL(`${d}/map-manifest.json`, root)))]))
let n = 0
const test = (name: string, run: () => void): void => {
  try {
    run()
    n++
  } catch (e) {
    console.error(`FAILED: ${name}`)
    throw e
  }
}

const stub = (m: ArenaManifest, field: Heightfield): ForgeArena => ({
  sky: {} as ForgeArena['sky'], ready: true, starts: NO_STARTS, ridges: false, colliders: [], load: () => Promise.resolve(), heightAt: (x, z) => field.heightAt(x, z),
  wetAt: () => false, surfaceAt: () => 'stone', colorAt: () => 0, release() {}, build: () => { throw new Error(m.id) },
})

test('the three starter arenas are there', () => {
  for (const id of ['volcanic-basalt-ridge', 'coastal-tide-temple', 'alpine-wind-sanctuary']) assert.ok(arenas.has(id), id)
})

test('manifests that cannot be played say why', () => {
  const good = arenas.get('coastal-tide-temple') as ArenaManifest
  assert.deepEqual(arenaProblems(good), [])
  const says = (m: unknown, what: RegExp): void => assert.ok(arenaProblems(m).some((l) => what.test(l)), `${what} in ${arenaProblems(m)}`)
  says(null, /not a JSON object/)
  says({ ...good, procedural: undefined }, /neither a scene/)
  says({ ...good, format: 'other' }, /format/)
  says({ ...good, heightmap: { ...good.heightmap, features: [{ type: 'hole' }] } }, /features\[0\].type/)
  says({ ...good, heightmap: { ...good.heightmap, features: [{ type: 'channel', half: 1, side: 1, depth: 1, points: [[0, 0]] }] } }, /two or more/)
  says({ ...good, procedural: { ground: [{ material: 'plastic' }] } }, /ground\[0\].material/)
  says({ ...good, procedural: { ...good.procedural, placements: [{ asset: 'castle', at: [0, 0] }] } }, /asset is unknown/)
  says({ ...good, procedural: { ...good.procedural, placements: [{ asset: 'stele' }] } }, /one of at, ring or row/)
  says({ ...good, procedural: { ...good.procedural, scatter: [{ id: 'x', asset: 'grass' }] } }, /scatter/i)
})

test('a baked bundle, straight out of Map Forge, is an arena as it is', () => {
  const good = arenas.get('coastal-tide-temple') as ArenaManifest
  const field = Heightfield.sample({ minX: -80, maxX: 80, minZ: -80, maxZ: 80 }, 41, 41, (x) => x * 0.05)
  const baked = { ...good, id: 'baked', heightmap: field.encode(), procedural: undefined, assets: { scene: 'scene.glb', sceneBytes: 10 }, bounds: { world: { minX: -80, maxX: 80, minZ: -80, maxZ: 80 }, arena: good.bounds.arena } } as ArenaManifest
  assert.deepEqual(arenaProblems(baked), [])
  assert.equal(mapProblem(arenaMapDef(baked, stub(baked, field))), null)
})

test('ground features', () => {
  const flat = { type: 'flat', x: 0, z: 0, radius: 10, blend: 4, height: 2 } as const
  assert.equal(applyFeature(flat, 3, 3, 9, 1), 2)
  assert.equal(applyFeature(flat, 20, 0, 9, 1), 9)
  const moat = { type: 'moat', x: 0, z: 0, inner: 20, outer: 30, side: 1, depth: 2, gaps: [90], gapHalf: 3 } satisfies HeightFeature
  assert.equal(applyFeature(moat, 0, 25, 0, 1), -2)
  assert.equal(applyFeature(moat, 25, 0, 0, 1), 0) // the crossing at 90 degrees is +X
  assert.equal(applyFeature(moat, -25, 0, 0, 1), -2)
  assert.equal(applyFeature(moat, 0, 5, 0, 1), 0)
  const sector = { type: 'rise', from: 10, to: 20, height: 5, azimuth: 0, width: 40, fade: 5 } as const
  assert.ok(applyFeature(sector, 0, 30, 0, 1) > 4.9)
  assert.equal(applyFeature(sector, 0, -30, 0, 1), 0)
  assert.equal(turnBetween(350, 20), 30)
  assert.equal(lineDistance([[0, 0], [10, 0]], 5, 3), 3)
})

test('layer shares add up', () => {
  const w = [0, 0, 0, 0]
  for (const m of arenas.values()) {
    const ground = m.procedural?.ground ?? []
    for (let i = 0; i < 60; i++) {
      layerWeights(ground, i * 1.7 - 50, 40 - i * 1.3, i * 0.3 - 4, i, 5, w)
      assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-6)
      assert.ok(w.every((v) => v >= 0 && v <= 1))
    }
  }
})

test('rings leave their gaps open and face the middle', () => {
  const spots = placeSpots({ asset: 'stele', ring: { x: 0, z: 0, radius: 10, count: 36, gaps: [0, 180], gapHalf: 15 } }, createRng(1))
  assert.equal(spots.length, 36 - 6)
  for (const s of spots) {
    assert.ok(Math.abs(Math.hypot(s.x, s.z) - 10) < 1e-6)
    assert.ok(Math.sin(s.yaw) * s.x + Math.cos(s.yaw) * s.z < -9.9)
  }
})

test('the drawn ground is the ground underfoot', () => {
  assert.equal(strideAt(0), 1)
  assert.deepEqual(chunkLines(0, 5, 2), [0, 2, 4, 5])
  const field = Heightfield.sample({ minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, 81, 81, (x, z) => Math.sin(x * 0.3) + z * 0.1)
  for (const g of terrainGeometries(field, 56)) {
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    for (let i = 0; i < p.count; i += 7) {
      const d = field.heightAt(p.getX(i), p.getZ(i)) - p.getY(i)
      assert.ok(Math.abs(d) < 1e-4 || Math.abs(d - 1.2) < 1e-4, 'on the ground, or the skirt under it')
      assert.ok(n.getY(i) > 0)
    }
    const idx = g.getIndex() as BufferAttribute
    // the first triangle faces up
    const [a, b, c] = [idx.getX(0), idx.getX(1), idx.getX(2)]
    const up = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))
    assert.ok(up > 0)
  }
})

test('every asset can be built at every level, lighter each time, standing at its foot', () => {
  for (const id of ['basalt-cluster', 'basalt-stubs', 'obsidian-shard', 'temple-column', 'temple-bay', 'stele', 'stone-lantern', 'curb'] as const) {
    for (let v = 0; v < ASSET_CATALOG[id].variants; v++) {
      const tris = ([0, 1, 2] as const).map((lod) => {
        let t = 0
        for (const mesh of Object.values(GENERATORS[id](100 + v, lod))) {
          t += mesh.triangleCount
          const g = mesh.toGeometry()
          g.computeBoundingBox()
          assert.ok(g.boundingBox && g.boundingBox.min.y < 0.05, `${id} floats`)
          for (const x of g.getAttribute('position').array) assert.ok(Number.isFinite(x), id)
          for (const x of g.getAttribute('normal').array) assert.ok(Number.isFinite(x), id)
        }
        return t
      })
      assert.ok(tris[0] > tris[1] && tris[1] >= tris[2] && tris[2] > 0, `${id} ${tris}`)
      assert.ok(tris[2] < 480, `${id} is light far away (${tris[2]})`)
    }
  }
})

test('spawn points say where a duel starts and where the horde comes in', () => {
  const at = (id: string, kind: 'player' | 'enemy', x: number, z: number, team?: string) => ({ id, kind, position: [x, 0, z] as [number, number, number], yaw: 0, team, radius: 4 })
  assert.deepEqual(arenaStarts([]), { duel: null, entrances: [] })
  assert.deepEqual(arenaStarts([at('a', 'player', -4, 6, 'a'), at('c', 'player', 9, 9, 'a'), at('b', 'player', 4, 6, 'b')]).duel, { x: 0, z: 6 })
  assert.equal(arenaStarts([at('a', 'player', 40, 0, 'a'), at('b', 'player', 30, 0, 'b')]).duel, null) // outside the Duel's ring
  const { entrances } = arenaStarts([at('n', 'enemy', 0, 50), at('s', 'enemy', 0, -50)])
  for (let k = 0; k < 20; k++) {
    const p = entranceSpot(entrances, k, k / 20, (k * 7) / 20)
    assert.ok(Math.hypot(p.x, p.z - (k % 2 ? -50 : 50)) <= 4.001)
  }
  assert.equal(new Set([...arenas.values()].map((m) => m.id)).size, arenas.size)
})

// (made once each: the plan asks many times)
const counted = new Map<string, number>()
const materialsOf: Parameters<typeof planBatches>[2] = (asset, lod) => {
  const key = `${asset}:${lod}`
  const known = counted.get(key) ?? Object.keys(GENERATORS[asset](1, lod)).length
  counted.set(key, known)
  return known
}

for (const [folder, m] of arenas) {
  test(`${folder} can be fought in`, () => {
    assert.deepEqual(arenaProblems(m), [])
    const field = isProcedural(m.heightmap) ? bakeRecipe(m.heightmap) : Heightfield.decode(m.heightmap)
    const def = arenaMapDef(m, stub(m, field))
    assert.equal(mapProblem(def), null)
    assert.ok(def.arena)
    for (const h of field.heights) assert.ok(Number.isFinite(h))
    // spawns stand on the ground
    for (const s of m.spawns) assert.ok(Math.abs(field.heightAt(s.position[0], s.position[2]) - s.position[1]) < 3.5, `${s.id} ${field.heightAt(s.position[0], s.position[2])}`)
    if (!m.procedural) return
    const recipe = isProcedural(m.heightmap) ? m.heightmap : null
    const ground = { heightAt: (x: number, z: number) => field.heightAt(x, z), world: field, bounds: m.bounds.arena, recipe }
    const layout = layoutArena(m.procedural, ground, recipe?.seed ?? 1, 0.9)
    // the middle is level and open, for two fighters and their big moves
    let low = Infinity
    let high = -Infinity
    for (let x = -12; x <= 12; x += 2) for (let z = -12; z <= 24; z += 2) {
      low = Math.min(low, field.heightAt(x, z))
      high = Math.max(high, field.heightAt(x, z))
    }
    assert.ok(high - low < 1.05, `the middle is level (${low.toFixed(2)} to ${high.toFixed(2)})`)
    const circles = [...layout.circles]
    for (const c of circles) assert.ok(Math.hypot(c.x, c.z) - c.r > 13, `something stands in the middle: ${c.x}, ${c.z}`)
    // and the four ways in are open: a walker 0.6 m wide gets from each side to the middle in a straight line somewhere across the lane
    for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      let open = 0
      for (let off = -3; off <= 3; off += 0.5) {
        let ok = true
        for (let d = 10; d < 55 && ok; d += 0.5) {
          const [x, z] = [dx * d + dz * off, dz * d + dx * off]
          if (circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.6)) ok = false
        }
        if (ok) open++
      }
      assert.ok(open >= 3, `the way in from ${dx},${dz} is open`)
    }
    // the same arena every time, and a phone's has the same solids
    const again = layoutArena(m.procedural, ground, recipe?.seed ?? 1, 0.45)
    assert.deepEqual(again.circles, layout.circles)
    assert.ok(again.instances.length <= layout.instances.length)
    for (const it of layout.instances) if (it.layer.startsWith('placed')) assert.ok(solidCircles(it).every((c) => Number.isFinite(c.x + c.z + c.r)))
    // a phone's draw calls: nothing has to be left out to fit
    const used = [...new Set(layout.instances.map((i) => i.asset))]
    const plan = planBatches(used, { maxDrawCalls: 60, shadowLod: 0 }, materialsOf)
    assert.ok(plan.drawCalls <= 60)
    assert.equal(plan.assets.length, used.length, `on a phone: ${plan.reductions}`)
    // no fighter meets water too deep to stand in
    const level = m.procedural.water?.level
    const b = m.bounds.arena
    if (level !== undefined && b.shape === 'circle') {
      for (let a = 0; a < 360; a += 4) for (let r = 0; r < b.radius; r += 2) {
        const depth = level - field.heightAt(b.x + Math.sin((a * Math.PI) / 180) * r, b.z + Math.cos((a * Math.PI) / 180) * r)
        assert.ok(depth < 1.35, `${depth.toFixed(2)} m deep at ${a} degrees, ${r} m out`)
      }
    }
    // its pictures are shipped
    for (const id of [...m.procedural.ground.map((g) => g.material), ...Object.values(m.procedural.stone ?? {}).map((s) => s.material)]) {
      assert.ok(id in SCANS)
      for (const f of ['512-color', '512-surface', '1024-color', '1024-surface']) assert.ok(existsSync(new URL(`../../public/textures/arena/${id}-${f}.webp`, import.meta.url)), `${id}-${f}`)
    }
    if (m.procedural.embers && recipe) assert.ok(recipe.features.some((f) => f.type === 'channel' && f.ember) && emberAt(recipe, 0, 200).d > 5)
  })
}

test('the game plays them: map list, setup, ground', () => {
  const m = arenas.get('coastal-tide-temple') as ArenaManifest
  if (!isProcedural(m.heightmap)) throw new Error('a recipe')
  const field = bakeRecipe(m.heightmap)
  const before = MAP_DEFS.length
  registerMap(arenaMapDef(m, stub(m, field)))
  for (const mode of ['duel', 'trial', 'trial2', 'stand'] as const) {
    assert.ok(modeOnMap(mode, m.id))
    const s = normalizeSetup({ mode, map: m.id }, 'water')
    assert.equal(s.map, m.id)
    assert.equal(s.mode, mode)
  }
  for (const mode of ['siege', 'conquest', 'assault'] as const) assert.ok(!modeOnMap(mode, m.id))
  // the modes keep their own fields when no arena is picked
  assert.equal(normalizeSetup({ mode: 'duel', map: 'bastions' }, 'water').map, 'ruined-plain')
  assert.equal(normalizeSetup({ mode: 'trial2' }, 'water').map, 'tide-meadow')
  assert.ok(useMap(m.id))
  assert.equal(heightAt(26, 18), field.heightAt(26, 18))
  assert.equal(surfaceAt(3.3, 7.1), field.heightAt(3.3, 7.1))
  const at = { ...BASE_POS.water }
  assert.ok(arenaHeart('water', false)) // a duel: no Heartstone in the middle
  assert.deepEqual({ ...BASE_POS.water }, at)
  assert.ok(arenaHeart('water'))
  assert.equal(BASE_POS.water.x, 0)
  useMap('bastions')
  assert.notEqual(heightAt(26, 18), field.heightAt(26, 18))
  MAP_DEFS.length = before
})

console.log(`arenas: ${n} checks passed`)
