// The medic tents: who recovers, how fast and when not; that they stand on free ground in every siege and in the raid, and
// are walked round; that Regroup and Recall bring the wounded to them; what is left behind, and what a tick costs.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-medic-tents/siege-medic-tents.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { FACE, buildingBoxes } from '../../bases/integration/stage3/ground.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../bases/integration/stage3/types.ts'
import { generateAiBase } from '../../bases/matchmaking/ai-bases/index.ts'
import { isOpen } from '../../bases/siege/field/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { fakeCity, fakePage } from '../combat-siege/testing.ts'
import type { FeatureContext } from '../types.ts'
import { GLINTS, TentLooks } from './looks.ts'
import { RaidTents } from './raid.ts'
import plugin from './register.ts'
import { Patients, TENT, mended, nearestFree, pitch, pushOut, tentAt } from './rules.ts'
import { SiegeTents } from './siege.ts'

/** Bytes a tick of the feature's own: the motion graph's limit is taken for it too. */
const BUDGET = 6000
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const DT = 1 / 30

// ---- the rules ----
{
  let hp = 20
  let t = 0
  for (; hp < 100; t += DT) hp = mended(hp, 100, DT)
  assert.ok(hp === 100 && t > 25 && t < 45, `slowly: ${t.toFixed(0)} s`)
  assert.equal(mended(100, 100, 1), 100)
  assert.equal(mended(0, 100, 1), 0, 'nobody is raised from the dead')
  const tent = pitch({ x: 0, z: 0 }, { x: 0, z: 5 }, 'attacker')
  assert.equal(tent.yaw, 0)
  assert.ok(tentAt([tent], 'attacker', 0, TENT.radius - 0.01) && !tentAt([tent], 'attacker', 0, TENT.radius + 0.01))
  assert.equal(tentAt([tent], 'defender', 1, 1), null, 'only their own')
  for (const p of [{ x: 0, z: 0 }, { x: 0.4, z: -0.3 }]) {
    pushOut([tent], p, 0.4)
    assert.ok(Math.abs(Math.hypot(p.x, p.z) - TENT.solid - 0.4) < 1e-9)
  }
  const near = nearestFree(0, 0, (x) => x > 2.5)!
  assert.ok(near.x > 2.5 && near.x < 4)
  assert.equal(nearestFree(0, 0, () => false), null)
  const p = new Patients()
  for (let i = 0; i < TENT.most + 9; i++) p.add(i, 0, 0)
  assert.equal(p.n, TENT.most)
}

// ---- in the War Gate's sieges ----
const siegeOf = (attacker: FactionId, defender: FactionId, player: SiegeSide, seed = 24): SiegeMatch => {
  const base = generateAiBase(1200, seed, defender)
  const army = generateAiBase(1200, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: 1200, defend: 1200 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  return m
}

for (const defender of FACTION_IDS) for (const seed of [3, 24, 101, 777]) {
  const m = siegeOf('flame', defender, 'attacker', seed)
  const s = new SiegeTents(m)
  const { camp } = m.ground.field
  const of = (side: SiegeSide) => s.tents.filter((t) => t.side === side)
  assert.ok(of('attacker').length === 2 && of('defender').length === 2, `${defender} ${seed}: two a side`)
  for (const t of of('attacker')) assert.ok(isOpen(m.ground.field, t.x, t.z, TENT.solid) && t.z > camp.minZ && t.z < camp.maxZ + 36, 'by the camp, on free ground')
  for (const t of of('defender')) {
    assert.ok(t.z > FACE + 9 && t.z < FACE + 32, 'behind the wall')
    assert.ok(buildingBoxes(m.ground.layout).every((b) => t.x < b.minX - 2 || t.x > b.maxX + 2 || t.z < b.minZ - 2 || t.z > b.maxZ + 2), 'in no house')
  }
  s.dispose()
}

const wound = (m: SiegeMatch, side: 'attack' | 'defend', share: number): void => {
  for (const b of m.bands.values()) if (b.q.side === side) for (const q of b.q.members) q.hp = q.maxHp * share
}
const health = (m: SiegeMatch, side: 'attack' | 'defend'): number => {
  let n = 0
  for (const b of m.bands.values()) if (b.q.side === side) for (const q of b.q.members) n += q.hp
  return n
}

// one soldier by hand: beside their own tent, just struck, up on the wall, by the enemy's tent, too far off
{
  const m = siegeOf('tide', 'stone', 'defender')
  const s = new SiegeTents(m)
  s.step(DT)
  assert.equal(s.patients.n, 0, 'nobody before the fight')
  m.begin()
  const band = [...m.bands.values()].find((b) => b.q.side === 'defend')!
  const q = band.q.members[0]
  const mine = s.tents.find((t) => t.side === 'defender')!
  const theirs = s.tents.find((t) => t.side === 'attacker')!
  const try1 = (x: number, z: number, hitT = 9, lift = 0): number => {
    Object.assign(q, { x, z, hitT, hp: q.maxHp / 2 })
    band.bodies.get(q.id)!.lift = lift
    s.step(1)
    return q.hp / q.maxHp - 0.5
  }
  assert.ok(Math.abs(try1(mine.x + 3, mine.z) - TENT.rate) < 1e-9 && s.patients.n === 1 && mine.busy === 1)
  assert.equal(try1(mine.x + 3, mine.z, 1), 0, 'not right after a blow')
  assert.equal(try1(mine.x + 3, mine.z, 9, 7), 0, 'not from the wall walk')
  assert.equal(try1(theirs.x + 3, theirs.z), 0, 'not at the enemy\'s')
  assert.equal(try1(mine.x + TENT.radius + 1, mine.z), 0)
  assert.equal(s.patients.n + mine.busy, 0)
  s.dispose()
}

// Attack: Regroup brings the squads back to the tent at the turn of the road, and they recover there
{
  const m = siegeOf('tide', 'stone', 'attacker')
  const s = new SiegeTents(m)
  m.begin()
  const run = (sec: number): void => {
    for (let t = 0; t < sec && m.stage === 'outer'; t += DT) {
      m.step(DT)
      s.step(DT)
      m.events.length = 0
      for (const b of m.bands.values()) for (const q of b.q.members) for (const t of s.tents) assert.ok(Math.hypot(q.x - t.x, q.z - t.z) > TENT.solid - 0.05, 'nobody walks through a tent')
    }
  }
  assert.ok(m.command({ command: 'attack-wall' }).ok)
  run(14)
  assert.ok(m.command({ command: 'regroup' }).ok)
  run(16)
  wound(m, 'attack', 0.4)
  const was = health(m, 'attack')
  run(8)
  assert.ok(s.given.attacker > 60, `${s.given.attacker.toFixed(0)} given back`)
  assert.ok(health(m, 'attack') > was)
  s.dispose()
}

// Defend: whoever is in the yard recovers; once the wall is open the medics pack up, and the match has its own again
{
  const m = siegeOf('flame', 'tide', 'defender')
  const own = m.collide
  const s = new SiegeTents(m)
  assert.notEqual(m.collide, own)
  const out: { x: number; z: number; r: number }[] = []
  s.solids(out)
  assert.equal(out.length, 4)
  m.begin()
  m.step(DT)
  wound(m, 'defend', 0.5)
  for (let t = 0; t < 6; t += DT) {
    m.step(DT)
    s.step(DT)
  }
  assert.ok(s.given.defender > 30, `${s.given.defender.toFixed(0)} given back in the yard`)
  const key = m.solidsKey
  for (let i = 0; i < 400 && m.stage === 'outer'; i++) {
    for (const q of m.heroTargets('attacker').filter((k) => k.thing && k.tall === 7)) m.strikeAt('attacker', q.id, 5000, 0, 0, 0)
    m.step(DT)
  }
  const given = s.given.defender
  s.step(DT)
  assert.ok(!s.open && s.patients.n === 0 && m.solidsKey > key)
  s.step(1)
  assert.equal(s.given.defender, given)
  out.length = 0
  s.solids(out)
  assert.equal(out.length, 0)
  s.dispose()
  assert.equal(m.collide, own)
  assert.ok(!Object.hasOwn(m, 'collide'), 'nothing left on it')
}

// ---- in the raid on the city ----
fakePage()
for (const faction of FACTION_IDS) {
  const { defense: d, frame, walker } = fakeCity(faction)
  const { space, garrison } = d.walls
  const extra = (space as unknown as { extra: unknown[] }).extra.length
  const s = new RaidTents(d)
  assert.equal(s.tents.length, 2)
  for (const t of s.tents) assert.ok(t.z < space.plan.gate.minZ - 6 && space.solidAt(t.x, 1, t.z) && Math.abs(t.x) > TENT.solid + 2, 'behind the gate, solid, and the avenue is free')
  walker.z = 20
  const run = (sec: number): void => {
    for (let t = 0; t < sec; t += DT) {
      for (const r of d.raid.living) r.hp = 0
      frame(DT)
      s.update()
      d.health = 100
    }
  }
  // everybody finds their post with the tents standing there, up on the wall and down
  for (const order of ['forward-sally', 'lockdown-gate', 'hold-ramparts', 'lockdown-gate'] as const) {
    d.order(order)
    run(14)
    const lost = garrison.soldiers.filter((q) => q.post && !q.arrived)
    assert.equal(lost.length, 0, `${faction} ${order}: ${lost.length} not at their post`)
  }
  for (const q of garrison.soldiers) q.hp = 40
  s.update()
  run(1)
  assert.equal(s.given, 0, 'a fresh wound waits')
  run(9)
  const [near, far] = [garrison.soldiers.filter((q) => q.hp > 41), garrison.soldiers.filter((q) => q.hp === 40)]
  assert.ok(near.length >= garrison.soldiers.length * 0.6, `${faction}: ${near.length} recover, ${far.length} do not`)
  run(40)
  assert.ok(near.every((q) => q.hp === 100), 'and are whole in the end')
  const given = s.given
  s.dispose()
  run(1)
  assert.ok(s.given === given && (space as unknown as { extra: unknown[] }).extra.length === extra, 'nothing left in the yard')
  d.dispose()
}

// ---- seen ----
{
  const m = siegeOf('flame', 'gale', 'defender')
  const s = new SiegeTents(m)
  const looks = new TentLooks(s, m.o, () => 0)
  const kids = looks.group.children as THREE.Mesh[]
  assert.equal(kids.length, 7, 'two meshes of tents, four rings, the glints')
  let tris = 0
  for (const o of kids) {
    const at = o.geometry.getAttribute('position')
    for (let i = 0; i < at.count; i++) assert.ok(Number.isFinite(at.getX(i) + at.getY(i) + at.getZ(i)))
    if (o.name.startsWith('medic-tents')) {
      assert.ok(new THREE.Box3().setFromBufferAttribute(at as THREE.BufferAttribute).min.y > -0.1)
      tris += at.count / 3
    }
  }
  assert.ok(tris < 5000, `${tris} triangles, four tents`)
  const rings = kids.filter((o) => o.name === 'medic-ring')
  const strong = (i: number): number => (rings[i].material as THREE.Material).opacity
  const glints = kids[6] as THREE.InstancedMesh
  for (let t = 0; t < 4; t += DT) looks.update(DT)
  assert.ok(strong(0) > 0.2 && glints.count === 0, 'a soft ring, and nothing else while nobody recovers')
  s.patients.add(1, 0, 2)
  s.tents[0].busy = 1
  let most = 0
  let bright = 0
  for (let t = 0; t < 6; t += DT) {
    looks.update(DT)
    most = Math.max(most, glints.count)
    bright = Math.max(bright, strong(0))
  }
  assert.ok(most >= 3 && most < 12, `subtle: ${most} glints for one`)
  assert.ok(bright > strong(1) * 1.3, 'the ring they stand in is brighter')
  for (let i = 1; i < TENT.most; i++) s.patients.add(i, 0, 2)
  for (let t = 0; t < 3; t += DT) looks.update(DT)
  assert.ok(glints.count <= GLINTS.most)
  s.patients.n = 0
  s.open = false
  for (let t = 0; t < 5; t += DT) looks.update(DT)
  assert.ok(glints.count === 0 && rings.every((o) => !o.visible))
  const scene = new THREE.Scene()
  scene.add(looks.group)
  looks.dispose()
  assert.equal(scene.children.length, 0)
}

// ---- the plugin puts everything back ----
{
  assert.equal(plugin.id, 'siege-medic-tents')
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
  const s = new SiegeTents(m)
  const looks = new TentLooks(s, m.o, () => 0)
  m.begin()
  for (let t = 0; t < 2; t += DT) m.step(DT)
  // (the match itself stands still meanwhile, everybody wounded and beside a tent)
  for (const b of m.bands.values()) for (const q of b.q.members) {
    const t = s.tents.find((k) => k.side === (b.q.side === 'attack' ? 'attacker' : 'defender'))!
    Object.assign(q, { x: t.x + 3, z: t.z, hitT: 9 })
  }
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      if (i % 300 === 0) for (const b of m.bands.values()) for (const q of b.q.members) q.hp = q.maxHp / 2
      s.step(DT)
      looks.update(DT)
    }
  }
  run(5000)
  assert.equal(s.patients.n, TENT.most)
  gc?.()
  const before = node!.memoryUsage().heapUsed
  const t0 = performance.now()
  run(900)
  const ms = (performance.now() - t0) / 900
  const bytes = (node!.memoryUsage().heapUsed - before) / 900
  if (gc) assert.ok(bytes < BUDGET, `${bytes.toFixed(0)} bytes a tick`)
  assert.ok(ms < 0.5, `${ms} ms a tick`)
  console.log(`a tick: ${bytes.toFixed(0)} bytes (limit ${BUDGET}), ${ms.toFixed(3)} ms`)
}
console.log('siege-medic-tents: ok')
