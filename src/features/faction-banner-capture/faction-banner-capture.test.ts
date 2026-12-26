// node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/faction-banner-capture/faction-banner-capture.test.ts
// (npm test runs it through tests/faction-banner-capture.vitest.ts)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { distanceToPolygon, isWalkable, starterBaseLayout } from '../../bases/layout/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { SiegeRally } from '../war-gate-rally-horn/siege.ts'
import { HORN } from '../war-gate-rally-horn/rules.ts'
import { BannerLook } from './look.ts'
import { BANNER, BannerClock, MORALE, titleOf, wordOf } from './rules.ts'
import { BannerSiege } from './siege.ts'

const { gc, process: node } = globalThis as unknown as { gc?: () => void; process: { memoryUsage(): { heapUsed: number } } }
const STEP = 1 / 30

// ---- the clock and its words ----
{
  const c = new BannerClock()
  assert.deepEqual([c.state, c.height, wordOf(c, 0)], ['shut', 1, 'Inside the gate: breach first'])
  c.step(STEP, false, true, false)
  assert.deepEqual([c.state, c.progress], ['shut', 0], 'nothing through a standing wall')
  for (let i = 0; i < 60; i++) c.step(STEP, true, true, false)
  assert.equal(c.state, 'hold')
  assert.ok(Math.abs(c.progress - 0.5) < 1e-6 && Math.abs(c.height - 0.5) < 1e-6)
  for (let i = 0; i < 60; i++) c.step(STEP, true, true, true)
  assert.ok(c.state === 'fought' && Math.abs(c.progress - 0.5) < 1e-6, 'a defender stops it, and takes nothing away')
  for (let i = 0; i < 60; i++) c.step(STEP, true, false, false)
  assert.ok(c.state === 'ready' && Math.abs(c.progress - 0.25) < 1e-6, 'it runs out when nobody is there')
  assert.equal(wordOf(c, 0), 'Go back to it: 25%')
  c.step(0, true, true, false)
  assert.ok(Math.abs(c.progress - 0.25) < 1e-6, 'a clock that stands still')
  let raised = 0
  for (let i = 0; i < 90; i++) if (c.step(STEP, true, true, false)) raised++
  assert.deepEqual([raised, c.state, titleOf(c)], [1, 'morale', 'Your banner flies'])
  assert.deepEqual([wordOf(c, 0), wordOf(c, 1), wordOf(c, 3)], ['Morale 10 s: no squad near', 'Morale 10 s: 1 squad', 'Morale 10 s: 3 squads'])
  for (let i = 0; i < 40; i++) c.step(STEP, true, false, true)
  assert.equal(c.height, 1, 'ours is up')
  for (let i = 0; i < 300; i++) assert.equal(c.step(STEP, true, true, false), false, 'once a siege')
  assert.deepEqual([c.state, c.left, c.share, wordOf(c, 0)], ['ours', 0, 0, 'Captured'])
}

// ---- where it stands: on open ground in every base, off the street's middle ----
for (const f of FACTION_IDS) for (let seed = 1; seed <= 12; seed++) {
  const base = starterBaseLayout(f, seed)
  assert.ok(isWalkable(base, BANNER.x, BANNER.z), `${f} ${seed}`)
  for (const s of base.solids) assert.ok(distanceToPolygon(s.area, BANNER.x, BANNER.z) > 2, `${f} ${seed}: ${s.id}`)
}

// ---- in a siege ----
const men = (n: number) => (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: n }] })
const siege = (attacker: FactionId, defender: FactionId, seed: number): SiegeMatch => new SiegeMatch({
  seed, attacker, defender, attackers: ['a', 'b', 'c', 'd'].map(men(6)), defenders: ['e', 'f', 'g'].map(men(6)),
  wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
type Stepped = { step(dt: number): void }
const go = (m: SiegeMatch, with_: readonly Stepped[], s: number, each?: () => void): void => {
  for (let i = 0; i < Math.round(s / STEP) && !m.result; i++) {
    m.step(STEP)
    m.events.length = 0
    for (const w of with_) w.step(STEP)
    each?.()
  }
}
function breakIn(m: SiegeMatch, with_: readonly Stepped[]): void {
  m.begin()
  m.hero = { x: 0, z: 0, yaw: 0, up: true }
  m.command({ command: 'attack-wall' })
  for (let i = 0; i < 400 && m.stage !== 'inner' && !m.result; i++) {
    for (const t of m.heroTargets('attacker')) if (t.thing && t.id >= 110_000 && t.id < 120_000) m.strikeAt('attacker', t.id, 60, 0, 0, 0)
    go(m, with_, 0.2)
  }
  assert.equal(m.stage, 'inner')
}
/** Nobody of the enemy's left near: what the player's own blows would do. */
const clear = (m: SiegeMatch): void => {
  for (const u of m.inner!.units) if (u.side === 'defender') u.hp = 0
  for (const c of m.champions) c.up = false
}

for (const [i, f] of FACTION_IDS.entries()) {
  const m = siege(f, FACTION_IDS[(i + 1) % 4], 3 + i)
  const { step } = m
  const b = new BannerSiege(m)
  assert.notEqual(m.step, step)
  m.begin()
  m.hero = { x: b.at.x, z: b.at.z, yaw: 0, up: true }
  go(m, [b], 6)
  assert.deepEqual([b.clock.state, b.clock.progress], ['shut', 0], `${f}: not before the breach`)
  breakIn(m, [b])
  m.hero = { x: b.at.x + BANNER.reach + 1, z: b.at.z, yaw: 0, up: true }
  clear(m)
  go(m, [b], 0.5)
  assert.equal(b.clock.state, 'ready')

  // a guard beside it stops the hold; a hero who is down holds nothing
  m.hero.x = b.at.x
  const guard = m.inner!.units.find((u) => u.side === 'defender')!
  Object.assign(guard, { soldiers: 1, hp: 1e9, x: -b.at.x, z: -b.at.z })
  b.step(STEP)
  assert.deepEqual([b.clock.state, b.clock.progress], ['fought', 0])
  Object.assign(guard, { soldiers: 0, hp: 0 })
  m.hero.up = false
  b.step(STEP)
  assert.deepEqual([b.clock.state, b.clock.progress], ['ready', 0])
  m.hero.up = true

  // held: the squads near it get the morale, for the match's own step only
  const mine = m.inner!.units.filter((u) => u.side === 'attacker' && u.soldiers > 0)
  const [near, far] = mine
  const was = mine.map((u) => [u.speed, u.damage])
  let seen = 0
  const own = Object.getOwnPropertyDescriptor(near, 'speed')!.value as number
  for (const u of mine) Object.assign(u, { x: 0, z: BANNER.z })
  Object.assign(far, { x: 0, z: BANNER.z - MORALE.reach - 9 })
  let taken = 0
  for (let k = 0; k < 6 * 30 && !b.clock.taken; k++) {
    for (const u of mine) Object.assign(u, u === far ? { x: 0, z: BANNER.z - MORALE.reach - 9 } : { x: 0, z: BANNER.z })
    b.step(STEP)
    taken += STEP
  }
  assert.ok(Math.abs(taken - BANNER.hold) < 0.1, `${f}: ${taken.toFixed(2)} s`)
  assert.equal(b.squads, mine.length - 1, `${f}: who is far off has none of it`)
  // (seen from inside the step: where a squad gets to)
  const before = { x: near.x, z: near.z }
  const speedInside: number[] = []
  let v = near.speed
  Object.defineProperty(near, 'speed', { configurable: true, enumerable: true, get: () => v, set: (n: number) => { v = n; speedInside.push(n) } })
  go(m, [], STEP)
  Object.defineProperty(near, 'speed', { configurable: true, enumerable: true, writable: true, value: v })
  seen = Math.max(...speedInside)
  assert.ok(Math.abs(seen - own * MORALE.pace) < 1e-9 && Number.isFinite(before.x))
  assert.deepEqual(mine.map((u) => [u.speed, u.damage]), was, `${f}: as they were between two steps`)

  // it comes once, runs out, and a squad that arrives in time has it too
  Object.assign(far, { x: 0, z: BANNER.z })
  b.step(STEP)
  assert.equal(b.squads, mine.length)
  for (let k = 0; k < (MORALE.time + 0.2) * 30; k++) b.step(STEP)
  assert.deepEqual([b.squads, b.clock.state], [0, 'ours'])
  b.dispose()
  assert.equal(m.step, step, 'left as it was found')
}

// ---- together with the War Horn: both count, and nothing of either stays ----
{
  const m = siege('stone', 'gale', 3)
  const b = new BannerSiege(m)
  const horn = new SiegeRally(m)
  breakIn(m, [b, horn])
  const mine = m.inner!.units.filter((u) => u.side === 'attacker' && u.soldiers > 0)
  const was = mine.map((u) => [u.speed, u.damage])
  const keep = (): void => {
    clear(m)
    for (const u of mine) Object.assign(u, { x: 0, z: BANNER.z, hp: u.entered * u.each })
  }
  m.hero = { x: b.at.x, z: b.at.z, yaw: 0, up: true }
  for (let k = 0; k < 150 && !b.clock.taken; k++) { keep(); b.step(STEP) }
  assert.ok(b.clock.taken)
  go(m, [b, horn], 1, keep)
  assert.equal(horn.call(), null)
  go(m, [b, horn], 1, keep)
  assert.ok(Math.abs(mine[0].speed / was[0][0] - HORN.pace) < 1e-9, 'the horn alone is seen between two steps')
  go(m, [b, horn], HORN.time + 1, keep)
  assert.ok(!m.result && !b.clock.left && !horn.horn.on)
  assert.deepEqual(mine.map((u) => [u.speed, u.damage]), was)

  // somebody laid theirs over it: it stays, and only passes on
  const ours = m.step
  const theirs = (dt: number): void => ours(dt)
  m.step = theirs
  b.dispose()
  assert.equal(m.step, theirs)
  const { stage2Time } = m
  m.step(STEP)
  assert.ok(m.stage2Time > stage2Time)
}

// ---- a morale that is worth holding for: ground covered in the same siege with and without ----
{
  const way = [false, true].map((on) => {
    const m = siege('tide', 'flame', 5)
    const b = new BannerSiege(m)
    breakIn(m, [b])
    const mine = m.inner!.units.filter((u) => u.side === 'attacker' && u.soldiers > 0)
    clear(m)
    for (const t of m.inner!.turrets) t.hp = 0
    m.hero = { x: b.at.x, z: b.at.z, yaw: 0, up: true }
    for (const u of mine) Object.assign(u, { x: 0, z: 34 })
    if (on) for (let k = 0; k < 150 && !b.clock.taken; k++) b.step(STEP)
    go(m, on ? [b] : [], 3)
    return mine.reduce((n, u) => n + 34 - u.z, 0) / mine.length
  })
  console.log(`3 s inside: ${way.map((w) => w.toFixed(1)).join(' m, with the banner ')} m`)
  assert.ok(way[1] > way[0] * 1.12 && way[1] < way[0] * 1.3)
}

// ---- what is seen, and what a tick costs ----
{
  const m = siege('gale', 'stone', 3)
  const b = new BannerSiege(m)
  const floor = (x: number, z: number): number => x * 0.01 + z * 0.02
  const look = new BannerLook('gale', b.at, floor, new THREE.Texture())
  look.draw(b.clock, STEP, false)
  assert.deepEqual([look.ring.geometry.drawRange.count, look.drop.value, look.ours.value], [0, 0, 0], 'theirs, all the way up, and no ring before the breach')
  assert.equal(look.group.children.length, 2, 'two draw calls')
  const at = look.ring.geometry.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    assert.ok(Math.hypot(at.getX(i) - b.at.x, at.getZ(i) - b.at.z) <= BANNER.reach + 1e-4)
    assert.ok(at.getY(i) > floor(at.getX(i), at.getZ(i)))
  }
  breakIn(m, [b])
  m.hero = { x: b.at.x, z: b.at.z, yaw: 0, up: true }
  clear(m)
  for (let k = 0; k < 60; k++) b.step(STEP)
  look.draw(b.clock, STEP, false)
  assert.ok(look.ring.geometry.drawRange.count > 0 && look.drop.value > 1 && look.ours.value === 0)
  for (let k = 0; k < 75; k++) b.step(STEP)
  look.draw(b.clock, STEP, true)
  assert.equal(look.ours.value, 1)
  assert.ok(b.clock.left > 0)
  if (gc) {
    // (the match stands still here: only what this feature adds)
    const each = (n: number): number => {
      gc()
      const was = node.memoryUsage().heapUsed
      for (let i = 0; i < n; i++) {
        b.step(1e-7)
        look.draw(b.clock, STEP, false)
      }
      return (node.memoryUsage().heapUsed - was) / n
    }
    const bytes = Math.min(...[0, 1, 2, 3].map(() => each(2000)))
    console.log(`a tick with the morale on: ${bytes.toFixed(0)} bytes`)
    assert.ok(bytes < 1000, `${bytes} bytes a tick`)
  }
  look.dispose()
}
console.log('faction banner capture: ok')
