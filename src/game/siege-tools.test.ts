// Tests for siege-tools.ts (MASTER_PLAN 10.9): breakable parts, damage by element, and the way round on the Long Road.
import assert from 'node:assert/strict'
import { fortressColliders, fortressFeatures, type FortFeature } from './fortress.ts'
import { HOLLOW_CITADEL } from './map-defs.ts'
import { SIEGE, breakShare, breakables, cellOf, flowField, lineClear, siegeDamage, siegeGrid, stepAlong } from './siege-tools.ts'

const def = HOLLOW_CITADEL.fortress
if (!def) throw new Error('the Long Road map is a fortress map')
const fs = fortressFeatures(def)
const half = HOLLOW_CITADEL.worldHalf

// ---- the breakable parts ----
const parts = breakables(fs)
const ids = parts.map((p) => p.id).sort()
assert.deepEqual(ids, ['gate', 'inner-gate', 'weak-east', 'weak-west'])
const gate = parts.find((p) => p.id === 'gate')!
const weak = parts.find((p) => p.id === 'weak-west')!
assert.ok(gate.wood && !weak.wood)
assert.equal(gate.hp, SIEGE.hp.gate)
assert.ok(parts.find((p) => p.id === 'inner-gate')!.hp > gate.hp, 'the inner gate is the stronger')
assert.ok(gate.r > 2 && weak.r > 2, 'each part has a width')

// Fire burns the gates, Earth cracks the stone, everything else hits as it is
assert.equal(siegeDamage(gate, 'fire', 10), 10 * SIEGE.fireOnWood)
assert.equal(siegeDamage(gate, 'earth', 10), 10)
assert.equal(siegeDamage(weak, 'earth', 10), 10 * SIEGE.earthOnStone)
assert.equal(siegeDamage(weak, 'fire', 10), 10)
assert.equal(siegeDamage(weak, 'water', 10), 10)
assert.equal(breakShare(2400, 2400), 0)
assert.equal(breakShare(1200, 2400), 0.5)
assert.equal(breakShare(-5, 2400), 1)

// ---- the way round ----
const of = <K extends FortFeature['k']>(k: K) => fs.filter((f): f is Extract<FortFeature, { k: K }> => f.k === k)
const camp = of('camp')[0]
const throne = of('throne')[0]
const zones = of('zone')
const gridFor = (open: string[]) => siegeGrid(fortressColliders(fs, new Set(open)), half)
// anywhere within 3 m of the point (a zone's middle can sit on the Throne's own circle)
const reaches = (g: ReturnType<typeof siegeGrid>, field: Int16Array, x: number, z: number) => {
  for (let dz = -3; dz <= 3; dz += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      const c = cellOf(g, x + dx, z + dz)
      if (c >= 0 && field[c] >= 0) return true
    }
  }
  return false
}

const shut = gridFor([])
const fromCamp = flowField(shut, camp.x, camp.z)
// every zone outside the curtain wall is reachable with everything shut (gateways, crossings, the bridge)
const curtain = parts.find((p) => p.id === 'gate')!.line
for (const z of zones) {
  if (z.line >= curtain) continue
  assert.ok(reaches(shut, fromCamp, z.x, z.z), `zone ${z.id} (line ${z.line}) is reachable from the camp`)
}
// the bailey and the Throne are sealed while the curtain's gate and weak sections stand
const bailey = zones.filter((z) => z.line > curtain)
assert.ok(bailey.length > 0)
for (const z of bailey) assert.ok(!reaches(shut, fromCamp, z.x, z.z), `zone ${z.id} is sealed`)
assert.ok(!reaches(shut, fromCamp, throne.x, throne.z + throne.r + 3), 'the Throne is sealed')

// a breach in either weak section, or the gate, lets the war band into the bailey, not yet the inner ward
for (const open of ['gate', 'weak-west', 'weak-east']) {
  const g = gridFor([open])
  const f = flowField(g, camp.x, camp.z)
  const inBailey = bailey.filter((z) => z.line === curtain + 1)
  assert.ok(inBailey.length > 0)
  for (const z of inBailey) assert.ok(reaches(g, f, z.x, z.z), `${open} open: ${z.id} reachable`)
  assert.ok(!reaches(g, f, throne.x, throne.z + throne.r + 3), `${open} open: the inner ward still sealed`)
}
// both gates down: the way to the Throne
const open2 = gridFor(['gate', 'inner-gate'])
const f2 = flowField(open2, camp.x, camp.z)
for (const z of zones) assert.ok(reaches(open2, f2, z.x, z.z), `both gates down: ${z.id} reachable`)

// a goal just inside the shut gate (even on a blocked cell) is not reachable from outside: the field never
// starts on the far side of the wall
for (const [gx, gz] of [[gate.x + 2, gate.z + 10], [gate.x, gate.z + 6], [gate.x - 6, gate.z + 12]]) {
  const f = flowField(shut, gx, gz)
  assert.ok(!reaches(shut, f, camp.x, camp.z), `a goal at ${gx},${gz} behind the shut gate is sealed`)
  assert.ok(!reaches(shut, f, gate.x, gate.z - 14), `nor from just in front of the gate`)
}
// a field to a shut gate: the open cells in front of it are reachable, so bots can walk up and hit it
for (const p of parts) {
  assert.ok(p.oz < p.z, `${p.id}: its attackers stand on the camp's (south) side`)
  assert.equal(shut.blocked[cellOf(shut, p.ox, p.oz)], 0, `${p.id}: its attack spot is open ground`)
  // a blow from its attack spot (and a few metres either side) lands on it
  assert.ok(Math.hypot(p.ox - p.x, p.oz - p.z) + 2.5 < p.hitR + 2, `${p.id}: struck from its spot`)
}
const toGate = flowField(shut, gate.ox, gate.oz)
assert.ok(reaches(shut, toGate, camp.x, camp.z), 'the camp has a way to the shut gate')
const toInner = flowField(gridFor(['gate']), parts.find((q) => q.id === 'inner-gate')!.ox, parts.find((q) => q.id === 'inner-gate')!.oz)
assert.ok(reaches(gridFor(['gate']), toInner, camp.x, camp.z), 'through the broken gate to the inner gate')

// walking down a field from the camp gets to the zone, each step to an open cell
{
  const target = zones.filter((z) => z.line < curtain).sort((a, b) => b.line - a.line)[0]
  const field = flowField(shut, target.x, target.z)
  let x = camp.x
  let z = camp.z
  let steps = 0
  while (Math.hypot(target.x - x, target.z - z) > SIEGE.cell * 3 && steps < 5000) {
    const p = stepAlong(shut, field, x, z)
    if (!p) throw new Error('a step every time')
    assert.equal(shut.blocked[cellOf(shut, p.x, p.z)], 0)
    // the point to walk to is always in a straight clear line (never past a gap's edge)
    if (steps > 0) assert.ok(lineClear(shut, x, z, p.x, p.z), `a clear line from ${x},${z} to ${p.x},${p.z}`)
    x = p.x
    z = p.z
    steps++
  }
  assert.ok(steps < 5000, `walked to ${target.id} in ${steps} steps`)
}

// a straight line through the shut gate is not clear; one along open ground is
assert.ok(!lineClear(shut, gate.x, gate.z - 20, gate.x, gate.z + 20))
assert.ok(lineClear(shut, camp.x - 5, camp.z, camp.x + 5, camp.z))

console.log('siege-tools tests passed')
