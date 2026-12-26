// The siege engines: how a trebuchet warns before it strikes and that only the marked ground is struck, what intercepting an
// engine does, that they stand in both sieges and in the raid, that nothing of them is left behind, what a tick costs.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-ram-catapult/siege-ram-catapult.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { waveMen, waveRams } from '../../bases/integration/city-defense/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../bases/integration/stage3/types.ts'
import { generateAiBase } from '../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { wallPart } from '../../bases/siege/walls/index.ts'
import { fakeCity, fakePage } from '../combat-siege/testing.ts'
import type { FeatureContext } from '../types.ts'
import { EngineLooks } from './looks.ts'
import { RAID_TRAIN, RaidTrain, raidTrebuchets } from './raid.ts'
import plugin from './register.ts'
import { RAM, SHOTS, ShotField, TREBUCHET, WARNING, batter, inShot, makeEngine, roll, shotAt, stands, tip, type Shot } from './rules.ts'
import { ENGINE_ID, SiegeTrain, TRAIN } from './siege.ts'

/** Bytes a tick of the feature's own, on top of the siege's: the motion graph's limit is taken for it too. */
const BUDGET = 6000
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const DT = 1 / 30

// ---- a trebuchet: told first, then thrown, and only the marked ground is struck ----
assert.ok(WARNING > 3 && WARNING < 5, `${WARNING} s to get out of the ring`)
assert.equal(new Set(FACTION_IDS.map((f) => `${SHOTS[f].r} ${SHOTS[f].damage} ${SHOTS[f].knock}`)).size, 4, 'no two elements alike')
for (const f of FACTION_IDS) {
  assert.ok(SHOTS[f].r < WARNING * 3, `${f}: walked out of`)
  const seen: string[] = []
  let marked = -1
  let clock = 0
  const e = makeEngine(0, 'trebuchet', [{ x: 0, z: 0 }], 0)
  const mark = { x: 6, z: 40 }
  const spots: number[] = []
  const field = new ShotField(f, {
    aim: (_, s) => { Object.assign(s, mark, { y: 0 }); marked = clock; spots.push(s.x); return true },
    ground: () => 0,
    release: () => void seen.push('release'),
    land: (s) => {
      seen.push('land')
      assert.ok(Math.abs(clock - marked - WARNING) < 0.1, `${f}: ${(clock - marked).toFixed(2)} s after the mark`)
      assert.ok(s.x === spots[spots.length - 1] && inShot(s, s.x, 40 + s.r - 0.1) && !inShot(s, s.x, 40 + s.r + 0.1) && !inShot(s, mark.x, 40), 'its ring and no more')
    },
    burn: () => void seen.push('burn'),
  })
  const at = { x: 0, y: 0, z: 0 }
  let high = 0
  let last = -1
  for (; clock < 13; clock += DT) {
    const was = field.list.find((s) => s.state === 'told' || s.state === 'air')
    const spot = was && { x: was.x, z: was.z }
    // (whoever is aimed at runs off: the ring stays where it was told)
    mark.x += DT * 6
    field.work(e, DT)
    field.step(DT)
    if (was && spot && was.state !== 'idle') assert.ok(was.x === spot.x && was.z === spot.z, 'a mark does not follow')
    if (seen.length === 1 && was?.state === 'air') {
      shotAt(was, at)
      high = Math.max(high, at.y)
      if (last >= 0) assert.ok(Math.hypot(at.x - e.x, at.z - e.z) > last - 0.01, 'it only comes nearer')
      last = Math.hypot(at.x - e.x, at.z - e.z)
    }
  }
  assert.deepEqual(seen.slice(0, 2), ['release', 'land'])
  assert.equal(seen.filter((q) => q === 'burn').length > 0, f === 'flame', 'only fire goes on burning')
  assert.ok(high > 9, `a high bow: ${high.toFixed(1)} m`)
}
{
  // its arm is wound down behind it and lets go high up; broken before that, the ground is safe again
  const e = makeEngine(0, 'trebuchet', [{ x: 0, z: 0 }], 0)
  const p = { x: 0, y: 0, z: 0 }
  e.arm = 0
  tip(e, p)
  assert.ok(p.y < 1 && p.y > 0 && p.z < -3, `wound down ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`)
  e.arm = 1
  tip(e, p)
  assert.ok(p.y > 7)
  let landed = 0
  const field = new ShotField('tide', { aim: () => true, ground: () => 0, release: () => undefined, land: () => void landed++, burn: () => undefined })
  for (let t = 0; t < TREBUCHET.wind + 0.5; t += DT) field.work(e, DT)
  assert.equal(field.list.filter((s) => s.state === 'told').length, 1)
  field.drop(e)
  for (let t = 0; t < 4; t += DT) field.step(DT)
  assert.ok(landed === 0 && field.list.every((s) => s.state === 'idle'))
}

// ---- a ram: along its road, then blow after blow ----
{
  const e = makeEngine(0, 'ram', [{ x: 0, z: -30 }, { x: 4, z: -10 }, { x: 0, z: 0 }], 0)
  let t = 0
  for (; !roll(e, DT); t += DT) assert.ok(t < 30)
  assert.ok(e.x === 0 && e.z === 0 && Math.abs(t - (Math.hypot(4, 20) + Math.hypot(4, 10)) / RAM.speed) < 0.1)
  let blows = 0
  for (t = 0; t < 20; t += DT) if (batter(e, DT)) blows++
  assert.ok(blows >= 6 && blows <= 8, `${blows} blows in 20 s`)
  assert.ok(RAM.every * (1 / RAM.blow) > 45, 'one ram alone does not take a gate in less than three quarters of a minute')
}

// ---- in the War Gate's sieges ----
const siegeOf = (attacker: FactionId, defender: FactionId, player: SiegeSide): SiegeMatch => {
  const base = generateAiBase(1200, 24, defender)
  const army = generateAiBase(1200, 101, attacker)
  const m = new SiegeMatch({
    seed: 24, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: 1200, defend: 1200 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  m.begin()
  return m
}

// Attack: the ram is the player's own and takes a share of the gate; two trebuchets stand before the wall and throw at the hero
{
  const m = siegeOf('tide', 'stone', 'attacker')
  const own = { heroTargets: m.heroTargets, strikeAt: m.strikeAt }
  const train = new SiegeTrain(m, 'attacker')
  const { figures } = train
  assert.equal(train.faction, 'stone')
  const [a, b] = train.engines
  assert.ok(a.kind === 'trebuchet' && b.kind === 'trebuchet' && a.z < FACE - 5 && a.z > FACE - 15 && a.x * b.x < 0, 'before the wall, one to a side')
  const hero = { x: 0, z: FACE - 32, yaw: 0, up: true }
  m.hero = hero
  let hits = 0
  let bursts = 0
  m.onHero = (damage) => { if (damage === SHOTS.stone.damage * TRAIN.hero) hits++ }
  let t = 0
  const run = (s: number, each?: () => void): void => {
    for (const to = t + s; t < to && m.stage === 'outer'; t += DT) {
      m.step(DT)
      train.step(DT)
      each?.()
      for (const { from, e } of m.events) if (from === 'traps' && e.type === 'burst') bursts++
      m.events.length = 0
    }
  }
  run(38)
  const ram = train.engines.find((e) => e.kind === 'ram')!
  assert.ok(ram && ram.blows > 0 && train.gate > 0.04, `${ram.blows} blows, ${(train.gate * 100).toFixed(0)}% of the gate`)
  assert.ok(Math.abs(ram.z - (FACE - RAM.stop)) < 0.01 && wallPart(m.walls, 'war-gate')!.hp < wallPart(m.walls, 'war-gate')!.maxHp * 0.96)
  assert.ok(hits >= 2 && bursts >= 2, `${hits} on a hero who stands still`)
  // a hero who leaves each ring is not touched by them
  hits = 0
  const thrown = a.thrown + b.thrown
  run(25, () => { for (const s of train.shots.list) if (s.state !== 'idle' && inShot(s, hero.x, hero.z, 1)) hero.x += (hero.x >= s.x ? 1 : -1) * 6 * DT })
  assert.ok(a.thrown + b.thrown > thrown)
  assert.equal(hits, 0, 'whoever walks out of the ring is safe')
  // the hero's fists find the enemy's, not their own
  const ids = (side: SiegeSide): number[] => m.heroTargets(side).filter((q) => q.id >= ENGINE_ID).map((q) => q.id - ENGINE_ID)
  assert.deepEqual(ids('attacker'), [a, b].filter(stands).map((e) => e.index))
  assert.ok(ids('defender').every((i) => train.engines[i].kind === 'ram'))
  assert.ok(!m.strikeAt('defender', ENGINE_ID + a.index, 1e5, 0, 0, 0) && stands(a), 'its own side does not strike it')
  const solid: { x: number; z: number; r: number }[] = []
  train.solids(solid)
  assert.ok(solid.some((q) => Math.hypot(q.x - a.x, q.z - a.z) < 1.5), 'and it is solid')
  const key = m.solidsKey
  assert.ok(m.strikeAt('attacker', ENGINE_ID + a.index, 1e5, 0, 0, 0))
  assert.ok(a.state === 'down' && !a.shot && m.solidsKey !== key && !ids('attacker').includes(a.index) && train.beaten.trebuchet === 1)
  run(8)
  assert.equal(a.state, 'gone')
  assert.ok(train.figures === figures && !figures.some((q) => q.squad === `engine-${a.index}`), 'its crew too')
  train.dispose()
  assert.ok(m.heroTargets === own.heroTargets && m.strikeAt === own.strikeAt && !figures.length, 'the match has its own again')
}

// Defend: rams and trebuchets come in waves; a ram broken on the road never reaches the gate
{
  const m = siegeOf('gale', 'flame', 'defender')
  const train = new SiegeTrain(m, 'defender')
  m.hero = { x: 30, z: FACE - 20, yaw: 0, up: true }
  let t = 0
  let guns = 0
  const run = (s: number): void => {
    for (const to = t + s; t < to && m.stage === 'outer'; t += DT) {
      m.step(DT)
      train.step(DT)
      for (const { from, e } of m.events) if (from === 'siege' && e.type === 'thrown') guns++
      m.events.length = 0
    }
  }
  assert.equal(train.engines.length, 0)
  run(9)
  assert.deepEqual(train.engines.map((e) => e.kind), ['ram', 'trebuchet'], 'both with the first wave')
  const ram = train.engines[0]
  assert.ok(ram.kind === 'ram' && ram.state === 'rolling' && ram.z < FACE - 40, 'on its road')
  assert.ok(m.heroTargets('defender').some((q) => q.id === ENGINE_ID))
  for (let i = 0; i < 40 && stands(ram); i++) m.strikeAt('defender', ENGINE_ID, 40, 3, 0, 0)
  assert.equal(ram.state, 'down')
  run(20)
  assert.ok(ram.blows === 0 && train.gate === 0, 'intercepted')
  run(55)
  const trebs = train.engines.filter((e) => e.kind === 'trebuchet')
  assert.ok(trebs.length === 2 && trebs[0].z < FACE - 25 && train.wave === 3, `${trebs.length} at ${t.toFixed(0)} s`)
  assert.ok(guns > 5 && train.engines.some((e) => e !== ram && e.hp < e.maxHp), `the wall's guns fire on them: ${guns}`)
  // the wall open, nobody serves them any more
  while (m.stage === 'outer' && !m.result) {
    for (const q of m.heroTargets('attacker').filter((k) => k.thing && k.tall === 7)) m.strikeAt('attacker', q.id, 5000, 0, 0, 0)
    m.step(DT)
  }
  train.step(DT)
  assert.ok(!train.engines.some(stands) && train.shots.list.every((s) => s.state === 'idle'))
  train.dispose()
}

// ---- in the raid on the city ----
assert.deepEqual([[1, 2, 3].map((w) => raidTrebuchets(w, 3)), [1, 2, 3, 4, 5].map((w) => raidTrebuchets(w, 5))], [[0, 1, 2], [0, 1, 1, 1, 2]])
fakePage()
{
  const { defense: d, frame, walker } = fakeCity('stone')
  const before = d.update
  const train = new RaidTrain(d)
  const landed: Shot[] = []
  train.onLand = (s) => void landed.push(s)
  walker.z = 58
  // (everybody else out of the way until the second wave)
  for (let t = 0; t < 400 && !train.engines.length; t += DT) {
    for (const r of d.raid.living) if (r.z < 70) r.hp = 0
    frame(DT)
  }
  const [e] = train.engines
  assert.ok(e && d.raid.wave === 2, 'with the second wave')
  assert.ok(d.raid.remaining <= waveMen(2) + waveRams(2) + 1 - RAID_TRAIN.crew, 'served by men of its own wave')
  const proxy = d.raid.raiders.find((r) => r.id === RAID_TRAIN.id)!
  assert.ok(d.raid.living.includes(proxy), 'found by whoever looks for raiders')
  for (let t = 0; t < 40 && !landed.length; t += DT) {
    proxy.hp = RAID_TRAIN.hp
    for (const r of d.raid.living) if (r !== proxy && r.z < 70) r.hp = 0
    frame(DT)
  }
  assert.ok(landed.length > 0 && Math.abs(e.z - RAID_TRAIN.stand) < 0.1, 'it throws from its place')
  assert.ok(proxy.x === e.x && proxy.z === e.z)
  proxy.hp = 0
  frame(DT)
  assert.ok(e.state === 'down' && train.beaten === 1, 'broken by whatever breaks a raider')
  for (let t = 0; t < 12; t += DT) frame(DT)
  assert.ok(!d.raid.raiders.includes(proxy))
  train.dispose()
  assert.equal(d.update, before, 'the raid has its own again')
  d.dispose()
}

// ---- seen: a mesh a part, one timber, no light, and nothing of it left ----
{
  const looks = new EngineLooks('flame', 'gale', () => 0)
  const meshes = looks.group.children as THREE.InstancedMesh[]
  assert.ok(meshes.length === 8 && meshes.every((o) => o.isInstancedMesh && o.count === 0 && !o.frustumCulled), 'ready from the first frame, and empty')
  assert.equal(new Set(meshes.map((o) => o.material)).size, 4)
  let tris = 0
  for (const o of meshes) {
    const at = o.geometry.getAttribute('position')
    for (let i = 0; i < at.count; i++) assert.ok(Number.isFinite(at.getX(i) + at.getY(i) + at.getZ(i)))
    tris += (o.geometry.index?.count ?? at.count) / 3
  }
  assert.ok(tris < 4000, `${tris} triangles, one of each`)
  const ram = makeEngine(0, 'ram', [{ x: 0, z: 0 }], 0)
  const treb = makeEngine(1, 'trebuchet', [{ x: 9, z: 0 }], 0)
  const field = new ShotField('flame', { aim: (_, s) => { s.z = 30; return true }, ground: () => 0, release: () => undefined, land: () => undefined, burn: () => undefined })
  for (let t = 0; t < TREBUCHET.wind + TREBUCHET.tell + 1; t += DT) field.work(treb, DT)
  looks.update(DT, [ram, treb], field)
  const n = Object.fromEntries(meshes.map((o) => [o.name, o.count]))
  assert.deepEqual(n, { 'ram-carriage': 1, 'ram-log': 1, 'trebuchet-frame': 1, 'trebuchet-arm': 1, 'trebuchet-weight': 1, 'siege-shots': 1, 'siege-fills': 1, 'siege-rings': 1 })
  ram.state = treb.state = 'gone'
  field.clear()
  looks.update(DT, [ram, treb], field)
  assert.ok(meshes.every((o) => o.count === 0))
  const scene = new THREE.Scene()
  scene.add(looks.group)
  looks.dispose()
  assert.equal(scene.children.length, 0)
}

// ---- the plugin puts everything back ----
{
  assert.equal(plugin.id, 'siege-ram-catapult')
  const was = Stage3.prototype.circles
  const ctx = { scene: new THREE.Scene(), hook: () => null, mode: 'menu', paused: false } as unknown as FeatureContext
  const undo = plugin.mount!(ctx)
  assert.ok(Stage3.prototype.circles !== was)
  plugin.update?.(ctx, DT)
  ;(undo as () => void)()
  assert.equal(Stage3.prototype.circles, was)
}

// ---- what a tick makes and takes ----
{
  const m = siegeOf('flame', 'stone', 'attacker')
  const train = new SiegeTrain(m, 'attacker')
  const looks = new EngineLooks('stone', 'flame', () => 0)
  m.hero = { x: 0, z: FACE - 30, yaw: 0, up: true }
  m.onHero = () => undefined
  for (let t = 0; t < 40; t += DT) {
    m.step(DT)
    train.step(DT)
    m.events.length = 0
  }
  // (the match itself stands still meanwhile: only the engines are measured, all of them at work)
  const gate = wallPart(m.walls, 'war-gate')!
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      gate.hp = gate.maxHp
      for (const e of train.engines) if (stands(e)) e.hp = e.maxHp
      train.step(DT)
      looks.update(DT, train.engines, train.shots)
      m.events.length = 0
    }
  }
  run(5000)
  assert.ok(train.engines.filter(stands).length >= 3)
  gc?.()
  const before = node!.memoryUsage().heapUsed
  const t0 = performance.now()
  run(900)
  const ms = (performance.now() - t0) / 900
  const bytes = (node!.memoryUsage().heapUsed - before) / 900
  assert.equal(m.stage, 'outer')
  if (gc) assert.ok(bytes > 0 && bytes < BUDGET, `${bytes.toFixed(0)} bytes a tick`)
  assert.ok(ms < 0.5, `${ms} ms a tick`)
  console.log(`a tick: ${bytes.toFixed(0)} bytes (limit ${BUDGET}), ${ms.toFixed(3)} ms`)
}
console.log('siege-ram-catapult: ok')
