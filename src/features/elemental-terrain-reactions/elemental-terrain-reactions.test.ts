// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/elemental-terrain-reactions/elemental-terrain-reactions.test.ts
// The four reactions, the three fights they are in (whole sieges and a raid among them), the plugin, and memory.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { FACTION_IDS, toElement, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, RAIDERS, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { RAID as RULES_OF_RAID } from '../../bases/integration/city-defense/raid.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { simulate } from '../../bases/integration/stage3/simulate.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { KitRunner } from '../../game/kit-run.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { MoveRunner, makeField } from '../charged-techniques/seam.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { DuelFight, RAID, RaidFight, SIEGE, SiegeFight, type Body, type Door } from './fights.ts'
import { ReactionLooks } from './looks.ts'
import { noteThings } from './moves.ts'
import plugin from './register.ts'
import { FAN, KIND, MUD, PUFFS, REACTIONS, RULES, Reactions, burstPower, inFan, reactionOf, tierFrom, type ReactionId, type Zone } from './rules.ts'
import { FLIES, WAITS } from './shaders.ts'

const DT = 1 / 60
const PAIR: Readonly<Record<ReactionId, readonly [FactionId, FactionId]>> = { steam: ['tide', 'flame'], squall: ['stone', 'gale'], wildfire: ['flame', 'gale'], mud: ['tide', 'stone'] }
const IDS = Object.keys(PAIR) as ReactionId[]

// ---- which two, and what of it -------------------------------------------------------------------------------------------
for (const id of IDS) {
  const [a, b] = PAIR[id]
  assert.equal(reactionOf(a, b), id)
  assert.equal(reactionOf(b, a), id, 'whichever came first')
  for (const [first, then] of [[a, b], [b, a]] as const) {
    const r = new Reactions()
    assert.equal(r.note(first, 0, 0, 0, 1, 0.6), null, 'one alone does nothing')
    r.step(0.5)
    const z = r.note(then, 1, 1.4, 0, 1, 0.6)!
    assert.equal(z?.id, id, `${first}, then ${then}`)
    assert.ok(z.r >= REACTIONS[id].r[0] && z.r <= REACTIONS[id].r[1] && z.x >= 0 && z.x <= 1.4)
    assert.ok(Math.abs(Math.hypot(z.dx, z.dz) - 1) < 1e-9)
    r.step(REACTIONS[id].life + 0.01)
    assert.equal(r.live, 0, 'brief')
  }
  assert.ok(FLIES[KIND[id]] + WAITS[KIND[id]] <= REACTIONS[id].life, `${id}: nothing flies on after its time`)
  // too far apart, too late, too weak
  const r = new Reactions()
  r.note(a, 0, 0, 0, 1, 0.6)
  assert.equal(r.note(b, 1, 2.1, 0, 1, 0.6), null)
  assert.equal(r.note(b, 1, 1, 0, 1, RULES.least / 2), null)
  assert.equal(r.note(b, 1, NaN, 0, 1, 1), null)
  r.step(RULES.lingers + 0.01)
  r.clear()
  assert.equal(r.note(b, 1, 0, 0, 1, 1), null)
}
for (const f of FACTION_IDS) assert.equal(reactionOf(f, f), null)
assert.equal(reactionOf('stone', 'flame'), null)
assert.equal(reactionOf('tide', 'gale'), null)
{
  // harder is larger
  const of = (p: number): number => {
    const r = new Reactions()
    r.note('tide', 0, 0, 0, 1, p)
    return r.note('flame', 1, 0, 0, 1, p)!.r
  }
  assert.ok(of(1) > of(0.2) && of(1) === REACTIONS.steam.r[1])
  assert.ok(burstPower(2, false) > burstPower(1, false) && burstPower(1, true) < burstPower(1, false) && burstPower(0.1, false) === 0)
  assert.equal(tierFrom('high'), 'high')
  assert.equal(tierFrom(undefined), 'medium')
}
{
  // a minute of everything everywhere, at three frame rates: never more than the pool, none cut short, and as many each time
  const seen: number[] = []
  for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
    const r = new Reactions()
    const ends = new Map<number, number>()
    const last = new Map<ReactionId, number>()
    let [n, before] = [0, -Infinity]
    r.onZone = (z) => {
      n++
      assert.ok((ends.get(z.slot) ?? -1) <= r.now, 'a zone is never cut short')
      ends.set(z.slot, z.until)
      assert.ok(r.now - before >= RULES.gap && r.now - (last.get(z.id) ?? -9) >= RULES.rest - 1e-9)
      last.set(z.id, r.now)
      before = r.now
    }
    let next = 0
    for (let k = 0; k < 60 / dt; k++) {
      r.step(dt)
      if (r.now < next - 1e-6) continue
      next += 0.1
      const i = Math.round(next * 10)
      r.note(FACTION_IDS[i % 4], (i % 2) as 0 | 1, Math.sin(i * 2.4) * 5, Math.cos(i * 1.7) * 5, 1.5, 0.6)
      assert.ok(r.live <= RULES.zones)
    }
    seen.push(n)
    assert.ok(IDS.every((id) => r.made[id] > 2), JSON.stringify(r.made))
  }
  assert.ok(Math.max(...seen) - Math.min(...seen) <= 3, `${seen}`)
}
{
  // the fan: once, a beat after it opened, wide to both sides of the way the fire went, never behind it
  const r = new Reactions()
  let fans = 0
  r.onFan = () => void fans++
  r.note('gale', 1, 0, 1, 1, 0.5)
  const z = r.note('flame', 0, 0, 0, 1, 0.5, 0, 4)!
  assert.deepEqual([z.x, z.z, z.dx, z.dz, z.side], [0, 0, 0, 1, 0], 'it starts at the fire and goes the fire\'s way')
  r.step(FAN.at / 2)
  assert.equal(fans, 0)
  for (let i = 0; i < 60; i++) r.step(DT)
  assert.equal(fans, 1)
  assert.ok(FAN.half > 0.75 * 1.4, 'a good deal wider than the game\'s own fans of fire')
  const at = (angle: number, d: number): boolean => inFan(z, Math.sin(angle) * d, Math.cos(angle) * d, 0.5)
  assert.ok(at(0, 4) && at(1.1, 4) && at(-1.1, 4) && !at(1.3, 4) && !at(3.1, 3) && !at(0, z.r + 1) && at(3.1, 0.6))
  // (a single long frame does not lose it)
  r.clear()
  r.note('gale', 1, 0, 1, 1, 0.5)
  r.note('flame', 0, 0, 0, 1, 0.5)
  r.step(2)
  assert.equal(fans, 2)
}
{
  // mud: wet after a moment, set before it is gone, only where there is room, only underfoot
  const r = new Reactions()
  r.note('tide', 0, 0, 0, 1, 0.5)
  const z = r.note('stone', 1, 0, 0, 1, 0.5)!
  assert.ok(r.muddy && !r.mudAt(0, 0))
  let wet = 0
  for (let t = 0; t < 5; t += DT) {
    r.step(DT)
    if (r.mudAt(0, 0)) wet += DT
    assert.ok(!r.mudAt(z.r + 0.1, 0))
  }
  assert.ok(wet > 2.5 && wet < 3.5, `${wet}`)
  assert.ok(!r.muddy)
  r.room = () => 0
  r.note('tide', 0, 0, 0, 1, 0.5)
  assert.equal(r.note('stone', 1, 0, 0, 1, 0.5), null, 'no mud in a wall')
}

// ---- the player's own moves ----------------------------------------------------------------------------------------------
{
  const thing = { kind: 'wall', el: 'water', by: 1, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, half: 1.5, r: 0.4, len: 0, pt: 0.5, phase: 'hold', boost: null }
  const told = (...t: object[]): Reactions => {
    const r = new Reactions()
    noteThings(t.map((o) => ({ ...thing, ...o })) as never, (by) => (by === 1 ? 0 : 1), r)
    return r
  }
  assert.equal(told({}, { el: 'earth', x: 1, by: 2 }).made.mud, 1)
  assert.equal(told({}, { el: 'fire', x: 1, by: 2, phase: 'end' }).made.steam, 0, 'what is on its way out')
  assert.equal(told({}, { el: 'fire', x: 1, kind: 'orb' }).made.steam, 0, 'what is still in the hand')
  assert.equal(told({}, { el: 'fire', x: 1, kind: 'orb', vx: 9 }).made.steam, 1, 'what has been thrown')
  assert.equal(told({}, { el: 'fire', y: 4 }).made.steam, 0, 'what is over everybody\'s head')
  assert.equal(told({ z: 6 }, { el: 'fire', kind: 'jet', len: 7 }).made.steam, 1, 'along a stream, not only at its foot')
  const r = told({ el: 'fire', kind: 'bolt', vx: 10 }, { el: 'air', x: 1, by: 2 })
  assert.deepEqual([r.zones[0].id, r.zones[0].dx, r.zones[0].side], ['wildfire', 1, 0])
}

// ---- the Duel --------------------------------------------------------------------------------------------------------------
const who = (id: number, role: string, faction: Body['faction'], x: number, z: number, y = 0): Body => ({ id, role, faction, x, z, alive: true, slowT: 0, mv: { y } })
const blows: { to: number; by: number; damage: number }[] = []
const doorOf = (...units: Body[]): Door => ({ units: () => units, foe: (a, b) => a !== b, hit: (v, c, damage) => void blows.push({ to: v.id, by: c.id, damage }) })
{
  const [me, foe] = [who(1, 'player', 'fire', 0, 0), who(2, 'captain', 'air', 0, 3)]
  const d = new DuelFight(doorOf(me, foe), () => null)
  d.burst('air', 0, 9, 2, 1.5, false, 0)
  d.burst('fire', 0, 0.5, 2, 1.5, false, 0)
  assert.equal(d.reactions.live, 0, 'up in the air it has not met the ground')
  d.burst('air', 0, 0.5, 2, 1.5, false, 0)
  assert.equal(d.reactions.made.wildfire, 1)
  for (let i = 0; i < 60; i++) d.step(DT)
  assert.deepEqual(blows, [{ to: 2, by: 1, damage: FAN.damage }], 'one lick, on the foe, not on whose fire it is')
  // the other way about it is the player who burns
  blows.length = 0
  const [m2, f2] = [who(1, 'player', 'air', 0, 3), who(2, 'captain', 'fire', 0, 0)]
  const e = new DuelFight(doorOf(m2, f2), () => null)
  e.burst('fire', 0, 0.5, 2, 1.5, false, 0)
  e.burst('air', 0, 0.5, 2, 1.5, false, 0)
  for (let i = 0; i < 60; i++) e.step(DT)
  assert.deepEqual(blows, [{ to: 1, by: 2, damage: FAN.damage }])
}
{
  const [me, foe, high] = [who(1, 'player', 'water', 0, 0), who(2, 'captain', 'earth', 0, 1), who(3, 'captain', 'earth', 0, 0.5, 1)]
  const d = new DuelFight(doorOf(me, foe, high), () => null)
  d.burst('water', 0, 0.2, 0.5, 1.5, false, 0)
  d.burst('earth', 0, 0.2, 0.5, 1.5, false, 0)
  for (let i = 0; i < 60; i++) d.step(DT)
  assert.ok(me.slowT > 0 && foe.slowT > 0, 'mud knows no sides')
  assert.equal(high.slowT, 0, 'over it nobody is slowed')
  for (const b of [me, foe]) b.slowT = 0
  for (let i = 0; i < 300; i++) d.step(DT)
  me.slowT = 0
  d.step(DT)
  assert.equal(me.slowT, 0, 'dry again')
}

// ---- Attack and Defend at the War Gate -------------------------------------------------------------------------------------
{
  // whole sieges, the computer on both sides, with and without the feature: it runs to an end and nothing breaks
  const steering = yukaSteering(YUKA as unknown as YukaLib)
  const said: string[] = []
  for (const [a, d] of [['flame', 'tide'], ['tide', 'stone'], ['gale', 'flame'], ['stone', 'gale']] as const) {
    let f: SiegeFight | null = null
    const step = SiegeMatch.prototype.step
    SiegeMatch.prototype.step = function (dt) {
      step.call(this, dt)
      f ??= new SiegeFight(this, () => null, () => 0)
      f.step(dt)
    }
    let r
    try {
      r = simulate(a, d, 24, 800, { steering })
    } finally {
      SiegeMatch.prototype.step = step
    }
    const { made } = f!.reactions
    const id = reactionOf(a, d)!
    const bare = simulate(a, d, 24, 800, { steering })
    said.push(`${id} ${made[id]} (${r.r.stage1Time.toFixed(0)} s, without ${bare.r.stage1Time.toFixed(0)})`)
    assert.ok(made[id] > 0, `${a} v ${d}: ${JSON.stringify(made)}`)
    // (a trap has an element of its own, so a third one can come into it)
    for (const o of IDS) assert.ok(made[o] <= f!.reactions.now / RULES.rest + 1, JSON.stringify(made))
    assert.ok(r.r.stage1Time > 20)
  }
  console.log(`sieges: ${said.join(', ')}`)
}
{
  const m = new SiegeMatch({ seed: 7, attacker: 'flame', defender: 'gale', attackers: [], defenders: [], wallLevel: 3, turretLevel: 3, player: 'attacker', trophies: { attack: 800, defend: 800 }, steering: yukaSteering(YUKA as unknown as YukaLib) })
  Object.defineProperty(m, 'stage', { value: 'outer' })
  m.hero = { x: 0, z: -6, yaw: 0, up: true }
  const f = new SiegeFight(m, () => null, () => 0)
  const soldier = { id: 40, x: 0, z: 0, r: 0.5 }
  const wall = { id: 41, x: 0, z: 2, r: 3, thing: true }
  const struck: unknown[][] = []
  Object.assign(m, { heroTargets: () => [soldier, wall], strikeAt: (...a: unknown[]) => struck.push(a) > 0 })
  f.burst('fire', 0, 0.3, -2, 1.5, false, 0)
  m.events.push({ from: 'turrets', e: { type: 'impact', x: 0, y: 0, z: -2, radius: 2 } } as never)
  f.step(DT)
  assert.equal(f.reactions.made.wildfire, 1, 'a turret\'s wind on the hero\'s fire')
  m.events.length = 0
  for (let i = 0; i < 40; i++) f.step(DT)
  assert.deepEqual(struck.map((s) => s.slice(0, 3)), [['attacker', 40, SIEGE.damage]], 'soldiers burn, stone does not')

  const ids = [...m.bands.values()].flatMap((b) => b.q.members.map((s) => s.id))
  assert.ok(ids.length > 20 && new Set(ids).size === ids.length && ids.every((i) => i >= 0), 'everybody is known by a number of their own')

  // a soldier who walks through mud covers less ground, and is not moved when he stands
  const squad = { x: -3, z: 0, id: 9001 }
  const still = { x: 0.3, z: 0, id: 9002 }
  ;(m.bands as Map<string, unknown>).set('test', { onWall: false, q: { side: 'attack', members: [squad, still] } })
  const r = f.reactions
  r.clear()
  r.note('tide', 0, 0, 0, 1, 1)
  r.note('stone', 1, 0, 0, 1, 1)
  for (let i = 0; i < 40; i++) f.step(DT)
  let slowed = 0
  for (let i = 0; i < 120; i++) {
    const at = squad.x
    squad.x += 3 * DT
    f.step(DT)
    const went = (squad.x - at) / (3 * DT)
    assert.ok(Math.abs(went - 1) < 1e-6 || Math.abs(went - (1 - MUD.slow)) < 1e-6, `${went}`)
    if (went < 0.99) slowed++
  }
  assert.ok(slowed > 40, `${slowed}`)
  assert.deepEqual([still.x, still.z], [0.3, 0])

  // a shell on soldiers, or a move of the hero's, meets their element, on empty ground it meets nobody
  for (const [x, n] of [[60, 0], [still.x, 1]] as const) {
    r.clear()
    m.events.length = 0
    m.events.push({ from: 'turrets', e: { type: 'impact', x, y: 0, z: 0, radius: 2 } } as never)
    const steps = (): void => {
      f.step(DT)
      m.events.length = 0
      for (let i = 0; i < 8; i++) f.step(DT)
    }
    steps()
    assert.equal(r.live, n)
    r.clear()
    f.burst('fire', x, 0.3, 0, 0.8, true, 0)
    steps()
    assert.equal(r.live, 0, 'a bare fist does not')
    f.burst('fire', x, 0.3, 0, 1, false, 0)
    steps()
    assert.equal(r.live, n)
  }
}

// ---- Defend on the walkable city -------------------------------------------------------------------------------------------
assert.deepEqual(RAID.foes, RAIDERS)
assert.equal(RAID.flight, RULES_OF_RAID.torch.flight)
{
  const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
  const frame = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }
  const said: string[] = []
  for (const [faction, ids] of [['tide', ['steam']], ['gale', ['wildfire', 'squall']], ['flame', ['steam']]] as const) {
    const layout = starterBaseLayout(faction, 1)
    const materials = new Map<string, THREE.Material>()
    buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined
      if (m) materials.set(m.name, m)
    })
    const d = new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
    const f = new RaidFight(d)
    // (the drawer's cannons tile: the faction's own shells)
    d.walls.give('man-cannons')
    let t = 0
    for (; t < 60; t += 1 / 20) {
      if (d.raid.phase !== 'wave') d.raid.sound()
      d.update(1 / 20, frame)
      f.step(1 / 20)
    }
    for (const id of ids) assert.ok(f.reactions.made[id] > 0, `${faction}: ${JSON.stringify(f.reactions.made)}`)
    said.push(`${faction} ${ids.map((id) => `${id} ${f.reactions.made[id]}`).join(' ')} in a minute`)
    // mud slows and burns nobody; fanned fire burns
    const r = d.raid.living[0]
    if (r) {
      const hp = r.hp
      f.reactions.clear()
      f.reactions.note('tide', 0, r.x, r.z, 1, 1)
      f.reactions.note('stone', 1, r.x, r.z, 1, 1)
      for (let i = 0; i < 20; i++) f.step(1 / 20)
      assert.equal(r.hp, hp)
      assert.ok((r as unknown as { slow: number }).slow > 0, 'a raider in mud is slowed')
    }
    const now = f.reactions.now
    f.step(0)
    assert.equal(f.reactions.now, now, 'the raid stands still, and so does this')
    d.dispose()
  }
  console.log(`raids: ${said.join(', ')}`)
}

// ---- how it is drawn -------------------------------------------------------------------------------------------------------
{
  const scene = new THREE.Scene()
  const looks = new ReactionLooks(scene, () => 0, 'high')
  assert.equal(scene.children.length, 2)
  assert.ok(!looks.puffs.visible && !looks.mud.visible, 'nothing is drawn while nothing lies there')
  const r = new Reactions()
  r.onZone = (z: Zone) => looks.show(z)
  const thrown = (): number => {
    const a = looks.puffs.geometry.getAttribute('aPuff')
    let n = 0
    for (let i = 0; i < PUFFS.high; i++) n += a.getY(i)
    return n
  }
  r.note('tide', 0, 0, 0, 1, 1)
  r.note('flame', 1, 0, 0, 1, 1)
  looks.draw(r.now)
  assert.ok(looks.puffs.visible && !looks.mud.visible)
  assert.equal(thrown(), PUFFS.high)
  r.step(REACTIONS.steam.life)
  looks.draw(r.now)
  assert.ok(!looks.puffs.visible)
  // fewer while frames run late, on a small phone, and with Reduce motion
  looks.show(r.zones[0], 0.5)
  assert.equal(thrown(), PUFFS.high / 2)
  looks.tier = 'low'
  looks.show(r.zones[0])
  assert.equal(thrown(), PUFFS.low)
  const calm = new ReactionLooks(scene, () => 0, 'high', true)
  calm.show(r.zones[0])
  assert.equal((calm.puffs.geometry.getAttribute('aPuff').array as Float32Array).filter((_, i) => i % 4 === 1 && i < PUFFS.high * 4).reduce((n, v) => n + v, 0), PUFFS.high / 2)
  // both programs can be put together from this three.js
  for (const m of [looks.puffs.material, looks.mud.material]) {
    const lib = m instanceof THREE.MeshLambertMaterial ? THREE.ShaderLib.lambert : THREE.ShaderLib.standard
    m.onBeforeCompile({ uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as never, null as never)
  }
  looks.dispose()
  calm.dispose()
  assert.equal(scene.children.length, 0)
}

// ---- the plugin ------------------------------------------------------------------------------------------------------------
{
  const own = { step: MoveRunner.prototype.step, update: KitRunner.prototype.update, clear: KitRunner.prototype.clear }
  const stub = { step: () => undefined, update: () => undefined, clear: () => undefined }
  MoveRunner.prototype.step = stub.step
  KitRunner.prototype.update = stub.update as never
  KitRunner.prototype.clear = stub.clear
  const scene = new THREE.Scene()
  const state = { scene, mode: 'menu', phase: 'menu', element: 'water', paused: false, camera: new THREE.PerspectiveCamera(), player: () => null,
    renderer: { getRenderTarget: () => null, setRenderTarget() {}, compile() {} },
    hook: (n: string) => ({ perfInfo: { tier: 'medium' }, duelInfo: { active: true }, cityInfo: {} } as Record<string, unknown>)[n] ?? null }
  const ctx = state as unknown as FeatureContext
  const undo = plugin.mount!(ctx) as () => void
  const [me, foe] = [who(1, 'player', 'water', 0, 0), who(2, 'captain', 'fire', 0, 2)]
  const world = makeField()
  const runner = Object.assign(Object.create(MoveRunner.prototype), { world, bodies: [], sides: [] }) as MoveRunner
  const kit = Object.assign(Object.create(KitRunner.prototype), { host: doorOf(me, foe) }) as KitRunner
  const tick = (): void => {
    kit.update(DT)
    runner.step(DT)
    plugin.update!(ctx, DT)
  }
  const at = { get fight() { return (plugin as unknown as { fight: DuelFight | null }).fight }, get looks() { return (plugin as unknown as { looks: ReactionLooks | null }).looks } }
  tick()
  assert.ok(!at.fight, 'nothing in the menu')
  for (const mode of ['trial', 'trial2', 'conquest']) {
    Object.assign(state, { mode, phase: 'play' })
    tick()
    assert.ok(!at.fight, mode)
  }
  state.mode = 'duel'
  tick()
  assert.ok(at.fight instanceof DuelFight && scene.children.length === 2)
  const wall = (el: string, by: number, x: number): object => ({ kind: 'wall', el, by, x, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, half: 1.5, r: 0.4, len: 0, pt: 0.5, phase: 'hold', boost: null })
  world.things.push(wall('water', 1, 0) as never, wall('fire', 2, 1) as never)
  for (let i = 0; i < 12; i++) tick()
  assert.equal(at.fight!.reactions.made.steam, 1)
  assert.ok(at.looks!.puffs.visible)
  kit.clear()
  assert.ok(at.fight!.reactions.live === 0 && !at.looks!.puffs.visible, 'a new round begins on clean ground')

  // ---- memory: the motion graph as motion-graph.test.ts counts it, with the plugin at work in every tick
  const hero = new TestHero(fighter('air'), false)
  const { body: rig, place } = hero.drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  hero.frame(1)
  delete (rig as Partial<typeof rig>).update
  const FIGHT = 900
  const run = (a: FactionId, b: FactionId, on = true): void => {
    Object.assign(world.things[0], { el: toElement(a) })
    Object.assign(world.things[1], { el: toElement(b) })
    for (let i = 0; i < FIGHT; i++) {
      if (on) tick()
      blows.length = 0
      hero.state.speed = input.vz = 3.5 + 2 * Math.sin(i / 40)
      place.z += DT * hero.state.speed
      rig.graph.update(DT, input, place)
    }
  }
  const { process: node } = globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }
  const cost = (a: FactionId, b: FactionId, on = true): number => {
    for (let i = 0; i < 12; i++) run(a, b, on)
    const kept: number[] = []
    // (the garbage man may come round in any one stretch: the middle one of several counts)
    for (let k = 0; k < 15; k++) {
      const heap = node.memoryUsage().heapUsed
      run(a, b, on)
      kept.push((node.memoryUsage().heapUsed - heap) / FIGHT)
    }
    return kept.sort((x, y) => x - y)[7]
  }
  const said = [`alone ${cost('tide', 'flame', false).toFixed(0)}`]
  for (const id of IDS) {
    const { made } = at.fight!.reactions
    const before = made[id]
    const bytes = cost(...PAIR[id])
    said.push(`${id} ${bytes.toFixed(0)}`)
    assert.ok(made[id] - before > 50, `${id} came again and again: ${made[id] - before}`)
    assert.ok(bytes > 0 && bytes < 6000, `${id}: ${bytes} bytes a tick`)
  }
  console.log(`motion graph and plugin, bytes a tick (limit 6,000): ${said.join(', ')}`)

  // an error of ours ends the feature, never the fight
  state.phase = 'end'
  tick()
  assert.ok(!at.fight && scene.children.length === 0, 'gone with the match')
  state.phase = 'play'
  tick()
  assert.ok(at.fight)
  const say = console.error
  let told = 0
  console.error = () => void told++
  Object.assign(kit, { host: { units: () => { throw new Error('test') } } })
  at.fight!.reactions.note('tide', 0, 0, 0, 1, 1)
  at.fight!.reactions.note('stone', 0, 0, 0, 1, 1)
  Object.assign(at.fight!, { door: (kit as unknown as { host: Door }).host })
  kit.update(DT)
  kit.update(DT)
  console.error = say
  assert.equal(told, 1)
  assert.ok(!at.fight && scene.children.length === 0)
  undo()
  assert.equal(MoveRunner.prototype.step, stub.step)
  assert.equal(KitRunner.prototype.update, stub.update)
  assert.equal(KitRunner.prototype.clear, stub.clear)
  Object.assign(MoveRunner.prototype, { step: own.step })
  Object.assign(KitRunner.prototype, { update: own.update, clear: own.clear })
}
console.log('elemental-terrain-reactions ok')
