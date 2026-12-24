// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/enemy-fortress-presets/enemy-fortress-presets.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { inPolygon, polygonsOverlap, rectPolygon, type Point } from '../../layout/index.ts'
import { INNER_ZONE_IDS, createInner, isOpen, stepInner, strike, zoneState, type InnerHero, type InnerState } from '../../siege/inner/index.ts'
import { LANE_IDS, siegeField } from '../../siege/field/index.ts'
import { WALLS, hitWall, makeSiegeWalls, type WallBox } from '../../siege/walls/index.ts'
import {
  ENEMY_FORTRESSES, FORT, LANE_PARTS, enemyFortress, fortressLayout, fortressTurrets, heightAt, inCapture, innerWalls, isClear,
  outerWalls, partAt, partOf, solidsOf, turnRound, type EnemyFortress,
} from './index.ts'

const forts = FACTION_IDS.map(enemyFortress)
const REACH = 0.5
/** The walked ground: half-metre squares, 50 m to each side and 60 m to front and back. */
const COLS = 201
const ROWS = 241
const cellOf = (p: Point): number => (Math.round(p.z * 2) + 120) * COLS + Math.round(p.x * 2) + 100
const spotOf = (i: number): Point => ({ x: ((i % COLS) - 100) / 2, z: (Math.floor(i / COLS) - 120) / 2 })
const heights = new Map(forts.map((f) => [f.id, Float32Array.from({ length: COLS * ROWS }, (_, i) => heightAt(f, spotOf(i).x, spotOf(i).z))]))

/** Everywhere somebody can walk from a point, in half-metre steps that never climb more than a stair does. */
function walk(fort: EnemyFortress, from: Point, broken: ReadonlySet<string>): Uint8Array {
  const blocked = new Uint8Array(COLS * ROWS)
  for (const s of solidsOf(fort, broken)) {
    const { minX, maxX, minZ, maxZ } = s.area
    for (let z = Math.floor(minZ * 2) / 2 - 0.5; z <= maxZ + 0.5; z += REACH) {
      for (let x = Math.floor(minX * 2) / 2 - 0.5; x <= maxX + 0.5; x += REACH) if (!isClear([s], x, z, 0.5)) blocked[cellOf({ x, z })] = 1
    }
  }
  const high = heights.get(fort.id)!
  const seen = new Uint8Array(COLS * ROWS)
  const queue = [cellOf(from)]
  seen[queue[0]] = 1
  for (let q = 0; q < queue.length; q++) {
    const at = queue[q]
    const col = at % COLS
    for (const to of [col > 0 ? at - 1 : -1, col < COLS - 1 ? at + 1 : -1, at - COLS, at + COLS]) {
      if (to < 0 || to >= seen.length || seen[to] || blocked[to]) continue
      if (Math.abs(high[to] - high[at]) > FORT.steep * REACH + 0.26) assert.ok(false, `${fort.id}: a drop at ${JSON.stringify(spotOf(to))}`)
      seen[to] = 1
      queue.push(to)
    }
  }
  return seen
}
const reaches = (seen: Uint8Array, p: Point): boolean =>
  [0, 0.5, -0.5].some((dx) => [0, 0.5, -0.5].some((dz) => seen[cellOf({ x: p.x + dx, z: p.z + dz })] === 1))

// ---- one fortress for each faction, each its own ----
assert.deepEqual(forts.map((f) => f.faction), [...FACTION_IDS])
assert.equal(new Set(forts.map((f) => f.id)).size, 4)
for (const pick of [(f: EnemyFortress) => f.towers.map((t) => [t.id, t.height]), (f: EnemyFortress) => f.terraces.map((t) => t.y), (f: EnemyFortress) => f.blocks.map((b) => b.look)]) {
  assert.equal(new Set(forts.map((f) => JSON.stringify(pick(f)))).size, 4, 'no two share a plan')
}

for (const fort of forts) {
  const at = (what: string): string => `${fort.id}: ${what}`
  assert.deepEqual(JSON.parse(JSON.stringify(fort)), fort, at('plain JSON'))

  // ---- the outer ring is the siege rules' own ----
  const rules = makeSiegeWalls(fort.faction, { hp: fort.spec.outer.hp })
  const outer = fort.parts.filter((p) => p.ring === 'outer' && p.kind !== 'tower')
  assert.deepEqual(outer.map((p) => [p.id, p.box, p.maxHp]), rules.parts.map((p) => [p.id, p.box, p.maxHp]))
  assert.equal(fort.gates.length, 2)
  assert.equal(new Set(fort.parts.map((p) => p.id)).size, fort.parts.length, at('ids are unique'))
  assert.equal(fort.parts.length, fort.gates.length + fort.walls.length + fort.towers.length)
  for (const p of fort.parts) {
    assert.ok(p.maxHp > 0 && p.height >= 4, at(p.id))
    assert.equal(p.gap === null, p.kind === 'tower', at(p.id))
  }
  // Each road of the siege field ends in front of its part.
  const field = siegeField(1)
  for (const lane of LANE_IDS) {
    const end = field.lanes[lane].line.at(-1) as Point
    const goal = turnRound({ x: end.x, z: 0 }).x
    const p = partOf(fort, LANE_PARTS[lane])
    assert.equal(p.lane, lane)
    assert.ok(goal >= p.box.minX && goal <= p.box.maxX, at(`${lane} road`))
  }

  // ---- breaking it: the same rules for both rings, the same gaps ----
  for (const walls of [outerWalls(fort), innerWalls(fort)]) {
    for (const p of [...walls.parts]) {
      const hit = hitWall(walls, p.id, 1e9)
      const e = hit.events.find((v) => v.type === 'breach')
      assert.ok(e && e.type === 'breach', at(p.id))
      if (e && e.type === 'breach') same(e.opening.area, partOf(fort, p.id).gap as WallBox, at(p.id))
    }
  }
  // Towers never stand in more than a sliver of a gap, so every breach lets a squad through.
  for (const w of fort.walls) {
    const g = w.gap!
    for (const t of fort.towers) {
      const over = w.outZ ? Math.min(g.maxX, t.box.maxX) - Math.max(g.minX, t.box.minX) : Math.min(g.maxZ, t.box.maxZ) - Math.max(g.minZ, t.box.minZ)
      const near = w.outZ ? Math.abs(t.z - w.z) < 6 : Math.abs(t.x - w.x) < 6
      if (near && t.ring === w.ring) assert.ok(over < 0.8, at(`${t.id} blocks ${w.id} by ${over.toFixed(2)}`))
    }
  }

  // ---- the way in ----
  const camp = { x: 0, z: 55 }
  const keepGate = new Set(['inner-gate'])
  const shut = walk(fort, camp, new Set())
  assert.ok(!shut.some((on, i) => on === 1 && Math.abs(spotOf(i).x) < WALLS.halfWidth && Math.abs(spotOf(i).z) < WALLS.halfDepth), at('sealed while it stands'))
  const solids = solidsOf(fort, keepGate)
  assert.equal(fort.attack.length, 7)
  for (const a of fort.attack) {
    assert.ok(reaches(shut, a.outside), at(`the foot of ${a.part}`))
    const court = walk(fort, camp, new Set([a.part]))
    assert.ok(reaches(court, a.inside), at(`in through ${a.part}`))
    assert.ok(!reaches(court, fort.capture), at('the inner wall holds'))
    assert.ok(reaches(court, { x: 0, z: 1 }), at('the plaza'))
  }
  const court = walk(fort, camp, new Set(['war-gate']))
  for (const p of fort.parts) {
    if (p.ring !== 'inner' || !p.gap) continue
    const inside = walk(fort, camp, new Set(['war-gate', p.id]))
    // Every inner part can be struck from the court.
    const foot = { x: p.x + p.outX * ((p.box.maxX - p.box.minX) / 2 + 1), z: p.z + p.outZ * ((p.box.maxZ - p.box.minZ) / 2 + 1) }
    if (reaches(court, foot)) assert.ok(reaches(inside, fort.capture), at(`to the keep through ${p.id}`))
    else assert.ok(p.id.startsWith('inner-flank'), at(`nobody gets to ${p.id}`))
  }

  // ---- heights ----
  for (const s of fort.stairs) {
    const { minX, maxX, minZ, maxZ } = s.area
    const mx = (minX + maxX) / 2
    const mz = (minZ + maxZ) / 2
    const foot = { x: s.upX ? (s.upX > 0 ? minX - 0.01 : maxX + 0.01) : mx, z: s.upZ ? maxZ + 0.01 : mz }
    assert.ok(Math.abs(heightAt(fort, foot.x, foot.z) - s.from) < 1e-9, at(`${s.id} foot`))
    assert.ok(Math.abs(heightAt(fort, foot.x + (s.upX * (maxX - minX + 0.02)), foot.z - (s.upZ ? maxZ - minZ + 0.02 : 0)) - s.to) < 1e-9, at(`${s.id} head`))
  }
  for (const w of outer) assert.ok(w.height >= heightAt(fort, w.x - w.outX * 3, w.z - w.outZ * 3) + (w.kind === 'gate' ? 4 : FORT.overTerrace) - 1e-9, at(`${w.id} stands over its yard`))

  // ---- defenders and turrets ----
  assert.equal(new Set(fort.spawns.map((s) => s.id)).size, fort.spawns.length)
  for (const role of ['sally', 'wall-archer', 'guard', 'relief', 'champion']) assert.ok(fort.spawns.some((s) => s.role === role), at(role))
  const all = walk(fort, camp, new Set(['war-gate', 'inner-gate']))
  for (const s of fort.spawns) {
    assert.ok(s.soldiers > 0)
    if (s.on) {
      const p = partOf(fort, s.on)
      assert.ok(Math.abs(s.y - p.y - p.height) < 0.011, at(`${s.id} on the wall walk`))
      continue
    }
    assert.ok(isClear(solids, s.x, s.z, 0.6) && reaches(all, s), at(`${s.id} has room and a way`))
    assert.ok(Math.abs(s.y - heightAt(fort, s.x, s.z)) < 0.011)
    if (s.zone && s.role !== 'champion') assert.ok(inPolygon(fort.spec.zones[s.zone], s.x, s.z), at(`${s.id} in its place`))
  }
  assert.ok(fort.turrets.length >= 6)
  for (const m of fort.turrets) {
    const t = partOf(fort, m.on)
    assert.equal(t.kind, 'tower')
    assert.ok(m.y > t.y + t.height)
  }
  assert.equal(fortressTurrets(fort, 1).length + fortressTurrets(fort, 2).length, fort.turrets.length)
  assert.ok(fortressTurrets(fort, 1).length >= 4 && fortressTurrets(fort, 2).length === 2)
  assert.equal(fortressTurrets(fort, 1, { hp: 2 })[0].hp, fortressTurrets(fort, 1)[0].hp * 2)

  // ---- the keep's zone ----
  assert.ok(inCapture(fort, fort.capture.x, fort.capture.z))
  assert.ok(isClear(solids, fort.capture.x, fort.capture.z, 1))
  assert.ok(!inCapture(fort, 0, -15), 'not from before the inner wall')

  // ---- nothing overlaps that should not ----
  for (let i = 0; i < fort.blocks.length; i++) {
    for (const b of fort.blocks.slice(i + 1)) assert.ok(!polygonsOverlap(rectPolygon(fort.blocks[i].area), rectPolygon(b.area)), at(`${fort.blocks[i].id} in ${b.id}`))
    for (const p of fort.parts) assert.ok(!polygonsOverlap(rectPolygon(fort.blocks[i].area), rectPolygon(p.box)), at(`${fort.blocks[i].id} in ${p.id}`))
    for (const s of fort.stairs) assert.ok(!polygonsOverlap(rectPolygon(fort.blocks[i].area), rectPolygon(s.area)), at(`${fort.blocks[i].id} on ${s.id}`))
  }

  // ---- what a blow lands on ----
  assert.equal(partAt(fort, 0, 44, 2)?.id, 'war-gate')
  assert.equal(partAt(fort, 0, 44, 2, new Set(['war-gate'])), null)
  assert.equal(partAt(fort, 0, 60, 2), null)

  // ---- Stage 2 as the game plays it ----
  const layout = fortressLayout(fort)
  for (const a of fort.attack) {
    const s = createInner({ layout, attacker: fort.faction, survivors: [{ id: 'a', soldiers: 4 }], breach: a.inside, garrison: {} })
    assert.ok(Math.hypot(s.entry.x - a.inside.x, s.entry.z - a.inside.z) < 3, at(`forms up behind ${a.part}`))
    for (const id of INNER_ZONE_IDS) {
      const z = zoneState(s, id)
      assert.ok(inPolygon(z.area, z.x, z.z) && isOpen(s.nav, z.x, z.z), at(`${id} can be stood in`))
    }
  }
  assert.equal(fight(fort, 4).result?.winner, 'defender', at('four are too few'))
  assert.equal(fight(fort, 24).result?.reason, 'citadel-captured', at('four full squads take it'))
  for (const a of fort.attack) assert.equal(fight(fort, 12, a.inside, true).result?.winner, 'attacker', at(`twelve and a hero, through ${a.part}`))
}

function same(a: WallBox, b: WallBox, what: string): void {
  for (const k of ['minX', 'maxX', 'minZ', 'maxZ'] as const) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${what}: ${k} ${a[k]} ${b[k]}`)
}

function fight(fort: EnemyFortress, soldiers: number, breach: Point = { x: 0, z: 40 }, hero = false): InnerState {
  const survivors = Array.from({ length: Math.ceil(soldiers / 6) }, (_, i) => ({ id: `s${i}`, soldiers: Math.min(6, soldiers - i * 6) }))
  const s = createInner({ layout: fortressLayout(fort), attacker: fort.faction, survivors, breach, garrison: fort.spec.garrison, relief: fort.spec.relief })
  const me: InnerHero = { side: 'attacker', x: 0, z: 0, alive: true }
  for (let i = 0; i < 2000 && !s.result; i++) {
    if (hero) {
      const lead = s.units.find((u) => u.side === 'attacker' && u.soldiers > 0)
      if (lead) Object.assign(me, { x: lead.x, z: lead.z })
      const foe = s.units.find((u) => u.side === 'defender' && u.soldiers > 0 && Math.hypot(u.x - me.x, u.z - me.z) < 6)
      if (foe && i % 5 === 0) strike(s, { kind: 'unit', id: foe.id }, 25)
    }
    stepInner(s, 0.1, hero ? [me] : [])
  }
  if ((globalThis as { VERBOSE?: boolean }).VERBOSE) console.log(fort.id, soldiers, hero, s.result?.reason, s.result?.time.toFixed(0), s.result?.survivors)
  return s
}

// ---- the half turn into the siege's world ----
assert.deepEqual(turnRound({ x: 0, z: 40 }), { x: 0, z: -40 })
assert.ok(Math.abs(Math.abs(turnRound({ x: 3, z: 1, yaw: 0 }).yaw) - Math.PI) < 1e-9)
assert.equal(Object.keys(ENEMY_FORTRESSES).length, FACTION_IDS.length)
assert.throws(() => partOf(enemyFortress('stone' as FactionId), 'nothing'))

console.log('enemy fortress presets: ok')
