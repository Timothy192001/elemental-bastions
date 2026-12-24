import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { validateBlueprint, planCity } from '../../city-details/district-composer/index.ts'
import { starterCitizenWaypoints } from '../../city-details/living-citizens/index.ts'
import { createDistrict, disposeBuildingAssets } from '../../city-details/modular-buildings/index.ts'
import { propColliders } from '../../city-details/street-props/index.ts'
import { distanceToPolygon, distanceToSegment, polygonsOverlap, zoneOf } from '../../layout/index.ts'
import { citySolids } from '../../city-details/ground-cobbles-paths/index.ts'
import { fixtureCircles } from '../../city-details/lighting-atmosphere/index.ts'
import { cityLots, lotFootprint, outerQuarter, OUTER, planCityDetails } from './plan.ts'

let checks = 0
const ok = (v: unknown, what: string): void => {
  checks++
  assert.ok(v, what)
}

for (const faction of FACTION_IDS) {
  for (const seed of [1, 2, 3, 7, 19]) {
    const at = `${faction} ${seed}`
    const p = planCityDetails(faction, seed)
    const { layout } = p
    const { inner } = layout.walls
    const lots = p.lots.flatMap(lotFootprint)
    const names = p.lots.flatMap((l) => lotFootprint(l).map(() => l.prefab))

    // (the layout's smith is not drawn: the citizens' smith stands at the anvil, checked below)
    // houses: inside the walls, off the streets, out of each other and of the canals, nobody inside one
    lots.forEach((a, i) => {
      const id = `${at}: ${names[i]} ${i}`
      ok(a.every((q) => q.x >= inner.minX - 0.01 && q.x <= inner.maxX + 0.01 && q.z >= inner.minZ - 0.01 && q.z <= inner.maxZ + 0.01), `${id} is inside the walls`)
      for (let k = i + 1; k < lots.length; k++) ok((names[i] === 'craftsman-guildhall' && names[k] === names[i]) || !polygonsOverlap(a, lots[k]), `${id} is clear of lot ${k}`)
      for (const s of citySolids(p.ground)) ok(!polygonsOverlap(a, s.area), `${id} is clear of ${s.id}`)
      for (const n of [...layout.npcs.filter((q) => q.id !== 'smith'), ...layout.interactions, layout.spawn]) ok(distanceToPolygon(a, n.x, n.z) > 0.5, `${id} leaves room for ${'id' in n ? n.id : 'the spawn'}`)
      for (const w of layout.paths) for (const q of a) ok(distanceToSegment(w.start, w.end, q.x, q.z) >= w.width / 2 - 0.01, `${id} is off ${w.id}`)
      for (const z of ['marketplace', 'arena', 'war-gate'] as const) ok(!polygonsOverlap(a, zoneOf(layout, z).area), `${id} is off the ${z}`)
    })

    // props stand clear of the houses, and what the layout asks for is there
    ok(p.props.filter((q) => q.kind === 'market-stall').length >= 3, `${at}: three stalls at least`)
    ok(p.props.filter((q) => q.kind === 'anvil').length === 1, `${at}: one anvil`)
    ok(p.props.length > 24, `${at}: ${p.props.length} props`)
    const things = propColliders(p.props).map((c) => c.points.map(([x, z]) => ({ x, z })))
    for (const t of things) for (const a of lots) ok(!polygonsOverlap(t, a), `${at}: a prop at ${t[0].x.toFixed(1)}, ${t[0].z.toFixed(1)} is not in a wall`)
    ok(p.places.fires.filter((f) => f.kind === 'hearth').length === 1, `${at}: one forge hearth`)
    ok(p.places.fires.filter((f) => f.kind === 'lantern').length >= 6, `${at}: lanterns`)
    for (const c of fixtureCircles(p.places)) for (const a of lots) ok(distanceToPolygon(a, c.x, c.z) > 0, `${at}: a lamp is not in a wall`)

    // citizens: everybody the module asks for, links whole, the smith at the one anvil
    const ids = new Set(p.waypoints.map((w) => w.id))
    ok(ids.size === p.waypoints.length, `${at}: no waypoint twice`)
    for (const w of p.waypoints) for (const l of w.links ?? []) ok(ids.has(l), `${at}: ${w.id} -> ${l}`)
    for (const w of starterCitizenWaypoints(layout)) ok(ids.has(w.id) || w.id === 'cross-front', `${at}: ${w.id} is kept`)
    for (const w of p.waypoints) for (const a of lots) ok(distanceToPolygon(a, w.x, w.z) > 0.3, `${at}: ${w.id} is outdoors`)

    // on foot from the spawn to every door, round everything solid
    const solid = [...things, ...citySolids(p.ground).map((s) => s.area), ...lots, ...layout.solids.filter((s) => s.id.startsWith('rail') || s.id.startsWith('dummy')).map((s) => s.area),
      ...fixtureCircles(p.places).map((c) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: c.x + a * c.r, z: c.z + b * c.r })))]
    const cell = 0.5
    const [w, d] = [Math.round((inner.maxX - inner.minX) / cell), Math.round((inner.maxZ - inner.minZ) / cell)]
    const cellOf = (x: number, z: number): number => Math.floor((z - inner.minZ) / cell) * w + Math.floor((x - inner.minX) / cell)
    const shut = new Uint8Array(w * d)
    for (const s of solid) {
      const xs = s.map((q) => q.x), zs = s.map((q) => q.z)
      for (let z = Math.max(0, Math.floor((Math.min(...zs) - 0.6 - inner.minZ) / cell)); z < d && inner.minZ + z * cell < Math.max(...zs) + 0.6; z++) {
        for (let x = Math.max(0, Math.floor((Math.min(...xs) - 0.6 - inner.minX) / cell)); x < w && inner.minX + x * cell < Math.max(...xs) + 0.6; x++) {
          if (distanceToPolygon(s, inner.minX + (x + 0.5) * cell, inner.minZ + (z + 0.5) * cell) < 0.4) shut[z * w + x] = 1
        }
      }
    }
    const start = cellOf(layout.spawn.x, layout.spawn.z)
    const seen = new Uint8Array(w * d)
    const queue = [start]
    seen[start] = 1
    for (let i = 0; i < queue.length; i++) {
      const c = queue[i]
      for (const [n, side] of [[c - 1, c % w > 0], [c + 1, c % w < w - 1], [c - w, c >= w], [c + w, c < w * (d - 1)]] as const) {
        if (side && !seen[n] && !shut[n]) {
          seen[n] = 1
          queue.push(n)
        }
      }
    }
    for (const q of [...p.points, { label: 'the gate', x: 0, z: 39 }]) {
      const near = [-2, 0, 2].some((a) => [-2, 0, 2].some((b) => seen[cellOf(q.x + a * cell, q.z + b * cell)]))
      ok(near, `${at}: ${q.label} can be walked to`)
    }
  }

  // the outer quarter: the composer's own plan, copied and sound, with nothing between the gate and its lane
  for (const density of ['low', 'medium', 'high'] as const) {
    const b = outerQuarter(faction, 1, density)
    assert.deepEqual(validateBlueprint(b), [], `${faction} ${density}`)
    checks++
    const plan = planCity(b)
    ok(plan.districts.flatMap((x) => x.plots).filter((x) => x.kind === 'house').length >= 6, `${faction}: homes outside`)
    ok(plan.ground.every((q) => Math.abs(q.z - OUTER.z) <= OUTER.halfDepth + 0.01), `${faction}: it starts at the gate`)
    for (const x of plan.districts.flatMap((q) => q.plots)) ok(!x.solid || distanceToPolygon(x.body, 0, OUTER.z - 10) > 3, `${faction}: ${x.id} leaves the road free`)
  }
  ok(JSON.stringify(planCityDetails(faction, 4)) === JSON.stringify(planCityDetails(faction, 4)), 'the same seed, the same city')

  // the ground kept for each house is the ground the real one stands on
  const p = planCityDetails(faction, 1)
  const district = createDistrict({ faction, seed: 1, lots: p.lots })
  district.buildings.forEach((b, i) => {
    const kept = lotFootprint(p.lots[i])
    for (const s of b.solids) for (const q of s.area) ok(kept.some((a) => distanceToPolygon(a, q.x, q.z) < 0.06), `${faction}: ${p.lots[i].prefab} ${i} at ${q.x.toFixed(1)}, ${q.z.toFixed(1)} is within its footprint`)
  })
  district.dispose()
}
disposeBuildingAssets()
ok(cityLots(planCityDetails('tide', 1).layout).length === 8, 'eight buildings')
console.log(`city-details integration: ${checks} checks passed`)
