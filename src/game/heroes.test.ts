// Tests for heroes.ts (MASTER_PLAN 9.3, the five heroes of Last Stand).
import assert from 'node:assert/strict'
import { HERO, HEROES, HERO_ORDER, allyHeroes, busiestGate, cardLine, downedPulse, fallBack, heroCall, heroHomes, heroPost, playerHero, reviveRate, ringHeal, stepRing, type GateView, type MateView, type PostWorld } from './heroes.ts'

// the roster: five heroes, one per element plus the Harmonist, each with a distinct name and role
assert.equal(HERO_ORDER.length, 5)
assert.equal(new Set(HERO_ORDER.map((h) => HEROES[h].name)).size, 5)
assert.equal(new Set(HERO_ORDER.map((h) => HEROES[h].role)).size, 5)
for (const h of ['fire', 'water', 'earth', 'air'] as const) assert.equal(HEROES[h].el, h)

// the player is one hero; the game plays the other four
assert.equal(playerHero('earth', false), 'earth')
assert.equal(playerHero('earth', true), 'harmonist')
for (const p of HERO_ORDER) {
  const a = allyHeroes(p)
  assert.equal(a.length, 4)
  assert.ok(!a.includes(p))
}

// homes: heroes of a city on the side go home; the rest even out to two a city, the player counted
{
  const allies = allyHeroes('earth') // fire water air harmonist
  const homes = heroHomes('earth', 'fire', allies)
  assert.equal(homes[allies.indexOf('fire')], 'fire')
  const n = (c: string) => homes.filter((h) => h === c).length + (c === 'earth' ? 1 : 0)
  assert.equal(n('earth') + n('fire'), 5)
  assert.ok(Math.abs(n('earth') - n('fire')) <= 1)
}
{
  const allies = allyHeroes('harmonist')
  const homes = heroHomes('water', 'air', allies)
  assert.equal(homes[allies.indexOf('water')], 'water')
  assert.equal(homes[allies.indexOf('air')], 'air')
  assert.ok(homes.every((h) => h === 'water' || h === 'air'))
}

// the world for posts: a Heartstone at the origin, two gates (north and east)
const gates: GateView[] = [
  { x: 0, z: 40, ox: 0, oz: 1, alive: true },
  { x: 40, z: 0, ox: 1, oz: 0, alive: true },
]
const mate = (x: number, z: number, o: Partial<MateView> = {}): MateView => ({ x, z, alive: true, hp: 100, maxHp: 100, player: false, saveable: false, ...o })
const world = (o: Partial<PostWorld> = {}): PostWorld => ({ heartstone: { x: 0, z: 0 }, gates, foes: [], mates: [mate(5, 5, { player: true })], ...o })

// busiest gate: most foes near it; the first one when quiet
assert.equal(busiestGate(gates, []), 0)
assert.equal(busiestGate(gates, [{ x: 60, z: 0 }, { x: 55, z: 5 }, { x: 0, z: 60 }]), 1)
assert.equal(busiestGate([], []), -1)

// earth holds in front of the busiest gate, fire just behind it
{
  const w = world({ foes: [{ x: 60, z: 0 }] })
  assert.deepEqual(heroPost('earth', { x: 0, z: 0 }, w), { x: 40 + HERO.gateOut, z: 0 })
  assert.deepEqual(heroPost('fire', { x: 0, z: 0 }, w), { x: 40 - HERO.gateIn, z: 0 })
}
// water: the most hurt teammate, otherwise the player
{
  const w = world({ mates: [mate(5, 5, { player: true, hp: 90 }), mate(20, 0, { hp: 30 }), mate(-20, 0, { hp: 60 })] })
  assert.deepEqual(heroPost('water', { x: 0, z: 0 }, w), { x: 20, z: 0 })
  assert.deepEqual(heroPost('water', { x: 0, z: 0 }, world()), { x: 5, z: 5 })
  // not herself, even if she is the most hurt
  const w2 = world({ mates: [mate(5, 5, { player: true }), mate(1, 1, { hp: 10 })] })
  assert.deepEqual(heroPost('water', { x: 1, z: 1 }, w2), { x: 5, z: 5 })
}
// air: whoever is down and can be saved
{
  const w = world({ mates: [mate(5, 5, { player: true }), mate(30, 30, { alive: false, saveable: true }), mate(-3, 0, { alive: false, saveable: false })] })
  assert.deepEqual(heroPost('air', { x: 0, z: 0 }, w), { x: 30, z: 30 })
  const quiet = heroPost('air', { x: 0, z: 0 }, world())
  assert.deepEqual(quiet, { x: 2.5, z: 22.5 }, 'roams between the player and the gate')
}
// harmonist: with the player, or at the Heartstone when the player is down
assert.deepEqual(heroPost('harmonist', { x: 0, z: 0 }, world()), { x: 5, z: 5 })
assert.deepEqual(heroPost('harmonist', { x: 9, z: 9 }, world({ mates: [mate(5, 5, { player: true, alive: false, saveable: true })] })), { x: 0, z: 0 })
// no gates: everyone falls back on the Heartstone
assert.deepEqual(heroPost('earth', { x: 3, z: 3 }, world({ gates: [] })), { x: 0, z: 0 })

// calls: revive first within 25 m unless badly hurt, then the plaza
{
  const down = mate(10, 0, { alive: false, saveable: true })
  const w = world({ mates: [mate(5, 5, { player: true }), down], foes: [{ x: 3, z: 0 }] })
  assert.deepEqual(heroCall({ x: 0, z: 0, hp: 100, maxHp: 100 }, w), { kind: 'revive', at: { x: 10, z: 0 } })
  assert.deepEqual(heroCall({ x: 0, z: 0, hp: 20, maxHp: 100 }, w), { kind: 'fallback', at: { x: 0, z: 0 } }, 'under 30% health: no revive')
  assert.deepEqual(heroCall({ x: 40, z: 0, hp: 100, maxHp: 100 }, world({ mates: [down] })), null, 'too far')
  const bled = mate(10, 0, { alive: false, saveable: false })
  assert.equal(heroCall({ x: 0, z: 0, hp: 100, maxHp: 100 }, world({ mates: [bled] })), null, 'bled out: nothing to do')
}
assert.equal(fallBack({ x: 0, z: 0 }, [{ x: HERO.plaza + 1, z: 0 }]), false)
assert.equal(fallBack({ x: 0, z: 0 }, [{ x: HERO.plaza - 1, z: 0 }]), true)

// revive speed: the Air hero revives in 2 s instead of 3
assert.equal(reviveRate('air', 3), 1.5)
assert.equal(reviveRate('earth', 3), 1)
assert.equal(reviveRate(null, 3), 1)

// the Water hero's ring: once every 20 s, 2 s long
{
  let t = 0
  let starts = 0
  let healingFor = 0
  const dt = 0.05
  for (let i = 0; i < Math.round(60 / dt); i++) {
    const s = stepRing(t, dt)
    t = s.t
    if (s.started) starts++
    if (s.healing) healingFor += dt
  }
  assert.equal(starts, 3)
  assert.ok(Math.abs(healingFor - 3 * HERO.ring.time) < 0.2)
}
assert.equal(ringHeal(100, HERO.ring.radius + 1, 1), 0)
assert.ok(Math.abs(ringHeal(100, 1, 2) - 100 * HERO.ring.heal * 2) < 1e-9)

// the downed pulse and the card line
for (let t = 0; t < 5; t += 0.1) assert.ok(downedPulse(t) >= 0 && downedPulse(t) <= 1)
assert.equal(cardLine(true, 0.734, 0), '73%')
assert.equal(cardLine(false, 0, 11.2), 'Down · 12 s')
assert.equal(cardLine(false, 0, 0), 'Fallen')

console.log('heroes tests passed')
