import assert from 'node:assert/strict'
import * as THREE from 'three'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import { DebrisPool, F, ROW, sizeNow } from './pool.ts'
import { ASH, BLOWS, DROP, DUST, GRAVITY, HIT, ICE, KINDS, LEAF, POOL, ROCK, SHARE, SPARK, STREAK, hardness, pieces } from './rules.ts'
import plugin from './register.ts'

const FACTIONS = ['flame', 'tide', 'stone', 'gale'] as const
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`)
const flat = (): number => 0
const kindsIn = (p: DebrisPool): number[] => [...new Set(Array.from({ length: p.live }, (_, i) => p.data[i * ROW + F.KIND]))].sort()

// ---- what each faction's blow throws ----

for (const [f, want] of [['flame', [SPARK, ASH]], ['tide', [ICE, DROP]], ['stone', [ROCK, DUST]], ['gale', [LEAF, STREAK]]] as const) {
  const p = new DebrisPool(POOL.high, flat)
  p.burst(f, 0, 1.2, 0, 0, 1, 1)
  assert.deepEqual(kindsIn(p), [...want], f)
  assert.equal(p.live, BLOWS[f].reduce((n, [, c]) => n + c, 0), `${f}: a full blow throws all of them`)
  const light = new DebrisPool(POOL.low, flat)
  light.burst(f, 0, 1.2, 0, 0, 1, 0, SHARE.low)
  assert.ok(light.live >= 2 && light.live < p.live / 2, `${f}: a light blow on Low throws few, but some of both`)
  // more of them go on along the blow than back
  let on = 0
  for (let i = 0; i < p.live; i++) on += Math.sign(p.data[i * ROW + F.VZ])
  assert.ok(on > 0, `${f}: along the blow`)
}
assert.equal(pieces(10, 1, 0), 1)
assert.equal(hardness(-5, 100), 0)
assert.equal(hardness(50, 100), 1)

// ---- the fall: gravity, the same at any frame rate ----

function lone(kind: number, y: number, v: readonly [number, number, number], ground = flat as (x: number, z: number, at: number) => number, max = 8): DebrisPool {
  const p = new DebrisPool(max, ground)
  p.burst(FACTIONS.find((f) => BLOWS[f].some(([k]) => k === kind))!, 0, y, 0, 0, 1, 0, 0)
  const i = Array.from({ length: p.live }, (_, n) => n).find((n) => p.data[n * ROW + F.KIND] === kind)!
  p.data.copyWithin(0, i * ROW, i * ROW + ROW)
  p.live = 1
  Object.assign(p.data, { [F.X]: 0, [F.Y]: y, [F.Z]: 0, [F.VX]: v[0], [F.VY]: v[1], [F.VZ]: v[2], [F.LIFE]: 60, [F.CURL]: 0, [F.WHOLE]: 0 })
  return p
}
{
  const a = lone(ROCK, 100, [2, 3, 0])
  for (let i = 0; i < 60; i++) a.update(1 / 60)
  near(a.data[F.Y], 100 + 3 - GRAVITY / 2, 0.2, 'a rock falls freely')
  const b = lone(ROCK, 100, [2, 3, 0])
  for (let i = 0; i < 10; i++) b.update(0.1)
  near(b.data[F.Y], a.data[F.Y], 1e-3, 'at 10 frames a second as at 60')
  near(b.data[F.X], a.data[F.X], 1e-3, 'and as far')
  const ash = lone(ASH, 100, [0, 0, 0])
  for (let i = 0; i < 120; i++) ash.update(1 / 60)
  near(ash.data[F.VY], -GRAVITY / KINDS[ASH].drag, 0.02, 'ash floats down no faster than the air lets it')
  const dust = lone(DUST, 100, [0, 0, 0])
  dust.update(1)
  assert.ok(100 - dust.data[F.Y] < 0.1, 'dust hangs')
}

// ---- the bounce ----

{
  const p = lone(ROCK, 2, [1.5, 0, 0])
  const size = p.data[F.SIZE] * Math.min(...KINDS[ROCK].shape)
  let was = 2
  const tops: number[] = []
  let up = false
  for (let i = 0; i < 400 && !p.data[F.LIES]; i++) {
    p.update(1 / 120)
    const y = p.data[F.Y]
    assert.ok(y >= size - 1e-4, 'never under the ground')
    if (y < was && up) tops.push(was)
    up = y > was
    was = y
  }
  assert.ok(p.bounces >= 2 && tops.length >= 1, `it bounces (${p.bounces})`)
  tops.reduce((a, b) => (assert.ok(b < a, 'each bounce is lower'), b), 2)
  near(tops[0] - size, (2 - size) * KINDS[ROCK].bounce ** 2, 0.05, 'as high as its bounce allows')
  assert.equal(p.data[F.LIES], 1, 'and lies still')
  assert.ok(p.data[F.VX] === 0 && p.data[F.SPIN] === 0)
  assert.ok(p.data[F.LIFE] <= p.data[F.AGE] + KINDS[ROCK].lies + 1e-4, 'not for long')
}
{
  // down a slope: straight down onto it, off it to the low side
  const slope = (x: number): number => -0.4 * x
  const p = lone(ROCK, 2, [0, 0, 0], slope)
  while (!p.bounces) p.update(1 / 120)
  assert.ok(p.data[F.VX] > 0.5, 'off a slope it bounces downhill')
  // off the rampart: the floor it was struck off ends
  const wall = (x: number, _z: number, at: number): number => (x < 1 && at > 3 ? 5 : 0)
  const q = lone(ROCK, 5.5, [4, 0, 0], wall)
  assert.equal(q.data[F.C], 5)
  for (let i = 0; i < 300; i++) q.update(1 / 60)
  assert.ok(q.data[F.Y] < 0.2, 'over the edge it falls to the road')
}
{
  // ice breaks once, on a hard landing only
  const p = lone(ICE, 2, [0, 0, 0])
  p.data[F.WHOLE] = 1
  const size = p.data[F.SIZE]
  for (let i = 0; i < 45; i++) p.update(1 / 60)
  assert.equal(p.live, 3)
  for (let i = 0; i < 3; i++) assert.ok(p.data[i * ROW + F.SIZE] < size && p.data[i * ROW + F.WHOLE] === 0)
  const soft = lone(ICE, 0.1, [0, 0, 0])
  soft.data[F.WHOLE] = 1
  for (let i = 0; i < 30; i++) soft.update(1 / 60)
  assert.equal(soft.live, 1)
  const full = lone(ICE, 2, [0, 0, 0], flat, 1)
  full.data[F.WHOLE] = 1
  for (let i = 0; i < 45; i++) full.update(1 / 60)
  assert.equal(full.live, 1, 'no splinters without room')
  const drop = lone(DROP, 1, [0, 0, 0])
  for (let i = 0; i < 40; i++) drop.update(1 / 60)
  assert.equal(drop.data[F.LIES], 1, 'a drop splashes, it does not bounce')
}
assert.equal(sizeNow(ROCK, 0, 2), 1)
assert.equal(sizeNow(ROCK, 2, 2), 0)

// ---- the pool: never more than it was made for, always empty again ----

{
  const p = new DebrisPool(POOL.low, flat)
  const { data } = p
  for (let i = 0; i < 60; i++) {
    p.burst(FACTIONS[i % 4], i, 1.2, 0, 1, 0, 1, 1)
    p.update(1 / 60)
    assert.ok(p.live <= POOL.low)
  }
  assert.ok(p.thrown > POOL.low * 3 && p.live === POOL.low)
  for (let i = 0; i < 60 * 6; i++) p.update(1 / 60)
  assert.equal(p.live, 0, 'all gone after a while')
  assert.ok(p.data === data && data.every(Number.isFinite))
}

// ---- the feature in a match ----

const scene = new THREE.Scene()
const sun = new THREE.DirectionalLight(0xffffff, 3)
sun.position.set(0, 10, 0)
scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x444444, 1))
const duel = { active: true, player: { id: 1, x: 0, z: 0, hp: 200, alive: true }, foe: { id: 2, x: 0, z: 2, hp: 200, maxHp: 200, alive: true } }
let raid: CityDefense | null = null
const game = { mode: 'duel', phase: 'intro', paused: false }
const ctx = {
  scene,
  get mode() { return game.mode },
  get phase() { return game.phase },
  get paused() { return game.paused },
  element: 'fire',
  player: () => ({ x: 0, y: 0, z: 0, yaw: 0, hp: duel.player.hp, maxHp: 200 }),
  hook(name: string) {
    if (name === 'duelInfo') return structuredClone(duel)
    if (name === 'fighterSpots') return [{ id: 2, f: 'earth' }]
    if (name === 'unit') return { y: 0 }
    if (name === 'perfInfo') return { tier: 'medium' }
    if (name === 'cityRaid') return raid
    if (name === 'cityInfo') return { faction: 'tide', quality: 'low', defense: { on: { x: 0, y: 0, z: 50 } } }
    throw new Error(name)
  },
} as unknown as FeatureContext
const meshes = (s: THREE.Object3D): THREE.InstancedMesh[] => s.children.filter((o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh)
const frames = (n: number): void => { for (let i = 0; i < n; i++) plugin.update!(ctx, 1 / 30) }

const unmount = plugin.mount!(ctx) as () => void
game.mode = 'menu'
frames(2)
assert.equal(meshes(scene).length, 0, 'nothing in the menu')
game.mode = 'siege'
game.phase = 'play'
frames(2)
assert.equal(meshes(scene).length, 0, 'nor in another mode')
game.mode = 'duel'
game.phase = 'intro'
frames(2)
{
  const [mesh, ...more] = meshes(scene)
  assert.equal(more.length, 0, 'one mesh for all of it')
  assert.ok(!Array.isArray(mesh.material) && mesh.geometry.groups.length === 0, 'one draw')
  assert.equal(mesh.count, 0, 'none while nothing flies')
  assert.ok(!mesh.castShadow)
  game.phase = 'play'
  duel.foe.hp -= 1
  frames(2)
  assert.equal(mesh.count, 0, 'a burn is no blow')
  duel.foe.hp -= 30
  frames(2)
  assert.deepEqual(kindsIn(plugin.now!.pool), [SPARK, ASH], 'the player\'s own element on the foe')
  assert.equal(mesh.count, plugin.now!.pool.live)
  const e = mesh.instanceMatrix.array
  for (let i = 0; i < mesh.count; i++) {
    for (let k = 0; k < 16; k++) assert.ok(Number.isFinite(e[i * 16 + k]))
    // every one is a turned and stretched stone, never a mirrored one (its faces would be culled)
    assert.ok(new THREE.Matrix4().fromArray(e, i * 16).determinant() > 0, `piece ${i} is not inside out`)
  }
  near(e[14], 2 - HIT.skin, 1.5, 'by the foe')
  near(e[13], surfaceAt(0, 2) + HIT.chest, 1.2, 'at chest height')
  // a pause holds everything where it is
  const still = Array.from(e.slice(0, 64))
  game.paused = true
  frames(5)
  assert.deepEqual(Array.from(e.slice(0, 64)), still)
  game.paused = false
  frames(120)
  assert.equal(mesh.count, 0, 'and no draw again')
  duel.player.hp -= 40
  frames(2)
  assert.deepEqual(kindsIn(plugin.now!.pool), [ROCK, DUST], 'the foe\'s on the player')
  // a new round's health is no blow
  frames(150)
  duel.player.hp = duel.foe.hp = 200
  frames(2)
  assert.equal(mesh.count, 0)
  // over: everything freed
  const freed: string[] = []
  mesh.geometry.addEventListener('dispose', () => freed.push('geometry'))
  ;(mesh.material as THREE.Material).addEventListener('dispose', () => freed.push('material'))
  mesh.addEventListener('dispose', () => freed.push('mesh'))
  game.mode = 'menu'
  plugin.onModeChange!(ctx, 'menu')
  assert.deepEqual(freed.sort(), ['geometry', 'material', 'mesh'])
  assert.ok(meshes(scene).length === 0 && plugin.now === null)
}
{
  // a rematch in the same mode: new fighters, a new pool, still one mesh
  game.mode = 'duel'
  frames(1)
  duel.foe.id = 7
  duel.foe.hp = 50
  frames(3)
  assert.equal(meshes(scene).length, 1)
  assert.equal(plugin.now!.pool.live, 0)
  game.phase = 'ended'
  frames(1)
  assert.equal(meshes(scene).length, 0)
}

// ---- ... and in the raid ----

{
  const field = new THREE.Scene()
  const group = new THREE.Group()
  field.add(group)
  const raider = (id: number, x: number, z: number, kind = 'blade') => ({ id, x, y: 0, z, r: 0.45, hp: 180, kind })
  const raiders = [raider(1, 0, 52), raider(2, 5, 80), raider(3, 0, 300), ...Array.from({ length: 20 }, (_, i) => raider(10 + i, i, 70))]
  const fake = { group, health: 100, raid: { raiders }, walls: { space: { floorAt: () => 0, isUp: (y: number) => y > 2.5 } } }
  raid = fake as unknown as CityDefense
  game.mode = 'city'
  frames(2)
  const [mesh] = meshes(field)
  assert.ok(mesh && meshes(scene).length === 0, 'in the city\'s own scene')
  const { pool } = plugin.now!
  assert.equal(pool.max, POOL.low)
  raiders[0].hp -= 0.6
  raiders[2].hp -= 90
  frames(1)
  assert.equal(pool.live, 0, 'not for a burn, nor too far off to see')
  raiders[0].hp -= 40
  frames(1)
  assert.deepEqual(kindsIn(pool), [ICE, DROP], 'the city\'s element')
  frames(150)
  // a shell among twenty: no more than a few are shown, and the frame after is quiet
  const before = pool.thrown
  for (const r of raiders) if (r.id >= 10) r.hp -= 55
  frames(1)
  assert.ok(pool.thrown - before <= HIT.most * BLOWS.tide.reduce((n, [, c]) => n + c, 0))
  assert.ok(pool.thrown > before)
  frames(150)
  fake.health -= 14
  frames(1)
  assert.deepEqual(kindsIn(pool), [LEAF, STREAK], 'the raiders\' on the hero')
  group.removeFromParent()
  frames(1)
  assert.ok(meshes(field).length === 0 && plugin.now === null, 'gone with the raid')
  field.add(group)
  frames(1)
  assert.equal(meshes(field).length, 1)
  unmount()
  frames(2)
  assert.equal(meshes(field).length, 0, 'and with the feature')
}

console.log('combat-hit-sparks-debris: ok')
