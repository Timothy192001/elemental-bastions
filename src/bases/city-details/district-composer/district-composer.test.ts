import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { distanceToPolygon, polygonsOverlap } from '../../layout/index.ts'
import {
  CITY_BLUEPRINTS,
  DENSITY_TIERS,
  DISTRICT_KINDS,
  FACTION_CITY_BLUEPRINTS,
  PLAN,
  PLOT_RULES,
  STARTER_STRONGHOLD_BLUEPRINT as STARTER,
  boxesFor,
  collectColliders,
  composeCityScene,
  duplicateBlueprintWithOverrides,
  planCity,
  themeFor,
  validateBlueprint,
  type CityPlan,
  type CityScene,
} from './index.ts'
import { distanceToRoad } from './plan.ts'
import { surfacesHeld } from './surfaces.ts'

const near = (a: number, b: number, share: number): boolean => Math.abs(a - b) <= b * share
const triangles = (c: CityScene): string =>
  c.group.children.map((o) => {
    const m = o as THREE.InstancedMesh
    const p = m.geometry.getAttribute('position').array
    let sum = 0
    for (let i = 0; i < p.length; i++) sum = (sum * 31 + Math.round(p[i] * 1000)) | 0
    return `${m.name}:${m.geometry.index?.count}:${sum}:${m.isInstancedMesh ? m.count : 1}`
  }).join('|')

/** Checked here from the shapes themselves, not by asking `validateBlueprint`. */
function assertClear(plan: CityPlan, name: string): void {
  const plots = plan.districts.flatMap((d) => d.plots)
  const solids = plots.filter((p) => p.solid)
  solids.forEach((p, i) => {
    for (const o of solids.slice(i + 1)) assert.ok(!polygonsOverlap(p.footprint, o.footprint), `${name}: ${p.id} and ${o.id} overlap`)
    for (const r of plan.roads) {
      // The strip as drawn, sampled across in seven places.
      r.left.forEach((l, i) => {
        for (let k = 0; k <= 6; k++) {
          const x = l.x + ((r.right[i].x - l.x) * k) / 6
          const z = l.z + ((r.right[i].z - l.z) * k) / 6
          assert.ok(distanceToPolygon(p.footprint, x, z) > 0, `${name}: ${r.id} runs into ${p.id}`)
        }
      })
    }
  })
  plan.districts.forEach((d, i) => {
    for (const o of plan.districts.slice(i + 1)) assert.ok(!polygonsOverlap(d.area, o.area), `${name}: ${d.id} and ${o.id} overlap`)
  })
  plan.props.forEach((a, i) => {
    for (const p of solids) assert.ok(distanceToPolygon(p.body, a.x, a.z) >= a.radius, `${name}: ${a.kind} stands in ${p.id}`)
    for (const p of plots) if (p.doorway) assert.ok(distanceToPolygon(p.doorway, a.x, a.z) >= a.radius - 1e-9, `${name}: ${a.kind} blocks the door of ${p.id}`)
    for (const r of plan.roads) assert.ok(distanceToRoad(r, a.x, a.z) >= a.radius - 1e-9, `${name}: ${a.kind} stands on ${r.id}`)
    for (const b of plan.props.slice(i + 1)) {
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= a.radius + b.radius + PLAN.gap - 1e-9, `${name}: ${a.kind} and ${b.kind} crowd each other`)
    }
  })
}

// Every blueprint, taken over by every faction, fits together at several seeds and tiers.
for (const base of CITY_BLUEPRINTS) {
  assert.deepEqual(new Set(base.districts.map((d) => d.kind)), new Set(DISTRICT_KINDS), `${base.id} has all seven districts`)
  assert.deepEqual(JSON.parse(JSON.stringify(base)), base, `${base.id} is plain data`)
  for (const faction of FACTION_IDS) {
    for (const seed of [1, 77, -5, 123456789]) {
      const copy = duplicateBlueprintWithOverrides(base, { faction, seed, density: 'high' })
      const name = `${base.id} as ${faction}, seed ${seed}`
      assert.deepEqual(validateBlueprint(copy), [], name)
      assertClear(planCity(copy), name)
    }
  }
}
for (const f of FACTION_IDS) assert.equal(FACTION_CITY_BLUEPRINTS[f].faction, f)
assert.equal(new Set(FACTION_IDS.map((f) => JSON.stringify(FACTION_CITY_BLUEPRINTS[f].districts))).size, 4, 'four different plans')

// The road to every district is short, and unbroken from the gate to the plaza and the homes.
const starter = planCity(STARTER)
for (const d of starter.districts) {
  assert.ok(starter.roads.some((r) => r.line.some((p) => distanceToPolygon(d.area, p.x, p.z) < 4)), `${d.id} is on a road`)
}

// The four starter copies build, within their limits, close to the estimate, and let go of everything.
for (const density of DENSITY_TIERS) {
  // Held through the tier, so its maps are made once: cities share them.
  const first = composeCityScene({ ...STARTER, density })
  const maps = surfacesHeld()
  for (const faction of FACTION_IDS) {
    const city = composeCityScene(duplicateBlueprintWithOverrides(STARTER, { id: `copy-${faction}`, faction, density }))
    const name = `${faction} ${density}`
    assert.equal(city.plan.faction, faction)
    assert.ok(city.estimate.fits, `${name} fits: ${JSON.stringify(city.estimate)}`)
    assert.ok(near(city.estimate.triangles, city.budget.triangles, 0.05), `${name}: ${city.estimate.triangles} v ${city.budget.triangles}`)
    assert.equal(city.estimate.drawCalls, city.budget.drawCalls, `${name} draw calls`)
    for (const o of city.group.children) {
      const g = (o as THREE.Mesh).geometry
      for (const a of ['position', 'normal', 'uv', 'color']) assert.ok(g.getAttribute(a).array.every(Number.isFinite), `${name} ${o.name} ${a}`)
    }
    city.dispose()
    city.dispose()
    assert.equal(surfacesHeld(), maps, `${name} lets go of its own maps and no others`)
  }
  first.dispose()
  assert.equal(surfacesHeld(), 0, 'the last city takes the maps with it')
}

// Everything a plot draws keeps to its footprint: that is what makes "no overlap" true of the picture as well.
{
  const { CityWriter } = await import('./writer.ts')
  const { drawPlot } = await import('./pieces.ts')
  for (const b of CITY_BLUEPRINTS) {
    const plan = planCity({ ...b, density: 'high' })
    for (const p of plan.districts.flatMap((d) => d.plots)) {
      const w = new CityWriter({ wall: 'ashlar', trim: 'panel', roof: 'tiles', wood: 'planks', metal: 'metal', paving: 'flags', road: 'cobbles', cloth: 'cloth', glow: null, ground: 'soil' })
      drawPlot(w, plan.theme, 'high', p)
      let out = 0
      for (const g of w.finish().values()) {
        const a = g.getAttribute('position')
        for (let i = 0; i < a.count; i++) {
          // Flags and streamers may fly over the street.
          if (a.getY(i) < 3) out = Math.max(out, distanceToPolygon(p.footprint, a.getX(i), a.getZ(i)))
        }
      }
      assert.ok(out < 0.02, `${b.id}: ${p.id} reaches ${out.toFixed(2)} m past its footprint`)
    }
  }
}

// The same blueprint is the same city; another seed is not; another faction keeps the plan.
{
  const a = composeCityScene(STARTER)
  const b = composeCityScene(duplicateBlueprintWithOverrides(STARTER))
  const c = composeCityScene(duplicateBlueprintWithOverrides(STARTER, { seed: 2 }))
  assert.equal(triangles(a), triangles(b))
  assert.notEqual(triangles(a), triangles(c))
  assert.deepEqual(a.colliders, b.colliders)
  const plots = (p: CityPlan): unknown => p.districts.map((d) => d.plots)
  assert.deepEqual(plots(a.plan), plots(planCity(duplicateBlueprintWithOverrides(STARTER, { faction: 'tide' }))))
  a.dispose()
  b.dispose()
  c.dispose()
}

// A lower tier only takes props away.
{
  const [low, medium, high] = DENSITY_TIERS.map((density) => planCity({ ...STARTER, density }).props.map((p) => JSON.stringify(p)))
  assert.ok(low.length < medium.length && medium.length < high.length)
  assert.ok(low.every((p) => medium.includes(p)) && medium.every((p) => high.includes(p)))
}

// Overrides: by id, deep, and without touching the base.
{
  const before = JSON.stringify(STARTER)
  const copy = duplicateBlueprintWithOverrides(STARTER, {
    name: 'Mine',
    faction: undefined,
    origin: { x: 300 },
    districts: { market: { plots: { 'stall-back-1': null, 'market-hall': { height: 6 } } }, 'arena-quarter': null },
    roads: { 'east-lane': null, 'home-lane': { width: 3 } },
    factionOverrides: { flame: { theme: { palette: { roof: 0x123456 } } } },
  })
  const market = copy.districts.find((d) => d.id === 'market')
  assert.equal(copy.faction, 'stone')
  assert.deepEqual(copy.origin, { x: 300, y: 0, z: 0, yaw: 0 })
  assert.equal(copy.districts.length, STARTER.districts.length - 1)
  assert.equal(market?.plots.length, 8)
  assert.equal(market?.plots.find((p) => p.id === 'market-hall')?.height, 6)
  assert.equal(copy.roads.length, STARTER.roads.length - 1)
  assert.equal(copy.factionOverrides.flame?.propSwap?.planter, 'brazier', 'a slot is added to, not replaced')
  const flame = planCity({ ...copy, faction: 'flame' }).theme
  assert.equal(flame.palette.roof, 0x123456)
  assert.equal(flame.palette.wall, themeFor('flame').palette.wall)
  copy.districts[0].plots[0].x = 99
  assert.equal(JSON.stringify(STARTER), before, 'the base is untouched')
  assert.throws(() => duplicateBlueprintWithOverrides(STARTER, { districts: { markte: null } }), 'a wrong district id is an error')
  assert.throws(() => duplicateBlueprintWithOverrides(STARTER, { districts: { market: { plots: { nope: null } } } }))
  assert.throws(() => duplicateBlueprintWithOverrides(STARTER, { roads: { toString: null } }))
}

// A blueprint that does not fit says why, and is not built.
{
  const said = (o: Parameters<typeof duplicateBlueprintWithOverrides>[1]): string => validateBlueprint(duplicateBlueprintWithOverrides(STARTER, o)).join('\n')
  assert.match(said({ districts: { market: { x: -20 } } }), /market overlaps|overlaps market/)
  assert.match(said({ districts: { market: { plots: { 'stall-back-1': { x: -4 } } } } }), /stall-back-1 overlaps market\/stall-back-2/)
  assert.match(said({ districts: { market: { plots: { 'market-hall': { x: 9 } } } } }), /not inside its district/)
  assert.match(said({ roads: { 'west-street': { points: [{ x: -11, z: 20 }, { x: -39, z: 20 }] } } }), /west-street runs through/)
  assert.match(said({ seed: 1.5 }), /whole number/)
  assert.match(said({ districts: { forge: { x: NaN } } }), /not a number/)
  assert.match(said({ roads: { 'home-lane': { points: [] } } }), /two points/)
  assert.throws(() => composeCityScene(duplicateBlueprintWithOverrides(STARTER, { districts: { market: { x: -20 } } })))
  // One faction's own slot is checked when that faction builds it.
  const slot = duplicateBlueprintWithOverrides(STARTER, { factionOverrides: { gale: { districts: { market: { x: -20 } } } } })
  assert.deepEqual(validateBlueprint(slot), [])
  assert.ok(validateBlueprint({ ...slot, faction: 'gale' }).length > 0)
}

// A city set down turned and far away: the boxes still hold every wall, and hug it.
{
  const plan = planCity(duplicateBlueprintWithOverrides(STARTER, { origin: { x: 500, y: 4, z: -300, yaw: 0.6 } }))
  const boxes = collectColliders(plan)
  for (const p of plan.districts.flatMap((d) => d.plots)) {
    const own = boxes.filter((b) => b.id === p.id)
    assert.equal(own.length > 0, PLOT_RULES[p.kind].solid, p.id)
    for (const c of [...p.body, { x: p.x, z: p.z }]) {
      if (p.solid) assert.ok(own.some((b) => c.x >= b.minX - 1e-6 && c.x <= b.maxX + 1e-6 && c.z >= b.minZ - 1e-6 && c.z <= b.maxZ + 1e-6), `${p.id} is covered`)
    }
    for (const b of own) {
      assert.ok(b.minY >= 4 && b.maxY > b.minY)
      for (const x of [b.minX, b.maxX]) for (const z of [b.minZ, b.maxZ]) assert.ok(distanceToPolygon(p.body, x, z) < PLAN.colliderSlice, `${p.id} box sticks out`)
    }
  }
  assert.equal(boxesFor([{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 3 }, { x: 0, z: 3 }]).length, 1)
}

// Registries: a module's pieces are placed, run and cleared away; a stub that gives nothing changes nothing.
{
  let steps = 0
  let cleared = 0
  const material = new THREE.MeshStandardMaterial()
  const piece = (): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
  const seen: string[] = []
  const city = composeCityScene(STARTER, {
    districts: {
      forge: ({ faction, seed, district }) => {
        seen.push(`${faction}:${district.id}:${Number.isInteger(seed)}`)
        return { group: new THREE.Group().add(piece()), update: () => void steps++, dispose: () => void cleared++, colliders: [] }
      },
      market: () => null,
    },
    plots: { arena: () => { const m = piece(); m.position.y = 7; return m }, house: () => undefined },
    props: { crate: () => new THREE.Group().add(piece(), piece()) },
    ground: false,
  })
  assert.deepEqual(seen, ['stone:forge:true'])
  assert.ok(!city.colliders.some((c) => c.id.startsWith('forge/')), 'the forge brought its own boxes: none')
  assert.ok(city.colliders.some((c) => c.id === 'arena-quarter/arena'), 'the arena kept the plan’s')
  assert.ok(!city.plan.props.some((p) => p.owner === 'forge'))
  assert.ok(city.colliders.some((c) => c.id === 'market/market-hall'), 'a stub leaves the market as drawn')
  assert.equal(city.group.children.filter((o) => o.name === 'prop-crate').length, 2)
  assert.ok(!city.group.children.some((o) => o.name === 'city-ground'))
  const arena = city.plan.districts.flatMap((d) => d.plots).find((p) => p.kind === 'arena')
  const at = new THREE.Vector3()
  city.group.updateMatrixWorld(true)
  city.group.children.find((o) => o.position.x === arena?.x && o.position.z === arena?.z)?.children[0].getWorldPosition(at)
  assert.equal(at.y, 7, 'a piece keeps the place it gave itself')
  city.update(0.1)
  assert.equal(steps, 1)
  city.dispose()
  city.update(0.1)
  assert.equal(steps, 1)
  assert.equal(cleared, 1)
}

console.log('district composer: ok')
