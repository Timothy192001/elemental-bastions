// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/open-starter-courtyard/open-starter-courtyard.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CitizensBrain } from '../../bases/city-details/living-citizens/brain.ts'
import { propColliders } from '../../bases/city-details/street-props/index.ts'
import { cityMapFromLayout } from '../../bases/city-expansion/city-navigation/index.ts'
import { plots, spawn } from '../../bases/integration/city-details/construction.ts'
import { planCityDetails, sideOf } from '../../bases/integration/city-details/plan.ts'
import { distanceToSegment } from '../../bases/layout/index.ts'
import { buildShapes, inside, type BoxCollider } from '../../bases/walker/index.ts'
import { FIELD, SOIL, bakeYard } from './ground.ts'
import { SKYLINE, planSkyline } from './skyline-plan.ts'
import { OPEN, PEOPLE, inOpen, oldMarket, pavedAt, planYard, watchTier } from './yard-plan.ts'
import { marketInCorner, neighbours } from './neighbours.ts'

const near = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z)

for (const faction of FACTION_IDS) {
  const plan = planCityDetails(faction)
  const { layout } = plan
  const [m, f, t] = (['marketplace', 'workshop', 'training-ground'] as const).map((z) => sideOf(layout, z))
  const yard = planYard(plan)

  // --- the middle is open, all the way to the War Gate
  for (const p of yard.props) assert.ok(!inOpen(p.x, p.z) && Math.abs(p.x) > 20, `${faction}: ${p.kind} stands clear of the middle`)
  for (const w of yard.waypoints) if (w.activity !== 'pass' && w.role !== 'guard') assert.ok(!inOpen(w.x, w.z), `${faction}: ${w.id} is not in the middle`)
  assert.ok(inOpen(spawn.x, spawn.z) && OPEN.maxZ > 26 && OPEN.minZ < -19)

  // --- a workplace in each corner
  const stalls = yard.props.filter((p) => p.kind === 'market-stall')
  assert.equal(stalls.length, 3, `${faction}: a small market`)
  assert.ok(stalls.every((p) => Math.sign(p.x) === m) && m === -f, `${faction}: market and forge face each other`)
  assert.ok(yard.watch.every((b) => Math.sign(b.at.x) === -t && b.at.z < -26), `${faction}: the watch is in the corner opposite the drill ground`)

  // --- nothing of ours on a street, a plot, a rail, a door or another's place
  const boxes = yard.watch.map(({ at, building }): BoxCollider => {
    const [w, d] = building.kind === 'lodge' ? [6.92, 4.32] : [3.72, 3.72]
    return { kind: 'box', minX: at.x - w / 2, maxX: at.x + w / 2, minZ: at.z - d / 2, maxZ: at.z + d / 2, height: 3 }
  })
  const mine = buildShapes([...propColliders(yard.props), ...boxes])
  const { inner } = layout.walls
  for (const s of mine) {
    assert.ok(s.minX > inner.minX - 0.01 && s.maxX < inner.maxX + 0.01 && s.minZ > inner.minZ - 0.01, `${faction}: inside the walls`)
    for (const [x, z] of s.pts) {
      for (const p of layout.paths) assert.ok(distanceToSegment(p.start, p.end, x, z) >= p.width / 2, `${faction}: off ${p.id}`)
      for (const p of plots) assert.ok(Math.abs(p.x - x) > 3.9 || Math.abs(p.z - z) > 2.9, `${faction}: off the plot at ${p.x}, ${p.z}`)
    }
  }
  const rails = buildShapes(layout.solids.filter((s) => s.id.startsWith('rail')).map((s) => ({ kind: 'poly', points: s.area.map((p) => [p.x, p.z] as const) })))
  for (const [i, a] of mine.entries()) for (const b of [...mine.slice(i + 1), ...rails]) {
    if (a.maxX <= b.minX || b.maxX <= a.minX || a.maxZ <= b.minZ || b.maxZ <= a.minZ) continue
    // (turned boxes: a corner in the other is what counts)
    assert.ok(!a.pts.some(([x, z]) => inside(b, x, z)) && !b.pts.some(([x, z]) => inside(a, x, z)), `${faction}: nothing of ours stands in another thing (${a.minX.toFixed(1)}, ${a.minZ.toFixed(1)})`)
  }
  for (const p of [...plan.points, ...layout.interactions]) assert.ok(!mine.some((s) => inside(s, p.x, p.z)), `${faction}: every door is reached`)
  for (const w of yard.waypoints) assert.ok(!mine.some((s) => inside(s, w.x, w.z)), `${faction}: ${w.id} is free ground`)

  // --- people: a few townsfolk, the smith, ranks that drill, guards
  const ids = new Set(yard.waypoints.map((w) => w.id))
  assert.equal(ids.size, yard.waypoints.length)
  for (const w of yard.waypoints) for (const l of w.links ?? []) assert.ok(ids.has(l), `${faction}: ${w.id} leads to ${l}`)
  for (const q of ['low', 'medium', 'high'] as const) {
    const { minds } = new CitizensBrain({ waypoints: yard.waypoints, seed: plan.seed, maxCount: PEOPLE[q] })
    const count = (r: string): number => minds.filter((x) => x.role === r).length
    assert.ok(minds.length >= 8 && minds.length <= PEOPLE[q], `${faction}, ${q}: ${minds.length} people`)
    assert.ok(count('smith') === 1 && count('merchant') >= 1 && count('recruit') >= 2 && count('guard') >= 2 && count('villager') >= 2, `${faction}, ${q}: everybody's trade is there`)
  }
  const ranks = yard.waypoints.filter((w) => w.role === 'recruit')
  assert.ok(ranks.length >= 6 && ranks.every((a) => ranks.every((b) => a === b || near(a, b) > 1.8)))
  // (the practice dummies' prompts and the duel dummy at 23.6, -15.4 stay clear)
  for (const r of ranks) assert.ok([...plan.points, { x: 23.6, z: -15.4 }].every((p) => near(p, r) > 1.6), `${faction}: ${r.id} leaves the dummies free`)

  // --- the old market is what is taken out, and only that
  for (const [x, z] of [[3.6, 0], [-5.98, 0], [m * 29, 3], [m * 29, 13]]) assert.ok(oldMarket(layout, x, z))
  for (const s of layout.solids) if (s.zone !== 'marketplace') assert.ok(!oldMarket(layout, s.area[0].x, s.area[0].z), `${faction}: ${s.id} stays`)

  // --- the ground: all earth at first, never less stone at a higher level
  let before = 0
  for (let level = 1; level <= 10; level++) {
    let sum = 0
    for (let z = -39; z <= 39; z += 3) for (let x = -36; x <= 36; x += 3) {
      const k = pavedAt(layout, level, x, z)
      assert.ok(k >= 0 && k <= 1 && k >= pavedAt(layout, level - 1, x, z))
      sum += k
    }
    assert.ok(level === 1 ? sum === 0 : sum > before, `${faction}: level ${level} paves more`)
    before = sum
  }
  assert.ok(pavedAt(layout, 3, m * 27, 7) === 1 && pavedAt(layout, 10, 0, 0) === 1 && pavedAt(layout, 10, t * 24, -21) < 1)
  const [w, h] = [FIELD.w * 2, FIELD.d * 2]
  const at = (d: Uint8Array, x: number, z: number, c: number): number => d[(Math.floor((z + 40) * 2) * w + Math.floor((x + 39) * 2)) * 4 + c]
  const first = bakeYard(layout, 1, mine, w, h)
  assert.ok(at(first, 0, 15, 0) === 0 && at(first, 0, 15, 2) > 200, 'trodden earth on the avenue')
  assert.ok(at(first, stalls[0].x, stalls[0].z, 1) > 200 && at(first, 0, 0, 1) === 0, 'shade where things stand, none in the middle')
  assert.ok(at(bakeYard(layout, 2, [], w, h, first), 0, 15, 0) === 255 && at(first, stalls[0].x, stalls[0].z, 1) === 0, 'and laid out again in place')
  assert.ok(SOIL[faction].dry > 0)

  // --- the outer city: beyond the walls, short of the hills, off the quarter outside the gate
  for (const q of ['low', 'medium', 'high'] as const) {
    const city = planSkyline(faction, plan.seed, q)
    assert.deepEqual(city, planSkyline(faction, plan.seed, q), 'always the same')
    const houses = city.filter((b) => b.kind !== 'rampart')
    assert.ok(houses.length > (q === 'low' ? 30 : 50) && houses.length < 110, `${faction}, ${q}: ${houses.length} buildings`)
    for (const side of ['west', 'east', 'back', 'front']) assert.ok(houses.some((b) => b.quarter === side))
    for (const b of city) {
      const [x0, x1, z0, z1] = [b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2]
      const { clear, quarter, land } = SKYLINE
      assert.ok(x0 > 40 + clear || x1 < -40 - clear || z0 > 43 + clear || z1 < -43 - clear, `${faction}: ${b.kind} at ${b.x}, ${b.z} is outside`)
      if (b.kind === 'rampart') continue
      assert.ok(x0 > quarter.x || x1 < -quarter.x || z0 > quarter.z1 || z1 < quarter.z0, `${faction}: off the outer quarter`)
      assert.ok(Math.hypot(Math.abs(b.x) + b.w / 2, Math.abs(b.z - 20) + b.d / 2) < land, `${faction}: short of the hills`)
      // seen from the middle of the yard over a wall of 6.5 m
      const d = Math.hypot(b.x, b.z)
      if (b.kind !== 'house') assert.ok((b.h + 2 - 2) / d > 4.5 / 41 * 0.8, `${faction}: a ${b.kind} shows over the wall`)
    }
    houses.forEach((a, i) => houses.slice(i + 1).forEach((b) => assert.ok(
      Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 0.3 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2 - 0.3, `${faction}: ${a.kind} ${a.x.toFixed(1)},${a.z.toFixed(1)} and ${b.kind} ${b.x.toFixed(1)},${b.z.toFixed(1)} apart`)))
  }

  // --- the map: the market in its corner, everything else where it was
  const map = cityMapFromLayout(layout)
  const outpost = { ...map, places: map.places.map((p) => (p.kind === 'marketplace' ? { ...p, x: 0, z: 0, stand: { x: 0, z: 6.5 } } : p)) }
  assert.deepEqual(marketInCorner(outpost), map)
  assert.equal(marketInCorner(map), map)
}

assert.deepEqual([1, 3, 4, 7, 8, 10].map(watchTier), [1, 1, 2, 2, 3, 3])

// --- other features: changed only while the yard is open, put back when it goes, and none of them is needed
{
  let open: object | null = null
  class Festoon { seen = ''; show(v: string): void { this.seen = v } }
  const goods = { goods: [{ x: 5, z: 3.5 }, { x: 29, z: 6 }], solids: ['a', 'b'] }
  class CityYards { now(): typeof goods { return goods } }
  const { show } = Festoon.prototype
  const off = await neighbours(() => open as never, {
    '../marketplace-stalls/festoon.ts': async () => ({ Festoon }), '../city-blacksmith-market-props/yards.ts': async () => ({ CityYards }),
    '../city-npc-crowds/town.ts': async () => { throw new Error('gone') },
  })
  const f = new Festoon()
  const y = new CityYards()
  f.show('outpost')
  assert.ok(f.seen === 'outpost' && y.now() === goods)
  open = {}
  f.show('outpost')
  assert.equal(f.seen, 'city')
  assert.deepEqual(y.now(), { goods: [{ x: 29, z: 6 }], solids: ['b'] })
  assert.equal(y.now(), y.now(), 'nothing is made anew when it is asked again')
  off()
  assert.equal(Festoon.prototype.show, show)
}

console.log('open-starter-courtyard: ok')
