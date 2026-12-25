// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-champion-bosses/siege-champion-bosses.test.ts
import assert from 'node:assert/strict'
import type * as THREE from 'three'
import { BOSS, BOSS_ATTACKS, inZone, type BossEvent } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, RAIDERS, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { readProgression } from '../../progression/store.ts'
import type { FeatureContext } from '../types.ts'
import { CoinBurst, COINS } from './coins.ts'
import { CRESTS, crestGeometry } from './crest.ts'
import { ChampionFight } from './fight.ts'
import { LEDGER_KEY, paidToday, payBounty } from './ledger.ts'
import plugin, { running } from './register.ts'
import { CHAMPIONS, NAMES, attacksOf, bountyLine, bountyOf, rankOf, thin, trail, type Rank } from './rules.ts'
import { SiegeChampions } from './works.ts'

const RANKS: readonly Rank[] = [1, 2, 3]
const kept = new Map<string, string>()
let full = ''
;(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => { if (k === full) throw new Error('full'); kept.set(k, v) },
  removeItem: (k: string) => kept.delete(k),
}

// ---- who comes, and with what ----

assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 2.5].map((w) => rankOf(w)), [null, null, 1, 2, 3, null, null, null], 'the first wave is plain, the last has its own champion')
assert.equal(rankOf(7, 9), 3)
assert.equal(new Set(Object.values(NAMES).flat()).size, 12, 'nobody has another one\'s name')
for (const f of FACTION_IDS) for (const r of RANKS) {
  const mine = attacksOf(f, r)
  const { scale } = CHAMPIONS.ranks[r]
  assert.equal(mine.length, r)
  mine.forEach((a, i) => {
    const o = BOSS_ATTACKS[f][i]
    assert.equal(a.id, o.id, 'the body knows how to strike it')
    assert.ok(a.windup >= 1, `${a.name}: told a second before it lands`)
    assert.ok(a.damage < o.damage)
    a.zones.forEach((z, k) => {
      assert.ok(Math.abs(z.outer - o.zones[k].outer * scale) < 1e-9)
      assert.equal(z.delay, o.zones[k].delay)
      if (z.shape === 'cone') assert.equal(z.half, o.zones[k].half, 'an angle does not shrink')
    })
  })
}
{
  const owed = ['blade', 'torch', 'blade', 'ram', 'blade', 'blade', 'blade', 'torch']
  assert.equal(thin(owed, 5), 2, 'a rank stays')
  assert.deepEqual(owed, ['blade', 'torch', 'blade', 'ram', 'blade', 'torch'])
  assert.equal(thin(['torch', 'ram', 'torch', 'torch', 'torch', 'torch', 'torch'], 3), 0, 'only blades')
  assert.equal(thin([], 3), 0)
}
assert.equal(trail(0.5, 0.8, 0.1), 0.8)
assert.ok(trail(0.8, 0.5, 0.1) < 0.8 && trail(0.8, 0.5, 0.1) > 0.5 && trail(0.8, 0.5, 100) === 0.5)

// ---- its fight ----

for (const f of FACTION_IDS) for (const r of RANKS) {
  const def = CHAMPIONS.ranks[r]
  const fight = new ChampionFight(r, { faction: f, x: 0, z: 20, yaw: Math.PI, seed: 3, goal: { x: 0, z: 0 } })
  assert.equal(fight.maxHp, def.hp)
  assert.equal(fight.hurt(100), 0, 'not while it strides in')
  const gate = { id: 'gate', kind: 'wall' as const, x: 0, z: 0, r: 4 }
  const seen = new Set<string>()
  let told: Extract<BossEvent, { type: 'telegraph' }> | null = null
  let toldAt = 0
  let hits = 0
  for (let t = 0; t < 60; t += 0.05) {
    if (t > 30 && !fight.enraged) fight.hurt(fight.maxHp * 0.02)
    for (const e of fight.step(0.05, [gate])) {
      if (e.type === 'telegraph') {
        told = { ...e }
        toldAt = fight.clock
        seen.add(e.attack.id)
      } else if (e.type === 'cancelled') told = null
      else if (e.type === 'impact') {
        assert.ok(told, 'nothing lands untold')
        assert.ok(fight.clock - toldAt >= told!.windup - 0.06, 'nor early')
      } else if (e.type === 'hit') {
        hits++
        assert.ok(told!.zones.some((z) => inZone(z, gate.x, gate.z, gate.r, true)), 'only on the marked ground')
      }
    }
  }
  assert.ok(hits > 0 && seen.size <= r, `${f} ${r}: strikes the gate, with no more than it knows`)
  assert.ok(fight.enraged)
  assert.ok(fight.hp > 0)
}
{
  // smaller legs, more steps
  const walk = (r: Rank): number => {
    const f = new ChampionFight(r, { faction: 'tide', x: 0, z: 40, yaw: Math.PI, goal: { x: 0, z: 0 } })
    for (let t = 0; t < 8; t += 0.05) f.step(0.05)
    return f.walked / (40 - f.z)
  }
  assert.ok(Math.abs(walk(1) - 1 / CHAMPIONS.ranks[1].scale) < 1e-6)
}

// ---- crests ----

const areas = new Set<string>()
for (const f of FACTION_IDS) {
  for (const s of CRESTS[f]()) for (const p of s.getPoints(12)) assert.ok(Math.abs(p.x) <= 1.05 && Math.abs(p.y) <= 1.05, `${f}: ${p.x}, ${p.y}`)
  const g = crestGeometry(f)
  const at = g.getAttribute('position')
  for (let i = 0; i < at.count * 3; i++) assert.ok(Number.isFinite(at.array[i]))
  areas.add(String(at.count))
}
assert.equal(areas.size, 4, 'four different crests')

// ---- coins ----

{
  const c = new CoinBurst()
  assert.equal(c.mesh.visible, false)
  c.burst(1, 50, 1.6, 500)
  assert.equal(c.mesh.count, COINS.most)
  for (let t = 0; t < 3; t += 0.05) c.update(0.05)
  assert.ok(c.mesh.visible && [...c.mesh.instanceMatrix.array].every(Number.isFinite))
  for (let t = 0; t < 1; t += 0.05) c.update(0.05)
  assert.equal(c.mesh.visible, false)
  c.dispose()
}

// ---- the bounty ----

{
  const day = new Date(2031, 4, 25, 12)
  assert.equal(bountyOf(3, CHAMPIONS.day - 4), 4)
  assert.equal(bountyLine(0), 'Daily bounty reached')
  const had = readProgression().coins
  let paid = 0
  for (let i = 0; i < 10; i++) paid += payBounty(3, day)
  assert.equal(paid, CHAMPIONS.day)
  assert.equal(readProgression().coins, had + CHAMPIONS.day)
  assert.equal(paidToday(day), CHAMPIONS.day)
  assert.equal(payBounty(1, new Date(2031, 4, 26, 1)), CHAMPIONS.ranks[1].bounty, 'a new day')
  for (const bad of ['{', 'null', '{"day":"2031-5-25","paid":"9"}', '{"day":"2031-5-25","paid":-4}']) {
    kept.set(LEDGER_KEY, bad)
    assert.equal(paidToday(day), 0)
  }
  // (a device that keeps nothing: the limit holds until the page closes)
  kept.delete(LEDGER_KEY)
  full = LEDGER_KEY
  paid = 0
  for (let i = 0; i < 10; i++) paid += payBounty(3, day)
  assert.equal(paid, CHAMPIONS.day)
  full = ''
  kept.clear()
}

// ---- over a real raid ----

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const FRAME = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }
function city(faction: FactionId, sounds: string[] = []): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({
    faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet,
    onSound: (s) => sounds.push(s.cue),
  })
}
const run = (d: CityDefense, seconds: number): void => { for (let t = 0; t < seconds - 1e-6; t += 0.05) d.update(0.05, FRAME) }
/** The raid's own men fall at once. */
const sweep = (d: CityDefense, s: SiegeChampions): void => { for (const r of d.raid.living) if (r !== s.proxy) d.raid.hurt(r.id, { damage: 1e5 }) }

for (const faction of FACTION_IDS) {
  kept.clear()
  const sounds: string[] = []
  const d = city(faction, sounds)
  const { update } = d
  const looks = (d as unknown as { looks: { update: unknown } }).looks
  const draw = looks.update
  const children = d.group.children.length
  let drawn: unknown[] = []
  const s = new SiegeChampions(d)
  const over = looks.update
  looks.update = (raid: { raiders: unknown[] }, ...rest: unknown[]) => (over as (...a: unknown[]) => void).call(looks, raid, ...rest)
  d.raid.sound()
  run(d, 5)
  assert.equal(s.proxy, null, 'nobody in the first wave')
  while (d.raid.phase === 'wave') { sweep(d, s); run(d, 0.25) }

  for (const rank of RANKS) {
    d.raid.sound()
    run(d, CHAMPIONS.joins - 0.2)
    assert.equal(s.proxy, null)
    run(d, 0.4)
    const { fight, model } = s.champion
    assert.equal(fight.rank, rank)
    assert.equal(fight.faction, RAIDERS[faction])
    assert.equal(s.plate.words[0], NAMES[RAIDERS[faction]][rank - 1])
    assert.ok(d.raid.raiders.includes(s.proxy!) && model.root.visible)
    assert.equal(model.root.scale.x, CHAMPIONS.ranks[rank].scale)
    assert.ok(s.champion.top > 3.5 && s.champion.top < 7, `${s.champion.top} m to over its crest`)
    // through the raid's own door: health, not a stand-in's
    const { id } = s.proxy!
    d.raid.hurt(id, { damage: 200, knock: 20, dirZ: 1 })
    assert.equal(fight.hp, fight.maxHp, 'striding in')
    run(d, BOSS.enter + 0.2)
    const z = fight.z
    d.raid.hurt(id, { damage: 200, knock: 20, dirZ: 1, burn: 1 })
    assert.ok(Math.abs(fight.hp - (fight.maxHp - 200)) < 1e-6)
    run(d, 1.2)
    assert.ok(fight.hp < fight.maxHp - 200 && fight.z <= z, 'it burns, and is not pushed about')
    if (rank === 1) {
      // the raid draws men and rams, and not the stand-in
      const men = (d as unknown as { looks: { men: { update: (list: unknown[], ...rest: unknown[]) => void }; body: THREE.InstancedMesh } }).looks
      const mine = men.men.update
      men.men.update = function (list, ...rest) { drawn = list; mine.call(this, list, ...rest) }
      run(d, 0.05)
      assert.ok(drawn.length > 0 && !drawn.includes(s.proxy))
      assert.equal(men.body.count, d.raid.raiders.filter((r) => r.kind === 'ram' && r !== s.proxy).length)
      men.men.update = mine
      // a raid that stands still holds it too
      const { clock } = fight
      for (let i = 0; i < 20; i++) d.update(0, FRAME)
      assert.equal(fight.clock, clock)
    }
    sweep(d, s)
    run(d, 1)
    assert.equal(d.raid.phase, 'wave', 'the wave is not beaten while it stands')
    const felled = d.raid.felled
    d.raid.hurt(id, { damage: 1e5 })
    assert.equal(d.raid.felled, felled + 1, 'counted once')
    assert.equal(s.felled, rank)
    assert.match(s.plate.words[0], /^\+\d+ Coins$/)
    assert.match(s.plate.words[1], /defeated$/)
    sweep(d, s)
    run(d, 6)
    assert.equal(s.proxy, null)
    assert.ok(!model.root.visible && !d.raid.raiders.some((r) => r.id === id), 'gone from the field')
    assert.equal(d.raid.phase, 'rest')
  }
  assert.equal(s.earned, 30)
  d.raid.sound()
  run(d, 8)
  assert.equal(s.proxy, null, 'the last wave is another one\'s')
  assert.ok(sounds.length > 0)
  looks.update = over as never
  s.dispose()
  s.dispose()
  assert.equal(d.update, update)
  assert.equal(looks.update, draw)
  assert.equal(d.group.children.length, children, 'nothing is left')
  d.dispose()
}

{
  // it tells its slam before it breaks into the gate, and a fallen gate ends it
  const d = city('tide')
  const s = new SiegeChampions(d)
  d.raid.sound()
  run(d, 1)
  while (d.raid.phase === 'wave') { sweep(d, s); run(d, 0.25) }
  d.raid.sound()
  const gate = d.city.walls.parts.find((p) => p.id === 'war-gate')!
  let wound = 0
  let hp = gate.hp
  let struck = false
  for (let i = 0; i < 1600 && !struck; i++) {
    sweep(d, s)
    run(d, 0.05)
    if (s.champion.fight.charge > 0) wound++
    if (gate.hp < hp - 20) struck = true
    hp = gate.hp
  }
  assert.ok(struck && wound > 20, `told for ${wound} frames, and the gate felt it`)
  // (somebody else has laid theirs over ours: it goes on, and ours only passes through)
  const outer = d.update
  let through = 0
  d.update = (...a) => { through++; outer.apply(d, a) }
  d.raid.lose()
  run(d, 0.2)
  assert.equal(s.plate.mesh.visible, false, 'no bar over the last page')
  s.dispose()
  run(d, 0.1)
  assert.ok(through > 4)
  d.dispose()
}

// ---- the plugin ----

{
  let raid: CityDefense | null = null
  let mode = 'menu'
  const ctx = { get mode() { return mode }, hook: (n: string) => (assert.equal(n, 'cityRaid'), raid) } as unknown as FeatureContext
  const off = plugin.mount!(ctx) as () => void
  const frame = async (n = 1): Promise<void> => {
    for (let i = 0; i < n; i++) {
      plugin.update!(ctx, 0.016)
      await new Promise<void>((go) => setTimeout(go, 1))
    }
  }
  await frame()
  mode = 'city'
  await frame()
  assert.equal(running(), null)
  raid = city('flame')
  await frame(3)
  assert.equal(running(), null, 'not before it stands in the city')
  const parent = raid.group.clone(false)
  parent.add(raid.group)
  for (let i = 0; i < 200 && !running(); i++) await frame()
  assert.equal(running()?.defense, raid)
  mode = 'menu'
  plugin.onModeChange!(ctx, mode)
  assert.equal(running(), null)
  await frame(2)
  mode = 'city'
  await frame(2)
  assert.ok(running())
  off()
  assert.equal(running(), null)
  raid.dispose()
}

console.log('siege-champion-bosses: ok')
