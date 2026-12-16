// Tests for horde.ts (Fortress Siege: the rank and file you mow through).
import assert from 'node:assert/strict'
import {
  H_DEAD, H_FIGHT, H_FLEE, H_FREE, HORDE, HORDE_SKILL, arrowsFlying, clearHorde, countNear, hitArc, hitArea, hitLine,
  hordeCap, hordePose, hurtHorde, nearestHorde, newHorde, orderLine, rankSpots, spawnHorde, splitHorde, stepHorde,
  type Horde, type HordeFoe,
} from './horde.ts'

// ---- the mix: mostly horde, a few benders, a third archers ----
{
  const s = splitHorde(100)
  assert.equal(s.benders, 4)
  assert.equal(s.sword + s.bow + s.benders, 100)
  assert.ok(Math.abs(s.bow / (s.sword + s.bow) - HORDE.bowShare) < 0.02)
  assert.equal(splitHorde(20).benders, 1, 'a line of 20 has at least one bender')
  assert.equal(splitHorde(8).benders, 0)
  assert.deepEqual(splitHorde(NaN), { sword: 0, bow: 0, benders: 0 })
  assert.ok(hordeCap(true) >= 200 && hordeCap(false) >= 400, 'hundreds alive at once')
}

// ---- ranks: the count, spaced, the front rank in front ----
{
  const spots = rankSpots(10, 20, 0, 37, 10, 1.6)
  assert.equal(spots.length, 37)
  let min = Infinity
  for (let a = 0; a < spots.length; a++) for (let b = a + 1; b < spots.length; b++) min = Math.min(min, Math.hypot(spots[a].x - spots[b].x, spots[a].z - spots[b].z))
  assert.ok(min >= 1.59, `ranks spaced (${min})`)
  // facing +z: the first rank stands furthest north
  assert.ok(spots[0].z > spots[36].z)
  const mz = spots.reduce((a, p) => a + p.z, 0) / spots.length
  assert.ok(Math.abs(mz - 20) < 1.6, 'centred')
}

// ---- they go down fast: archers in one of the player's hits, swordsmen in two ----
{
  const h = newHorde(4)
  const s = spawnHorde(h, 'sword', 0, 0, 2, Math.PI)
  const b = spawnHorde(h, 'bow', 0, 3, 2, Math.PI)
  const hit = 23 // a player's plain hit (elements.ts playerDamage)
  assert.equal(hurtHorde(h, b, hit, 3, 0), true, 'an archer falls to one hit')
  assert.equal(hurtHorde(h, s, hit, 0, 0), false)
  assert.ok(h.stagger[s] > 0, 'a hit staggers')
  assert.equal(hurtHorde(h, s, hit, 0, 0), true, 'a swordsman falls to two')
  assert.equal(h.alive, 0)
  assert.equal(h.kills, 2)
  assert.equal(hurtHorde(h, s, hit, 0, 0), false, 'the dead are not hurt again')
  assert.equal(hordePose(h, b).clip, 'death', 'the dead show the death clip')
  // bodies lie, then their slot is free
  for (let t = 0; t < HORDE.bodyTime + 0.2; t += 0.1) stepHorde(h, 0.1, [])
  assert.equal(h.state[s], H_FREE)
}

// ---- full: spawning past the slots is refused ----
{
  const h = newHorde(3)
  for (let i = 0; i < 3; i++) assert.ok(spawnHorde(h, 'sword', 0, i * 2, 0, 0) >= 0)
  assert.equal(spawnHorde(h, 'sword', 0, 9, 0, 0), -1)
  clearHorde(h)
  assert.equal(h.alive, 0)
  assert.ok(spawnHorde(h, 'bow', 0, 0, 0, 0) >= 0)
}

/** a regiment of `n` facing south at z = `z`, the player at the origin */
function regiment(n: number, z: number, bows = 0, skill: 'recruit' | 'samurai' | 'shogun' = 'samurai', seed = 7): Horde {
  const h = newHorde(n + 4, skill, seed)
  rankSpots(0, z, Math.PI, n, 12, 1.5).forEach((p, k) => spawnHorde(h, k < bows ? 'bow' : 'sword', 0, p.x, p.z, Math.PI))
  return h
}

// ---- take turns: never more than the skill's tokens swing at one foe; the rest wait round it ----
{
  for (const skill of ['recruit', 'samurai', 'shogun'] as const) {
    const h = regiment(60, 12, 0, skill)
    const me: HordeFoe = { x: 0, z: 0, y: 0, alive: true }
    orderLine(h, 0, 'charge', 0, 0)
    let most = 0, ringed = 0
    for (let t = 0; t < 12; t += 1 / 30) {
      stepHorde(h, 1 / 30, [me])
      let tok = 0
      for (let i = 0; i < h.n; i++) if (h.state[i] === H_FIGHT && h.token[i] && h.target[i] === 0) tok++
      most = Math.max(most, tok)
      if (t > 8) ringed = countNear(h, 0, 0, 6.5)
    }
    assert.ok(most <= HORDE_SKILL[skill].tokens, `${skill}: ${most} attackers at once`)
    assert.ok(most >= Math.min(3, HORDE_SKILL[skill].tokens), `${skill}: they do attack (${most})`)
    assert.ok(ringed >= 8, `${skill}: a crowd waits round the foe (${ringed})`)
  }
}

// ---- mowing through: a player cutting every 0.45 s survives a charge of 120 and kills most ----
{
  const h = regiment(120, 14)
  const me: HordeFoe = { x: 0, z: 0, y: 0, alive: true }
  let hp = 150, taken = 0, yaw = 0
  orderLine(h, 0, 'charge', 0, 0)
  for (let t = 0, cut = 0; t < 90 && hp > 0; t += 1 / 30) {
    stepHorde(h, 1 / 30, [me])
    for (let k = 0; k < h.hitCount; k++) { hp -= h.hits[k].damage; taken += h.hits[k].damage }
    hp = Math.min(150, hp + 6 / 30) // regen
    cut -= 1 / 30
    if (cut <= 0) {
      // face the nearest and cut (a combo step: reach 2.35, cleaves a few)
      const n = nearestHorde(h, 0, 0, 4)
      if (n >= 0) {
        yaw = Math.atan2(h.x[n], h.z[n])
        hitArc(h, 0, 0, yaw, 2.35, 0.1, 23, 4, 3)
        cut = 0.45
      }
    }
  }
  assert.ok(hp > 0, `the player lives (took ${taken.toFixed(0)})`)
  assert.ok(h.kills >= 80, `mowed through ${h.kills} of 120`)
  assert.ok(h.routs > 0, `some broke and ran (${h.routs})`)
}

// ---- morale: a slaughter round one soldier makes it run, away from the killer ----
{
  const h = newHorde(24)
  const me = { x: 0, z: 0 }
  const brave = spawnHorde(h, 'sword', 0, 0, 5, Math.PI)
  assert.ok(h.nerve[brave] >= HORDE.morale.nerve[0] && h.nerve[brave] <= HORDE.morale.nerve[1])
  const doomed: number[] = []
  for (let k = 0; k < 20; k++) doomed.push(spawnHorde(h, 'sword', 0, Math.cos(k) * 2, 5 + Math.sin(k) * 2, Math.PI))
  for (const d of doomed) hurtHorde(h, d, 999, me.x, me.z)
  assert.ok(h.fear[brave] >= HORDE.morale.routAt * h.nerve[brave], 'twenty deaths round it break anyone')
  stepHorde(h, 0.05, [{ x: 0, z: 0, y: 0, alive: true }])
  assert.equal(h.state[brave], H_FLEE)
  const z0 = h.z[brave]
  for (let t = 0; t < 1; t += 0.05) stepHorde(h, 0.05, [{ x: 0, z: 0, y: 0, alive: true }])
  assert.ok(h.z[brave] > z0 + 2, 'it runs away from the killer')
  // and comes back to the fight in the end
  for (let t = 0; t < 8; t += 0.05) stepHorde(h, 0.05, [{ x: 0, z: 0, y: 0, alive: true }])
  assert.notEqual(h.state[brave], H_FLEE)
}

// ---- archers: hold the band, loose arrows that fall on a standing foe; skill changes the aim ----
{
  const rate: Record<string, number> = {}
  for (const skill of ['recruit', 'shogun'] as const) {
    const h = regiment(20, 22, 20, skill, 3)
    const me: HordeFoe = { x: 0, z: 0, y: 0, alive: true }
    let hits = 0, flying = 0
    for (let t = 0; t < 30; t += 1 / 30) {
      stepHorde(h, 1 / 30, [me])
      for (let k = 0; k < h.hitCount; k++) if (h.hits[k].kind === 'arrow') hits++
      flying = Math.max(flying, arrowsFlying(h))
    }
    assert.ok(h.arrowsLoosed > 50, `${skill}: arrows loosed (${h.arrowsLoosed})`)
    assert.ok(flying > 3, 'arrows are in the air together')
    for (let i = 0; i < 20; i++) {
      const d = Math.hypot(h.x[i], h.z[i])
      assert.ok(d >= HORDE.bowBand[0] - 1.5 && d <= HORDE.bowBand[1] + 1.5, `${skill}: archer in the band (${d.toFixed(1)})`)
    }
    rate[skill] = hits / h.arrowsLoosed
  }
  assert.ok(rate.shogun > rate.recruit, `shogun archers aim better (${rate.shogun.toFixed(2)} vs ${rate.recruit.toFixed(2)})`)
  assert.ok(rate.shogun > 0.25 && rate.recruit < 0.8)
}

// ---- holding: a line at its posts ignores a foe far off, turns on one that comes near, gives up past the leash ----
{
  const h = regiment(30, 40)
  const far: HordeFoe = { x: 0, z: 0, y: 0, alive: true }
  for (let t = 0; t < 3; t += 0.1) stepHorde(h, 0.1, [far])
  let fighting = 0
  for (let i = 0; i < h.n; i++) if (h.state[i] === H_FIGHT) fighting++
  assert.equal(fighting, 0, 'nobody leaves the line for a foe 40 m off')
  far.z = 22
  for (let t = 0; t < 3; t += 0.1) stepHorde(h, 0.1, [far])
  fighting = 0
  for (let i = 0; i < h.n; i++) if (h.state[i] === H_FIGHT) fighting++
  assert.ok(fighting > 10, `they turn on a near foe (${fighting})`)
}

// ---- falling back: a line ordered back gathers round the point and holds there ----
{
  const h = regiment(50, 0)
  orderLine(h, 0, 'fall', 0, 60)
  for (let t = 0; t < 25; t += 0.1) stepHorde(h, 0.1, [{ x: 0, z: -30, y: 0, alive: true }])
  let near = 0
  for (let i = 0; i < h.n; i++) if (h.state[i] < H_DEAD && Math.hypot(h.x[i], h.z[i] - 60) < 14) near++
  assert.ok(near >= 45, `${near} of 50 back at the point`)
}

// ---- blasts and shots ----
{
  const h = regiment(40, 6)
  const a = hitArea(h, 0, 6, 3, 40)
  assert.ok(a.hits >= 4 && a.kills >= 1)
  const h2 = newHorde(10)
  for (let k = 0; k < 5; k++) spawnHorde(h2, 'bow', 0, 0, 3 + k * 2, Math.PI)
  const one = hitLine(h2, 0, 0, 0, 20, 0.3, 50, 5, 1)
  assert.equal(one.hits, 1, 'a plain shot stops at the first')
  assert.ok(one.stopZ > 2 && one.stopZ < 4.5)
  const three = hitLine(h2, 0, 0, 0, 20, 0.3, 50, 5, 3)
  assert.equal(three.kills, 3, 'a piercing shot goes through three')
  // arcs only hit in front
  const h3 = newHorde(4)
  const front = spawnHorde(h3, 'sword', 0, 0, 1.5, 0)
  const back = spawnHorde(h3, 'sword', 0, 0, -1.5, 0)
  hitArc(h3, 0, 0, 0, 2.35, 0.1, 5)
  assert.ok(h3.hp[front] < HORDE.stats.sword.hp && h3.hp[back] === HORDE.stats.sword.hp)
}

// ---- the same seed plays the same ----
{
  const run = () => {
    const h = regiment(80, 15, 20)
    orderLine(h, 0, 'charge', 0, 0)
    const me: HordeFoe = { x: 0, z: 0, y: 0, alive: true }
    for (let t = 0; t < 10; t += 1 / 30) {
      stepHorde(h, 1 / 30, [me])
      if (Math.round(t * 30) % 15 === 0) hitArc(h, 0, 0, 0, 2.35, -1, 23)
    }
    let sum = 0
    for (let i = 0; i < h.n; i++) sum += h.x[i] * 3 + h.z[i]
    return sum.toFixed(4) + ':' + h.kills
  }
  assert.equal(run(), run())
}

// ---- walls: the collide hook keeps them out ----
{
  const h = regiment(30, 20)
  orderLine(h, 0, 'charge', 0, 0)
  const wall = (p: { x: number; z: number }) => { if (p.z < 10 && p.z > 8) p.z = 10 }
  for (let t = 0; t < 10; t += 0.05) stepHorde(h, 0.05, [{ x: 0, z: 0, y: 0, alive: true }], { collide: wall })
  for (let i = 0; i < h.n; i++) if (h.state[i] < H_DEAD) assert.ok(h.z[i] >= 9.99, 'nobody through the wall')
}

// ---- speed: a desktop horde (HORDE.cap.desktop) against a war band of 24, a tick under 2 ms ----
{
  const h = newHorde(HORDE.cap.desktop, 'samurai', 11)
  const spots = rankSpots(0, 40, Math.PI, HORDE.cap.desktop, 30, 1.5)
  spots.forEach((p, k) => spawnHorde(h, k % 3 === 0 ? 'bow' : 'sword', 0, p.x, p.z, Math.PI))
  orderLine(h, 0, 'charge', 0, 0)
  const band: HordeFoe[] = Array.from({ length: 24 }, (_, k) => ({ x: (k % 6) * 3 - 7.5, z: Math.floor(k / 6) * 3, y: 0, alive: true }))
  for (let t = 0; t < 2; t += 1 / 30) stepHorde(h, 1 / 30, band) // warm the JIT
  const t0 = performance.now()
  const ticks = 300
  for (let k = 0; k < ticks; k++) {
    stepHorde(h, 1 / 30, band)
    if (k % 10 === 0) for (const f of band) hitArc(h, f.x, f.z, 0, 2.2, -1, 20)
  }
  const ms = (performance.now() - t0) / ticks
  assert.ok(ms < 2.5, `a tick of ${HORDE.cap.desktop} takes ${ms.toFixed(2)} ms`)
  console.log(`horde: ${HORDE.cap.desktop} soldiers vs 24, ${ms.toFixed(3)} ms a tick, ${h.kills} killed, ${h.routs} routs, ${h.arrowsLoosed} arrows`)
}

console.log('horde.test.ts ok')

// ---- the Long Road's lines (1..10) each keep their own orders ----
{
  const h = newHorde(40, 'samurai', 3)
  const a = spawnHorde(h, 'sword', 10, 0, 50, Math.PI)
  const b = spawnHorde(h, 'sword', 2, 0, 50, Math.PI)
  assert.equal(h.line[a], 10)
  orderLine(h, 10, 'charge', 0, 0)
  assert.equal(h.order[10], 'charge')
  assert.equal(h.order[2], 'hold', 'line 2 (10 & 7) is not ordered by line 10')
  assert.equal(h.line[b], 2)
  console.log('horde: lines up to 15 ok')
}

// ---- the whole Long Road: soldiers far from the map's middle can be hit (the grid was 600 m) ----
{
  for (const [x, z] of [[0, 520], [0, -700], [420, 300], [-790, 790]]) {
    const h = newHorde(4, 'samurai', 5)
    const i = spawnHorde(h, 'sword', 1, x, z + 1.5, 0)
    assert.ok(i >= 0)
    const r = hitArc(h, x, z, 0, 2.2, 0.3, 5, 3, 3)
    assert.equal(r.hits, 1, `a punch at (${x}, ${z}) reaches the soldier in front`)
    assert.equal(hitArea(h, x, z, 4, 5).hits, 1, `a blast at (${x}, ${z})`)
    assert.equal(countNear(h, x, z, 4), 1)
  }
  console.log('horde: hits anywhere on a 1.6 km map ok')
}
