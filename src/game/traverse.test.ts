import assert from 'node:assert/strict'
import { VAULT, findVault, vaultHeight, type LowObstacle } from './traverse.ts'

const open = () => false
const wall: LowObstacle = { x: 0, z: 1.2, r: 0.4, h: 0.8 }

// running at a low wall vaults over it and lands clear on the far side
{
  const got = findVault(0, 0, 0, 1, 6, 0.4, [wall], open)
  assert.ok(got, 'vaults a 0.8 m wall')
  const v = got as NonNullable<typeof got>
  assert.ok(v.toZ > wall.z + wall.r + 0.4, 'lands past it')
  assert.equal(v.top, 0.8)
  // the arc clears the top where it crosses the wall
  const cross = (wall.z + wall.r) / v.dist
  assert.ok(vaultHeight(cross, v.top) > v.top, 'clears the top at the far edge')
  assert.ok(vaultHeight(wall.z / v.dist, v.top) > v.top, 'clears the top over the middle')
  assert.equal(vaultHeight(0, 1), 0)
  assert.equal(vaultHeight(1, 1), 0)
}
// not when walking, too far, to one side, too tall, too low, too deep, or with nowhere to land
{
  assert.equal(findVault(0, 0, 0, 1, 2, 0.4, [wall], open), null, 'walking')
  assert.equal(findVault(0, -2, 0, 1, 6, 0.4, [wall], open), null, 'still too far')
  assert.equal(findVault(1.5, 0, 0, 1, 6, 0.4, [wall], open), null, 'off to the side')
  assert.equal(findVault(0, 0, 0, 1, 6, 0.4, [{ ...wall, h: 1.4 }], open), null, 'too tall (a mantle, Step 43)')
  assert.equal(findVault(0, 0, 0, 1, 6, 0.4, [{ ...wall, h: 0.3 }], open), null, 'too low: run over it')
  assert.equal(findVault(0, 0, 0, 1, 6, 0.4, [{ ...wall, r: 0.8 }], open), null, 'too deep')
  assert.equal(findVault(0, 0, 0, 1, 6, 0.4, [wall], () => true), null, 'blocked landing')
  assert.equal(findVault(0, 0, 0, -1, 6, 0.4, [wall], open), null, 'behind you')
  // a second obstacle right where you would land
  assert.equal(findVault(0, 0, 0, 1, 6, 0.4, [wall, { x: 0, z: 2.8, r: 0.4, h: 0.9 }], open), null)
}
// the nearest of two in a row
{
  const v = findVault(0, 0, 0, 1, 6, 0.4, [{ x: 0, z: 6, r: 0.4, h: 0.7 }, wall], open)
  assert.ok(v && v.top === 0.8)
}
assert.ok(VAULT.air.time < VAULT.time && VAULT.air.lift > VAULT.lift, 'Air vaults lighter')
console.log('traverse tests passed')
