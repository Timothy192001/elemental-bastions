import assert from 'node:assert/strict'
import { CITY_LIMITS, composeCityScene, estimateCityBudget, planCity } from '../../city-details/district-composer/index.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { LAYOUT, boundsOf } from '../../layout/index.ts'
import {
  BUILDINGS, BUILDING_KINDS, CITY_TIERS, FACTION_RING_PRESETS, TIER_RING_LAYOUTS,
  cityTierOf, duplicateRingPreset, outerHalf, previewExpansion, previewNextTier, previewRoadmap, ringBlueprint, ringsAt, tierStats,
  validateRingPreset, type CityRingPreset,
} from './index.ts'

const STONE = FACTION_RING_PRESETS.stone

// Five rings, plain data, the same slots for every faction, and nothing shared between two of them.
assert.deepEqual(TIER_RING_LAYOUTS.map((r) => r.tier), [1, 2, 3, 4, 5])
const slotIds = TIER_RING_LAYOUTS.flatMap((r) => r.slots.map((s) => s.id))
assert.equal(new Set(slotIds).size, slotIds.length, 'every slot has an id of its own')
for (const f of FACTION_IDS) {
  const p = FACTION_RING_PRESETS[f]
  assert.equal(p.faction, f)
  assert.deepEqual(p.rings, TIER_RING_LAYOUTS, `${f} has the shared rings`)
  assert.deepEqual(JSON.parse(JSON.stringify(p)), p, `${f} survives being stored`)
  assert.notEqual(p.rings[0].slots, TIER_RING_LAYOUTS[0].slots)
  assert.deepEqual(validateRingPreset(p), [], `${f} can be built at every level`)
}
assert.equal(new Set(FACTION_IDS.map((f) => FACTION_RING_PRESETS[f].name)).size, 4)

// Level 1 is the compact starter base, with the base layout's own walls.
const first = TIER_RING_LAYOUTS[0]
assert.equal(first.wall.halfWidth, LAYOUT.halfWidth)
assert.equal(first.wall.halfDepth, LAYOUT.halfDepth)
for (const b of ['market', 'training-yard', 'blacksmith', 'cottages', 'guardhouse'] as const) {
  assert.ok(first.slots.some((s) => s.building === b), `level 1 has its ${b}`)
}
// Level 5 has its camps and its districts.
const all = TIER_RING_LAYOUTS.flatMap((r) => r.slots.map((s) => BUILDINGS[s.building]))
assert.equal(new Set(all.map((b) => b.group)).size, 5)
assert.equal(TIER_RING_LAYOUTS[4].slots.filter((s) => s.building === 'war-camp').length, 2)
// Everything in the catalogue is used.
for (const k of BUILDING_KINDS) assert.ok(TIER_RING_LAYOUTS.some((r) => r.slots.some((s) => s.building === k)), `${k} stands somewhere`)

// Rings lie outside each other, and walls only get stronger.
TIER_RING_LAYOUTS.forEach((r, i) => {
  if (i === 0) return
  const inner = TIER_RING_LAYOUTS[i - 1].wall
  assert.ok(r.wall.halfWidth > outerHalf(inner).x && r.wall.halfDepth > outerHalf(inner).z)
  assert.ok(r.wall.height > inner.height && r.wall.thickness >= inner.thickness)
})

// Growing only adds: every building stands on the same spot at the next level.
for (const t of [1, 2, 3, 4] as const) {
  const next = new Map(ringBlueprint(STONE, cityTierOf(t + 1)).districts.map((d) => [d.id, d]))
  for (const d of ringBlueprint(STONE, t).districts) {
    if (d.id.startsWith('wall-')) assert.ok(next.has(d.id), `${d.id} is kept`)
    else assert.deepEqual(next.get(d.id), d, `${d.id} stays put`)
  }
}

// Streets: none is built over (a yard or court is no obstacle to the composer, so it is checked here), and the
// walls leave an opening wherever one runs through.
for (const t of CITY_TIERS) {
  const b = ringBlueprint(STONE, t)
  const areas = planCity({ ...b, density: 'low' }).districts.map((d) => ({ id: d.id, ...boundsOf(d.area) }))
  for (const r of b.roads) {
    for (let i = 0; i + 1 < r.points.length; i++) {
      // Every leg runs square to the axes, so it is a plain rectangle.
      const leg = boundsOf([r.points[i], r.points[i + 1]])
      assert.ok(leg.minX === leg.maxX || leg.minZ === leg.maxZ, `${r.id} runs square`)
      const wide = r.width / 2
      const [x, z] = leg.minX === leg.maxX ? [wide, 0] : [0, wide]
      for (const a of areas) {
        if (a.id.startsWith('wall-')) continue
        const over = Math.min(a.maxX, leg.maxX + x) - Math.max(a.minX, leg.minX - x) > 1e-6 && Math.min(a.maxZ, leg.maxZ + z) - Math.max(a.minZ, leg.minZ - z) > 1e-6
        assert.ok(!over, `level ${t}: ${r.id} runs over ${a.id}`)
      }
    }
  }
}
const arches = (t: 1 | 2 | 3 | 4 | 5): string[] =>
  ringBlueprint(STONE, t).districts.filter((d) => d.plots.some((p) => p.kind === 'gateArch')).map((d) => d.id)
assert.deepEqual(arches(1), ['wall-1-front'], 'the outermost wall opens at the War Gate only')
assert.deepEqual(arches(2), ['wall-1-front', 'wall-1-right', 'wall-1-left', 'wall-2-front'])
assert.equal(arches(5).length, 3 + 4 + 4 + 4 + 1)

// A wall's plots run without a hole from corner to corner.
for (const d of ringBlueprint(STONE, 5).districts.filter((x) => x.id.startsWith('wall-'))) {
  const spans = d.plots.map((p) => [p.x - p.width / 2, p.x + p.width / 2]).sort((a, b) => a[0] - b[0])
  assert.ok(Math.abs(spans[0][0] + d.width / 2) < 1e-6 && Math.abs(spans[spans.length - 1][1] - d.width / 2) < 1e-6)
  for (let i = 1; i < spans.length; i++) assert.ok(Math.abs(spans[i][0] - spans[i - 1][1]) < 1e-6, `${d.id} has no gap`)
}

// Numbers, counted again here from the drawn plan.
assert.deepEqual(CITY_TIERS.map((t) => tierStats(STONE, t).garrison), [16, 48, 100, 190, 300])
for (const t of CITY_TIERS) {
  const s = tierStats(STONE, t)
  const b = ringBlueprint(STONE, t)
  assert.equal(b.districts.filter((d) => !d.id.startsWith('wall-')).length, s.buildings)
  assert.equal(b.districts.filter((d) => d.id.startsWith('wall-')).flatMap((d) => d.plots).filter((p) => p.kind === 'gateTower').length, s.towers)
}

// Copies: changed by id, the base untouched, faults told.
const before = JSON.stringify(STONE)
const mine = duplicateRingPreset(STONE, {
  id: 'mine',
  faction: 'gale',
  slots: { storehouse: null, 'r2-front-low-2': { building: 'shrine', x: undefined } },
  addSlots: { 1: [{ id: 'second-guard', building: 'guardhouse', x: 25, z: -30, yaw: -Math.PI / 2 }] },
})
assert.equal(JSON.stringify(STONE), before)
assert.equal(mine.name, FACTION_RING_PRESETS.gale.name, 'a copy for another faction takes its name')
assert.equal(duplicateRingPreset(STONE, { name: 'Home', faction: 'tide' }).name, 'Home')
assert.deepEqual(validateRingPreset(mine), [])
assert.equal(tierStats(mine, 1).garrison, 24)
const slotOf = (p: CityRingPreset, id: string) => p.rings.flatMap((r) => r.slots).find((s) => s.id === id)!
const frontOf = (p: CityRingPreset, id: string): number => slotOf(p, id).z - BUILDINGS[slotOf(p, id).building].depth / 2
assert.equal(frontOf(mine, 'r2-front-low-2'), frontOf(STONE, 'r2-front-low-2'), 'a deeper building keeps its front on the street')
assert.throws(() => duplicateRingPreset(STONE, { slots: { nowhere: null } }))
const faults = (slots: Parameters<typeof duplicateRingPreset>[1]): string => validateRingPreset(duplicateRingPreset(STONE, slots)).join('\n')
assert.match(faults({ slots: { market: { x: -45 } } }), /market is not inside ring 1/)
assert.match(faults({ slots: { 'r2-front-low-1': { x: 0, z: 10 } } }), /not outside ring 1/)
assert.match(faults({ slots: { market: { z: -10 } } }), /market overlaps|overlaps market/)
assert.match(faults({ slots: { 'r2-front-low-2': { building: 'shrine', z: 57 } } }), /r2-front-low-2 stands on ring-street-2/)
assert.match(faults({ slots: { market: { building: 'castle' as never } } }), /castle/)
assert.equal(validateRingPreset({ ...STONE, rings: STONE.rings.slice(1) } as CityRingPreset).length, 1)

// The preview: what it says is new is exactly what the next level has and this one does not.
for (const f of FACTION_IDS) {
  const steps = previewRoadmap(FACTION_RING_PRESETS[f])
  assert.equal(steps.length, 4)
  for (const s of steps) {
    const ids = (t: typeof s.from): string[] => ringsAt(FACTION_RING_PRESETS[f], t).flatMap((r) => r.slots.map((x) => x.id))
    const old = new Set(ids(s.from))
    assert.deepEqual(s.buildings.flatMap((b) => b.slotIds).sort(), ids(s.to).filter((id) => !old.has(id)).sort())
    assert.equal(s.buildings.reduce((n, b) => n + b.count, 0), s.added.buildings)
    assert.equal(s.buildings.reduce((n, b) => n + b.garrison, 0) + s.walls.reduce((n, w) => n + w.garrison, 0), s.added.garrison)
    assert.equal(s.walls.reduce((n, w) => n + w.towers, 0), s.added.towers)
    assert.equal(s.walls.length, 1)
    assert.ok(s.buildings.some((b) => b.first), 'every level brings something never seen before')
    assert.ok(s.lines.length >= 5 && s.lines.every((l) => l.length > 0))
  }
}
const leap = previewExpansion(STONE, 1, 5)!
assert.equal(leap.walls.length, 4)
assert.equal(leap.added.garrison, 284)
assert.equal(previewNextTier('tide', 5), null)
assert.equal(previewExpansion(STONE, 3, 2), null)
assert.equal(previewNextTier('flame', Number.NaN)?.to, 2, 'a broken level counts as 1')

// The composer really draws it; only level 1 keeps within what it allows a phone (see README).
const start = ringBlueprint(STONE, 1)
const cost = estimateCityBudget(planCity(start))
assert.ok(cost.fits, `level 1 costs ${cost.triangles} of ${CITY_LIMITS.medium.triangles} triangles`)
const scene = composeCityScene(ringBlueprint(FACTION_RING_PRESETS.flame, 2))
assert.ok(scene.group.children.length > 0 && scene.colliders.length > 0)
scene.dispose()

console.log('city expansion tiers: ok')
