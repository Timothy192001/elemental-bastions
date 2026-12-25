import assert from 'node:assert/strict'
import * as THREE from 'three'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { GUARD } from '../../game/guard.ts'
import type { FeatureContext } from '../types.ts'
import { GuardLooks } from './looks.ts'
import { BLOCK, COUNTER, FACTIONS, PARRY, PERFECT, SHIELD, SPARK, metIn, raidMet, shotStagger, sparksFor, type Tally } from './rules.ts'
import plugin from './register.ts'

// ---- the rules ----

const T = (o: Partial<Tally> = {}): Tally => ({ struck: 5, parried: 2, botBlocks: 1, botParries: 1, auto: 0, ...o })
assert.deepEqual(metIn(T(), T(), false, false), { mine: null, theirs: null })
assert.deepEqual(metIn(T(), T({ struck: 6 }), false, false), { mine: BLOCK, theirs: null }, 'the player blocks')
assert.deepEqual(metIn(T(), T({ struck: 6, botBlocks: 2 }), false, false), { mine: null, theirs: BLOCK }, 'the foe blocks')
assert.deepEqual(metIn(T(), T({ struck: 6, parried: 3 }), false, false), { mine: PARRY, theirs: null })
assert.deepEqual(metIn(T(), T({ struck: 6, parried: 3 }), true, false), { mine: PERFECT, theirs: null })
assert.deepEqual(metIn(T(), T({ struck: 6, parried: 3, botParries: 2 }), false, true), { mine: null, theirs: PERFECT })
assert.deepEqual(metIn(T(), T({ struck: 7, parried: 3, botBlocks: 2 }), false, false), { mine: PARRY, theirs: BLOCK }, 'both in one frame')
assert.deepEqual(metIn(T(), T({ auto: 1 }), false, false), { mine: BLOCK, theirs: null }, 'Auto block')
assert.deepEqual(metIn(T(), T({ struck: 0, parried: 0, botBlocks: 0, botParries: 0 }), false, false), { mine: null, theirs: null }, 'counters that began again')

assert.equal(shotStagger(BLOCK, 0, 99), 0, 'a late guard staggers nobody')
assert.ok(shotStagger(PERFECT, 0, 99) > shotStagger(PARRY, 0, 99) && shotStagger(PARRY, 0, 99) > COUNTER.open)
assert.ok(COUNTER.shot[PARRY] < GUARD.parryStagger && COUNTER.shot[PERFECT] < GUARD.perfectStagger, 'less than for a fist')
assert.equal(shotStagger(PERFECT, GUARD.perfectStagger, 99), 0, 'a fist is staggered by the game')
assert.equal(shotStagger(PERFECT, 0, COUNTER.gap - 0.1), 0, 'nobody is held for good')

assert.equal(raidMet(14, 14, 0), null, 'no guard')
assert.equal(raidMet(2.8, 14, 0), BLOCK)
assert.equal(raidMet(0, 14, 0), null, 'the blade was for a soldier')
assert.equal(raidMet(-0.1, 14, GUARD.parryStagger), PARRY)
assert.equal(raidMet(-0.1, 14, GUARD.perfectStagger - 0.03), PERFECT)
assert.ok(sparksFor(34, 'low', 1, true) < sparksFor(34, 'low', 1, false) && sparksFor(34, 'low', 1, false) < sparksFor(34, 'high', 1, false))

// ---- the looks: pooled, moving with whoever holds the guard, nothing drawn when it is over ----

{
  const scene = new THREE.Scene()
  const l = new GuardLooks(scene, 'element')
  const at = { x: 1, y: 0, z: 2 }
  l.step(0.01)
  assert.equal(l.live, 0)
  for (let i = 0; i < 12; i++) l.shield(FACTIONS[i % 4], PERFECT, at, 1)
  l.step(0.01)
  assert.equal(l.shells.count, SHIELD.most, 'no more than there is room for')
  at.x = 3
  l.step(0.01)
  const m = new THREE.Matrix4()
  l.shells.getMatrixAt(0, m)
  const p = new THREE.Vector3().setFromMatrixPosition(m)
  assert.deepEqual([p.x, p.y, p.z], [3, 0, 2], 'it goes with them')
  const ahead = new THREE.Vector3(0, 0, 1).transformDirection(m)
  assert.ok(Math.abs(ahead.x - Math.sin(1)) < 1e-6 && Math.abs(ahead.z - Math.cos(1)) < 1e-6, 'and looks at the blow')
  for (let i = 0; i < 20; i++) l.ring('tide', at, 0.5)
  assert.ok(l.shells.count <= l.shells.instanceMatrix.count)
  for (let i = 0; i < 9; i++) l.throw(FACTIONS[i % 4], 34, 0, 1, 0, 0, 1)
  assert.equal(l.sparks.geometry.instanceCount, SPARK.most, 'the oldest sparks give way')
  for (const name of ['aFrom', 'aWay', 'aAir', 'aHue']) for (const v of l.sparks.geometry.getAttribute(name).array) assert.ok(Number.isFinite(v), name)
  for (let i = 0; i < 60; i++) l.step(1 / 60)
  assert.equal(l.live, 0, 'all gone')
  l.throw('gale', 3, 0, 1, 0, 0, 1)
  assert.equal(l.sparks.geometry.instanceCount, 3, 'and begun again from the first row')
  l.dispose()
  assert.equal(scene.children.length, 0)
}

// ---- in a match ----

const scene = new THREE.Scene()
const meshes = (s: THREE.Object3D): THREE.Object3D[] => s.children.filter((o) => o.name.startsWith('elemental-guard'))
const duel = { active: true, phase: 'fight', player: { id: 1, x: 0, z: 0, hp: 200, alive: true }, foe: { id: 2, x: 0, z: 2, hp: 200, alive: true } }
const unit = { y: 0, stunT: 0, downT: -1 }
const n = { struck: 3, parried: 1, blocks: 0, parries: 0, auto: 0 }
const events: { t: number; kind: string; by: number }[] = [{ t: 1, kind: 'perfect-parry', by: 1 }]
const stills: number[] = []
const pair = { me: { guard: true }, foe: { guard: false } }
let raid: CityDefense | null = null
const hooks: Record<string, (...a: never[]) => unknown> = {
  duelInfo: () => structuredClone(duel),
  fighterSpots: () => [{ id: 2, f: 'earth' }],
  perfInfo: () => ({ tier: 'high' }),
  guardInfo: () => ({ made: { struck: n.struck } }),
  mixInfo: () => ({ sounds: { 'hit:parried/me': n.parried } }),
  botSkill: () => ({ blocks: n.blocks, parries: n.parries }),
  autoBlock: () => ({ blocked: n.auto }),
  fightInfo: () => ({ last: events }),
  unit: () => ({ ...unit }),
  stillFoes: (s: number) => (stills.push(s), (unit.stunT = s), 1),
  trial2Info: () => pair,
  cityRaid: () => raid,
  cityInfo: () => ({ faction: 'tide', quality: 'low' }),
}
const game = { mode: 'menu', phase: 'menu', paused: false }
const ctx = {
  scene, element: 'fire', get mode() { return game.mode }, get phase() { return game.phase }, get paused() { return game.paused },
  hook: (name: string, ...a: never[]) => {
    assert.ok(hooks[name], `a hook the test knows: ${name}`)
    return hooks[name](...a)
  },
} as unknown as FeatureContext
const frames = (k: number, dt = 1 / 60): void => {
  for (let i = 0; i < k; i++) {
    unit.stunT = Math.max(0, unit.stunT - dt)
    plugin.update!(ctx, dt)
  }
}
const unmount = plugin.mount!(ctx) as () => void
frames(2)
assert.equal(plugin.now, null, 'nothing in the menu')

game.mode = 'duel'
game.phase = 'play'
frames(2)
const show = plugin.now!
assert.equal(meshes(scene).length, 2)
assert.deepEqual([...show.caught], [0, 0, 0], 'what was before the match does not count')

// a late guard
n.struck++
frames(1)
assert.deepEqual([...show.caught], [1, 0, 0])
assert.equal(stills.length, 0)
frames(60)
assert.equal(show.looks.live, 0)

// a parried shot: the thrower is off balance, a ring shows it, and a blow in it bursts the ring
n.struck++
n.parried++
frames(1)
assert.deepEqual([...show.caught], [1, 1, 0])
assert.equal(stills.length, 1)
assert.ok(Math.abs(stills[0] + COUNTER.tail - COUNTER.shot[PARRY]) < 1e-9)
frames(3)
const rings = (): number => Array.from({ length: show.looks.shells.count }, (_, i) => show.looks.shells.geometry.getAttribute('aWhat').getX(i)).filter((k) => k === 1).length
assert.equal(rings(), 1)
duel.foe.hp -= 0.5
frames(1)
assert.equal(show.counters, 0, 'a burn is no blow')
duel.foe.hp -= 15
frames(1)
assert.equal(show.counters, 1)
frames(1)
assert.equal(rings(), 0)
duel.foe.hp -= 15
frames(1)
assert.equal(show.counters, 1, 'once')

// too soon after: no second stagger; later a perfect one, longer
frames(20)
n.struck++
n.parried++
frames(1)
assert.equal(stills.length, 1)
frames(200)
n.struck++
n.parried++
events.push({ t: 9, kind: 'perfect-parry', by: 1 })
frames(1)
assert.equal(show.caught[PERFECT], 1)
assert.ok(stills.length === 2 && stills[1] > stills[0])
frames(60)
assert.equal(rings(), 0, 'the window has closed')

// a parried fist: the game has them reeling already
frames(200)
unit.stunT = GUARD.parryStagger
n.struck++
n.parried++
frames(1)
assert.equal(stills.length, 2, 'not twice')
assert.equal(rings(), 1, 'but the window shows')
frames(60)

// not between rounds, nor on somebody floored; and never for a parry of the foe's
frames(200)
duel.phase = 'outro'
n.struck++
n.parried++
frames(1)
duel.phase = 'fight'
unit.downT = 0.2
n.struck++
n.parried++
frames(1)
unit.downT = -1
n.struck++
n.parried++
n.parries++
frames(1)
assert.equal(stills.length, 2)

// paused: all of it stands still
game.paused = true
const age = show.looks.shells.geometry.getAttribute('aWhat').getZ(0)
frames(30)
assert.equal(show.looks.shells.geometry.getAttribute('aWhat').getZ(0), age)
game.paused = false

// a rematch: new fighters, still two meshes; over: freed
duel.foe.id = 5
frames(2)
assert.ok(plugin.now && plugin.now !== show && meshes(scene).length === 2)
let freed = 0
for (const m of meshes(scene) as THREE.Mesh[]) {
  m.geometry.addEventListener('dispose', () => freed++)
  ;(m.material as THREE.Material).addEventListener('dispose', () => freed++)
}
game.phase = 'ended'
frames(1)
assert.ok(freed === 4 && meshes(scene).length === 0 && plugin.now === null)

// Trial 2 does not count the foe's guard apart
game.mode = 'trial2'
game.phase = 'play'
frames(2)
pair.me.guard = false
pair.foe.guard = true
n.struck++
n.parried++
frames(1)
assert.deepEqual([...plugin.now!.caught], [0, 1, 0])
assert.equal(stills.length, 2, 'the foe is not staggered by their own parry')
game.mode = 'menu'
plugin.onModeChange!(ctx, 'menu')
assert.equal(plugin.now, null)

// ---- ... and in the raid ----

{
  const field = new THREE.Scene()
  const group = new THREE.Group()
  field.add(group)
  const raider = (id: number, z: number) => ({ id, x: 0, y: 0, z, hp: 180, kind: 'blade', stun: 0, since: 9 })
  const [a, b] = [raider(1, 51.5), raider(2, 80)]
  const fake = { group, health: 100, hero: { x: 0, y: 0, z: 50 }, raid: { raiders: [a, b] } }
  raid = fake as unknown as CityDefense
  game.mode = 'city'
  frames(2)
  const s = plugin.now!
  assert.ok(meshes(field).length === 2 && meshes(scene).length === 0, 'in the city\'s own scene')
  const strike = (r: typeof a, lost: number, stun = 0): void => {
    r.since = 9
    frames(1)
    r.since = 0
    r.stun = stun
    fake.health -= lost
    frames(1)
  }
  strike(a, 14)
  assert.deepEqual([...s.caught], [0, 0, 0], 'no guard, no shield')
  strike(a, 2.8)
  assert.deepEqual([...s.caught], [1, 0, 0])
  strike(b, 2.8)
  assert.deepEqual([...s.caught], [1, 0, 0], 'somebody far off')
  strike(a, 0, GUARD.perfectStagger)
  assert.deepEqual([...s.caught], [1, 0, 1])
  a.hp -= 45
  frames(1)
  assert.equal(s.counters, 1)
  assert.equal(stills.length, 2, 'the raid is only read')
  group.removeFromParent()
  frames(1)
  assert.ok(plugin.now === null && meshes(field).length === 0)
  field.add(group)
  frames(1)
  unmount()
  frames(1)
  assert.equal(meshes(field).length, 0, 'gone with the feature')
}

console.log('elemental-guard-parry: ok')
