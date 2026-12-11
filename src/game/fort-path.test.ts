// Tests for fort-path.ts: on the Long Road with every base solid, a bot walking by `next` from the camp reaches
// each zone and the Throne (gates open as on the line it fights for), and a field is quick to build.
import assert from 'node:assert/strict'
import { FortPaths } from './fort-path.ts'
import { fortLines, fortressColliders, fortressFeatures, gatesOpenAt, type FortFeature } from './fortress.ts'

const fs = fortressFeatures({ seed: 11, road: true })
const lines = fortLines({ seed: 11, road: true })
const camp = fs.find((f) => f.k === 'camp') as Extract<FortFeature, { k: 'camp' }>
const zones = fs.filter((f) => f.k === 'zone') as Extract<FortFeature, { k: 'zone' }>[]
const throne = fs.find((f) => f.k === 'throne') as Extract<FortFeature, { k: 'throne' }>

const last = lines.length - 1
const cs = fortressColliders(fs, gatesOpenAt(fs, last))
const paths = new FortPaths(800, cs)
const t0 = performance.now()
paths.field(throne.x, throne.z)
const ms = performance.now() - t0
assert.ok(ms < 400, `a field takes ${ms.toFixed(0)} ms`)

// walk: steps of 1.5 m toward `next` (or straight), pushed out of circles like the game
function walk(gx: number, gz: number, from: { x: number; z: number }): { x: number; z: number; steps: number } {
  let x = from.x
  let z = from.z
  let steps = 0
  for (; steps < 4000; steps++) {
    if (Math.hypot(gx - x, gz - z) < 6) break
    const w = paths.next(x, z, gx, gz) ?? { x: gx, z: gz }
    const d = Math.hypot(w.x - x, w.z - z) || 1
    x += ((w.x - x) / d) * Math.min(1.5, d)
    z += ((w.z - z) / d) * Math.min(1.5, d)
  }
  return { x, z, steps }
}

let at = { x: camp.x, z: camp.z }
for (const zn of [...zones].sort((a, b) => a.line - b.line || a.z - b.z)) {
  if (zn.id === 'armoury') continue
  const r = walk(zn.x, zn.z, at)
  assert.ok(Math.hypot(zn.x - r.x, zn.z - r.z) < 6, `reached ${zn.id} (stopped ${Math.hypot(zn.x - r.x, zn.z - r.z).toFixed(0)} m off)`)
  at = r
}
const r = walk(throne.x, throne.z - throne.r - 3, at)
assert.ok(Math.hypot(throne.x - r.x, throne.z - throne.r - 3 - r.z) < 6, 'reached the Throne')

// shut gates keep the castle closed: the Throne has no way in from the camp
const shut = new FortPaths(800, fortressColliders(fs, new Set()))
const f = shut.field(throne.x, throne.z - throne.r - 3)
const ci = Math.floor((camp.x + 800) / 2) * shut.n + Math.floor((camp.z + 800) / 2)
assert.equal(f[ci], 0xffff, 'no way through shut gates')
console.log(`fort-path tests passed (field ${ms.toFixed(0)} ms, ${cs.length} circles)`)
