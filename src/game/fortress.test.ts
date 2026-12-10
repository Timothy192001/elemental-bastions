// Tests for fortress.ts (MASTER_PLAN 10.1): the Hollow Citadel's layout.
import assert from 'node:assert/strict'
import { FORT, FORT_LINES, featuresOf, footprint, fortressColliders, fortressFeatures, type Circle, type FortFeature } from './fortress.ts'
import { HOLLOW_CITADEL, MAP_DEFS } from './map-defs.ts'
import { mapProblem } from './maps.ts'

const fs = fortressFeatures({ seed: 11 })

// the same seed gives the same fortress; another seed only moves the wobble, never the shape
assert.equal(JSON.stringify(fortressFeatures({ seed: 11 })), JSON.stringify(fs))
const other = fortressFeatures({ seed: 12 })
assert.notEqual(JSON.stringify(other), JSON.stringify(fs))
assert.equal(other.length, fs.length)

// ---- a walker on a 1 m grid (4 neighbours, a fighter's radius round every collider) ----
const E = FORT.edge
const N = E * 2
const PAD = 0.45
function grid(cs: Circle[]): Uint8Array {
  const g = new Uint8Array(N * N)
  for (const c of cs) {
    const r = c.r + PAD
    for (let i = Math.floor(c.x - r + E); i <= Math.ceil(c.x + r + E); i++) {
      for (let j = Math.floor(c.z - r + E); j <= Math.ceil(c.z + r + E); j++) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue
        const x = i - E + 0.5
        const z = j - E + 0.5
        if (Math.hypot(x - c.x, z - c.z) < r) g[j * N + i] = 1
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
/** Is any cell within r of (x, z) reached? */
function reaches(seen: Uint8Array, x: number, z: number, r: number): boolean {
  for (let i = Math.floor(x - r + E); i <= Math.ceil(x + r + E); i++) {
    for (let j = Math.floor(z - r + E); j <= Math.ceil(z + r + E); j++) {
      if (i < 0 || j < 0 || i >= N || j >= N) continue
      if (Math.hypot(i - E + 0.5 - x, j - E + 0.5 - z) <= r && seen[j * N + i]) return true
    }
  }
  return false
}
/** Is any cell north of z reached? */
function north(seen: Uint8Array, z: number): boolean {
  const j0 = Math.max(0, Math.ceil(z + E))
  for (let j = j0; j < N; j++) for (let i = 0; i < N; i++) if (seen[j * N + i]) return true
  return false
}

/** Is any cell inside the inner wall's U reached? */
function inWard(seen: Uint8Array): boolean {
  const I = FORT.inner
  for (let j = Math.ceil(I.z + I.th + E); j < N; j++) for (let i = Math.ceil(-I.x + I.th + E); i < Math.floor(I.x - I.th + E); i++) if (seen[j * N + i]) return true
  return false
}

const camp = featuresOf(fs, 'spawn').find((s) => s.id === 'camp')!
const throne = featuresOf(fs, 'throne')[0]
const zone = (id: string) => featuresOf(fs, 'zone').find((z) => z.id === id)!
const run = (open: string[], extra: Circle[] = []) => flood(grid([...fortressColliders(fs, new Set(open)), ...extra]), camp.x, camp.z)

// with both gates broken, the walker gets from the camp to the Hollow Throne, and into every objective
const allOpen = run(['gate', 'inner-gate'])
assert.ok(reaches(allOpen, throne.x, throne.z, throne.r + 2), 'camp to the Throne through the gates')
for (const z of featuresOf(fs, 'zone')) assert.ok(reaches(allOpen, z.x, z.z, z.r), `objective ${z.id} reachable`)
// the valley's cliffs close the bailey's sides: nobody gets round behind the inner ward
{
  const cx = FORT.curtain.half + FORT.cliff.inset + 3
  let past = false
  for (let j = Math.ceil(FORT.curtain.z + 4 + E); j < N && !past; j++) {
    for (let i = 0; i < N; i++) if (allOpen[j * N + i] && Math.abs(i - E + 0.5) > cx) { past = true; break }
  }
  assert.ok(!past, 'the cliffs seal the bailey sides')
}

// both walls are sealed while their gates stand: nothing past the curtain wall
const shut = run([])
assert.ok(!north(shut, FORT.curtain.z + FORT.curtain.th), 'the curtain wall is sealed (cliffs to the field edge)')
assert.ok(reaches(shut, zone('redoubt').x, zone('redoubt').z, 4), 'the outer lines are open to walk through')

// a breach in a weak section gets you into the bailey, but the inner wall still holds
const breach = run(['weak-west'])
assert.ok(reaches(breach, -80, 60, 4), 'through the west breach into the bailey')
assert.ok(!reaches(breach, throne.x, throne.z, throne.r + 2), 'the inner wall holds')
assert.ok(!inWard(breach), 'nothing inside the inner wall')
assert.ok(reaches(run(['weak-east', 'inner-gate']), throne.x, throne.z, throne.r + 2), 'east breach and the inner gate')

// the palisade: block its crossings and nobody gets past it…
const crossings1 = featuresOf(fs, 'crossing').filter((c) => c.line === 1)
const plugs: Circle[] = crossings1.map((c) => ({ x: c.x, z: c.z, r: c.w / 2 + 2 }))
const blocked = run(['gate', 'inner-gate'], plugs)
const palZ = FORT.outer.z + FORT.outer.palisade.off
assert.ok(!north(blocked, palZ + 2), 'the palisade spans the valley: only its crossings get through')
// …until Fire burns a run of it open
const pals = featuresOf(fs, 'palisade')
assert.equal(pals.length, crossings1.length + 1)
assert.ok(north(run(['palisade-1'], plugs), palZ + 2), 'a burnt palisade run is a way through')

// nothing blocks a crossing, a fort gate, the redoubt gate or an open gate
const cs = fortressColliders(fs, new Set(['gate', 'inner-gate']))
const clear = (x: number, z: number, r: number, what: string) => {
  for (const c of cs) assert.ok(Math.hypot(c.x - x, c.z - z) >= c.r + r - 1e-6, `${what} is clear (a collider at ${c.x.toFixed(1)}, ${c.z.toFixed(1)})`)
}
for (const c of featuresOf(fs, 'crossing')) clear(c.x, c.z, c.w / 2 - 1, `crossing at x ${c.x}`)
for (const f of featuresOf(fs, 'fort')) clear(f.x, f.z - f.size / 2, f.gateW / 2 - 0.6, `${f.id} gate`)
const rd = featuresOf(fs, 'redoubt')[0]
clear(rd.gate.x, rd.gate.z, rd.gateW / 2 - 0.6, 'redoubt gate')
clear(0, FORT.curtain.z, FORT.curtain.gateW / 2 - 0.6, 'curtain gate')
clear(0, FORT.inner.z, FORT.inner.gateW / 2 - 0.6, 'inner gate')
// the bridge and the ramp road are clear too
const br = featuresOf(fs, 'bridge')[0]
clear(br.x, br.z, br.w / 2 - 0.6, 'drawbridge')
const rock = featuresOf(fs, 'rock')[0]
for (let z = rock.ramp.z0; z <= rock.ramp.z1; z += 2) clear(rock.ramp.x, z, rock.ramp.w / 2 - 1, `ramp road at z ${z}`)

// the big pieces do not overlap each other
const big = fs.filter((f) => ['fort', 'redoubt', 'battery', 'building', 'keep', 'camp'].includes(f.k))
for (let i = 0; i < big.length; i++) {
  for (let j = i + 1; j < big.length; j++) {
    const a = footprint(big[i])!
    const b = footprint(big[j])!
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r + 2, `${describe(big[i])} and ${describe(big[j])} overlap`)
  }
}
function describe(f: FortFeature): string {
  return 'id' in f ? f.id : f.k
}
// …and stay off the trenches, the moat and the walls
const trenchZ = [FORT.outer.z, FORT.redoubt.trench.z]
for (const f of big) {
  const fp = footprint(f)!
  for (const z of trenchZ) assert.ok(Math.abs(fp.z - z) > fp.r * 0.5 + 6, `${describe(f)} clear of the trench at z ${z}`)
  assert.ok(Math.abs(fp.z - FORT.curtain.z) > fp.r * 0.6 + 8, `${describe(f)} clear of the curtain wall`)
}

// the lines run south to north: every line's objectives and spawns lie north of the line before
let lastZ = -Infinity
for (const L of FORT_LINES) {
  const zs = fs.filter((f) => f.line === L.line && (f.k === 'zone' || f.k === 'spawn') && (f.k !== 'spawn' || f.side === 'band')).map((f) => (f as { z: number }).z)
  if (!zs.length) continue
  const lo = Math.min(...zs)
  assert.ok(lo > lastZ, `line ${L.line} lies north of the line before`)
  lastZ = Math.max(...zs)
  for (const id of L.zones) assert.ok(zone(id), `line ${L.line} objective ${id} exists`)
}
assert.equal(FORT_LINES.length, 6)

// walks stand up high, inside the field
for (const w of featuresOf(fs, 'walk')) {
  assert.ok(w.y >= 3, `${w.id} is raised`)
  for (const p of w.pts) assert.ok(Math.abs(p.x) <= E && Math.abs(p.z) <= E, `${w.id} on the field`)
}
// two weak sections, one gate in each wall, cliffs at both ends of the curtain
const curtain = featuresOf(fs, 'wall').find((w) => w.id === 'curtain')!
assert.equal(curtain.sections.filter((s) => s.kind === 'weak').length, 2)
assert.equal(curtain.sections.filter((s) => s.kind === 'gate').length, 1)
assert.equal(curtain.sections.filter((s) => s.kind === 'cliff').length, 2)
// the sections run on from each other with no gap
for (let i = 1; i < curtain.sections.length; i++) assert.ok(Math.abs(curtain.sections[i].ax - curtain.sections[i - 1].bx) < 1e-6)

// the map passes the map checks, and is held back from the setup until its mode exists (10.6)
assert.equal(mapProblem(HOLLOW_CITADEL), null)
assert.ok(MAP_DEFS.includes(HOLLOW_CITADEL), 'the Hollow Citadel is on the Map row (10.6)')
// the map plays the citadel at the end of the Long Road (10.16; tested in outposts.test.ts); the citadel alone above
assert.ok(HOLLOW_CITADEL.fortress?.road)

console.log('fortress tests passed')
