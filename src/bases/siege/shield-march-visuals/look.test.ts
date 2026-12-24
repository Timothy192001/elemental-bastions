// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning <this file>
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { MARCH, SHIELD_TIERS, beginTrack, blowGlow, farFade, isDown, makeTrack, mostSlabs, shieldArc, shieldHeight, shieldReach, slabAt, slabCount, stepTrack, strike } from './look.ts'
import type { ShieldTier, ShieldView, Slab, Track } from './look.ts'

const DT = 1 / 60
const view = (p: Partial<ShieldView> = {}): ShieldView => ({ id: 3, faction: 'stone', x: 0, y: 0, z: 0, yaw: 0, troops: 20, strength: 1, up: true, ...p })
const run = (t: Track, v: ShieldView | null, seconds: number): void => {
  for (let s = 0; s < seconds; s += DT) stepTrack(t, v, DT)
}
const raised = (p: Partial<ShieldView> = {}): Track => {
  const t = makeTrack()
  beginTrack(t, view(p))
  run(t, view(p), 1)
  return t
}

// Bigger squad, bigger shield, up to a limit; never lower than a soldier; Gale goes all the way round.
for (const f of FACTION_IDS) {
  for (let n = 1; n < MARCH.mostTroops; n++) {
    assert.ok(shieldReach(n + 1) > shieldReach(n) && shieldHeight(f, n + 1) > shieldHeight(f, n), `${f} grows at ${n}`)
    assert.ok(shieldHeight(f, n) > 2.2, `${f} covers a soldier at ${n}`)
  }
  assert.equal(shieldReach(500), shieldReach(MARCH.mostTroops))
}
// room behind it for everyone: 0.9 m2 a soldier at least
for (const n of [6, 20, 40, 80]) assert.ok((Math.PI * (shieldReach(n) - 1) ** 2) / n > 0.9, `room for ${n}`)
assert.equal(shieldArc('gale'), Math.PI * 2)
assert.equal(shieldArc('flame'), MARCH.arc)

// Tiers: a phone draws less of everything, and nothing at all needs more than High does.
const tiers: ShieldTier[] = ['low', 'medium', 'high']
for (let i = 1; i < 3; i++) {
  const a = SHIELD_TIERS[tiers[i - 1]], b = SHIELD_TIERS[tiers[i]]
  assert.ok(a.most <= b.most && a.layers <= b.layers && a.shards <= b.shards && a.motes <= b.motes && a.slab >= b.slab)
  assert.ok(mostSlabs(tiers[i - 1]) <= mostSlabs(tiers[i]))
}
assert.equal(SHIELD_TIERS.low.glow, false)

// It rises, holds, and is lowered (also when the squad is no longer reported).
{
  const t = raised()
  assert.equal(t.level, 1)
  run(t, view({ up: false }), MARCH.lower + 0.05)
  assert.ok(isDown(t))
  const gone = raised()
  run(gone, null, MARCH.lower + 0.05)
  assert.ok(isDown(gone))
}
// Troops falling shrink it smoothly.
{
  const t = raised()
  stepTrack(t, view({ troops: 5 }), DT)
  assert.ok(t.troops > 17 && t.troops < 20, `eased ${t.troops}`)
  run(t, view({ troops: 5 }), 2)
  assert.ok(Math.abs(t.troops - 5) < 0.01)
}
// Strength at 0 breaks it: once, over `breaking` seconds, then it is gone.
{
  const t = raised()
  stepTrack(t, view({ strength: 0 }), DT)
  assert.ok(t.broken && !isDown(t))
  run(t, view({ strength: 0 }), MARCH.breaking / 2)
  assert.ok(t.breakT > 0.4 && t.breakT < 0.7 && !isDown(t))
  run(t, view({ strength: 0 }), MARCH.breaking)
  assert.ok(isDown(t))
  // a reused track starts clean
  beginTrack(t, view({ id: 9 }))
  assert.ok(!t.broken && t.breakT === 0 && t.hits[0].age === 9)
}
// The player's march: metres walked, but not a teleport.
{
  const t = raised()
  stepTrack(t, view({ z: 0.1 }), DT)
  stepTrack(t, view({ z: 60 }), DT)
  assert.ok(Math.abs(t.walked - 0.1) < 1e-9)
}

// Blows land where they came from, whichever way the squad faces, and the two newest are kept.
{
  const t = raised({ yaw: Math.PI / 2 })
  strike(t, 10, 1.5, 0, 0.8)
  assert.ok(Math.abs(t.hits[0].a) < 1e-9, 'straight ahead')
  strike(t, 0, 99, -10, 2)
  assert.equal(t.hits[1].a, MARCH.arc / 2, 'from the side: the wall\'s end')
  assert.equal(t.hits[1].v, 0.92)
  assert.equal(t.hits[1].power, 1)
  assert.equal(blowGlow(t.hits[1]), 1)
  stepTrack(t, view({ yaw: Math.PI / 2 }), 0.1)
  strike(t, 10, 1.5, 0, 0.5)
  assert.ok(t.hits.some((h) => h.age === 0) && t.hits.some((h) => h.age > 0), 'one old, one new')
  run(t, view({ yaw: Math.PI / 2 }), MARCH.hit)
  assert.ok(t.hits.every((h) => blowGlow(h) === 0))
  const back = raised({ faction: 'gale' })
  strike(back, 0, 1, -10, 1)
  assert.ok(Math.abs(Math.abs(back.hits[0].a) - Math.PI) < 1e-9, 'the dome can be hit from behind')
}

// Stone's slabs: no gap in a whole wall; they crack with damage, the ends snap first, and all sink when it breaks.
{
  const s: Slab = { a: 0, h: 0, w: 1, lean: 0, crack: 0 }
  const all = (t: Track, n: number): Slab[] => Array.from({ length: n }, (_, i) => ({ ...slabAt(s, t, i, n) }))
  for (const tier of tiers) {
    for (const troops of [4, 20, 80]) {
      const n = slabCount(troops, SHIELD_TIERS[tier].slab)
      assert.ok(n <= mostSlabs(tier))
      const wall = all(raised({ troops }), n)
      for (const b of wall) assert.ok(b.h > 0.68 && b.h < 1.12 && b.crack === 0 && b.w >= 0.92, `${tier} ${troops} ${b.h}`)
    }
  }
  const weak = all(raised({ strength: 0.3 }), 9), whole = all(raised(), 9)
  assert.ok(weak.every((b) => b.crack > 0.4))
  assert.ok(weak[0].h < whole[0].h * 0.6 && weak[8].h < whole[8].h * 0.6, 'ends snapped')
  assert.ok(weak[4].h > whole[4].h * 0.95, 'middle stands')
  const t = raised()
  stepTrack(t, view({ strength: 0 }), DT)
  run(t, view({ strength: 0 }), MARCH.breaking)
  assert.ok(all(t, 9).every((b) => b.h < 0.01))
}

assert.equal(farFade(20), 1)
assert.equal(farFade(MARCH.far + 1), 0)

console.log('shield march look: ok')
