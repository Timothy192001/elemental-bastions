// The champion of the third wave: when it comes, who it is, that it tells every strike, that a siege with it is still a siege,
// what the bar shows, that nothing of it is left behind, what a tick costs.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-champions/siege-champions.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { inZone, type BossEvent, type BossZone } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext } from '../types.ts'
import { AURA, Aura } from './aura.ts'
import { CHAMPION_ID, Encounter } from './encounter.ts'
import { bare, MatchPlay } from './lab/play.ts'
import plugin from './register.ts'
import { CHAMPIONS, ChampionFight, healthOf, radiusOf, strikesOf, waveOf } from './rules.ts'

/** Bytes a tick: of the feature's own, on top of the siege's (the motion graph's limit is taken for it too). */
const BUDGET = 6000
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }

// ---- the waves ----
assert.equal(waveOf(0, 0, false), 1)
assert.equal(waveOf(35, 0, false), 2)
assert.equal(waveOf(69.9, 0, false), 2)
assert.equal(waveOf(70, 0, false), 3)
assert.equal(waveOf(5, 0.2, false), 2, 'losses bring the next one on')
assert.equal(waveOf(5, 0.34, false), 3)
assert.equal(waveOf(1, 0, true), 3, 'a breach is the third in any case')

// ---- the four ----
assert.deepEqual(FACTION_IDS.map((f) => CHAMPIONS[f].name).sort(), ['Flame Warlord', 'Gale Tempest', 'Stone Colossus', 'Tide Warden'])
for (const f of FACTION_IDS) {
  const strikes = strikesOf(f)
  assert.ok(strikes.length === 3 && strikes.filter((a) => a.phase === 1).length === 2, `${f}: two strikes, a third once enraged`)
  for (const a of strikes) assert.ok(a.windup >= 1.2, `${f} ${a.id}: shown ${a.windup.toFixed(2)} s before it lands`)
  assert.ok(healthOf(f, 10) > healthOf(f, 1) && radiusOf(f) < 1.4)
}
assert.equal(new Set(FACTION_IDS.map((f) => `${CHAMPIONS[f].scale} ${CHAMPIONS[f].hp}`)).size, 4, 'no two alike')

// ---- each strike is marked first, and only the marked ground is hit ----
for (const faction of FACTION_IDS) {
  const f = new ChampionFight({ faction, x: 0, z: 0, seed: 5 })
  const hero = { id: 'hero', kind: 'hero' as const, x: 0, z: 4, r: 0.45, airborne: false }
  let marked: readonly BossZone[] = []
  let told = 0
  let hits = 0
  let clock = 0
  const see = (e: BossEvent): void => {
    if (e.type === 'telegraph') {
      marked = e.zones
      told = clock
    } else if (e.type === 'impact') assert.ok(marked.includes(e.zone) && clock - told > 1, `${faction}: marked ${(clock - told).toFixed(2)} s before`)
    else if (e.type === 'hit') {
      hits++
      assert.ok(marked.some((q) => inZone(q, hero.x, hero.z, hero.r)) && !hero.airborne, `${faction}: hit on marked ground only`)
    }
  }
  for (let i = 0; i < 60 * 60; i++) {
    clock += 1 / 60
    // (now and then in the air as it lands)
    hero.airborne = i % 1200 > 900
    for (const e of f.step(1 / 60, [hero])) see(e)
    if (i === 60 * 25) f.hurt(f.maxHp * 0.6)
  }
  assert.ok(hits > 3, `${faction}: ${hits} hits on somebody who stands still`)
  assert.ok(f.enraged)
}

// ---- in a siege, on either side ----
const crowded = (p: MatchPlay): void => {
  while (!p.encounter!.actor && !p.match.result) {
    p.tick()
    p.match.events.length = 0
  }
}
for (const [player, attacker, defender] of [['attacker', 'tide', 'stone'], ['defender', 'gale', 'flame']] as const) {
  const p = new MatchPlay(attacker, defender, 24, 800, player, player)
  const { match: m, encounter } = p
  const e = encounter!
  // (the player gives no order: an attack stays before the wall)
  const hero = { x: 0, z: player === 'attacker' ? FACE - 12 : FACE - 26, yaw: 0, up: true }
  m.hero = hero
  let onHero = 0
  m.onHero = () => void onHero++
  assert.equal(e.faction, player === 'attacker' ? defender : attacker, 'the enemy\u2019s own')
  p.run(() => p.t > 34)
  assert.ok(e.wave === 1 && !e.actor && e.foe === null, 'nobody in the first wave')
  crowded(p)
  assert.ok(e.wave === 3 && p.t > 40 && p.t < 71, `came at ${p.t.toFixed(0)} s`)
  const name = CHAMPIONS[e.faction].name
  assert.equal(e.foe!.name, `Wave 3 \u00b7 ${name}`, 'the bar says so as it comes')
  assert.ok(!m.heroTargets(player).some((t) => t.id === CHAMPION_ID), 'and it cannot be struck yet')
  assert.ok(!m.strikeAt(player, CHAMPION_ID, 50, 1, 0, 0))
  const { fight } = e.actor!
  assert.ok(fight.y > 5, 'it comes down from above')
  p.run(() => fight.state !== 'enter')
  assert.equal(fight.y, 0)
  assert.equal(e.foe!.name, name)
  const other = player === 'attacker' ? 'defender' : 'attacker'
  assert.equal(m.heroTargets(player).filter((t) => t.id === CHAMPION_ID).length, 1)
  assert.equal(m.heroTargets(other).filter((t) => t.id === CHAMPION_ID).length, 0, 'its own side does not strike it')
  assert.ok(!m.strikeAt(other, CHAMPION_ID, 50, 1, 0, 0))
  const hp = fight.hp
  assert.ok(m.strikeAt(player, CHAMPION_ID, 50, 1, 0, 0) && fight.hp === hp - 50 && e.foe!.hp === fight.hp, 'a blow is seen in the bar')
  // the hero stands beside it and does not move
  let heard = 0
  for (let i = 0; i < 30 * 25 && fight.alive; i++) {
    Object.assign(hero, { x: fight.x, z: Math.min(FACE - 1, fight.z + (player === 'attacker' ? -3 : 3)) })
    p.tick()
    for (const { from, e: q } of m.events) if (from === 'traps' && q.type === 'burst' && Math.hypot(q.x! - fight.x, q.z! - fight.z) < 12) heard++
    m.events.length = 0
    assert.equal(m.stage, 'outer')
    assert.ok(fight.z <= FACE && Math.abs(fight.x) < 60, `before the wall: ${name} ${m.stage} at ${p.t.toFixed(1)} s, ${fight.x}, ${fight.z}, ${fight.state}`)
  }
  assert.ok(onHero >= 2 && heard >= 2, `${name}: ${onHero} strikes on the hero, ${heard} heard`)
  while (fight.state === 'roar') p.tick()
  m.strikeAt(player, CHAMPION_ID, 1e6, 1, 0, 0)
  assert.equal(e.foe, null, 'at once')
  p.tick()
  assert.ok(e.felled && e.foe === null && !m.heroTargets(player).some((t) => t.id === CHAMPION_ID), 'down it leaves the bar')
  p.run(() => p.t > 160)
  assert.equal(e.actor, null, 'and it comes once')
  e.dispose()
  assert.ok(m.heroTargets === Object.getPrototypeOf(m).heroTargets && m.strikeAt === Object.getPrototypeOf(m).strikeAt, 'the match has its own again')
}

// ---- through the breach with everybody else ----
{
  const p = new MatchPlay('gale', 'stone', 11, 1500, 'attacker')
  p.run(() => p.match.stage === 'inner' && !!p.encounter!.actor)
  const { fight } = p.encounter!.actor!
  p.tick()
  assert.ok(fight.z > FACE + 4 && Math.abs(fight.x) < 37, 'inside the walls')
  p.run()
  assert.ok(p.match.result)
}
// (a breach before the third wave: it waits inside)
{
  const p = new MatchPlay('flame', 'tide', 11, 800, 'attacker', 'attacker')
  p.tick()
  while (p.match.stage === 'outer') {
    for (const t of p.match.heroTargets('attacker').filter((q) => q.thing && q.id >= 110_000)) p.match.strikeAt('attacker', t.id, 500, 0, 0, 0)
    p.tick()
  }
  assert.ok(p.t < 30 && !p.encounter!.actor)
  p.run(() => !!p.encounter!.actor)
  assert.ok(p.encounter!.actor!.fight.z > FACE + 4 && p.match.stage === 'inner', 'first met inside')
}

// ---- nobody to show it: the siege goes on as it was ----
{
  const play = (with_: boolean): unknown => {
    const p = new MatchPlay('flame', 'gale', 11, 800, null)
    const e = with_ ? new Encounter(p.match, 'attacker', () => null) : null
    while (!p.match.result && p.t < 600) {
      p.tick()
      e?.step(1 / 30)
      p.match.events.length = 0
    }
    return p.match.result
  }
  assert.deepEqual(play(true), play(false))
}

// ---- the plugin: the bar is `Stage3.foe`, and it is given back ----
{
  const own = Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')!
  const ctx = { mode: 'menu', hook: () => null, player: () => null } as unknown as FeatureContext
  const page = { styles: 0, on: false }
  const g = globalThis as unknown as { document?: unknown }
  g.document = {
    createElement: () => ({ textContent: '', remove: () => page.styles-- }),
    head: { append: () => page.styles++ },
    body: { classList: { toggle: (_: string, on: boolean) => { page.on = on }, remove: () => { page.on = false } } },
  }
  const cleanup = plugin.mount!(ctx) as () => void
  assert.notEqual(Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')!.get, own.get)
  plugin.update!(ctx, 0.016)
  assert.deepEqual(page, { styles: 1, on: false })
  cleanup()
  assert.deepEqual(page, { styles: 0, on: false })
  delete g.document
  assert.equal(Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')!.get, own.get)
}

// ---- the aura: two draw calls, faint, and never the same twice over ----
{
  const shapes = new Set<string>()
  for (const f of FACTION_IDS) {
    const a = new Aura(f, 3.4, 0.9)
    let draws = 0
    a.root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      draws++
      assert.ok(!(mesh.material as THREE.Material).depthWrite && !mesh.castShadow)
    })
    assert.equal(draws, 2)
    assert.ok(!a.root.visible, 'not before it comes')
    for (let i = 0; i < 300; i++) a.update(1 / 60, 1, 0, 2, 1, i / 300, false)
    const bits = a.root.children[1] as THREE.InstancedMesh
    const at = new THREE.Matrix4()
    for (let i = 0; i < AURA.bits; i++) {
      bits.getMatrixAt(i, at)
      assert.ok(at.elements.every(Number.isFinite) && Math.hypot(at.elements[12], at.elements[14]) < 3, `${f}: close about it`)
    }
    assert.ok((bits.material as THREE.MeshBasicMaterial).opacity < 0.7)
    shapes.add(bits.geometry.type)
    a.dispose()
  }
  assert.equal(shapes.size, 4)
}

// ---- what it costs ----
{
  const p = new MatchPlay('tide', 'stone', 24, 800, null, 'attacker')
  const m = p.match
  m.hero = { x: 0, z: FACE - 12, yaw: 0, up: true }
  const e = new Encounter(m, 'attacker', bare())
  p.run(() => p.t > 71)
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      e.step(1 / 60)
      m.events.length = 0
    }
  }
  // (the match itself stands still meanwhile: only the champion is measured)
  run(600)
  assert.ok(e.actor?.fight.alive)
  gc?.()
  const before = node!.memoryUsage().heapUsed
  const t0 = performance.now()
  run(900)
  const ms = (performance.now() - t0) / 900
  const bytes = (node!.memoryUsage().heapUsed - before) / 900
  assert.ok(e.actor?.fight.alive, 'it fought all the while')
  if (gc) assert.ok(bytes < BUDGET, `${bytes.toFixed(0)} bytes a tick`)
  assert.ok(ms < 0.5, `${ms} ms a tick`)
  console.log(`a tick: ${bytes.toFixed(0)} bytes (limit ${BUDGET}), ${ms.toFixed(3)} ms`)
}

console.log('siege-champions: ok')
