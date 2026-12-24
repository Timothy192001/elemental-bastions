// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/cannon-upgrades/cannon-upgrades.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { newWallet, storageCaps } from '../../economy/wallet/index.ts'
import { DECK, cannonShapes } from './cannonGeometry.ts'
import {
  AMMO, AMMO_IDS, BATTERY, CANNON_TIERS, CannonBattery, FACTION_AMMO, TIERS, ammoAt, ammoFor, cannonOffer, feelOf, layOn, loadAmmo, newArsenal,
  normalizeArsenal, recoilAt, upgradeCannon,
  type AmmoId, type Arsenal, type CannonBlow, type CannonEvent, type CannonFoe, type CannonTier,
} from './cannonRules.ts'

const DT = 1 / 60
const WALL = 7
const near = (a: number, b: number, e = 1e-6): boolean => Math.abs(a - b) <= e

/** One cannon on the wall at the middle, looking along +z. */
function field(ammo: AmmoId, tier: CannonTier, foes: CannonFoe[], gate: { x: number; z: number } | null = null) {
  const a: Arsenal = { faction: AMMO[ammo].faction, cannons: [{ id: 'c', tier, ammo }] }
  const blows: CannonBlow[] = []
  const events: CannonEvent[] = []
  const b = new CannonBattery(a, [{ id: 'c', x: 0, y: WALL, z: 0, yaw: 0 }], { foes: () => foes, hit: (h) => blows.push(h), ground: () => 0 }, gate)
  const run = (s: number, dt = DT): void => {
    for (let t = 0; t < s - 1e-9; t += dt) {
      b.step(dt)
      events.push(...b.events)
    }
  }
  /** Fires once, then nobody serves it any more. */
  const once = (s = 5): void => {
    for (let i = 0; i < 600 && !events.some((e) => e.type === 'fired'); i++) run(DT)
    b.cannons[0].crew = null
    run(s)
  }
  return { b, c: b.cannons[0], blows, events, run, once }
}
const from = (blows: CannonBlow[], foe: number, by: CannonBlow['by'] = 'shell'): CannonBlow[] => blows.filter((x) => x.foe === foe && x.by === by)

// ---- tiers and gold ----
{
  for (const f of FACTION_IDS) {
    assert.equal(FACTION_AMMO[f].length, 2)
    for (const id of FACTION_AMMO[f]) assert.equal(AMMO[id].faction, f)
    assert.deepEqual([...ammoFor(f, 1)], [FACTION_AMMO[f][0]])
    assert.deepEqual([...ammoFor(f, 3)], [...FACTION_AMMO[f]])
  }
  for (const t of CANNON_TIERS) assert.ok(TIERS[t].gold <= storageCaps(TIERS[t].cityLevel).gold, 'a city of that level can store the price')

  let a = newArsenal('tide', ['n', 's'])
  let w = newWallet({ gold: 2000, essence: 50, shards: 9 })
  // refused, and nothing changes
  const early = upgradeCannon(a, 'n', w, 1)
  assert.ok(!early.ok && early.refused.reason === 'city-level' && early.arsenal === a && early.wallet === w)
  const poor = newWallet({ gold: 449 })
  const broke = upgradeCannon(a, 'n', poor, 5)
  assert.ok(!broke.ok && broke.refused.reason === 'gold' && broke.refused.missing === 1 && broke.wallet === poor)
  assert.ok(!upgradeCannon(a, 'nowhere', w, 5).ok)
  assert.equal(loadAmmo(a, 'n', 'surge-wave'), a, 'not at tier 1')
  assert.equal(loadAmmo(a, 'n', 'razor-volley'), a, 'not of this faction')

  const offer = cannonOffer(a, 'n', w, 2)!
  assert.equal(offer.gold, 450)
  assert.equal(offer.unlocks, 'surge-wave')
  assert.equal(offer.blocked, null)
  assert.ok(offer.then.damage > offer.now.damage && offer.then.reload < offer.now.reload)

  const two = upgradeCannon(a, 'n', w, 2)
  assert.ok(two.ok)
  a = two.arsenal
  w = two.wallet
  assert.deepEqual([w.gold, w.essence, w.shards], [1550, 50, 9], 'gold only')
  assert.deepEqual(a.cannons.map((c) => c.tier), [2, 1], 'one cannon at a time')
  a = loadAmmo(a, 'n', 'surge-wave')
  assert.equal(a.cannons[0].ammo, 'surge-wave')
  const three = upgradeCannon(a, 'n', w, 4)
  assert.ok(three.ok && three.wallet.gold === 150 && three.arsenal.cannons[0].ammo === 'surge-wave')
  const top = upgradeCannon(three.arsenal, 'n', newWallet({ gold: 9999 }), 5)
  assert.ok(!top.ok && top.refused.reason === 'top-tier')
  assert.equal(cannonOffer(three.arsenal, 'n', w, 5), null)

  // saves
  assert.deepEqual(normalizeArsenal(JSON.parse(JSON.stringify(three.arsenal)), 'tide', ['n', 's']), three.arsenal)
  assert.deepEqual(normalizeArsenal('rubbish', 'tide', ['n']), newArsenal('tide', ['n']))
  const odd = normalizeArsenal({ cannons: [null, { id: 'n', tier: 77, ammo: 'magma-mortar' }, { id: 's', tier: NaN, ammo: 'surge-wave' }, { id: 'gone', tier: 2 }] }, 'tide', ['n', 's'])
  assert.deepEqual(odd.cannons.map((c) => [c.id, c.tier, c.ammo]), [['n', 3, 'frost-lance'], ['s', 1, 'frost-lance']])
}

// ---- better tiers are better, whatever is loaded, and the ammunition is evenly matched ----
{
  const worth: number[] = []
  for (const id of AMMO_IDS) {
    for (const t of [1, 2] as const) {
      const a = ammoAt(id, t), b = ammoAt(id, (t + 1) as CannonTier)
      assert.ok(b.damage > a.damage && b.reload < a.reload && b.speed > a.speed && b.radius > a.radius, id)
    }
    const a = AMMO[id]
    worth.push((a.damage * a.count) / a.reload)
    for (const t of CANNON_TIERS) assert.ok(TIERS[t].settle < ammoAt(id, t).reload, 'forward again before the next shot')
  }
  assert.ok(Math.max(...worth) < 27 && Math.min(...worth) > 4, worth.join(' '))
}

// ---- it hits what it aims at: standing, walking, near and far, every ammunition and tier ----
for (const id of AMMO_IDS)
  for (const tier of CANNON_TIERS)
    for (const [x, z, vx, vz] of [[0, 17, 0, 0], [9, 24, 0, 0], [-6, 34, 0, 0], [8, 30, -1.6, -1.2]]) {
      const foe: CannonFoe = { id: 1, x, z, vx, vz, breacher: true }
      const f = field(id, tier, [foe])
      for (let i = 0; i < 60 * 9 && !f.blows.length; i++) {
        foe.x += vx * DT
        foe.z += vz * DT
        f.run(DT)
      }
      assert.ok(f.blows.length > 0, `${id} ${tier} at ${x} ${z}`)
      // (a scatter hits with some of its coals; everything else squarely)
      if (AMMO[id].count === 1) assert.ok(f.blows[0].damage > f.c.spec.damage * f.c.spec.breacherK * 0.75, `${id} ${tier} ${x} ${z}: ${f.blows[0].damage}`)
    }

// ---- mortars come down from above, and the rest go flat; what is behind the wall is left alone ----
{
  const m = field('quake-mortar', 1, [])
  const f = field('frost-lance', 1, [])
  assert.ok(layOn(m.c, 0, 0, 30)!.pitch > 0.7)
  assert.ok(layOn(m.c, 0, 0, 16)!.pitch < 0.2, 'too near to drop one on: straight at them')
  assert.ok(layOn(f.c, 0, 0, 30)!.pitch < 0.1)
  assert.equal(layOn(f.c, 0, 0, -20), null)
  assert.equal(layOn(f.c, 0, 0, 900), null)
  assert.equal(layOn(f.c, 0, 0, 6), null, 'nor what stands under the wall')
  // the preview is where it lands
  Object.assign(m.c, { crew: 'player', ...layOn(m.c, 4, 0, 28)! })
  const end = m.b.arc(m.c).at(-1)!
  m.b.fire(m.c)
  m.run(6)
  const hit = m.events.find((e) => e.type === 'impact')!
  assert.ok(hit.type === 'impact' && Math.hypot(hit.at.x - end.x, hit.at.z - end.z) < 0.3)
  assert.ok(Math.hypot(end.x - 4, end.z - 28) < 0.2)
}

// ---- each does what it says ----
{
  // magma: a blast, then ground that burns for its time
  let f = field('magma-mortar', 1, [{ id: 1, x: 0, z: 25 }])
  f.once(12)
  assert.equal(from(f.blows, 1).length, 1)
  assert.equal(from(f.blows, 1, 'ground').length, 14, 'seven seconds, twice a second')
  assert.ok(near(from(f.blows, 1, 'ground').reduce((s, b) => s + b.damage, 0), 7 * 14))
  assert.equal(f.b.pools.length, 0)

  // embers: many, in a cone
  f = field('ember-scattershot', 1, [])
  f.c.crew = 'player'
  f.b.fire(f.c)
  assert.equal(f.b.shells.length, 9)
  f.run(4)
  const xs = f.events.flatMap((e) => (e.type === 'impact' ? [e.at.x] : []))
  assert.ok(xs.length === 9 && Math.max(...xs) - Math.min(...xs) > 1.5)

  // frost: the ram freezes, its guard is slowed
  f = field('frost-lance', 1, [{ id: 1, x: 0, z: 25, breacher: true }, { id: 2, x: 1.2, z: 25 }, { id: 3, x: 0, z: 12 }])
  f.once()
  const ram = from(f.blows, 1)[0], guard = from(f.blows, 2)[0]
  assert.ok(ram.freeze! > 2 && ram.slow! > 0, 'and the ram is picked before a nearer soldier')
  assert.ok(guard.freeze === undefined && guard.slow! > 0)

  // surge: the wave runs on from where it lands, and carries away whoever stands in its path, once
  f = field('surge-wave', 2, [{ id: 1, x: 0, z: 20 }, { id: 2, x: 0.5, z: 28 }, { id: 3, x: 8, z: 28 }, { id: 4, x: 0, z: 40 }])
  Object.assign(f.c, { crew: 'player', load: 0, ...layOn(f.c, 0, 0, 20)! })
  f.b.fire(f.c)
  f.run(5)
  assert.equal(from(f.blows, 1).length, 1)
  assert.equal(from(f.blows, 1, 'wave').length, 0, 'not struck twice')
  const carried = from(f.blows, 2, 'wave')
  assert.ok(carried.length === 1 && carried[0].knock! > 5 && carried[0].dirZ > 0.99)
  assert.ok(!f.blows.some((b) => b.foe === 3 || b.foe === 4), 'beside it and beyond it')

  // boulder: made for rams
  // a shell that breaks on a ram's roof still leaves its fire or its wave on the ground there
  for (const id of ['magma-mortar', 'surge-wave'] as const) {
    f = field(id, 2, [{ id: 1, x: 0, z: 25, breacher: true, r: 1.2 }, { id: 2, x: 0, z: id === 'surge-wave' ? 31.5 : 27.4, r: 0.45 }])
    f.once()
    const e = f.events.find((x) => x.type === 'impact')
    assert.ok(e && e.type === 'impact' && !e.wall && e.at.y > 1, `${id} broke on the ram`)
    assert.ok(f.blows.some((x) => x.by === (id === 'surge-wave' ? 'wave' : 'ground')), `${id} goes on from there`)
  }
  f = field('shatter-boulder', 1, [{ id: 1, x: 0, z: 25, breacher: true, r: 1.2 }])
  f.once()
  assert.ok(from(f.blows, 1)[0].damage > 200)
  f = field('shatter-boulder', 1, [{ id: 1, x: 0, z: 25, r: 1.2 }])
  f.once()
  assert.ok(from(f.blows, 1)[0].damage < 90)

  // quake: a wide circle, everybody stunned
  const ringOf: CannonFoe[] = Array.from({ length: 8 }, (_, i) => ({ id: i, x: Math.sin(i) * 5, z: 25 + Math.cos(i) * 5 }))
  f = field('quake-mortar', 1, [...ringOf, { id: 99, x: 0, z: 25 }, { id: 50, x: 14, z: 25 }])
  Object.assign(f.c, { crew: 'player', ...layOn(f.c, 0, 0, 25)! })
  f.b.fire(f.c)
  f.run(6)
  for (let i = 0; i < 8; i++) assert.ok(from(f.blows, i)[0].stagger! >= 2)
  assert.equal(from(f.blows, 50).length, 0)

  // cyclone: away from the gate, whichever side of the burst they stand on
  f = field('cyclone-push', 1, [{ id: 1, x: 0, z: 16 }, { id: 2, x: 0, z: 20 }], { x: 0, z: 2 })
  Object.assign(f.c, { crew: 'player', ...layOn(f.c, 0, 0, 18)! })
  f.b.fire(f.c)
  f.run(3)
  for (const id of [1, 2]) assert.ok(from(f.blows, id)[0].dirZ > 0.99 && from(f.blows, id)[0].knock! > 8)

  // razor: five, one after another, through a whole file
  const file: CannonFoe[] = [0, 1, 2].map((i) => ({ id: i, x: 0, z: 26 + i * 1.6 }))
  f = field('razor-volley', 2, file)
  Object.assign(f.c, { crew: 'player', ...layOn(f.c, 0, 1, 26)! })
  assert.ok(f.b.fire(f.c))
  assert.ok(!f.b.fire(f.c), 'not while it is loading')
  f.run(3)
  const shots = f.events.filter((e) => e.type === 'fired')
  assert.equal(shots.length, 5)
  assert.ok(from(f.blows, 0).length >= 1 && from(f.blows, 1).length >= 1, 'more than the first of them')
}

// ---- the same siege at any frame rate, and the same twice ----
{
  const go = (dt: number): CannonBlow[] => {
    const f = field('magma-mortar', 2, [{ id: 1, x: 3, z: 26 }, { id: 2, x: 4, z: 27 }])
    f.run(20, dt)
    return f.blows
  }
  assert.deepEqual(go(DT), go(DT))
  const a = go(1 / 30).reduce((s, b) => s + b.damage, 0), b = go(1 / 120).reduce((s, x) => s + x.damage, 0)
  assert.ok(Math.abs(a - b) / b < 0.08, `${a} ${b}`)
}

// ---- masonry, refits, an empty cannon ----
{
  const blows: CannonBlow[] = []
  const a = newArsenal('stone', ['c'])
  const b = new CannonBattery(a, [{ id: 'c', x: 0, y: WALL, z: 0, yaw: 0 }, { id: 'not-bought', x: 9, y: WALL, z: 0, yaw: 0 }],
    { foes: () => [{ id: 1, x: 0, z: 30 }], hit: (h) => blows.push(h), ground: () => 0, solidAt: (_x, y, z) => z > 14 && z < 15 && y < 20 })
  assert.equal(b.cannons.length, 1)
  let wall = false
  for (let i = 0; i < 300; i++) {
    b.step(DT)
    wall ||= b.events.some((e) => e.type === 'impact' && e.wall)
  }
  assert.ok(wall && !blows.length, 'a wall stops it')
  const up = upgradeCannon(a, 'c', newWallet({ gold: 1000 }), 3)
  assert.ok(up.ok)
  b.refit(up.arsenal)
  assert.ok(b.cannons[0].tier === 2 && b.cannons[0].load > 0 && b.cannons[0].y === WALL + BATTERY.hinge[2])
  b.cannons[0].crew = null
  const load = b.cannons[0].load
  for (let i = 0; i < 60; i++) b.step(DT)
  assert.equal(b.cannons[0].load, load, 'nobody there: nobody loads')
  b.clear()
  assert.equal(b.shells.length + b.pools.length + b.waves.length, 0)
}

// ---- the kick: quick back, slow out, smooth, and pressed down rather than back when it shoots steeply ----
for (const t of CANNON_TIERS) {
  let last = 0, top = 0, at = 0
  for (let s = 0; s < 2; s += 0.002) {
    const k = recoilAt(s, t, 1, 0).slide
    assert.ok(Math.abs(k - last) < 0.03, 'it never jumps')
    if (k > top) { top = k; at = s }
    last = k
  }
  assert.ok(near(top, TIERS[t].kick, 1e-3) && at < 0.1 && last === 0)
  const steep = recoilAt(0.08, t, 1, 1.1), flat = recoilAt(0.08, t, 1, 0)
  assert.ok(steep.slide < flat.slide * 0.5 && steep.squat > flat.squat)
}

// ---- felt less the farther off, and never more than whole ----
{
  const f = field('quake-mortar', 3, [{ id: 1, x: 0, z: 25 }])
  f.once()
  const hit = f.events.find((e) => e.type === 'impact')!
  const [a, b, c] = [5, 30, 80].map((d) => feelOf(hit, d))
  assert.ok(a.trauma > b.trauma && b.trauma > 0 && c.trauma === 0 && a.trauma <= 1)
  assert.ok(a.stop > 0 && c.stop === 0 && a.cues.length > 1)
}

// ---- the shapes: whole, within budget, each tier its own, and the breech never strikes the deck or the carriage ----
{
  const size = new Map<string, number[]>()
  for (const f of FACTION_IDS as readonly FactionId[])
    for (const t of CANNON_TIERS) {
      const g = cannonShapes(f, t)
      const tris: number[] = []
      for (const part of ['slide', 'carriage', 'barrel'] as const) {
        const p = g[part].attributes.position
        for (const v of p.array) if (!Number.isFinite(v)) assert.ok(false, `${f} ${t} ${part}`)
        for (const v of g[part].attributes.normal.array) if (!Number.isFinite(v)) assert.ok(false, `${f} ${t} ${part} normal`)
        tris.push(p.count / 3)
      }
      size.set(`${f}${t}`, tris)
      assert.ok(tris[0] + tris[1] + tris[2] < 12500, `${f} ${t}: ${tris.join('+')} triangles`)
      const b = g.barrel.attributes.position
      const h = BATTERY.hinge[t]
      let low = 9, wide = 0
      for (let i = 0; i < b.count; i++) {
        const x = b.getX(i), y = b.getY(i), z = b.getZ(i)
        for (const a of [BATTERY.down, 0, 0.6, BATTERY.up]) if (z * Math.cos(a) - y * Math.sin(a) < 0.9) low = Math.min(low, h + y * Math.cos(a) + z * Math.sin(a))
        // (the pins reach through the cheeks: they are at the hinge itself)
        if (Math.hypot(y, z) > 0.13 && z < 0.5) wide = Math.max(wide, Math.abs(x))
      }
      assert.ok(low > DECK + 0.02, `${f} ${t}: the barrel comes down to ${low.toFixed(2)}`)
      assert.ok(wide < 0.45, `${f} ${t}: ${wide.toFixed(2)} m to a side, between cheeks 0.45 apart`)
    }
  for (const f of FACTION_IDS) assert.ok(size.get(`${f}3`)![2] > size.get(`${f}2`)![2] && size.get(`${f}2`)![2] > size.get(`${f}1`)![2])
}

console.log('cannon upgrades: ok')
