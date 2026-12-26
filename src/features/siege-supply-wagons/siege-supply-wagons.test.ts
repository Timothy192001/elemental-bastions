// The supply wagons: their road and wreck, that they trail the waves of both sieges and of the raid, that a lost one slows
// the enemy's next push and leaves supplies to take once, how they are drawn, what is left behind, what a tick costs.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-supply-wagons/siege-supply-wagons.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../bases/integration/stage3/types.ts'
import { generateAiBase } from '../../bases/matchmaking/ai-bases/index.ts'
import { isOpen } from '../../bases/siege/field/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { fakeCity, fakePage } from '../combat-siege/testing.ts'
import { RaidTrain } from '../siege-ram-catapult/raid.ts'
import { SiegeTrain } from '../siege-ram-catapult/siege.ts'
import type { FeatureContext } from '../types.ts'
import { WagonLooks } from './looks.ts'
import { RAID_TRAIL, RaidWagons } from './raid.ts'
import plugin from './register.ts'
import { Convoy, NOTE, SHORT, SUPPLIES, WAGON, WRECK, lootWords, stands } from './rules.ts'
import { SiegeWagons, TRAIL, WAGON_ID } from './siege.ts'

/** Bytes a tick of the feature's own: the motion graph's limit is taken for it too. */
const BUDGET = 6000
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const DT = 1 / 30

// ---- a wagon and what it leaves ----
{
  const seen: string[] = []
  const c = new Convoy({ down: () => void seen.push('down'), take: () => (seen.push('take'), 'gold') })
  const w = c.send([{ x: 0, z: 0 }, { x: 0, z: 9 }, { x: 6, z: 9 }], 100)
  for (let t = 0; t < 15 / WAGON.speed + 0.2; t += DT) c.step(DT, null)
  assert.ok(w.state === 'standing' && w.x === 6 && w.z === 9 && Math.abs(w.yaw - Math.PI / 2) < 0.2 && Math.abs(w.rolled - 15) < 1e-6, 'along its road, and there it stands')
  assert.ok(c.hurt(w, 60, SHORT.siege) && c.short === 0 && w.hp === 40)
  assert.ok(c.hurt(w, 60, SHORT.siege) && w.state === 'down' && c.short === SHORT.siege)
  assert.ok(!c.hurt(w, 60, SHORT.siege) && c.broken === 1 && c.short === SHORT.siege, 'broken once')
  c.step(DT, { x: 6, z: 9 })
  assert.equal(c.taken, 0, 'not before it has fallen apart')
  for (let t = 0; t < 1; t += DT) c.step(DT, { x: 6 + SUPPLIES.reach + 0.1, z: 9 })
  assert.equal(c.taken, 0, 'out of reach')
  for (let t = 0; t < 1; t += DT) c.step(DT, { x: 6, z: 9 + SUPPLIES.reach - 0.1 })
  assert.deepEqual([seen, c.taken, c.loot], [['down', 'take'], 1, 'gold'], 'taken once')
  for (let t = 0; t < WRECK.gone; t += DT) c.step(DT, null)
  assert.ok(w.state === 'gone' && c.notes.every((n) => n.t >= NOTE))
  // it does not lie there for ever, two lost at once have a limit, and one left behind gives nothing
  for (let i = 0; i < 3; i++) c.hurt(c.send([{ x: 0, z: 0 }, { x: 0, z: 9 }], 1), 1, SHORT.siege)
  assert.equal(c.short, SHORT.most)
  for (let t = 0; t < SUPPLIES.lies + 1; t += DT) c.step(DT, null)
  assert.ok(c.taken === 1 && c.drops.every((d) => !d.on))
  c.wreck(c.send([{ x: 0, z: 0 }, { x: 0, z: 9 }], 1))
  assert.ok(c.drops.every((d) => !d.on) && c.broken === 4)
}
assert.deepEqual([lootWords({ gold: 20, essence: 2 }), lootWords({ gold: 0, essence: 2 }), lootWords({ gold: 0, essence: 0 }), lootWords(null)], ['+20 gold  +2 essence', '+2 essence', 'Your vault is full', 'Supplies taken'])

// ---- in the War Gate's sieges ----
const siegeOf = (attacker: FactionId, defender: FactionId, player: SiegeSide, seed = 24): SiegeMatch => {
  const base = generateAiBase(1200, seed, defender)
  const army = generateAiBase(1200, 101, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: 1200, defend: 1200 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  m.begin()
  return m
}
const words = (): { pay: () => string; say: (t: string) => void; paid: number; said: string[] } => {
  const w = { paid: 0, said: [] as string[], pay: () => (w.paid++, '+20 gold'), say: (t: string) => void w.said.push(t) }
  return w
}

for (const side of ['defender', 'attacker'] as const) {
  const m = siegeOf('gale', 'flame', side)
  // (the engines of `siege-ram-catapult` are in the same fight, their doors laid under these)
  const train = new SiegeTrain(m, side)
  const own = { heroTargets: m.heroTargets, strikeAt: m.strikeAt }
  const step = m.army.step
  const said = words()
  const wagons = new SiegeWagons(m, side, said)
  const { convoy, figures } = wagons
  const hero = { x: 0, z: side === 'attacker' ? FACE - 60 : FACE - 4, yaw: 0, up: true }
  m.hero = hero
  const run = (s: number): void => {
    for (let t = 0; t < s && m.stage === 'outer'; t += DT) {
      m.step(DT)
      train.step(DT)
      wagons.step(DT)
      m.events.length = 0
    }
  }
  run(TRAIL.waves[0].after - 1)
  assert.equal(convoy.wagons.length, 0, `${side}: behind the first wave, not with it`)
  run(3)
  const [w] = convoy.wagons
  assert.ok(w && w.state === 'rolling' && figures.length === 2 && figures.every((f) => f.side !== side && f.pace > 0), `${side}: the enemy's, with its drovers`)
  if (side === 'defender') {
    const front = Math.max(...[...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => b.proxy.z))
    assert.ok(w.z < front, `trails the wave: ${w.z.toFixed(0)} behind ${front.toFixed(0)}`)
  }
  const stage = m.solidsKey
  while (w.state === 'rolling') {
    run(DT)
    assert.ok(isOpen(m.ground.field, w.x, w.z, 1.4), `${side}: a clear road at ${w.x.toFixed(1)}, ${w.z.toFixed(1)}`)
    w.hp = w.maxHp
  }
  assert.ok(w.state === 'standing' && Math.abs(FACE - TRAIL.stop[side === 'defender' ? 'attacker' : 'defender'] - w.z) < 0.01 && m.solidsKey > stage)
  const solid: { x: number; z: number; r: number }[] = []
  wagons.solids(solid)
  assert.equal(solid.length, 2, 'solid now')
  // found by the player's blows alone
  const other: SiegeSide = side === 'attacker' ? 'defender' : 'attacker'
  assert.ok(m.heroTargets(side).some((q) => q.id === WAGON_ID && q.x === w.x) && !m.heroTargets(other).some((q) => q.id === WAGON_ID))
  assert.ok(!m.strikeAt(other, WAGON_ID, 1e4, 0, 0, 0) && stands(w))
  assert.ok(m.strikeAt(side, WAGON_ID, 20, 0, 0, 0) && w.hp <= w.maxHp - 20)
  for (let i = 0; i < 40 && stands(w); i++) m.strikeAt(side, WAGON_ID, 20, 0, 0, 0)
  assert.ok(w.state === 'down' && convoy.broken === 1 && said.said.length === 1 && m.events.some((e) => e.e.type === 'burst'))
  // what it carried: to be fetched, and paid once
  run(2)
  assert.equal(said.paid, 0)
  hero.x = w.x
  hero.z = w.z
  run(1)
  assert.equal(said.paid, 1)
  run(8)
  assert.ok(wagons.figures === figures && !figures.some((f) => f.squad === 'wagon-0'), 'gone, its drovers too')
  wagons.dispose()
  assert.ok(m.heroTargets === own.heroTargets && m.strikeAt === own.strikeAt && m.army.step === step && !figures.length, 'the match has its own again')
  train.dispose()
}

// a wagon lost: the enemy covers less ground in the same time, attackers and sorties alike, and only for a while
{
  const covered = (hungry: boolean): number => {
    const m = siegeOf('gale', 'flame', 'defender')
    const wagons = new SiegeWagons(m, 'defender', words())
    // (once they are on their way)
    for (let t = 0; t < 7; t += DT) m.step(DT)
    if (hungry) wagons.convoy.short = SHORT.siege
    const from = new Map([...m.bands].map(([id, b]) => [id, b.proxy.z]))
    for (let t = 0; t < 9; t += DT) {
      m.step(DT)
      wagons.step(DT)
      m.events.length = 0
    }
    if (hungry) assert.ok(wagons.convoy.short < SHORT.siege - 8, 'the seconds run while they march')
    return [...m.bands].reduce((s, [id, b]) => s + (b.q.side === 'attack' ? b.proxy.z - from.get(id)! : 0), 0)
  }
  const [full, short] = [covered(false), covered(true)]
  assert.ok(full > 40 && short < full * 0.75 && short > full * 0.4, `${full.toFixed(0)} m, then ${short.toFixed(0)} m`)
}
{
  const sortie = (hungry: boolean): number => {
    const m = siegeOf('gale', 'flame', 'attacker')
    const wagons = new SiegeWagons(m, 'attacker', words())
    const [id, b] = [...m.bands].find(([, q]) => q.q.side === 'defend')!
    // (one squad out before the wall, sent along it)
    b.q.members.forEach((s, i) => Object.assign(s, { x: -20 + i, z: FACE - 12 }))
    const guide = m as unknown as { guide: (b: unknown) => void }
    const was = guide.guide.bind(m)
    guide.guide = (q) => {
      if (q !== b) return was(q)
      b.onWall = false
      b.q.speed = 4
      m.army.holdAt(b.q, 30, FACE - 12)
    }
    m.step(DT)
    const x = b.proxy.x
    if (hungry) wagons.convoy.short = SHORT.siege
    for (let t = 0; t < 4; t += DT) {
      wagons.step(DT)
      m.step(DT)
      m.events.length = 0
    }
    assert.ok(id && b.q.members.length)
    return b.proxy.x - x
  }
  const [full, short] = [sortie(false), sortie(true)]
  assert.ok(full > 6 && short < full * 0.8, `a sortie: ${full.toFixed(1)} m, then ${short.toFixed(1)} m`)
}
// nobody on the way: the hunger is kept for whoever comes next
{
  const m = siegeOf('gale', 'flame', 'attacker')
  const wagons = new SiegeWagons(m, 'attacker', words())
  wagons.convoy.short = SHORT.siege
  for (const b of m.bands.values()) if (b.q.side === 'defend') b.proxy.z = FACE + 10
  wagons.step(DT)
  assert.equal(wagons.convoy.short, SHORT.siege)
}
// the roads are clear on every field
for (let seed = 1; seed <= 40; seed++) {
  const m = siegeOf(FACTION_IDS[seed % 4], FACTION_IDS[(seed + 1) % 4], seed % 2 ? 'attacker' : 'defender', seed)
  const wagons = new SiegeWagons(m, m.o.player!, words())
  Object.assign(m, { stage1Time: 1e3 })
  for (let i = 0; i < 3; i++) wagons.step(DT)
  assert.equal(wagons.convoy.wagons.length, 3)
  for (const { way } of wagons.convoy.wagons) for (let i = 1; i < way.length; i++) for (let u = 0; u <= 1; u += 0.05) {
    const x = way[i - 1].x + (way[i].x - way[i - 1].x) * u
    const z = way[i - 1].z + (way[i].z - way[i - 1].z) * u
    assert.ok(isOpen(m.ground.field, x, z, 1.5), `seed ${seed}: ${x.toFixed(0)}, ${z.toFixed(0)}`)
  }
  const at = wagons.convoy.wagons.map((w) => w.way[w.way.length - 1])
  if (m.o.player === 'attacker') assert.ok(Math.hypot(at[0].x - at[2].x, at[0].z - at[2].z) > 5, 'no two in one place')
}

// ---- in the raid on the city ----
fakePage()
{
  const { defense: d, frame, walker } = fakeCity('stone')
  const before = d.update
  let paid = 0
  const wagons = new RaidWagons(d, () => (paid++, '+20 gold'))
  const { convoy } = wagons
  walker.z = 70
  d.raid.sound()
  const sweep = (): void => { for (const r of d.raid.raiders) if (r.most < 1e5 && r.z < 60) r.hp = 0 }
  for (let t = 0; t < 30 && !convoy.wagons.length; t += DT) {
    sweep()
    frame(DT, false)
  }
  const [w] = convoy.wagons
  const proxy = d.raid.raiders.find((r) => r.id === RAID_TRAIL.id)!
  assert.ok(w && d.raid.wave === 1 && d.raid.living.includes(proxy), 'behind the first wave, found by whoever looks for raiders')
  for (let t = 0; t < 40 && w.state === 'rolling'; t += DT) {
    proxy.hp = w.hp = w.maxHp
    for (const r of d.raid.raiders) if (r.most < 1e5 && r.z < 70) Object.assign(r, { z: 90, hp: r.most })
    frame(DT, false)
  }
  assert.ok(w.z === RAID_TRAIL.stand && proxy.z === w.z && proxy.x === w.x)
  // broken by a blow: whoever marches is slowed by the raid's own measure, for as long as it says
  d.raid.hurt(proxy.id, { damage: 1e4 })
  frame(DT, false)
  frame(DT, false)
  const men = d.raid.living.filter((r) => r.most < 1e5)
  assert.ok(w.state === 'down' && convoy.broken === 1 && men.length > 0 && men.every((r) => r.slow > 0 && r.drag === SHORT.slow))
  let short = 0
  for (let t = 0; t < SHORT.raid + 3; t += DT) {
    for (const r of men) Object.assign(r, { z: 90, hp: r.most })
    if (convoy.short > 0) short += DT
    frame(DT, false)
  }
  assert.ok(Math.abs(short - SHORT.raid) < 0.3 && men.every((r) => r.slow === 0), `${short.toFixed(1)} s`)
  assert.ok(!d.raid.raiders.includes(proxy) && w.state === 'gone')
  // nobody fetched it: once the wave is beaten the garrison brings it in
  assert.equal(paid, 0)
  for (let t = 0; t < 20 && d.raid.phase === 'wave'; t += DT) {
    for (const r of d.raid.raiders) r.hp = 0
    frame(DT, false)
  }
  frame(DT, false)
  assert.ok(d.raid.phase === 'rest' && paid === 1)
  // the second wave: the hero fetches the supplies; and a wagon with nobody left to fight for is left behind
  d.raid.sound()
  for (let t = 0; t < 30 && convoy.wagons.length < 2; t += DT) {
    sweep()
    frame(DT, false)
  }
  const next = convoy.wagons[1]
  const train = new RaidTrain(d)
  for (let t = 0; t < 60 && d.raid.phase === 'wave'; t += DT) {
    for (const r of d.raid.raiders) if (r.most < 1e5) r.hp = 0
    frame(DT, false)
  }
  assert.ok(d.raid.phase === 'rest' && next.state !== 'standing' && convoy.broken === 1, 'no wave hangs on a wagon, nor on a wagon and a trebuchet')
  assert.equal(convoy.drops.filter((q) => q.on).length, 0)
  train.dispose()
  wagons.dispose()
  assert.equal(d.update, before, 'the raid has its own again')
  assert.ok(!d.raid.raiders.some((r) => r.id >= RAID_TRAIL.id))
  d.dispose()
}
{
  // the hero out in the field takes them; a raid that is lost leaves nothing
  const { defense: d, frame, walker } = fakeCity('gale')
  let paid = 0
  const wagons = new RaidWagons(d, () => (paid++, ''))
  d.raid.sound()
  for (let t = 0; t < 12; t += DT) frame(DT, false)
  const [w] = wagons.convoy.wagons
  const proxy = d.raid.raiders.find((r) => r.id === RAID_TRAIL.id)!
  proxy.hp = 0
  frame(DT)
  walker.x = w.x
  walker.z = w.z
  for (let t = 0; t < 1.2; t += DT) frame(DT)
  assert.ok(d.raid.phase === 'wave' && paid === 1)
  wagons.convoy.hurt(wagons.convoy.send([{ x: 0, z: 90 }, { x: 0, z: 80 }]), 1e4, 5)
  d.raid.lose()
  frame(DT)
  assert.ok(wagons.convoy.short === 0 && wagons.convoy.drops.every((q) => !q.on))
  wagons.dispose()
  d.dispose()
}

// ---- seen: bed, cover, turning wheels, health bar, crate and words; no light, and nothing of it left ----
{
  const looks = new WagonLooks('flame', () => 0)
  const meshes = looks.group.children as THREE.InstancedMesh[]
  const of = (name: string): THREE.InstancedMesh => meshes.find((o) => o.name === name)!
  assert.ok(meshes.length === 7 && meshes.every((o) => o.isInstancedMesh && o.count === 0 && !o.frustumCulled), 'ready from the first frame, and empty')
  assert.equal(new Set(meshes.map((o) => o.material)).size, 4)
  let tris = 0
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (const o of meshes) {
    const at = o.geometry.getAttribute('position')
    const { index } = o.geometry
    const n = index?.count ?? at.count
    for (let i = 0; i < n; i += 3) {
      const [i0, i1, i2] = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k))
      a.fromBufferAttribute(at, i0)
      b.fromBufferAttribute(at, i1).sub(a)
      c.fromBufferAttribute(at, i2).sub(a)
      assert.ok(b.cross(c).length() > 1e-7, `${o.name}: no triangle without area`)
    }
    tris += (n / 3) * (o.name === 'supply-wheels' ? 4 : 1)
  }
  assert.ok(tris < 5500, `${tris} triangles, one of each`)
  const convoy = new Convoy({ down: () => undefined, take: () => '+20 gold' })
  // (the raid's `dir` is not of length 1)
  const eye = { from: { x: 0, y: 5, z: -14 }, dir: { x: 0, y: -1.2, z: 5.88 } }
  const w = convoy.send([{ x: 0, z: 0 }, { x: 0, z: 30 }], 100)
  const m = new THREE.Matrix4()
  const spoke = (): number => {
    of('supply-wheels').getMatrixAt(0, m)
    return new THREE.Vector3(0, 1, 0).transformDirection(m).z
  }
  looks.update(DT, convoy, eye)
  assert.deepEqual(meshes.map((o) => o.count), [1, 1, 4, 0, 2, 0, 0])
  const was = spoke()
  convoy.step(0.05, null)
  looks.update(DT, convoy, eye)
  assert.ok(spoke() > was + 0.1, 'its wheels turn the way it goes')
  // the bar: over the cover, facing the camera, as short as what is left
  const wide = (i: number): number => (of('supply-bars').getMatrixAt(i, m), new THREE.Vector3().setFromMatrixScale(m).x)
  const full = wide(1)
  assert.ok(full > 1 && full < 3.6 && new THREE.Vector3().setFromMatrixPosition(m).y > 3)
  assert.ok(new THREE.Vector3(0, 0, 1).transformDirection(m).dot(new THREE.Vector3(0, -0.2, 0.98)) < -0.99)
  convoy.hurt(w, 50, 5)
  looks.update(DT, convoy, eye)
  assert.ok(Math.abs(wide(1) - full / 2) < 0.02)
  convoy.hurt(w, 50, 5)
  convoy.step(DT, null)
  looks.update(DT, convoy, eye)
  assert.deepEqual(meshes.map((o) => o.count), [1, 1, 4, 1, 0, 1, 0])
  convoy.clear()
  for (let t = 0; t < 8; t += DT) convoy.step(DT, null)
  looks.update(DT, convoy, eye)
  assert.ok(meshes.every((o) => o.count === 0))
  const scene = new THREE.Scene()
  scene.add(looks.group)
  looks.dispose()
  assert.equal(scene.children.length, 0)
}

// ---- the plugin puts everything back ----
{
  assert.equal(plugin.id, 'siege-supply-wagons')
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
  const m = siegeOf('flame', 'stone', 'defender')
  const wagons = new SiegeWagons(m, 'defender', words())
  const looks = new WagonLooks('flame', () => 0)
  // (the raid's `dir` is not of length 1)
  const eye = { from: { x: 0, y: 5, z: -14 }, dir: { x: 0, y: -1.2, z: 5.88 } }
  Object.assign(m, { stage1Time: 1e3 })
  m.step(DT)
  m.events.length = 0
  // (the match itself stands still meanwhile: only the wagons are measured, three standing and the enemy going short)
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      wagons.convoy.short = SHORT.siege
      wagons.step(DT)
      looks.update(DT, wagons.convoy, eye)
    }
  }
  run(5000)
  assert.equal(wagons.convoy.wagons.filter(stands).length, 3)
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
console.log('siege-supply-wagons: ok')
