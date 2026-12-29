// The field works: where they stand, that no road is shut, that a standard falls with its stand, that a siege is the same
// siege with them, step for step, and that nothing stays behind.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-field-works/siege-field-works.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { followersOf } from '../../bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../bases/integration/stage3/types.ts'
import { generateAiBase } from '../../bases/matchmaking/ai-bases/index.ts'
import { isOpen } from '../../bases/siege/field/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import army from '../siege-field-army/register.ts'
import { FieldArmy } from '../siege-field-army/siege.ts'
import type { FeatureContext } from '../types.ts'
import { WorksLooks } from './looks.ts'
import plugin from './register.ts'
import { WORKS, type Solid } from './rules.ts'
import { FieldWorks } from './siege.ts'

const DT = 1 / 30
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const siegeOf = (attacker: FactionId, defender: FactionId, player: SiegeSide = 'attacker', seed = 24, trophies = 800): SiegeMatch => {
  const base = generateAiBase(trophies, seed, defender)
  const own = generateAiBase(trophies, seed + 77, attacker)
  return new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
}
const solidsIn = (w: FieldWorks): Solid[] => { const out: Solid[] = []; w.solids(out); return out }

// ---- where they stand, on every field ----
for (const f of FACTION_IDS) for (const [seed, trophies] of [[3, 200], [24, 1200], [57, 2600]]) {
  const m = siegeOf(f === 'tide' ? 'flame' : 'tide', f, 'attacker', seed, trophies)
  const a = new FieldArmy(m)
  const w = new FieldWorks(m)
  const { field } = m.ground
  assert.equal(w.works.length, a.units.length, 'one for each squad out there')
  assert.ok(w.works.every((q) => q.rows.length || q.flag), `${f} ${seed}: every stand is marked`)
  assert.ok(w.works[0].rows.length && w.works.reduce((n, q) => n + q.rows.length, 0) >= w.works.length * 1.4, `${f} ${seed}: the stand on the gate road has stakes, and most have two rows`)
  for (const s of solidsIn(w)) {
    assert.ok(isOpen(field, s.x, s.z, 0.3), 'no stake in a rock')
    assert.ok(s.z < FACE - 12 && s.z > field.camp.maxZ + 20)
    // (a road is never shut)
    for (const l of Object.values(field.lanes)) for (let i = 1; i < l.line.length; i++) {
      const [p, q] = [l.line[i - 1], l.line[i]]
      const u = Math.max(0, Math.min(1, ((s.x - p.x) * (q.x - p.x) + (s.z - p.z) * (q.z - p.z)) / ((q.x - p.x) ** 2 + (q.z - p.z) ** 2)))
      assert.ok(Math.hypot(s.x - p.x - (q.x - p.x) * u, s.z - p.z - (q.z - p.z) * u) - s.r > l.halfWidth - 2.5, `${f} ${seed} ${l.id}: the road is free`)
    }
  }
  w.dispose()
}

// ---- a stand is lost with its squad, and after the breach the stakes are nobody's way ----
{
  const m = siegeOf('flame', 'stone')
  const a = new FieldArmy(m)
  const w = new FieldWorks(m)
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds && !m.result; t += DT) {
      m.step(DT)
      a.step(DT)
      w.step(DT)
      m.events.length = 0
    }
  }
  m.hero = { x: 0, z: m.ground.field.camp.maxZ + 6, yaw: 0, up: true }
  run(1)
  m.begin()
  run(2)
  assert.ok(w.lost.every((q) => !q), 'they hold')
  const [u] = a.units
  for (const q of [...u.band.q.members]) while (m.army.soldier(q.id)?.alive) m.strikeAt('attacker', q.id, 900, 0, 0, 0) || run(DT)
  run(0.5)
  assert.deepEqual(w.lost.map(Number), w.works.map((_, i) => (i === 0 ? 1 : 0)), 'one stand is lost, and only that')
  // the next gives ground: thinned out, it runs for the second line
  const b = a.units[1].band
  for (const q of b.q.members.slice(0, 4)) m.strikeAt('attacker', q.id, 900, 0, 0, 0)
  run(14)
  assert.ok(w.lost[1] && b.q.members.length > 0, 'given up, though somebody lives')
  // the whole army over the field, past all of them
  m.command({ command: 'attack-wall' })
  run(60)
  while (m.stage === 'outer' && !m.result) {
    const at = m.heroTargets('attacker').find((t) => t.thing && t.tall === 7)
    if (at) m.strikeAt('attacker', at.id, 4000, 0, 0, FACE - 2)
    run(DT)
  }
  run(6)
  assert.equal(m.stage, 'inner')
  assert.ok(!w.open && !solidsIn(w).length)
  w.dispose()
}

// ---- a siege is the same siege with them ----
{
  const play = (dug: boolean): string => {
    const m = siegeOf('tide', 'stone', 'attacker', 11, 2200)
    const a = new FieldArmy(m)
    const w = dug ? new FieldWorks(m) : null
    m.hero = { x: 0, z: m.ground.field.camp.maxZ + 6, yaw: 0, up: true }
    m.begin()
    m.command({ command: 'attack-wall' })
    let sum = 0
    for (let t = 0; t < 90 && !m.result; t += DT) {
      m.step(DT)
      a.step(DT)
      w?.step(DT)
      m.events.length = 0
      for (const s of m.army.soldiers) sum += s.x * 1.7 + s.z + s.hp
    }
    return `${sum} ${m.own('attacker').left} ${m.own('defender').left}`
  }
  assert.equal(play(true), play(false), 'every step and every blow as without them')
}

// ---- what is seen ----
{
  const m = siegeOf('flame', 'gale')
  void new FieldArmy(m)
  const w = new FieldWorks(m)
  const looks = new WorksLooks('gale', w.works, () => 0)
  const [rows, flags] = ['field-stakes', 'field-standards'].map((n) => looks.group.getObjectByName(n) as THREE.InstancedMesh)
  assert.equal(looks.group.children.length, 2, 'two draw calls')
  assert.equal(rows.count, w.works.reduce((n, q) => n + q.rows.length, 0))
  let triangles = 0
  for (const o of [rows, flags]) {
    const p = o.geometry.getAttribute('position')
    for (const v of p.array) assert.ok(Number.isFinite(v))
    triangles += (p.count / 3) * o.count
  }
  assert.ok(triangles < 14_000, `${triangles} triangles in all`)
  const i = w.works.findIndex((q) => q.flag)
  const top = (): number => { const k = new THREE.Matrix4(); flags.getMatrixAt(i, k); return new THREE.Vector3(0, 4.4, 0).applyMatrix4(k).y }
  looks.update(DT, w.lost)
  assert.ok(top() > 4)
  w.lost[i] = true
  for (let t = 0; t < WORKS.fall + 0.2; t += DT) looks.update(DT, w.lost)
  assert.ok(top() < 0.6, 'the standard lies on the ground')
  if (gc && node) {
    let best = Infinity
    for (let k = 0; k < 5; k++) {
      for (let j = 0; j < 2000; j++) { w.step(DT); looks.update(DT, w.lost) }
      gc()
      const h = node.memoryUsage().heapUsed
      for (let j = 0; j < 1000; j++) { w.step(DT); looks.update(DT, w.lost) }
      const bytes = (node.memoryUsage().heapUsed - h) / 1000
      if (bytes >= 0) best = Math.min(best, bytes)
    }
    console.log(`a tick: ${best.toFixed(0)} bytes`)
    assert.ok(best < 300)
  }
  looks.dispose()
  w.dispose()
}

// ---- the plugin ----
{
  const scene = new THREE.Scene()
  let now: SiegeMatch | null = null
  const ctx = { scene, paused: false, mode: 'siege', hook: () => now } as unknown as FeatureContext
  const { circles } = Stage3.prototype
  let off = plugin.mount!(ctx) as () => void
  now = siegeOf('flame', 'gale')
  assert.equal(followersOf(now).length, 0, 'no army out there, no works')
  off()
  const gone = army.mount!(ctx) as () => void
  off = plugin.mount!(ctx) as () => void
  assert.equal(followersOf(siegeOf('flame', 'gale', 'defender')).length, 0, 'whoever defends has the siege as it was')
  now = siegeOf('flame', 'gale')
  assert.equal(followersOf(now).length, 2)
  await import('./looks.ts')
  await new Promise<void>((r) => queueMicrotask(r))
  assert.equal(scene.children.length, 1)
  plugin.update!(ctx, DT)
  now = null
  plugin.update!(ctx, DT)
  assert.equal(scene.children.length, 0, 'gone with its siege')
  off()
  gone()
  assert.equal(Stage3.prototype.circles, circles)
}
console.log('siege-field-works: ok')
