// Tests for forest-plan.ts: the Long Road's corridor and bases stay clear, the wood is thick at both sides.
import assert from 'node:assert/strict'
import { FOREST, forestColliders, forestTrees } from './forest-plan.ts'
import { fortressFeatures, type FortFeature } from './fortress.ts'
import { outsideValley, roadX } from './outposts.ts'

const fs = fortressFeatures({ seed: 11, road: true })
const zones = fs.filter((f) => f.k === 'zone') as Extract<FortFeature, { k: 'zone' }>[]
const blocked = (x: number, z: number, pad: number) => zones.some((zn) => Math.hypot(x - zn.x, z - zn.z) < zn.r + pad)
const trees = forestTrees(800, blocked)
assert.ok(trees.length > 8000, `a forest, not a few trees (${trees.length})`)
for (const t of trees) {
  if (outsideValley(t.x, t.z) < 0) {
    assert.ok(Math.abs(t.x - roadX(t.z)) >= FOREST.corridor, 'the road corridor is open')
    assert.ok(t.z <= FOREST.citadelZ, "nothing grows in the citadel's field")
    assert.ok(!blocked(t.x, t.z, FOREST.keepOff), 'no tree on a base')
  }
}
// both sides of the road, all the way along
for (let z = -760; z < -260; z += 60) {
  const row = trees.filter((t) => Math.abs(t.z - z) < 30 && outsideValley(t.x, t.z) < 0)
  assert.ok(row.some((t) => t.x < roadX(z)) && row.some((t) => t.x > roadX(z)), `trees both sides at z ${z}`)
}
assert.equal(forestColliders(trees).length, trees.filter((t) => t.inValley).length)
const fewer = forestTrees(800, blocked, 0.6)
assert.ok(fewer.length < trees.length * 0.7, 'a phone gets fewer')
console.log(`forest-plan tests passed (${trees.length} trees)`)
