// node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/army-morale-waves/army-morale-waves.test.ts
// (npm test runs it through tests/army-morale-waves.vitest.ts)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { MATCH, SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { SiegeRally } from '../war-gate-rally-horn/siege.ts'
import { RaidRally } from '../war-gate-rally-horn/raid.ts'
import { HORN } from '../war-gate-rally-horn/rules.ts'
import { ASK, HornEar, type HornSaid } from './horn.ts'
import { RaidMorale } from './raid.ts'
import { FELT, Heart, MORALE, whole } from './rules.ts'
import { SiegeMorale } from './siege.ts'

const { gc, process: node } = globalThis as unknown as { gc?: () => void; process: { memoryUsage(): { heapUsed: number } } }
const near = (a: number, b: number, by = 1e-9): boolean => Math.abs(a - b) <= by
const STEP = 1 / 30
/** a squad's pace in a siege, m/s */
const PACE = MATCH.speed

// ---- one squad's heart ----
{
  const h = new Heart('a', 'Squad 1', 0)
  assert.deepEqual([h.mood, h.pace, h.value], ['steady', 1, 0.5])
  h.step(STEP)
  assert.equal(h.pace, 1, 'as ever until something happens')
  h.feel(FELT.foe)
  assert.ok(near(h.value, 0.56), 'at the start as much as it says')
  for (let i = 0; i < 500; i++) h.feel(FELT.foeSquad)
  h.step(STEP)
  assert.ok(h.mood === 'high' && h.value <= 1 && h.pace > 1.07 && h.pace <= MORALE.fast)
  // back to the start by itself, and not to and fro on the edge
  let turns = 0
  for (let t = 0, was = h.mood; t < 200; t += STEP) { h.step(STEP); if (h.mood !== was) { turns++; was = h.mood } }
  assert.ok(turns === 1 && h.mood === 'steady' && near(h.value, 0.5, 0.01))
  for (let i = 0; i < 500; i++) h.feel(FELT.own)
  assert.ok(h.mood === 'low' && h.value >= 0)
  // it falters: stops short, goes on, again and again
  let held = 0
  let rounds = 0
  let most = 0
  for (let t = 0, was = false; t < MORALE.falter.every * 4; t += STEP) {
    h.value = 0.1
    h.step(STEP)
    most = Math.max(most, h.pace)
    if (h.faltering) held += STEP
    if (h.faltering && !was) rounds++
    was = h.faltering
  }
  assert.ok(near(held, MORALE.falter.time * 4, 0.2) && rounds >= 4 && rounds <= 5 && most < 1 && most > MORALE.slow, `${held} s in ${rounds}`)
  h.step(STEP, true)
  assert.equal(h.pace, 1, 'nothing holds a squad up that runs')
  h.rally()
  assert.ok(h.mood === 'high' && near(h.value, 0.5 + FELT.horn), 'the horn lifts anybody')
  h.step(0)
  h.step(NaN)
  assert.ok(near(h.value, 0.5 + FELT.horn))
  assert.equal(whole([]), null)
  const [a, b] = [new Heart('a', '', 0, 0.2), new Heart('b', '', 1, 0.8)]
  a.men = 3
  b.men = 1
  assert.ok(near(whole([a, b])!, 0.35))
}

// ---- the horn is heard once a call ----
{
  let said: HornSaid | null = null
  let asked = 0
  const ear = new HornEar(() => { asked++; return said })
  let heard = 0
  const go = (s: number): void => { for (let t = 0; t < s; t += STEP) if (ear.listen(STEP)) heard++ }
  go(3)
  assert.ok(heard === 0 && asked <= 3 / ASK + 1, 'no such feature: silence')
  said = { calls: 0 }
  go(1)
  said = { calls: 1 }
  go(5)
  said = { calls: 2 }
  go(5)
  assert.equal(heard, 2)
}

// ---- a base siege ----
const men = (n: number) => (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: n }] })
const siege = (attacker: FactionId, defender: FactionId, player: 'attacker' | 'defender', seed = 7): SiegeMatch => new SiegeMatch({
  seed, attacker, defender, attackers: ['a', 'b', 'c', 'd'].map(men(6)), defenders: ['e', 'f', 'g'].map(men(6)),
  wallLevel: 2, turretLevel: 2, player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
const go = (m: SiegeMatch, f: { step(dt: number): void } | null, s: number, each?: () => void): void => {
  for (let i = 0; i < Math.round(s / STEP) && !m.result; i++) {
    m.step(STEP)
    m.events.length = 0
    f?.step(STEP)
    each?.()
  }
}
const bands = (m: SiegeMatch, side: 'attack' | 'defend') => [...m.bands.values()].filter((b) => b.q.side === side && b.q.members.length)

{
  const m = siege('flame', 'stone', 'attacker')
  const { army } = m
  const was = [army.step, army.hit, m.step]
  const r = new SiegeMorale(m)
  m.begin()
  go(m, r, 0.5)
  assert.deepEqual(r.squads.map((h) => [h.name, h.men]), [['Squad 1', 6], ['Squad 2', 6], ['Squad 3', 6], ['Squad 4', 6]], 'only the player\'s')
  const [one, two] = bands(m, 'attack')
  const foes = bands(m, 'defend')
  const heart = (id: string): Heart => r.squads.find((h) => h.id === id)!
  // apart, so that near and far can be told
  for (const s of two.q.members) s.x += 300
  const kill = (id: number, x = 0, z = 0): void => void army.hit(id, { damage: 1e6, knock: 0, fromX: x, fromZ: z, faction: null })

  // a loss is felt by the squad, less by one beside it, not by one far off
  const three = bands(m, 'attack')[2]
  kill(one.q.members[3].id)
  assert.ok(heart(one.id).value < heart(three.id).value && heart(three.id).value < 0.499, 'the squad most')
  assert.ok(near(heart(two.id).value, 0.5, 1e-6), 'nobody far off')
  // a victory nearby lifts, one far away does not
  const v = heart(one.id).value
  const foe = foes[0].q.members[0]
  kill(foe.id)
  assert.equal(heart(one.id).value, v, 'too far to be seen')
  const next = foes[0].q.members[0]
  Object.assign(next, { x: one.q.members[0].x + 3, z: one.q.members[0].z })
  kill(next.id)
  assert.ok(heart(one.id).value > v)

  // low: slower and faltering; high: a little faster; a squad's own pace is as it was after each step
  const speeds = (value: number, s: number): { top: number; least: number } => {
    let top = 0
    let least = Infinity
    go(m, r, s, () => {
      heart(one.id).value = value
      for (const q of one.q.members.slice(1)) {
        top = Math.max(top, q.speed)
        least = Math.min(least, q.speed)
      }
      assert.ok(one.q.speed <= PACE, `${one.q.speed}`)
    })
    return { top, least }
  }
  assert.ok(m.command({ command: 'attack-wall' }).ok)
  speeds(0.5, 0.2)
  const plain = speeds(0.5, 1).top
  speeds(0.95, 0.2)
  const high = speeds(0.95, 1).top
  speeds(0.05, 0.2)
  const low = speeds(0.05, MORALE.falter.every)
  assert.ok(high > plain * 1.05 && high <= plain * MORALE.fast + 1e-9, `${plain} ${high}`)
  assert.ok(low.top < plain * 0.95 && low.least < plain * 0.4 && low.least > 0, `${low.top} ${low.least}`)

  // a high squad stands firm: a shove moves it less, and hurts it no less
  const shoved = (value: number): [number, number] => {
    const s = one.q.members[1]
    heart(one.id).value = value
    heart(one.id).feel(0)
    const hp = s.hp
    s.kx = s.kz = 0
    army.hit(s.id, { damage: 5, knock: 4, fromX: s.x - 1, fromZ: s.z, faction: null })
    const out: [number, number] = [s.kx, hp - s.hp]
    s.hp = hp
    s.kx = 0
    return out
  }
  const [firm, loose] = [shoved(0.95), shoved(0.5)]
  assert.ok(near(firm[0] / loose[0], MORALE.shove, 1e-6) && firm[1] === loose[1], `${firm} ${loose}`)

  // under a shield too, and beside the War Horn's own
  assert.ok(Object.hasOwn(one.march, 'step'))
  r.dispose()
  assert.deepEqual([army.step, army.hit, m.step], was, 'left as it was found')
  assert.ok(!Object.hasOwn(one.march, 'step'))
}

for (const first of ['morale', 'horn'] as const) {
  // together with the War Horn, whichever was there first
  const m = siege('gale', 'tide', 'attacker')
  const was = [m.army.step, m.army.hit]
  const make = [() => new SiegeMorale(m), () => new SiegeRally(m)] as const
  let r: SiegeMorale
  let horn: SiegeRally
  if (first === 'morale') { r = make[0](); horn = make[1]() } else { horn = make[1](); r = make[0]() }
  const ear = new HornEar(() => horn.info() as HornSaid)
  const both = { step(dt: number): void { r.step(dt); horn.step(dt); const s = ear.listen(dt); if (s) r.horn(s.squads ?? []) } }
  m.begin()
  go(m, both, 0.5)
  const [b] = bands(m, 'attack')
  for (const h of r.squads) h.value = 0.1
  m.hero = { x: b.proxy.x, z: b.proxy.z, yaw: 0, up: true }
  assert.equal(horn.call(), null)
  go(m, both, ASK + 0.1)
  const heard = r.squads.filter((h) => h.mood === 'high').map((h) => h.id)
  assert.deepEqual(heard, r.squads.filter((h) => horn.squads.has(h.id)).map((h) => h.id), 'who answered is high again')
  assert.ok(heard.length > 0)
  m.command({ command: 'attack-wall' })
  let top = 0
  go(m, both, 1, () => { for (const s of b.q.members) top = Math.max(top, s.speed) })
  assert.ok(b.q.speed <= PACE && top > PACE * HORN.pace * 1.02, `${first}: both count (${top}, ${b.q.speed})`)
  go(m, both, 11)
  assert.ok(Object.hasOwn(b.march, 'step') || !b.q.members.length, 'and its own is back on the shield')
  if (first === 'morale') { horn.dispose(); r.dispose() } else { r.dispose(); horn.dispose() }
  assert.deepEqual([m.army.step, m.army.hit], was)
  // taken off in the wrong order: what is left only passes on
  const [x, y] = [new SiegeMorale(m), new SiegeMorale(m)]
  x.dispose()
  go(m, y, 0.3)
  y.dispose()
  go(m, null, 0.3)
}

{
  // the wall gives way: everybody's victory in Attack, everybody's loss in Defend; and inside
  for (const player of ['attacker', 'defender'] as const) {
    const m = siege('stone', 'gale', player, 3)
    const r = new SiegeMorale(m)
    m.begin()
    m.hero = { x: 0, z: 0, yaw: 0, up: true }
    go(m, r, 0.3)
    for (const h of r.squads) h.value = 0.5
    const had = r.squads.filter((h) => h.men).length
    for (let i = 0; i < 400 && m.stage === 'outer' && !m.result; i++) {
      for (const t of m.heroTargets('attacker')) if (t.thing && t.id >= 110_000 && t.id < 120_000) m.strikeAt('attacker', t.id, 400, 0, 0, 0)
      go(m, r, STEP)
    }
    assert.ok(had >= 3 && m.stage !== 'outer', `${player}: the wall is down`)
    for (const h of r.squads) if (h.men) assert.ok(player === 'attacker' ? h.value > 0.6 : h.value < 0.42, `${player} ${h.id} ${h.value}`)
    go(m, r, 8, () => { if (m.stage === 'inner') assert.ok(m.inner!.units.every((u) => u.speed < 4)) })
    assert.equal(m.stage, 'inner')
    const inner = m.inner!
    const side = inner.units.filter((u) => u.side === player && u.soldiers)
    assert.ok(side.length > 0 && side.every((u) => r.squads.some((h) => h.id === u.id && h.men === u.soldiers)), `${player}: every unit has a heart`)
    // a unit's own speed is what it was
    const speeds = inner.units.map((u) => u.speed)
    go(m, r, 1)
    if (!m.result) assert.deepEqual(inner.units.slice(0, speeds.length).map((u) => u.speed), speeds)
    const u = side.find((q) => q.soldiers > 1)
    if (u && !m.result) {
      const h = r.squads.find((q) => q.id === u.id)!
      const v = h.value
      u.hp -= u.each
      go(m, r, 0.1)
      assert.ok(h.value < v, 'a loss inside')
    }
    r.dispose()
  }
}

// ---- the raid on the base ----
const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
function city(faction: FactionId): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const materials = new Map<string, THREE.Material>()
  buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}
const camera = { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } }

for (const faction of FACTION_IDS) {
  // the ground they cover on their way out, by how they feel
  const way = [0.5, 0.95, 0.05].map((value) => {
    const d = city(faction)
    const { garrison, space } = d.walls
    const was = [garrison.step, garrison.hurt]
    const r = new RaidMorale(d, () => null)
    const run = (s: number, each?: () => void): void => { for (let t = 0; t < s; t += STEP) { d.update(STEP, { player: null, camera }); each?.() } }
    run(1)
    d.order('forward-sally')
    let far = 0
    const at = new Map(garrison.living.map((s) => [s.id, { x: s.x, z: s.z }]))
    run(4, () => {
      for (const h of r.squads) h.value = value
      for (const s of garrison.living) {
        const p = at.get(s.id)!
        far += Math.hypot(s.x - p.x, s.z - p.z)
        Object.assign(p, { x: s.x, z: s.z })
        assert.ok(Number.isFinite(s.x + s.y + s.z + s.stride) && s.y >= space.floorAt(s.x, s.z, s.y) - 1e-6)
      }
    })
    r.dispose()
    assert.deepEqual([garrison.step, garrison.hurt], was)
    d.dispose()
    return far
  })
  console.log(`${faction}: ${way.map((w) => w.toFixed(0)).join(' / ')} m on the way out, steady / high / low`)
  assert.ok(way[1] > way[0] && way[2] < way[0] * 0.95, faction)
}

{
  const d = city('tide')
  let hero: { x: number; y: number; z: number } | null = null
  const r = new RaidMorale(d, () => hero)
  const horn = new RaidRally(d, () => hero)
  const run = (s: number, each?: () => void): void => { for (let t = 0; t < s; t += STEP) { d.update(STEP, { player: null, camera }); each?.() } }
  run(0.5)
  const [spears, bows] = r.squads
  assert.ok(r.squads.every((h) => h.men > 0))
  // one of the spears falls: they feel it most
  const g = d.walls.garrison.living.find((s) => s.role === 'guard')!
  const n = spears.men
  assert.ok(d.walls.garrison.hurt(g.id, 1e6))
  assert.ok(spears.men === n - 1 && spears.value < bows.value && spears.value < 0.46, `${spears.value} ${bows.value}`)
  assert.equal(d.walls.garrison.hurt(g.id, 1e6), false)
  // a raider falls near them, counted once
  d.raid.sound()
  run(0.5)
  const foe = d.raid.living[0]
  const v = bows.value
  Object.assign(foe, { x: g.x, z: g.z, hp: 0 })
  run(STEP)
  assert.ok(bows.value > v + 0.02 && bows.value < v + 0.04)
  run(STEP * 3)
  assert.ok(bows.value < v + 0.04, 'once')
  // the horn: those near the hero
  for (const h of r.squads) h.value = 0.1
  hero = { x: 500, y: 0, z: 0 }
  r.horn()
  assert.ok(r.squads.every((h) => h.value === 0.1))
  const s = d.walls.garrison.living[0]
  hero = { x: s.x, y: s.y, z: s.z }
  assert.equal(horn.call(), null)
  r.horn()
  assert.ok(r.squads.some((h) => h.mood === 'high'))
  // the hero goes down beside them
  run(STEP)
  const before = r.squads.map((h) => h.value)
  hero = null
  run(STEP)
  assert.ok(r.squads.some((h, i) => h.value < before[i] - 0.05))
  // a whole raid with nobody leading it: morale moves, both ways
  let [lo, hi] = [1, 0]
  run(90, () => { for (const h of r.squads) if (h.men) { lo = Math.min(lo, h.value); hi = Math.max(hi, h.value) } })
  console.log(`tide: 90 s of the raid, morale from ${lo.toFixed(2)} to ${hi.toFixed(2)}`)
  assert.ok(lo >= 0 && hi <= 1 && hi - lo > 0.1)
  horn.dispose()
  r.dispose()
  d.dispose()
}

// ---- what a tick costs ----
if (gc) {
  const each = (n: number, what: () => void): number => {
    gc()
    const was = node.memoryUsage().heapUsed
    for (let i = 0; i < n; i++) what()
    return (node.memoryUsage().heapUsed - was) / n
  }
  const m = siege('gale', 'stone', 'attacker')
  const r = new SiegeMorale(m)
  m.begin()
  go(m, r, 1)
  // (the match itself stands still here: only what morale adds)
  const bytes = Math.min(...[0, 1, 2, 3].map(() => each(2000, () => r.step(1e-6))))
  console.log(`a tick of a siege: ${bytes.toFixed(0)} bytes`)
  assert.ok(bytes < 1000, `${bytes} bytes a tick`)
}
console.log('army morale waves: ok')
