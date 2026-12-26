// node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/war-gate-rally-horn/war-gate-rally-horn.test.ts
// (npm test runs it through tests/war-gate-rally-horn.vitest.ts)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { LOOK, RallyLook } from './look.ts'
import { RaidRally } from './raid.ts'
import { HORN, Horn, shareOf, stateOf, waveAt, wordOf } from './rules.ts'
import { SiegeRally } from './siege.ts'
import { CALLS, TRIM, lengthOf } from './sound.ts'

const { gc, process: node } = globalThis as unknown as { gc?: () => void; process: { memoryUsage(): { heapUsed: number } } }

// ---- the clock, the words, the wave ----
{
  const h = new Horn()
  assert.deepEqual([stateOf(h), wordOf(h), h.raised], ['ready', 'Rally near me', 0])
  assert.equal(waveAt(h.age, false), null, 'no wave before the first call')
  assert.ok(h.blow() && !h.blow(), 'once')
  assert.deepEqual([stateOf(h), wordOf(h), shareOf(h)], ['on', 'Rally 10 s', 1])
  assert.equal(h.step(0), false)
  let ended = 0
  let t = 0
  while (h.on) { t += 0.0625; if (h.step(0.0625)) ended++ }
  assert.ok(ended === 1 && Math.abs(t - 10) < 0.06, `ten seconds (${t})`)
  assert.equal(stateOf(h), 'wait')
  assert.equal(wordOf(h), 'Ready in 35 s')
  assert.ok(shareOf(h) < 0.01 && !h.blow())
  h.step(100)
  assert.ok(stateOf(h) === 'ready' && shareOf(h) === 1 && h.blow())
  let far = 0
  for (let a = 0; a < HORN.wave; a += 0.05) { const w = waveAt(a, false)!; assert.ok(w.r > far && w.r <= HORN.reach && w.k > 0); far = w.r }
  assert.equal(waveAt(0, true)!.r, HORN.reach, 'Reduce motion: it does not run')
  assert.equal(waveAt(HORN.fade, false), null)
}

// ---- the chords ----
assert.equal(new Set(FACTION_IDS.map((f) => `${CALLS[f].low}:${CALLS[f].notes.map((n) => n[2])}`)).size, 4, 'each faction its own')
for (const f of FACTION_IDS) {
  const { notes } = CALLS[f]
  const at = notes.map(([t]) => notes.filter(([from, held]) => from <= t && from + held > t))
  assert.ok(at.some((n) => n.length >= 4), `${f}: a chord`)
  // (two voices a note at 0.3: it can never clip)
  assert.ok(Math.max(...at.map((n) => n.reduce((v, q) => v + q[3], 0))) * 0.6 * TRIM < 0.5 && lengthOf(CALLS[f]) < 3.5, f)
}

// ---- a base siege ----
const men = (n: number) => (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: n }] })
const siege = (attacker: FactionId, defender: FactionId, player: 'attacker' | 'defender', seed = 7): SiegeMatch => new SiegeMatch({
  seed, attacker, defender, attackers: ['a', 'b', 'c', 'd'].map(men(6)), defenders: ['e', 'f', 'g'].map(men(6)),
  wallLevel: 2, turretLevel: 2, player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
const STEP = 1 / 30
const go = (m: SiegeMatch, r: SiegeRally | null, s: number, each?: () => void): void => {
  for (let i = 0; i < Math.round(s / STEP) && !m.result; i++) {
    m.step(STEP)
    m.events.length = 0
    r?.step(STEP)
    each?.()
  }
}
const squads = (m: SiegeMatch, side: 'attack' | 'defend') => [...m.bands.values()].filter((b) => b.q.side === side && b.q.members.length)

for (const [i, f] of FACTION_IDS.entries()) {
  // the same siege twice: the one with the horn gets ahead of the other
  const ahead = [false, true].map((on) => {
    const m = siege(f, FACTION_IDS[(i + 1) % 4], 'attacker')
    const r = new SiegeRally(m)
    m.begin()
    go(m, r, 0.5)
    const from = squads(m, 'attack')
    m.hero = { x: 0, z: from[0].proxy.z, yaw: 0, up: true }
    assert.ok(m.command({ command: 'attack-wall' }).ok)
    if (on) {
      assert.equal(r.call(), null)
      assert.equal(r.squads.size, from.length, `${f}: all of them are near`)
      assert.match(r.call()!, /Ready in/)
    }
    const at = from.map((b) => b.proxy.z)
    let swift = 0
    go(m, r, 6, () => { for (const b of from) for (const s of b.q.members) swift = Math.max(swift, s.speed) })
    assert.ok(from.every((b) => b.q.speed <= 4.4), `${f}: a squad's own pace is left as it was`)
    return { way: from.reduce((n, b, k) => n + b.proxy.z - at[k], 0) / from.length, swift }
  })
  assert.ok(ahead[1].way > ahead[0].way * 1.12, `${f}: ${ahead.map((a) => a.way.toFixed(1))} m in 6 s`)
  assert.ok(ahead[1].swift > ahead[0].swift * 1.3 && ahead[1].swift < ahead[0].swift * 1.4)
}

{
  const m = siege('flame', 'stone', 'attacker')
  const { army } = m
  const [step, hit] = [army.step, army.hit]
  const r = new SiegeRally(m)
  assert.equal(r.call(), 'Not now', 'not in the walk-up')
  m.begin()
  go(m, r, 0.5)
  assert.equal(r.call(), 'You are down')
  const [near, far] = squads(m, 'attack')
  m.hero = { x: 400, z: 0, yaw: 0, up: true }
  assert.equal(r.call(), 'No squad near')
  assert.equal(r.horn.wait, 0, 'nothing is spent on nobody')
  // only who is within reach answers
  m.hero = { x: near.proxy.x - HORN.reach + 1, z: near.proxy.z, yaw: 0, up: true }
  assert.equal(r.call(), null)
  assert.deepEqual([r.squads.has(near.id), r.squads.has(far.id)], [true, false])

  // blows: harder from a rallied squad, plain from another, from the hero, and from the enemy
  const foe = squads(m, 'defend')[0].q.members[0]
  const lost = (id: number, x: number, z: number): number => {
    const v = army.soldier(id)!
    const was = v.hp
    army.hit(id, { damage: 10, knock: 0, fromX: x, fromZ: z, faction: null })
    const n = was - v.hp
    v.hp = was
    return n
  }
  const [a, b] = [near.q.members[1], far.q.members[1]]
  assert.ok(Math.abs(lost(foe.id, a.x, a.z) / lost(foe.id, b.x, b.z) - HORN.blow) < 1e-6)
  assert.equal(lost(foe.id, a.x + 0.3, a.z), lost(foe.id, b.x, b.z), 'the hero beside them')
  assert.equal(lost(b.id, a.x, a.z), lost(b.id, foe.x, foe.z), 'never on their own')

  // a banner for the squad, not on its leader; a shield goes faster too
  let banners = 0
  r.bearers((q) => { banners++; assert.ok(Math.hypot(q.x - near.q.members[0].x, q.z - near.q.members[0].z) > 0.3) })
  assert.equal(banners, 1)
  assert.ok(Object.hasOwn(near.march, 'step') && !Object.hasOwn(far.march, 'step'))
  go(m, r, HORN.time + 0.1)
  assert.ok(!r.squads.size && !Object.hasOwn(near.march, 'step') && stateOf(r.horn) === 'wait')
  assert.equal(lost(foe.id, a.x, a.z), lost(foe.id, b.x, b.z), 'over')
  r.dispose()
  assert.ok(army.step === step && army.hit === hit, 'left as it was found')

  // somebody laid theirs over it: it stays, and only passes on
  const s = new SiegeRally(m)
  const ours = army.step
  const theirs: typeof ours = (dt) => ours(dt)
  army.step = theirs
  s.dispose()
  assert.ok(army.step === theirs)
  go(m, null, 1)
}

{
  // inside the walls: the units are lifted, once, and set back
  const m = siege('stone', 'gale', 'attacker', 3)
  const r = new SiegeRally(m)
  m.begin()
  m.hero = { x: 0, z: 0, yaw: 0, up: true }
  m.command({ command: 'attack-wall' })
  for (let i = 0; i < 400 && m.stage !== 'inner' && !m.result; i++) {
    for (const p of m.walls.parts) for (const t of m.heroTargets('attacker')) if (t.thing && t.id >= 110_000 && t.id < 120_000 && p.hp > 0) m.strikeAt('attacker', t.id, 60, 0, 0, 0)
    go(m, r, 0.2)
  }
  assert.equal(m.stage, 'inner')
  const mine = m.inner!.units.filter((u) => u.side === 'attacker' && u.soldiers)
  const was = mine.map((u) => [u.speed, u.damage])
  m.hero = { x: -mine[0].x, z: -mine[0].z, yaw: 0, up: true }
  assert.equal(r.call(), null)
  const u = mine.find((q) => r.squads.has(q.id))!
  const k = mine.indexOf(u)
  assert.ok(Math.abs(u.speed / was[k][0] - HORN.pace) < 1e-9 && Math.abs(u.damage / was[k][1] - HORN.blow) < 1e-9)
  go(m, r, 2)
  assert.ok(m.result || Math.abs(u.speed / was[k][0] - HORN.pace) < 1e-9, 'not lifted twice')
  r.dispose()
  assert.deepEqual([u.speed, u.damage], was[k])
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
  const out = [false, true].map((on) => {
    const d = city(faction)
    let hero: { x: number; y: number; z: number } | null = null
    const { garrison, shots } = d.walls
    const was = [garrison.step, shots.fire, (garrison as unknown as { hit: unknown }).hit]
    const r = new RaidRally(d, () => hero)
    const run = (s: number, each?: () => void): void => {
      for (let t = 0; t < s; t += 1 / 30) {
        d.update(1 / 30, { player: null, camera })
        each?.()
      }
    }
    run(1)
    assert.equal(r.call(), 'You are down')
    const g = garrison.living[0]
    hero = { x: 500, y: 0, z: 0 }
    assert.equal(r.call(), 'No squad near')
    hero = { x: g.x, y: g.y, z: g.z }
    d.order('forward-sally')
    if (on) {
      assert.equal(r.call(), null)
      assert.ok(r.men.size > 5, `${faction}: ${r.men.size} answer`)
      let banners = 0
      r.bearers(() => banners++)
      assert.ok(banners >= 1 && banners <= 3)
    }
    // the ground they cover on their way out, by who answers in the one with the horn
    let way = 0
    const at = new Map(garrison.living.map((s) => [s.id, { x: s.x, z: s.z }]))
    let there = 0
    let t = 0
    run(4, () => {
      // (what counts is how soon: the seconds everybody stood in place)
      there += garrison.living.filter((s) => s.arrived).length / 30
      if ((t += 1 / 30) < 2) for (const s of garrison.living) {
        const p = at.get(s.id)!
        way += Math.hypot(s.x - p.x, s.z - p.z)
        Object.assign(p, { x: s.x, z: s.z })
      }
    })
    // blows and shots
    const hits: number[] = []
    const guard = garrison.living.find((s) => s.role === 'guard')!
    const direct = garrison as unknown as { hit: (b: object) => void }
    const hurt = d.raid.hurt
    d.raid.hurt = (_id, b) => void hits.push(b.damage)
    direct.hit({ foe: 1, damage: 10, x: guard.x, z: guard.z, dirX: 0, dirZ: 1 })
    d.raid.hurt = hurt
    d.raid.sound()
    run(HORN.time)
    assert.ok(!r.horn.on && !r.men.size)
    r.dispose()
    assert.deepEqual([garrison.step, shots.fire, (garrison as unknown as { hit: unknown }).hit], was)
    run(2)
    for (const s of garrison.living) assert.ok(Number.isFinite(s.x + s.y + s.z))
    d.dispose()
    return { way, there, hit: hits[0] }
  })
  console.log(`${faction}: ${out.map((o) => `${o.way.toFixed(0)} m in 2 s, ${o.there.toFixed(0)} man-seconds in place`).join(' | with the horn ')}`)
  assert.equal(out[0].hit, 10)
  assert.ok(Math.abs(out[1].hit - 13) < 1e-9)
  assert.ok(out[1].way > out[0].way * 1.15 && out[1].there > out[0].there)
}

{
  // arrows and throws of who answered are stronger, the player's and the cannons' are not
  const d = city('tide')
  const flown: { source: string; look: string; damage: number }[] = []
  const { fire } = d.walls.shots
  d.walls.shots.fire = ((spec, from, v) => {
    flown.push({ source: spec.source, look: spec.look ?? '', damage: spec.damage })
    return fire.call(d.walls.shots, spec, from, v)
  }) as typeof fire
  const r = new RaidRally(d, () => ({ x: 0, y: 7, z: 40 }))
  d.order('man-cannons')
  d.raid.sound()
  let called = false
  for (let t = 0; t < 40; t += 1 / 30) {
    d.update(1 / 30, { player: null, camera })
    if (!called && flown.some((f) => f.look === 'arrow')) called = r.call() === null
  }
  const arrows = new Set(flown.filter((f) => f.look === 'arrow').map((f) => f.damage.toFixed(1)))
  assert.ok(called && arrows.has('13.0') && arrows.has('16.9') && arrows.size === 2, `arrows ${[...arrows]}`)
  const shells = flown.filter((f) => f.source !== 'troop')
  assert.ok(shells.length > 0 && new Set(shells.map((f) => f.damage)).size === 1, 'a cannon is a cannon')
  d.dispose()
}

// ---- what is seen, and what a tick costs ----
{
  const m = siege('gale', 'stone', 'attacker')
  const r = new SiegeRally(m)
  const look = new RallyLook('gale', (x, z) => Math.sin(x) * 0.2 + z * 0.01)
  m.begin()
  go(m, r, 0.5)
  look.draw(r, false)
  assert.deepEqual([look.wave.geometry.drawRange.count, look.banners.count], [0, 0], 'nothing before the call')
  m.hero = { x: 0, z: squads(m, 'attack')[0].proxy.z, yaw: 0, up: true }
  m.command({ command: 'attack-wall' })
  assert.equal(r.call(), null)
  go(m, r, 0.5)
  look.draw(r, false)
  assert.ok(look.wave.geometry.drawRange.count === Infinity && look.banners.count === r.squads.size)
  const at = look.wave.geometry.getAttribute('position')
  const w = waveAt(r.horn.age, false)!
  const front = (LOOK.rows.length - 1) * (LOOK.sides + 1)
  for (let i = 0; i <= LOOK.sides; i++) assert.ok(Math.abs(Math.hypot(at.getX(front + i) - r.at.x, at.getZ(front + i) - r.at.z) - w.r) < 1e-3)

  if (gc) {
    // (the match itself stands still here: only what the horn adds)
    const each = (n: number, what: () => void): number => {
      gc()
      const was = node.memoryUsage().heapUsed
      for (let i = 0; i < n; i++) {
        what()
      }
      return (node.memoryUsage().heapUsed - was) / n
    }
    const best = (what: () => void): number => Math.min(...[0, 1, 2, 3].map(() => each(2000, what)))
    const bytes = best(() => { r.step(1e-6); look.draw(r, false) })
    console.log(`a tick with the wave and ${look.banners.count} banners out: ${bytes.toFixed(0)} bytes`)
    // (1823 with nothing optimised, 177-618 once it is: which of them depends on how busy the machine is)
    assert.ok(bytes < 2500, `${bytes} bytes a tick`)
  }
  go(m, r, HORN.time)
  look.draw(r, false)
  assert.deepEqual([look.wave.geometry.drawRange.count, look.banners.count], [0, 0], 'gone with the rally')
  look.dispose()
}
console.log('war gate rally horn: ok')
