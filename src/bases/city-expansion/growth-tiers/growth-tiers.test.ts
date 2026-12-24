// The growing city: plans, unlocks, where one can walk, surfaces, and the shell with its upgrades. Runs in plain node.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { inPolygon, polygonsOverlap, type Point, type Rect } from '../../layout/index.ts'
import {
  CITY_TIERS, CITY_UNLOCKS, TIER_SPECS, buildProgressiveCityShell, cityGroundHeight, citySolids, computeUnlockDelta, footprint,
  getCityTierBlueprint, sharedCityKits, type CityTier, type CityTierBlueprint,
} from './index.ts'
import { groundFront, moveStart, standing } from './growth.ts'
import { SURFACE_COUNT, paintSurfaces } from './surfaces.ts'

const poly = (r: Rect): Point[] => [
  { x: r.minX, z: r.minZ }, { x: r.maxX, z: r.minZ }, { x: r.maxX, z: r.maxZ }, { x: r.minX, z: r.maxZ },
]
const elements = (bp: CityTierBlueprint): { id: string }[] => [
  ...bp.walls, ...bp.gates, ...bp.towers, ...bp.districts, ...bp.plots, ...bp.structures, ...bp.courts, ...bp.roads,
  ...bp.canals, ...bp.terraces, ...bp.props,
]

// ---------- the plans ----------
for (const faction of FACTION_IDS) {
  for (const seed of [1, 2, 77]) {
    let before: CityTierBlueprint | null = null
    for (const tier of CITY_TIERS) {
      const at = `${faction} ${seed} tier ${tier}`
      const bp = getCityTierBlueprint(tier, faction, seed)
      assert.deepEqual(getCityTierBlueprint(tier, faction, seed), bp, `${at}: the same every time`)
      const ids = elements(bp).map((e) => e.id)
      assert.equal(new Set(ids).size, ids.length, `${at}: ids are unique`)
      assert.deepEqual(bp.stats, getCityTierBlueprint(tier, 'stone', 1).stats, `${at}: every city of a tier counts the same`)

      // Every unlock is there when it should be, and only then.
      for (const u of CITY_UNLOCKS) {
        assert.equal(ids.includes(u.id), u.tier <= tier && tier <= (u.until ?? 5), `${at}: ${u.id}`)
      }

      // No building stands in another, in a wall, in the canal or outside the walls.
      const solid = citySolids(bp).filter((s) => !s.id.startsWith('terrace') && s.id !== 'plaza-centrepiece')
      const walls = solid.filter((s) => /^(wall|canal)-/.test(s.id))
      const built = [...bp.structures, ...bp.plots].map((b) => ({ id: b.id, area: poly(footprint(b)), r: footprint(b) }))
      built.forEach((a, i) => {
        for (const w of walls) assert.ok(!polygonsOverlap(a.area, w.area), `${at}: ${a.id} stands in ${w.id}`)
        for (let j = i + 1; j < built.length; j++) {
          const b = built[j]
          if (a.r.minX > b.r.maxX || a.r.maxX < b.r.minX || a.r.minZ > b.r.maxZ || a.r.maxZ < b.r.minZ) continue
          assert.ok(!polygonsOverlap(a.area, b.area), `${at}: ${a.id} stands in ${b.id}`)
        }
        for (const p of a.area) {
          assert.ok(Math.abs(p.x) + Math.abs(p.z) < 2 * bp.outline.half - bp.outline.chamfer && Math.max(Math.abs(p.x), Math.abs(p.z)) < bp.outline.half, `${at}: ${a.id} is inside`)
        }
      })

      // What stood before still stands in the same place.
      if (before) {
        assert.ok(bp.halfExtent > before.halfExtent, `${at}: bigger`)
        for (const k of ['plots', 'population', 'garrison', 'watchtowers', 'span'] as const) assert.ok(bp.stats[k] > before.stats[k], `${at}: more ${k}`)
        for (const p of before.plots) assert.deepEqual(bp.plots.find((q) => q.id === p.id), p, `${at}: ${p.id} stays`)
        for (const s of before.structures) {
          const now = bp.structures.find((q) => q.id === s.id)
          assert.ok(now && now.x === s.x && now.z === s.z && now.height >= s.height, `${at}: ${s.id} stays`)
        }
      }
      before = bp
    }
  }
}
for (const other of [getCityTierBlueprint(5, 'stone', 2), getCityTierBlueprint(5, 'tide', 1)]) {
  assert.notEqual(JSON.stringify(other.plots), JSON.stringify(getCityTierBlueprint(5, 'stone', 1).plots), 'seed and faction vary the town')
}
assert.throws(() => getCityTierBlueprint(6 as CityTier, 'stone', 1))
assert.throws(() => getCityTierBlueprint(1, 'mud' as 'stone', 1))

// What the tiers were asked to be.
const one = getCityTierBlueprint(1, 'flame', 5)
assert.equal(one.stats.watchtowers, 2)
const starters = one.structures.filter((s) => s.kind === 'storehouse' || s.kind === 'lodge').length
assert.ok(starters >= 2 && starters <= 3, 'two or three starter buildings')
assert.equal(getCityTierBlueprint(2, 'flame', 5).stats.watchtowers, 4)
const three = getCityTierBlueprint(3, 'flame', 5)
assert.deepEqual(three.walls.map((w) => w.role), ['citadel', 'perimeter'])
assert.equal(three.stats.bastions, 4)
const four = getCityTierBlueprint(4, 'flame', 5)
assert.ok(four.canals.length > 0 && four.terraces.length > 0 && four.walls.length === 3)
assert.ok(getCityTierBlueprint(5, 'flame', 5).structures.some((s) => s.kind === 'landmark'))

// ---------- walking ----------
// A one-metre grid walk from the spawn: every gate, court and district is reached, and the walls let nobody out.
for (const [faction, seed] of [['stone', 1], ['tide', 4]] as const) {
  for (const tier of CITY_TIERS) {
    const bp = getCityTierBlueprint(tier, faction, seed)
    const half = bp.halfExtent + 8
    const n = half * 2 + 1
    const shut = new Uint8Array(n * n)
    const close = (area: readonly Point[]): void => {
      const xs = area.map((p) => p.x), zs = area.map((p) => p.z)
      for (let z = Math.floor(Math.min(...zs)); z <= Math.max(...zs) + 1; z++) {
        for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs) + 1; x++) {
          // Half a metre of body round every point.
          const hit = [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]].some(([a, b]) => inPolygon(area, x + a + 0.001, z + b + 0.001))
          if (hit && Math.abs(x) <= half && Math.abs(z) <= half) shut[(z + half) * n + x + half] = 1
        }
      }
    }
    for (const s of citySolids(bp)) close(s.area)
    const walk = (gatesShut: boolean): Uint8Array => {
      const seen = Uint8Array.from(shut)
      if (gatesShut) {
        for (const g of bp.gates.filter((q) => q.ring === bp.walls[bp.walls.length - 1].id)) {
          for (let o = -g.openHalf - 1; o <= g.openHalf + 1; o++) for (const d of [-1, 0, 1]) {
            const x = Math.round(g.x + Math.cos(g.yaw) * o + Math.sin(g.yaw) * d)
            const z = Math.round(g.z - Math.sin(g.yaw) * o + Math.cos(g.yaw) * d)
            seen[(z + half) * n + x + half] = 1
          }
        }
      }
      const reached = new Uint8Array(n * n)
      const queue = [(bp.spawn.z + half) * n + bp.spawn.x + half]
      assert.equal(seen[queue[0]], 0, 'the spawn is clear')
      reached[queue[0]] = 1
      while (queue.length) {
        const c = queue.pop()!
        const x = c % n
        for (const d of [x > 0 ? -1 : 0, x < n - 1 ? 1 : 0, -n, n]) {
          const q = c + d
          if (d === 0 || q < 0 || q >= n * n || seen[q] || reached[q]) continue
          reached[q] = 1
          queue.push(q)
        }
      }
      return reached
    }
    const open = walk(false)
    const near = (x: number, z: number, r: number): boolean => {
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (open[(Math.round(z) + b + half) * n + Math.round(x) + a + half]) return true
      return false
    }
    const at = `${faction} tier ${tier}`
    for (const g of bp.gates) assert.ok(near(g.x, g.z, 0), `${at}: through ${g.id}`)
    for (const c of bp.courts) assert.ok(near((c.area.minX + c.area.maxX) / 2, c.area.maxZ - 2, 2) && near(c.area.minX + 3, (c.area.minZ + c.area.maxZ) / 2, 3), `${at}: to ${c.id}`)
    for (const s of bp.structures) {
      const d = s.depth / 2 + 2
      assert.ok(near(s.x + Math.sin(s.yaw) * d, s.z + Math.cos(s.yaw) * d, 1), `${at}: to the front of ${s.id}`)
    }
    const cut = bp.plots.filter((p) => !near(p.x + Math.sin(p.yaw) * 6, p.z + Math.cos(p.yaw) * 6, 1))
    assert.equal(cut.map((p) => `${p.id} ${p.x} ${p.z}`).join(), '', `${at}: every plot's door can be reached`)
    assert.ok(open[half], `${at}: out by the gate`)
    assert.ok(!walk(true)[half], `${at}: the walls are whole`)
  }
}
for (const t of four.terraces) {
  const s = t.stairs
  const up = (k: number): number => cityGroundHeight(four, s.x + Math.sin(s.yaw) * s.run * k, s.z + Math.cos(s.yaw) * s.run * k)
  assert.ok(Math.abs(up(0.5) - t.height / 2) < 0.01 && up(1.2) === t.height && up(-0.2) === 0, `${t.id}: its stairs lead up to it`)
}

// ---------- unlocks ----------
const step = computeUnlockDelta(3, 4)
assert.ok(step.unlocked.some((u) => u.id === 'war-hall') && step.retired.some((u) => u.id === 'wall-merchant') && step.hallRebuilt)
assert.equal(step.stats.plots.change, TIER_SPECS[4].newPlots)
const none = computeUnlockDelta(2, 2)
assert.ok(none.unlocked.length === 0 && none.retired.length === 0 && none.seconds === 0 && !none.hallRebuilt)
const all = computeUnlockDelta(1, 5)
assert.equal(all.unlocked.length, CITY_UNLOCKS.filter((u) => u.tier > 1 && !u.until).length)
assert.deepEqual(computeUnlockDelta(5, 1).retired, all.unlocked, 'going down loses what going up brings')
assert.throws(() => computeUnlockDelta(0 as CityTier, 2))

// ---------- the change-over's clock ----------
for (const kind of ['rise', 'sink'] as const) {
  for (const reach of [0, 0.5, 1]) {
    const start = moveStart(kind, reach)
    assert.equal(standing(kind, start, start), kind === 'rise' ? 0 : 1)
    assert.equal(standing(kind, start, 1), kind === 'rise' ? 1 : 0, `${kind} at ${reach} is done in time`)
    if (kind === 'rise') assert.ok(groundFront(start) >= reach, 'the ground is laid before anything stands on it')
  }
}
assert.ok(groundFront(0) === 0 && groundFront(1) > 1.1)

// ---------- surfaces ----------
const looks = FACTION_IDS.map((f) => paintSurfaces(f, 32))
for (const s of looks) {
  assert.equal(s.colour.length, 32 * 32 * 4 * SURFACE_COUNT)
  for (let l = 0; l < SURFACE_COUNT; l++) {
    const px = s.colour.subarray(l * 4096, (l + 1) * 4096)
    assert.ok(new Set(px.filter((_, i) => i % 4 === 1)).size > 4, `surface ${l} is not flat`)
  }
}
assert.notEqual(looks[0].colour.join(), looks[1].colour.join())

// ---------- the shell ----------
const calls: string[] = []
let moved = 0
const city = buildProgressiveCityShell({
  faction: 'gale', seed: 3, tier: 1, quality: 'low',
  onUpgradeStart: (d) => calls.push(`start ${d.fromTier}-${d.toTier}`),
  onPieceMove: () => { moved++ },
  onUpgradeEnd: (bp) => calls.push(`end ${bp.tier}`),
})
const twin = buildProgressiveCityShell({ faction: 'gale', seed: 4, tier: 2, quality: 'low' })
assert.equal(sharedCityKits(), 1, 'two cities of a faction share shapes and textures')
twin.dispose()
assert.equal(sharedCityKits(), 1)

const camera = new THREE.PerspectiveCamera()
camera.position.set(0, 3, 10)
camera.updateMatrixWorld()
assert.equal(city.prepare(4, 1), false, 'a few pieces at a time')
assert.equal(city.prepare(4), true)
for (const tier of [2, 3, 4, 5] as const) {
  assert.equal(city.upgradeTo(tier, { seconds: 2 })?.toTier, tier)
  assert.ok(city.upgrading && city.tier === tier && city.solids().length > 0)
  for (let i = 0; i < 25; i++) city.update(0.1, camera)
  assert.ok(!city.upgrading, `tier ${tier} is done`)
  // It ends exactly as a city built at that tier.
  const fresh = buildProgressiveCityShell({ faction: 'gale', seed: 3, tier, quality: 'low' })
  fresh.update(0, camera)
  assert.deepEqual(city.info(), fresh.info())
  const spots = (c: typeof city): string => c.root.children.map((o) => (o instanceof THREE.InstancedMesh ? `${o.name}${o.count}:${Array.from(o.instanceMatrix.array).slice(0, o.count * 16).reduce((a, b) => a + b, 0).toFixed(1)}` : o.name)).sort().join()
  assert.equal(spots(city), spots(fresh))
  fresh.dispose()
}
assert.deepEqual(calls, ['start 1-2', 'end 2', 'start 2-3', 'end 3', 'start 3-4', 'end 4', 'start 4-5', 'end 5'])
assert.ok(moved > 500)
assert.equal(city.upgradeTo(5), null)

// Interrupted, and downward.
city.upgradeTo(4, { seconds: 5 })
city.update(1)
city.upgradeTo(2, { seconds: 0 })
assert.ok(!city.upgrading && city.tier === 2)
assert.deepEqual(calls.slice(-4), ['start 5-4', 'end 4', 'start 4-2', 'end 2'])

// Phone budget, with the camera at street level in the middle of the capital.
const phone = buildProgressiveCityShell({ faction: 'stone', tier: 5, quality: 'low', shadows: false })
phone.update(0, camera)
const load = phone.info()
assert.ok(load.meshes <= 130, `${load.meshes} meshes`)
assert.ok(load.triangles < 200000, `${load.triangles} triangles before culling`)
console.log('phone, capital:', load)

let freed = 0
phone.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.addEventListener('dispose', () => { freed++ }) })
const scene = new THREE.Scene()
scene.add(phone.root)
phone.dispose()
phone.dispose()
assert.ok(freed > 0 && scene.children.length === 0 && phone.root.children.length === 0)
city.upgradeTo(3, { seconds: 5 })
city.dispose()
assert.equal(sharedCityKits(), 0, 'nothing is held once every city is gone')
assert.throws(() => city.upgradeTo(4))

console.log('growth tiers: ok')
