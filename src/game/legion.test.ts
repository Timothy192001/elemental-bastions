// Tests for legion.ts (MASTER_PLAN 9.4, the Hollow Legion).
import assert from 'node:assert/strict'
import { LEGION, LEGION_KINDS, bruteIgnores, hasWarlord, legionStats, pickLegion, slingSpot, warlordDue, WARLORD, warlordSlams, warlordSlamWait } from './legion.ts'
import { ART_FX } from './art-fx.ts'

// the mix: about 20% slingers, 15% brutes, the rest raiders
{
  const n = 10000
  const count: Record<string, number> = { raider: 0, slinger: 0, brute: 0 }
  for (let i = 0; i < n; i++) count[pickLegion((i + 0.5) / n)]++
  assert.ok(Math.abs(count.slinger / n - 0.2) < 0.005)
  assert.ok(Math.abs(count.brute / n - 0.15) < 0.005)
  assert.ok(Math.abs(count.raider / n - 0.65) < 0.005)
  assert.equal(pickLegion(NaN), 'slinger', 'a bad roll still gives a kind')
}

// stats: brutes big, slow and heavy; slingers soft; warlords 8x health
assert.equal(legionStats('brute').size, 1.4)
assert.ok(legionStats('brute').speed < 1 && legionStats('brute').hp > 2 && legionStats('brute').knockTaken < 0.5)
assert.ok(legionStats('slinger').hp < 1 && legionStats('slinger').damage < 1)
assert.equal(legionStats('warlord').hp, 8)
for (const k of LEGION_KINDS) {
  const s = legionStats(k)
  for (const v of Object.values(s)) assert.ok(v > 0)
  assert.ok(LEGION.tint[k] > 0 && LEGION.tint[k] <= 1)
}

// warlords: from wave 5, once a wave, after 40% of the wave is out
assert.equal(hasWarlord(4), false)
assert.equal(hasWarlord(5), true)
assert.equal(warlordDue(4, 30, 32, false), false)
assert.equal(warlordDue(5, 10, 40, false), false)
assert.equal(warlordDue(5, 16, 40, false), true)
assert.equal(warlordDue(5, 40, 40, true), false, 'only one a wave')

// slingers keep 15-25 m away on the line to the target
assert.equal(slingSpot(20, 0, 0, 0), null)
assert.deepEqual(slingSpot(5, 0, 0, 0), { x: 16, z: 0 }, 'too close: back off')
assert.deepEqual(slingSpot(0, 60, 0, 0), { x: 0, z: 24 }, 'too far: come in')
assert.ok(slingSpot(0, 0, 0, 0))

// brutes walk past heroes unless one blocks the way
assert.equal(bruteIgnores(10), true)
assert.equal(bruteIgnores(2), false)

// the War Slam: only close, only when ready, a wait inside the band, a wind-up slower than any hero's Art
assert.equal(warlordSlams(true, 3), true)
assert.equal(warlordSlams(false, 3), false)
assert.equal(warlordSlams(true, WARLORD.slam.near + 0.1), false)
assert.equal(warlordSlams(true, NaN), false)
assert.equal(warlordSlamWait(0), WARLORD.slam.every[0])
assert.equal(warlordSlamWait(1), WARLORD.slam.every[1])
assert.equal(warlordSlamWait(NaN), (WARLORD.slam.every[0] + WARLORD.slam.every[1]) / 2)
for (const s of Object.values(ART_FX)) assert.ok(WARLORD.slam.windup > s.windup * 2)
assert.ok(WARLORD.slam.reach > WARLORD.slam.near)

console.log('legion tests passed')
