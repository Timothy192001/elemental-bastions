// When a champion's weak point is open, whose blows it rewards and by how much, what is shown, that all is put back, memory.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/boss-weakpoint-telegraphs/boss-weakpoint-telegraphs.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { BOSS, BOSS_ATTACKS, SiegeBoss, SiegeBossFight } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityDefense, RAIDERS, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { DefenseArena } from '../combat-siege/arena-defense.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import { SiegeChampions } from '../siege-champion-bosses/works.ts'
import type { FeatureContext } from '../types.ts'
import plugin, { running } from './register.ts'
import { WEAK, WeakPoint, windowLeft } from './rules.ts'
import { WeakPointWatch } from './watch.ts'

const DT = 1 / 60
const BUDGET = 6000
const near = (a: number, b: number, why = ''): void => assert.ok(Math.abs(a - b) < 1e-6, `${why}: ${a} is not ${b}`)
const own = { hurt: SiegeBossFight.prototype.hurt, update: SiegeBoss.prototype.update, dispose: SiegeBoss.prototype.dispose, strike: Stage3.prototype.strike, arena: DefenseArena.prototype.hurt }
const hero = { id: 'hero', kind: 'hero' as const, x: 0, z: 4, r: 0.45 }
/** Steps `step` until the champion stands open (or `state`). */
const until = (f: SiegeBossFight, step: () => void, ok: () => boolean): void => {
  for (let i = 0; i < 60 * 40 && !ok(); i++) step()
  assert.ok(ok(), `${f.faction}: it never came to that (${f.state})`)
}

// ---- the rules ----
for (const faction of FACTION_IDS) {
  const f = new SiegeBossFight({ faction, x: 0, z: 0, seed: 2 })
  const w = new WeakPoint()
  const step = (): void => {
    f.step(DT, [hero])
    w.step(f, DT)
  }
  const strike = (d: number): number => w.strike(f, own.hurt, d)
  // (a blow outside the window is worth what it was)
  until(f, step, () => f.state === 'windup')
  assert.equal(windowLeft(f), 0)
  let [hp, strain] = [f.hp, f.strain]
  near(strike(20), 20, 'winding up')
  near(hp - f.hp, 20, 'winding up')
  near(f.strain - strain, 20 / (f.maxHp * BOSS.poise.share), 'winding up')
  until(f, step, () => f.state === 'recover')
  assert.equal(windowLeft(f), 0, 'not in the very moment of the slam')
  until(f, step, () => windowLeft(f) > 0)
  assert.ok(windowLeft(f) > 0.9, 'it opens with all its time before it')
  ;[hp, strain] = [f.hp, f.strain]
  const one = 20 / (f.maxHp * BOSS.poise.share)
  near(strike(20), 24, 'open')
  near(hp - f.hp, 24, 'open: health')
  near(f.strain - strain, one * (1 + WEAK.stagger + WEAK.damage), 'open: stance')
  assert.equal(w.flash, 1)
  // many small blows: what is given on top is limited
  for (let i = 0; i < 400 && f.state === 'recover' && w.given < WEAK.most; i++) strike(2)
  assert.ok(w.given <= WEAK.most + 1e-9)
  // it closes by itself, before the champion moves again, and its look goes
  let last = 1
  until(f, () => {
    step()
    if (f.state === 'recover' && windowLeft(f) > 0) {
      assert.ok(w.left <= last)
      last = w.left
    }
  }, () => f.state !== 'recover')
  for (let i = 0; i < 60; i++) w.step({ state: 'walk', t: 0, attack: null } as unknown as SiegeBossFight, DT)
  assert.equal(w.show, 0)
  for (const a of BOSS_ATTACKS[faction]) assert.ok(a.recover - WEAK.opens > 0.8, `${a.name}: long enough to reach it on a phone`)
}
{
  // a blow that finds it near the brink breaks its stance; the same blow a moment earlier would not have
  const make = (): SiegeBossFight => {
    const f = new SiegeBossFight({ faction: 'tide', x: 0, z: 0, seed: 2 })
    until(f, () => void f.step(DT, [hero]), () => windowLeft(f) > 0)
    f.strain = 0.6
    return f
  }
  const blow = 0.25 * BOSS.hp * 1.15 * BOSS.poise.share
  const [plain, open] = [make(), make()]
  own.hurt.call(plain, blow)
  assert.equal(plain.state, 'recover')
  const w = new WeakPoint()
  w.strike(open, own.hurt, blow)
  assert.equal(open.state, 'broken')
  w.step(open, DT)
  assert.ok(w.broken && w.burst < 1 && w.left > 0.9, 'and it stays lit while the stance is broken')
  // for a while after that its stance cannot be worn down: nothing is saved up for later
  for (let t = 0; t < BOSS.poise.broken + 0.1; t += DT) open.step(DT, [])
  until(open, () => void open.step(DT, [hero]), () => windowLeft(open) > 0)
  open.strain = 0
  w.strike(open, own.hurt, 20)
  assert.equal(open.strain, 0)
  // the blow that fells it is counted once
  open.hp = 5
  near(w.strike(open, own.hurt, 50), 5, 'felled')
  assert.equal(open.hp, 0)
}

// ---- beside a champion as it stands in the game ----
const scene = new THREE.Scene()
{
  const watch = new WeakPointWatch()
  assert.notEqual(SiegeBossFight.prototype.hurt, own.hurt)
  for (const faction of FACTION_IDS) {
    watch.prime(scene, faction)
    const boss = new SiegeBoss({ scene, faction, x: 3, z: -2, seed: 4, detail: 'low', ground: (x, z) => 2 + 0.1 * x + 0.05 * z })
    boss.model.root.scale.setScalar(0.66)
    const foe = { ...hero, x: 3, z: 2 }
    const f = boss.fight
    const step = (): void => void boss.update(DT, [foe])
    step()
    const looks = watch.seen[0].looks
    assert.ok(watch.seen.length === 1 && looks.faction === faction)
    let draws = 0
    looks.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) draws++
      assert.ok(!(o as THREE.Light).isLight)
    })
    assert.equal(draws, 2, 'two draw calls')
    looks.primed = true
    step()
    assert.ok(!looks.root.visible, 'nothing while it is shut')
    until(f, step, () => watch.info()[0].show > 0.5)
    assert.ok(looks.root.visible)
    // the ring lies on the ground round its feet, the glow is at its breast
    const at = looks.ring.geometry.getAttribute('position')
    for (let i = 0; i < at.count; i++) {
      const d = Math.hypot(at.getX(i) - f.x, at.getZ(i) - f.z) - f.radius
      assert.ok(d > WEAK.gap - 1e-3 && d < WEAK.gap + WEAK.wide + 1e-3)
      assert.ok(Math.abs(at.getY(i) - (2 + 0.1 * at.getX(i) + 0.05 * at.getZ(i))) < 0.1)
    }
    const { position } = looks.core
    assert.ok(Math.hypot(position.x - f.x, position.z - f.z) < 1.4 && position.y > 2.8 && position.y < 5.5, `${faction}: glows at ${position.toArray().map((v) => v.toFixed(2))}, it stands at ${f.x.toFixed(2)}, ${f.z.toFixed(2)}`)
    // whose blow it is: a soldier's or a cannon's is worth what it was, the player's more
    near(boss.hurt(10), 10, 'somebody else\'s')
    const siege = { targets: () => [{ id: 7, x: 0, z: 0 }], side: 'attacker', kills: 0, match: { own: () => ({ left: 1 }), strikeAt: (_s: unknown, _id: unknown, d: number) => boss.hurt(d) > 0 }, h: { popup() {}, heightAt: () => 0 } }
    let hp = f.hp
    assert.ok(Stage3.prototype.strike.call(siege as unknown as Stage3, 7, 10, 0, 0, 0))
    near(hp - f.hp, 12, 'the player\'s in a siege')
    hp = f.hp
    const raid = { raid: { hurt: (_id: number, b: { damage: number }) => boss.hurt(b.damage) } }
    const { struck } = CityDefense.prototype as unknown as { struck: (this: unknown, b: object) => void }
    // (another feature has laid its own over the raid before us, and one does so after)
    const over = (r: Record<string, unknown>): void => {
      const was = r.struck as (b: object) => void
      r.struck = (b: object) => was.call(r, { ...b })
    }
    const field = { ...raid, struck } as unknown as Record<string, unknown> & { struck: (b: object) => void }
    over(field)
    watch.raid(field as never)
    over(field)
    field.struck({ foe: 1, damage: 10, source: 'cannon' })
    field.struck({ foe: 1, damage: 10, source: 'troop' })
    near(hp - f.hp, 20, 'cannon and garrison')
    hp = f.hp
    field.struck({ foe: 1, damage: 10, source: 'player' })
    near(hp - f.hp, 12, 'thrown by the player')
    hp = f.hp
    DefenseArena.prototype.hurt.call({ defense: raid } as unknown as DefenseArena, 1, { damage: 0.1 } as never)
    assert.ok(hp - f.hp > 0.12 * 40, 'and by hand')
    assert.equal(watch.seen[0].point.found, 3)
    // a body that takes its leave takes these along
    boss.dispose()
    assert.equal(watch.seen.length, 0)
    assert.equal(looks.root.parent, null)
  }
  watch.dispose()
  assert.equal(scene.children.length, 0)
}
const allBack = (): void => assert.deepEqual([SiegeBossFight.prototype.hurt, SiegeBoss.prototype.update, SiegeBoss.prototype.dispose, Stage3.prototype.strike, DefenseArena.prototype.hurt], [own.hurt, own.update, own.dispose, own.strike, own.arena], 'all is put back')
allBack()

// ---- the plugin in a raid, with the champion of its second wave ----
{
  const layout = starterBaseLayout('flame', 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  const cards = new Proxy({}, { get: (_t, k) => (k === 'count' ? (n: number) => n : () => undefined) }) as CityDefenseOptions['cards']
  const raid = new CityDefense({ faction: 'flame', layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction: 'flame', seed: 1, textureSize: 64 }), cards })
  let there: CityDefense | null = null
  const ctx = { mode: 'city', scene, hook: (n: string) => (n === 'cityRaid' ? there : null) } as unknown as FeatureContext
  const off = plugin.mount!(ctx) as () => void
  plugin.update!(ctx, DT)
  assert.equal(running(), null, 'nothing is loaded without a raid')
  scene.add(raid.group)
  there = raid
  for (let i = 0; i < 400 && !running(); i++) {
    plugin.update!(ctx, DT)
    await new Promise<void>((go) => setTimeout(go, 5))
  }
  const watch = running()!
  plugin.update!(ctx, DT)
  assert.ok(raid.group.getObjectByName('boss-weakpoint'), 'made before anybody comes')
  const s = new SiegeChampions(raid)
  assert.ok(Object.hasOwn(raid, 'struck'), 'throws from its walls are listened to')
  const FRAME = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }
  const phase = (): string => raid.raid.phase
  const run = (t: number, sweep = true): void => {
    for (; t > 0; t -= 0.05) {
      if (sweep) for (const r of raid.raid.living) if (r !== s.proxy) raid.raid.hurt(r.id, { damage: 1e5 })
      raid.update(0.05, FRAME)
      plugin.update!(ctx, 0.05)
    }
  }
  raid.raid.sound()
  run(1)
  while (phase() === 'wave') run(0.25)
  raid.raid.sound()
  run(4, false)
  assert.ok(s.proxy, 'it has joined its wave')
  let open = 0
  let shut = 0
  for (let i = 0; i < 1200 && phase() === 'wave'; i++) {
    run(0.05)
    const w = watch.info()[0]
    if (!w) continue
    if (w.left > 0) {
      open++
      assert.ok(w.state === 'recover' || w.state === 'broken')
    } else shut++
  }
  assert.equal(watch.seen[0]?.looks.faction, RAIDERS.flame)
  assert.ok(open > 40 && shut > open, `open for ${open} ticks of ${open + shut}`)
  // the raid is left
  there = null
  plugin.update!(ctx, DT)
  assert.equal(raid.group.getObjectByName('boss-weakpoint'), undefined)
  assert.ok(!Object.hasOwn(raid, 'struck'))
  off()
  assert.equal(running(), null)
  allBack()
  s.dispose()
  raid.dispose()
  scene.clear()
}

// ---- memory: the motion graph as motion-graph.test.ts counts it, with a champion's weak point at work in every tick ----
{
  const actor = new TestHero(fighter('air'), false)
  const { body: rig, place } = actor.drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  actor.frame(1)
  delete (rig as Partial<typeof rig>).update
  const watch = new WeakPointWatch()
  const boss = new SiegeBoss({ scene, faction: 'gale', x: 0, z: 0, detail: 'low' })
  boss.update(DT, [])
  const attack = boss.fight.attacks[1]
  // (the champion's own tick is left out: only what is ours is counted)
  const step = (watch as unknown as { step(b: SiegeBoss, dt: number): void }).step.bind(watch)
  watch.seen[0].looks.primed = true
  const TICKS = 900
  let shown = 0
  const run = (on: boolean): void => {
    for (let i = 0; i < TICKS; i++) {
      if (on) {
        const f = boss.fight
        f.attack = attack
        f.state = i % 150 < 70 ? 'recover' : 'walk'
        f.t = (i % 150) * DT
        step(boss, DT)
        if (watch.seen[0].point.show > 0) shown++
      }
      actor.state.speed = input.vz = 3.5 + 2 * Math.sin(i / 40)
      place.z += DT * actor.state.speed
      rig.graph.update(DT, input, place)
    }
  }
  const { process: node } = globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }
  const cost = (on: boolean): number => {
    for (let i = 0; i < 12; i++) run(on)
    const kept: number[] = []
    // (the garbage man may come round in any one stretch: the middle one of several counts)
    for (let k = 0; k < 15; k++) {
      const heap = node.memoryUsage().heapUsed
      run(on)
      kept.push((node.memoryUsage().heapUsed - heap) / TICKS)
    }
    return kept.sort((x, y) => x - y)[7]
  }
  const alone = cost(false)
  const bytes = cost(true)
  assert.ok(shown > TICKS * 27 * 0.4, 'it was open much of the time')
  assert.ok(bytes > 0 && bytes < BUDGET, `${bytes} bytes a tick`)
  boss.dispose()
  watch.dispose()
  console.log(`boss-weakpoint-telegraphs: ok. Motion graph ${alone.toFixed(0)}, with the weak point ${bytes.toFixed(0)} bytes a tick (limit ${BUDGET})`)
}
allBack()
