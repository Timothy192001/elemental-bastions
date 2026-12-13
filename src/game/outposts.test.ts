// Tests for outposts.ts (Fortress Siege 10.16): the Long Road's valley and its five small bases, joined to the
// Hollow Citadel by fortress.ts.
import assert from 'node:assert/strict'
import { FORT, deckLift, featuresOf, footprint, fortLines, fortressColliders, fortressFeatures, type Circle, type FortFeature } from './fortress.ts'
import { ROAD, ROAD_LINES_N, outsideValley, roadFeatures, roadX, valleyRow } from './outposts.ts'
import { HOLLOW_CITADEL } from './map-defs.ts'
import { mapProblem, useMap } from './maps.ts'
import { heightAt } from './terrain.ts'

const def = { seed: 11, road: true }
const fs = fortressFeatures(def)
const lines = fortLines(def)

// the same seed, the same road; the citadel alone is unchanged by it
assert.equal(JSON.stringify(fortressFeatures(def)), JSON.stringify(fs))
assert.equal(JSON.stringify(roadFeatures(11)), JSON.stringify(roadFeatures(11)))
const alone = fortressFeatures({ seed: 11 })
assert.equal(fs.filter((f) => f.line > ROAD_LINES_N).length, alone.filter((f) => f.line > 0).length, 'every citadel feature, shifted')
assert.equal(featuresOf(fs, 'camp').length, 1, 'one camp: the road\'s')
assert.equal(featuresOf(fs, 'camp')[0].z, ROAD.camp.z)

// eleven lines (the camp, five small bases, the citadel's five), every objective a zone
assert.equal(lines.length, 1 + ROAD_LINES_N + 5)
lines.forEach((L, i) => assert.equal(L.line, i))
assert.equal(lines[ROAD_LINES_N + 1].name, 'The Outer Works')
assert.equal(lines[lines.length - 1].zones[0], 'throne')
const zone = (id: string) => featuresOf(fs, 'zone').find((z) => z.id === id)!
for (const L of lines) for (const id of L.zones) assert.ok(zone(id), `line ${L.line} objective ${id}`)
for (const L of lines.slice(1, ROAD_LINES_N + 1)) assert.equal(L.group, 'road')
// each small base is a line of its own, with a zone, a war band spawn and a garrison post
for (let l = 1; l <= ROAD_LINES_N; l++) {
  assert.ok(featuresOf(fs, 'zone').some((z) => z.line === l), `line ${l} zone`)
  assert.ok(featuresOf(fs, 'spawn').some((s) => s.line === l && s.side === 'band'), `line ${l} band spawn`)
  assert.ok(featuresOf(fs, 'spawn').some((s) => s.line === l && s.side === 'garrison'), `line ${l} garrison post`)
  assert.ok(lines[l].garrison > 0)
}
// the lines run south to north
let lastZ = -Infinity
for (const L of lines) {
  const zs = fs.filter((f) => f.line === L.line && (f.k === 'zone' || (f.k === 'spawn' && f.side === 'band'))).map((f) => (f as { z: number }).z)
  if (!zs.length) continue
  assert.ok(Math.min(...zs) > lastZ, `line ${L.line} lies north of the line before`)
  lastZ = Math.max(...zs)
}
// camp to the keep: about a kilometre
const throne = featuresOf(fs, 'throne')[0]
assert.ok(throne.z - ROAD.camp.z > 900)

// ---- a walker on a 1 m grid over the whole field (4 neighbours, a fighter's radius round every collider) ----
const E = ROAD.fieldLimit
const N = E * 2
const PAD = 0.45
function grid(cs: Circle[]): Uint8Array {
  const g = new Uint8Array(N * N)
  for (const c of cs) {
    const r = c.r + PAD
    for (let i = Math.floor(c.x - r + E); i <= Math.ceil(c.x + r + E); i++) {
      for (let j = Math.floor(c.z - r + E); j <= Math.ceil(c.z + r + E); j++) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue
        if (Math.hypot(i - E + 0.5 - c.x, j - E + 0.5 - c.z) < r) g[j * N + i] = 1
      }
    }
  }
  return g
}
function flood(g: Uint8Array, x: number, z: number): Uint8Array {
  const seen = new Uint8Array(N * N)
  const i0 = Math.floor(x + E)
  const j0 = Math.floor(z + E)
  assert.equal(g[j0 * N + i0], 0, `the start (${x}, ${z}) is free`)
  const q = [j0 * N + i0]
  seen[q[0]] = 1
  while (q.length) {
    const c = q.pop()!
    const i = c % N
    const j = (c - i) / N
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di
      const b = j + dj
      if (a < 0 || b < 0 || a >= N || b >= N) continue
      const k = b * N + a
      if (seen[k] || g[k]) continue
      seen[k] = 1
      q.push(k)
    }
  }
  return seen
}
function reaches(seen: Uint8Array, x: number, z: number, r: number): boolean {
  for (let i = Math.floor(x - r + E); i <= Math.ceil(x + r + E); i++) {
    for (let j = Math.floor(z - r + E); j <= Math.ceil(z + r + E); j++) {
      if (i < 0 || j < 0 || i >= N || j >= N) continue
      if (Math.hypot(i - E + 0.5 - x, j - E + 0.5 - z) <= r && seen[j * N + i]) return true
    }
  }
  return false
}

const camp = featuresOf(fs, 'spawn').find((s) => s.id === 'camp')!
const open = fortressColliders(fs, new Set(['gate', 'inner-gate']))
const walk = flood(grid(open), camp.x, camp.z)
// from the camp up the whole road, into every base and objective, and on to the Hollow Throne
for (const z of featuresOf(fs, 'zone')) assert.ok(reaches(walk, z.x, z.z, z.r), `objective ${z.id} reachable`)
assert.ok(reaches(walk, throne.x, throne.z, throne.r + 2), 'camp to the Throne')
// the valley's walls hold: nothing reached is outside them (past the colliders' reach)
{
  let worst = -Infinity
  for (let j = 0; j < N; j += 2) {
    for (let i = 0; i < N; i += 2) {
      if (!walk[j * N + i]) continue
      const x = i - E + 0.5
      const z = j - E + 0.5
      // the citadel's part is closed by its own walls and cliffs north of the curtain
      if (z > FORT.curtain.z) continue
      worst = Math.max(worst, outsideValley(x, z))
    }
  }
  assert.ok(worst < 1.5, `the valley walls hold (reached ${worst.toFixed(1)} m past their foot)`)
}
// with the curtain's gate and weak sections whole, nothing gets past the curtain wall (valley walls to its cliffs)
{
  const shut = flood(grid(fortressColliders(fs, new Set())), camp.x, camp.z)
  const j0 = Math.ceil(FORT.curtain.z + FORT.curtain.th + E)
  let past = false
  for (let j = j0; j < N && !past; j++) for (let i = 0; i < N; i++) if (shut[j * N + i]) { past = true; break }
  assert.ok(!past, 'the curtain wall is still sealed')
  assert.ok(reaches(shut, zone('vanguard-camp').x, zone('vanguard-camp').z, 4), 'the road itself is open')
}

// gateways and fort gates are clear; the village's are always open
const clear = (cs: Circle[], x: number, z: number, r: number, what: string) => {
  for (const c of cs) assert.ok(Math.hypot(c.x - x, c.z - z) >= c.r + r - 1e-6, `${what} is clear (a collider at ${c.x.toFixed(1)}, ${c.z.toFixed(1)})`)
}
const shutCs = fortressColliders(fs, new Set())
for (const f of featuresOf(fs, 'fort').filter((f) => f.line <= ROAD_LINES_N)) clear(shutCs, f.x, f.z - f.size / 2, f.gateW / 2 - 0.6, `${f.id} gate`)
const village = featuresOf(fs, 'wall').find((w) => w.id === 'village')!
for (const s of village.sections.filter((s) => s.kind === 'opening')) clear(shutCs, (s.ax + s.bx) / 2, (s.az + s.bz) / 2, ROAD.village.gateW / 2 - 0.8, s.id)
// the fences have their gaps on the road
for (const id of ['border-fence', 'vanguard-fence']) {
  const z = id === 'border-fence' ? ROAD.border.z : ROAD.vanguard.z
  const r = id === 'border-fence' ? ROAD.border.yard / 2 : ROAD.vanguard.r
  for (const dz of [-r, r]) clear(shutCs, roadX(z), z + dz, 1.5, `${id} gap at ${dz < 0 ? 'south' : 'north'}`)
}
// the bridge over the ford is clear and the stream crosses the whole valley
const ford = featuresOf(fs, 'stream')[0]
assert.ok(outsideValley(ford.pts[0].x, ford.pts[0].z) > 0 && outsideValley(ford.pts[ford.pts.length - 1].x, ford.pts[ford.pts.length - 1].z) > 0, 'the stream runs wall to wall')
const br = featuresOf(fs, 'bridge').find((b) => b.line === 2)!
assert.ok(Math.abs(br.x - roadX(br.z)) < 1, 'the bridge is on the road')

// the small bases' pieces: inside the valley, off the road, not on each other
const pieces = fs.filter((f) => f.line <= ROAD_LINES_N && ['fort', 'building', 'tower', 'camp'].includes(f.k))
const road = featuresOf(fs, 'road')[0]
const toRoad = (x: number, z: number) => {
  let best = Infinity
  for (let i = 0; i + 1 < road.pts.length; i++) {
    const a = road.pts[i]
    const b = road.pts[i + 1]
    const abx = b.x - a.x
    const abz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz)))
    best = Math.min(best, Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t)))
  }
  return best
}
const name = (f: FortFeature) => ('id' in f ? f.id : f.k)
for (const f of pieces) {
  const fp = footprint(f)!
  assert.ok(outsideValley(fp.x, fp.z) < -fp.r - 8, `${name(f)} well inside the valley`)
  // forts and the camp sit astride the road (it runs through their gates); buildings and towers keep off it
  if (f.k === 'building' || f.k === 'tower') assert.ok(toRoad(fp.x, fp.z) > road.w / 2 + Math.min(fp.r, 4), `${name(f)} off the road`)
}
for (let i = 0; i < pieces.length; i++) {
  for (let j = i + 1; j < pieces.length; j++) {
    const a = footprint(pieces[i])!
    const b = footprint(pieces[j])!
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r + 0.5, `${name(pieces[i])} and ${name(pieces[j])} overlap`)
  }
}
// the hill forts stand on their hills' flat tops
for (const h of featuresOf(fs, 'hill')) {
  const f = featuresOf(fs, 'fort').find((q) => q.id === h.id)!
  assert.ok(Math.hypot(f.x - h.x, f.z - h.z) + (f.size / 2) * Math.SQRT2 < h.r * 0.45 + 2, `${h.id} fort on its hill top`)
}

// ---- the map and its ground ----
assert.equal(mapProblem(HOLLOW_CITADEL), null)
useMap(HOLLOW_CITADEL.id)
// the valley's walls rise ~ROAD.wall.h outside, the floor stays low inside
const floor = heightAt(roadX(-500), -500)
assert.ok(Math.abs(floor) < 4, `the valley floor is low (${floor.toFixed(1)})`)
const wallTop = heightAt(valleyRow(-500).x1 + ROAD.wall.edge + 20, -500)
assert.ok(wallTop > floor + ROAD.wall.h * 0.7, `the valley wall stands (${wallTop.toFixed(1)})`)
// the hills raise their forts; the ford's stream is cut in, the bridge is not
for (const h of featuresOf(fs, 'hill')) assert.ok(heightAt(h.x, h.z) > heightAt(h.x, h.z - h.r - 6) + h.h * 0.7, `${h.id} is a hill`)
const sxm = roadX(ROAD.ford.streamZ) + 40
assert.ok(heightAt(sxm, ROAD.ford.streamZ) < heightAt(sxm, ROAD.ford.streamZ - 15) - ROAD.ford.depth, 'the stream is cut in')
// the bridge carries the road over on its humped deck (Tim, 13 Dec: walked on, not through): the planks' height
// is the ground's, rising from flush at each end to rise + hump in the middle, and only on the bridge
const deck = br.deck!
const bank = heightAt(br.x, br.z - br.len / 2 - 2)
assert.ok(deck && deck.rise > 0.2 && deck.hump > 0.2, 'the ford bridge has a deck')
assert.ok(Math.abs(heightAt(br.x, br.z) - bank - (deck.rise + deck.hump)) < 0.25, `the deck's top in the middle (${(heightAt(br.x, br.z) - bank).toFixed(2)} over the bank)`)
assert.ok(Math.abs(heightAt(br.x, br.z - br.len / 2 + 0.05) - heightAt(br.x, br.z - br.len / 2 - 0.3)) < 0.12, 'flush with the bank at its end')
for (let z = br.z - br.len / 2 - 1; z < br.z + br.len / 2 + 1; z += 0.5) {
  const step = Math.abs(heightAt(br.x, z + 0.5) - heightAt(br.x, z))
  assert.ok(step < 0.2, `no step on the deck at z ${z.toFixed(1)}`)
}
assert.ok(heightAt(br.x + br.w / 2 + 2, br.z) < heightAt(br.x, br.z) - 0.6, 'the stream beside it is lower than the deck')
assert.equal(deckLift({ x: 0, z: 0, hx: 4, hz: 8, rise: 0.35, hump: 0.45 }, 5, 0), 0, 'nothing past its side')
assert.equal(deckLift({ x: 0, z: 0, hx: 4, hz: 8, rise: 0.35, hump: 0.45 }, 0, 9), 0, 'nothing past its end')
// slopes a fighter walks: the road climbs nowhere steeper than 1 in 4
for (let z = ROAD.camp.z; z < -170; z += 4) {
  const a = heightAt(roadX(z), z)
  const b = heightAt(roadX(z + 4), z + 4)
  if (Math.abs(z - ROAD.ford.streamZ) < 12) continue
  assert.ok(Math.abs(b - a) / 4 < 0.25, `the road at z ${z} is walkable`)
}
useMap('bastions')

console.log('outposts tests passed')
