// The lookouts over a real raid and real sieges: who is seen, when, what is marked, and what it costs.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/scout-watchtowers/scout-watchtowers.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { RAMPART, planRamparts } from '../../bases/city-expansion/wall-defense/rampartWalkway.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { LIFE, wallFlags } from '../../bases/integration/city-details/living-city.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { Raid } from '../../bases/integration/city-defense/raid.ts'
import { FOLLOWER_KEYS, followersOf } from '../../bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import type { FeatureContext } from '../types.ts'
import { TowerLook } from './look.ts'
import { RAID_TOWERS, ROADS, RaidEyes, SIEGE_TOWERS, SIGNAL, SiegeEyes, Watch, YARD_TOWERS, markLight } from './rules.ts'
import plugin, { towersNow } from './register.ts'
import { TOWER } from './shapes.ts'

const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const T = 1 / 30
const layout = starterBaseLayout('stone', 1)

// ---- where they stand ----
{
  for (const spots of [YARD_TOWERS, RAID_TOWERS, SIEGE_TOWERS]) assert.deepEqual(spots.map((s) => Math.sign(s.x)), [-1, 1], 'one on each side')
  // the raid: on the ramparts' floor, no leg where anybody can stand, and headroom under the platform
  const plan = planRamparts(layout)
  assert.ok(TOWER.floor - 0.4 > RAMPART.body + 0.4)
  for (const s of RAID_TOWERS) {
    assert.equal(s.y, plan.height)
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const [x, z] = [s.x + a * s.half, s.z + b * s.half]
      assert.ok(plan.floors.some((f) => x > f.minX && x < f.maxX && z > f.minZ && z < f.maxZ), `a leg in the air at ${x}, ${z}`)
      const near = plan.blocks.some((f) => f.y0 <= plan.height && f.y1 > plan.height + 0.5 && x > f.minX - 0.3 && x < f.maxX + 0.3 && z > f.minZ - 0.3 && z < f.maxZ + 0.3)
      assert.ok(near, `a leg in the way at ${x}, ${z}`)
    }
    for (const b of plan.bastions) assert.ok(Math.hypot(b.mount.x - s.x, b.mount.z - s.z) > 8, 'clear of the cannons')
  }
  // the walkable base: on the wall, clear of the flags that are set in its parapet on every quality
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { height: 5, watchtowers: 1, stairs: false, textureSize: 64, detail: 'lite' }))
  for (const s of YARD_TOWERS) {
    assert.ok(walls.walkways.some((w) => w.id.endsWith('/walk') && w.from.y === s.y && Math.abs(w.from.z - s.z) < 0.5 && s.x >= Math.min(w.from.x, w.to.x) - 0.1 && s.x <= Math.max(w.from.x, w.to.x) + 0.1))
    for (const q of Object.values(LIFE)) for (const f of wallFlags(walls.walkways, q.every)) assert.ok(Math.abs(f.x - s.x) > s.half + 0.4 || Math.abs(f.z - s.z) > 3, `a flag in the tower at ${f.x}`)
  }
}

// ---- the signal ----
{
  const w = new Watch(RAID_TOWERS)
  const go = (s: number): void => { for (let t = 0; t < s; t += T) w.step(T) }
  const up = (): string => w.lookouts.map((l) => (l.up > 0.99 ? 1 : l.up < 0.01 ? 0 : '~')).join('')
  assert.equal(up(), '00')
  assert.ok(w.sight(2, 20, 72, Math.PI))
  go(1)
  assert.equal(up(), '01', 'only the tower on that side')
  const r = w.lookouts[1]
  assert.ok(Math.abs(r.yaw - Math.atan2(20 - r.spot.x, 72 - r.spot.z)) < 0.02, 'and it looks that way')
  assert.ok(markLight(w.marks[2].t) === 1)
  go(SIGNAL.mark)
  assert.equal(markLight(w.marks[2].t), 0, 'the ground is marked only briefly')
  assert.ok(!w.sight(2, 20, 72, Math.PI), 'and not again at once')
  assert.equal(w.seen, 1)
  go(SIGNAL.flag + 1)
  assert.equal(up(), '00')
  go(SIGNAL.again)
  assert.ok(w.sight(1, 3, 72, Math.PI))
  go(1)
  assert.equal(up(), '11', 'the middle road is everybody\'s')
  w.quiet()
  go(1.5)
  assert.equal(up(), '00')
  assert.ok(w.marks.every((m) => markLight(m.t) === 0))
}

// ---- the raid: each wave once, before it is at the gate ----
{
  const raid = new Raid({ onGate() {}, onPot() {}, targets: () => [], field: () => [], onMan() {} }, 1)
  const w = new Watch(RAID_TOWERS)
  const eyes = new RaidEyes({ raid } as Pick<CityDefense, 'raid'>)
  const at: { wave: number; nearest: number }[] = []
  for (let t = 0; t < 400 && at.length < 3; t += T) {
    raid.update(T)
    const before = w.seen
    eyes.look(w)
    w.step(T)
    if (w.seen > before) at.push({ wave: raid.wave, nearest: Math.min(...raid.living.map((r) => r.z)) })
    if (raid.phase !== 'wave') {
      assert.equal(w.seen, raid.wave, 'nobody signals before they come')
      raid.sound()
    } else if (raid.living.some((r) => r.z < 60)) for (const r of raid.living) raid.hurt(r.id, { damage: 1e5 })
  }
  assert.deepEqual(at.map((a) => a.wave), [1, 2, 3])
  for (const a of at) assert.ok(a.nearest > SIGNAL.raidMark + 15, `seen at ${a.nearest}`)
  const m = w.marks[1]
  assert.ok(m.z === SIGNAL.raidMark && Math.cos(m.yaw) < -0.8, 'towards the gate')
  raid.lose()
  eyes.look(w)
  w.step(1.5)
  assert.ok(w.lookouts.every((l) => l.up === 0), 'over: flags down')
}

// ---- a base siege, attacked and defended ----
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 3 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
const siege = (player: 'attacker' | 'defender' | null): SiegeMatch => new SiegeMatch({
  seed: 3, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['e', 'f', 'g', 'h'].map(men), wallLevel: 1, turretLevel: 1,
  player, trophies: { attack: 0, defend: 0 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
for (const player of ['defender', 'attacker'] as const) {
  const m = siege(player)
  const w = new Watch(SIEGE_TOWERS)
  const eyes = new SiegeEyes(m)
  eyes.look(w)
  assert.equal(w.seen, 0)
  m.begin()
  if (player === 'attacker') {
    m.hero = { x: 0, z: -150, yaw: 0, up: true }
    m.step(T)
    eyes.look(w)
    assert.equal(w.seen, 0, 'nobody is seen in the camp')
    assert.ok(m.command({ command: 'flank-left' }).ok)
  }
  for (let t = 0; t < 90 && !w.seen; t += T) {
    m.step(T)
    eyes.look(w)
    w.step(T)
  }
  assert.ok(w.seen > 0, `${player}: somebody is seen`)
  const { faceZ } = m.ground.field.wall
  const i = w.marks.findIndex((k) => k.t >= 0)
  const mark = w.marks[i]
  const line = Object.values(m.ground.field.lanes).map((l) => Math.min(...l.line.map((p) => Math.hypot(p.x - mark.x, p.z - mark.z))))
  assert.ok(mark.z === faceZ - SIGNAL.siegeMark && Math.min(...line) < 16, 'on a road before the wall')
  assert.ok(Math.cos(mark.yaw) > 0.8, 'towards the wall')
  if (player === 'attacker') {
    const l = m.ground.field.lanes.left
    assert.ok(Math.abs(mark.x) > SIGNAL.both && Math.sign(mark.x) === Math.sign(l.line[2].x), 'on the road they were sent by')
    assert.equal(w.lookouts.filter((k) => k.left > 0).length, 1)
    assert.equal(w.lookouts.find((k) => k.left > 0)!.spot.side, Math.sign(mark.x))
  }
  const told = w.seen
  for (let k = 0; k < 40; k++) eyes.look(w)
  assert.equal(w.seen, told, 'told once')
}

// ---- what is drawn ----
for (const faction of FACTION_IDS) {
  const w = new Watch(SIEGE_TOWERS)
  const look = new TowerLook(faction, SIEGE_TOWERS, w, (x, z) => x * 0.1 - z * 0.05)
  const scene = new THREE.Scene()
  assert.ok(!look.inScene)
  const root = new THREE.Group().add(look.group)
  scene.add(root)
  assert.ok(look.inScene)
  let tris = 0
  let drawn = 0
  scene.traverse((o) => {
    assert.ok(!(o instanceof THREE.Light))
    if (!(o instanceof THREE.Mesh)) return
    if (o.visible) drawn++
    const g = o.geometry as THREE.BufferGeometry
    const p = g.getAttribute('position')
    for (let i = 0; i < p.array.length; i++) assert.ok(Number.isFinite(p.array[i]), o.name)
    tris += ((g.index?.count ?? p.count) / 3) * (o instanceof THREE.InstancedMesh ? o.count : 1)
  })
  assert.equal(drawn, 4, 'the marks are not drawn while there are none')
  assert.ok(tris < 9000, `${tris} triangles`)
  // the flag: behind the boards, then well over the lookout's head and clear of the roof
  const m = new THREE.Matrix4()
  const flags = look.group.getObjectByName('scout-flags') as THREE.InstancedMesh
  const top = (): THREE.Vector3 => {
    flags.getMatrixAt(1, m)
    return new THREE.Vector3(0, TOWER.staff, 0).applyMatrix4(m)
  }
  const floor = SIEGE_TOWERS[1].y + TOWER.floor
  assert.ok(top().y < floor + TOWER.boards && top().y > floor, `down: ${top().y - floor}`)
  w.sight(1, 0, -83, 0)
  for (let t = 0; t < 1; t += T) {
    w.step(T)
    look.draw(T, false)
  }
  assert.ok(top().y > floor + 3 && top().z < SIEGE_TOWERS[1].z, `up: ${top().y - floor}`)
  assert.ok(look.marks.mesh.visible)
  const p = look.marks.mesh.geometry.getAttribute('position')
  let on = 0
  for (let i = 0; i < p.count; i++) if (p.getZ(i) < -60) {
    on++
    assert.ok(Math.abs(p.getY(i) - (p.getX(i) * 0.1 - p.getZ(i) * 0.05)) < 0.12, 'on the ground')
  }
  assert.equal(on, p.count / ROADS)
  look.dispose()
  assert.equal(root.children.length, 0)
}

// ---- in the game: a base, a siege, and nothing left behind ----
{
  const { build } = CityWorld.prototype
  CityWorld.prototype.build = async () => true
  const stub = CityWorld.prototype.build
  const scene = new THREE.Scene()
  let mode = 'city'
  let match: SiegeMatch | null = null
  const ctx = { scene, get mode() { return mode }, paused: false, hook: (n: string) => (n === 'siegeMatch' ? match : null) } as unknown as FeatureContext
  const off = plugin.mount!(ctx) as () => void
  for (let visit = 0; visit < 2; visit++) {
    const city = new THREE.Scene()
    const outpost = new THREE.Group()
    outpost.name = 'outpost'
    city.add(outpost)
    const world: CityWorld = Object.assign(Object.create(CityWorld.prototype), { scene: city, quality: 'low', plan: { faction: 'tide' } })
    await world.build(async () => {})
    plugin.update!(ctx, T)
    assert.equal(outpost.children.length, 1, 'the base has its towers')
    assert.ok(towersNow().yard && !towersNow().battle)
    city.clear()
    plugin.update!(ctx, T)
    assert.equal(towersNow().yard, null)
  }
  mode = 'siege'
  const m = siege('defender')
  assert.ok(m.o.player && FOLLOWER_KEYS && followersOf(m).length === 0, 'they are no followers')
  plugin.update!(ctx, T)
  assert.equal(scene.children.length, 1, 'there before the siege is shown')
  match = m
  m.begin()
  plugin.update!(ctx, T)
  match = null
  mode = 'menu'
  plugin.update!(ctx, T)
  assert.equal(scene.children.length, 0, 'gone with it')
  followersOf(siege(null))
  assert.equal(scene.children.length, 0, 'none for a siege nobody plays')
  off()
  assert.equal(CityWorld.prototype.build, stub)
  CityWorld.prototype.build = build
}

// ---- what a frame leaves behind ----
if (gc) {
  const m = siege('defender')
  m.begin()
  for (let t = 0; t < 20; t += T) m.step(T)
  const w = new Watch(SIEGE_TOWERS)
  const eyes = new SiegeEyes(m)
  const look = new TowerLook('stone', SIEGE_TOWERS, w, () => 0)
  const N = 3000
  const frame = (i: number): void => {
    if (i % 12 === 0) eyes.look(w)
    if (i % 700 === 0) w.sight(i % 3, 0, -80, 0)
    w.step(1 / 60)
    look.draw(1 / 60, false)
  }
  for (let i = 0; i < N; i++) frame(i)
  // the quietest of several rounds: on a busy machine the loop is not compiled yet in the first, and numbers are boxed. What a
  // frame really makes is in every round.
  let bytes = Infinity
  for (let round = 0; round < 30 && bytes >= 100; round++) {
    await new Promise<void>((done) => { setTimeout(done, 20) })
    gc()
    const before = node!.memoryUsage().heapUsed
    for (let i = 0; i < N; i++) frame(i)
    bytes = Math.min(bytes, (node!.memoryUsage().heapUsed - before) / N)
  }
  console.log(`${bytes.toFixed(0)} bytes a tick`)
  assert.ok(bytes < 400, `${bytes.toFixed(0)} bytes a tick`)
  look.dispose()
}

console.log('scout-watchtowers: ok')
