import assert from 'node:assert/strict'
import { DIRT, ELEMENT_WEAR, REAL_SETS, detailAt, dirtAt, texturePlan, triWeights, variantAt } from './real-plan.ts'

// tier rule: Low colour only at 256, Medium colour + normal at 512, High all three at 1024
assert.deepEqual(texturePlan('cliff_side', 'low'), { col: './textures/real/cliff_side/cliff_side_col_256.webp' })
assert.deepEqual(texturePlan('cliff_side', 'medium'), {
  col: './textures/real/cliff_side/cliff_side_col_512.webp',
  nor: './textures/real/cliff_side/cliff_side_nor_512.webp',
})
const high = texturePlan('cliff_side', 'high')
assert.equal(high.rough, './textures/real/cliff_side/cliff_side_rough_1024.webp')
assert.equal(Object.keys(high).length, 3)
for (const s of Object.keys(REAL_SETS)) assert.ok(REAL_SETS[s as keyof typeof REAL_SETS].tile > 0)

// dirt: darkest at the foot, clean above the band, never brighter than the surface
assert.equal(dirtAt(0), DIRT.dark)
assert.equal(dirtAt(DIRT.band), 1)
assert.equal(dirtAt(50), 1)
assert.ok(dirtAt(DIRT.band / 2) > DIRT.dark && dirtAt(DIRT.band / 2) < 1)
for (let h = 0; h < 3; h += 0.1) assert.ok(dirtAt(h + 0.1) >= dirtAt(h), 'dirt fades upward')

// detail normal near only
assert.equal(detailAt(5), 1)
assert.equal(detailAt(DIRT.detailTo + 1), 0)

// triplanar weights add to 1 and follow the facing
const [a, b, c] = triWeights(0.1, 0.99, 0.1)
assert.ok(Math.abs(a + b + c - 1) < 1e-9)
assert.ok(b > 0.99, 'a floor samples from above')
assert.ok(triWeights(1, 0, 0)[0] === 1, 'a wall facing x samples side-on')

// element marks: no mark for 'none', every element marks a little
assert.equal(ELEMENT_WEAR.none.amount, 0)
for (const k of ['earth', 'fire', 'water', 'air'] as const) assert.ok(ELEMENT_WEAR[k].amount > 0)

// variants: in range, deterministic, spread
const seen = new Set<number>()
for (let i = 0; i < 200; i++) {
  const v = variantAt(i * 3.7, i * 1.3, 4)
  assert.ok(v >= 0 && v < 4)
  assert.equal(v, variantAt(i * 3.7, i * 1.3, 4))
  seen.add(v)
}
assert.equal(seen.size, 4)
console.log('real-plan ok')
