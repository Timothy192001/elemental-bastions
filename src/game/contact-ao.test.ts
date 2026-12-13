import assert from 'node:assert/strict'
import { CONTACT_AO, aoAt, aoSize, contactMap } from './contact-ao.ts'

// the falloff: darkest at the foot, gone past the band, never rising with distance
assert.equal(aoAt(0.5, 1), CONTACT_AO.edge)
assert.equal(aoAt(1, 1), CONTACT_AO.edge)
assert.equal(aoAt(1 + CONTACT_AO.band + CONTACT_AO.grow + 0.01, 1), 0)
let last = 1
for (let d = 1; d < 3; d += 0.05) {
  const v = aoAt(d, 1)
  assert.ok(v <= last + 1e-9, 'never darker further out')
  last = v
}
// field edges and cliffs make none; posts a lighter ring
assert.equal(aoAt(0, CONTACT_AO.maxR + 1), 0)
assert.ok(aoAt(0.3, 0.3) < aoAt(1, 1))

// sizes: 0.5 m a texel, a power of two, capped per device
assert.equal(aoSize(100, false), 512)
assert.equal(aoSize(800, false), 2048)
assert.equal(aoSize(800, true), 1024)

// the map: dark at a trunk's foot, open ground away from it, overlapping circles do not add up
{
  const half = 32
  const size = aoSize(half, false)
  const at = (m: Uint8Array, x: number, z: number) => m[Math.floor(((z + half) / (half * 2)) * size) * size + Math.floor(((x + half) / (half * 2)) * size)]
  const one = contactMap([{ x: 0, z: 0, r: 1 }], half, size)
  assert.ok(at(one, 1.1, 0) > 100, `dark at the foot (${at(one, 1.1, 0)})`)
  assert.equal(at(one, 5, 5), 0)
  const wall = contactMap([{ x: 0, z: 0, r: 1 }, { x: 0.5, z: 0, r: 1 }, { x: 1, z: 0, r: 1 }], half, size)
  assert.ok(at(wall, 0.5, 1.1) <= Math.round(CONTACT_AO.edge * 255), 'a wall of circles stays even, never darker than one foot')
  // circles off the edge of the field are clipped, not wrapped
  const edge = contactMap([{ x: half - 0.2, z: 0, r: 1 }], half, size)
  assert.equal(at(edge, -half + 0.1, 0), 0)
}
console.log('contact-ao tests passed')
