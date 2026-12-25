// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/buildable-defense-traps/buildable-defense-traps.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { TRAP_SPOTS } from '../combat-siege/adapters/traps.ts'
import { PADS, TRAPS as PAD_TRAPS } from '../siege-tower-traps/rules.ts'
import plugin from './register.ts'
import { BUILD, GROUND, LaneTraps, SOCKETS, TRAPS, nearestFree, type TrapBlow, type TrapFoe } from './rules.ts'
import { LaneWorks } from './works.ts'

// ---- where they stand: on nobody else's ground, in reach, with room between ----

const deepest = Math.max(...Object.values(PAD_TRAPS).map((s) => s.hz + s.reach))
for (const s of SOCKETS) {
  const near = s.z - GROUND.hz - GROUND.reach
  for (const p of PADS) assert.ok(near > p.z + deepest, `${s.id}: clear of the pad ${p.id}`)
  for (const t of TRAP_SPOTS) assert.ok(near > t.z + 3, `${s.id}: clear of ${t.kind}`)
  assert.ok(s.z + GROUND.hz < 98, 'the hero can stand on all of it')
  assert.ok(s.z + GROUND.hz + GROUND.reach < RAID.from, 'and nobody comes into the world on it')
  for (const o of SOCKETS) if (o !== s) assert.ok(Math.abs(o.x - s.x) >= GROUND.hx * 2 + 1 || Math.abs(o.z - s.z) >= GROUND.hz * 2 + 1, `${s.id} and ${o.id}`)
}

// ---- the rules ----

const foe = (id: number, x: number, z: number, more: Partial<TrapFoe> = {}): TrapFoe => ({ id, x, y: 0, z, r: 0.45, hp: 100, ...more })
const at = SOCKETS[0]
for (const f of FACTION_IDS) {
  const s = TRAPS[f]
  assert.ok(s.damage > 0 && s.slow > 0 && s.drag > 0 && s.drag < 1, `${f} hurts and slows`)
  const run = (seconds: number, foes: TrapFoe[], step = 1 / 60): { hits: { id: number; at: number; blow: TrapBlow }[]; said: string[]; lanes: LaneTraps } => {
    const hits: { id: number; at: number; blow: TrapBlow }[] = []
    const said: string[] = []
    let now = 0
    const lanes = new LaneTraps(f, { hurt: (id, blow) => hits.push({ id, at: now, blow }), onEvent: (w) => said.push(w) })
    for (; now < seconds; now += step) lanes.update(step, foes)
    return { hits, said, lanes }
  }
  assert.deepEqual(run(5, [foe(1, at.x, at.z, { y: 2 })]).said, [], 'not from the air')
  assert.deepEqual(run(5, [foe(1, at.x, at.z, { hp: 0 })]).said, [], 'not by the fallen')
  assert.deepEqual(run(5, [foe(1, 0, 88)]).said, [], 'free ground does nothing')
  const per = s.every ? Math.round(s.active / s.every) : 1
  for (const step of [1 / 120, 1 / 30, 0.1, 0.5]) {
    const { hits, said } = run(s.fuse + s.active + s.recharge - 0.6, [foe(1, at.x, at.z), foe(2, at.x + GROUND.hx + GROUND.reach, at.z)], step)
    assert.deepEqual(said, ['stepped', 'fired'], `${f}: once at a step of ${step}`)
    assert.deepEqual([1, 2].map((id) => hits.filter((h) => h.id === id).length), [per, per], `${f}: ${per} hits at ${step}`)
  }
  assert.ok(run(3, [foe(1, at.x, at.z)]).hits[0].at >= s.fuse - 1 / 30, 'after the fuse')
  assert.deepEqual(run(s.fuse + s.active + s.recharge + s.fuse + 0.3, [foe(1, at.x, at.z)]).said, ['stepped', 'fired', 'armed', 'stepped', 'fired'], 'and again')

  // the way back to ready is steady, from nothing to all
  const { lanes } = run(s.fuse + s.active + 0.1, [foe(1, at.x, at.z)])
  const t = lanes.traps[0]
  let was = lanes.readiness(t)
  assert.ok(t.phase === 'recharge' && was < 0.05)
  while (t.phase === 'recharge') {
    lanes.update(0.1, [])
    assert.ok(lanes.readiness(t) > was)
    was = lanes.readiness(t)
  }
  assert.equal(was, 1)
}

{
  // building: only by standing there, only on the ground; begun and left, it is lost again
  const said: string[] = []
  const lanes = new LaneTraps('tide', { hurt: () => undefined, onEvent: (w, t) => said.push(`${w} ${t.id}`) })
  const free = lanes.traps.find((t) => t.phase === 'empty')!
  const pass = (seconds: number, who: { x: number; y: number; z: number } | null): void => { for (let i = 0; i < seconds; i += 0.05) lanes.update(0.05, [], who) }
  pass(3, null)
  pass(3, { x: free.x, y: 5, z: free.z })
  pass(3, { x: free.x + 3, y: 0, z: free.z })
  assert.equal(free.built, 0)
  pass(BUILD.seconds * 0.6, { x: free.x, y: 0, z: free.z })
  assert.ok(free.built > 0.5 && free.phase === 'empty')
  pass(BUILD.seconds * 2, null)
  assert.equal(free.built, 0)
  pass(BUILD.seconds + 0.1, { x: free.x, y: 0, z: free.z })
  assert.equal(free.phase, 'armed')
  assert.deepEqual(said, [`built ${free.id}`])
  for (let n = nearestFree(lanes.traps, 0, 50); n; n = nearestFree(lanes.traps, n.x, n.z)) pass(BUILD.seconds + 0.1, { x: n.x, y: 0, z: n.z })
  assert.ok(lanes.traps.every((t) => t.phase === 'armed'))
}

// ---- over a real raid ----

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const frame = (at: { x: number; y: number; z: number } | null) => ({ player: at && { ...at, yaw: 0 }, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } })

function city(faction: FactionId, seed = 1): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout, seed, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}

for (const f of FACTION_IDS) {
  const d = city(f)
  const before = Object.keys(d.raid).sort()
  const w = new LaneWorks(d)
  const run = (seconds: number, player: { x: number; y: number; z: number } | null = null, dt = 1 / 30): void => { for (let i = 0; i < seconds; i += 1 / 30) d.update(dt, frame(player)) }
  // the hero goes out and builds one
  const free = w.lanes.traps.find((t) => t.phase === 'empty')!
  run(BUILD.seconds + 0.2, { x: free.x, y: 0, z: free.z }, 0)
  assert.equal(free.built, 0, `${f}: nothing goes on while the raid stands still`)
  run(BUILD.seconds + 0.2, { x: free.x, y: 0, z: free.z })
  assert.equal(free.phase, 'armed', `${f}: built`)
  // a wave comes over them: hurt and slowed out on the lanes, where nobody else reaches yet
  assert.ok(d.raid.sound())
  let [hurt, slowed, seconds] = [false, false, 0]
  for (; seconds < 14; seconds += 1 / 30) {
    d.update(1 / 30, frame(null))
    for (const r of d.raid.raiders) if (r.z > 86) {
      hurt ||= r.hp < r.most
      slowed ||= r.slow > 0
    }
  }
  assert.ok(w.fired >= 2 && hurt && slowed, `${f}: fired ${w.fired}, hurt ${hurt}, slowed ${slowed}`)
  assert.ok(w.lanes.traps.some((t) => t.phase === 'recharge'), `${f}: on the way back`)
  // nobody builds in a wave
  const other = w.lanes.traps.find((t) => t.phase === 'empty')!
  run(BUILD.seconds + 0.2, { x: other.x, y: 0, z: other.z })
  assert.equal(other.phase, 'empty')
  const meshes = w.looks.group.children as THREE.InstancedMesh[]
  let triangles = 0
  for (const m of meshes) triangles += (SOCKETS.length * (m.geometry.index?.count ?? m.geometry.attributes.position.count)) / 3
  assert.ok(meshes.length <= 5 && triangles < 9000, `${f}: ${meshes.length} calls, ${triangles} triangles`)
  for (const m of meshes) for (const v of m.geometry.attributes.position.array) assert.ok(Number.isFinite(v))
  // taken off under somebody else's wrapping it only passes on; without one nothing is left
  const { fired } = w
  const mine = d.raid.update
  d.raid.update = (dt) => mine.call(d.raid, dt)
  w.dispose()
  run(3)
  assert.equal(w.fired, fired)
  assert.equal(d.group.getObjectByName('buildable-defense-traps'), undefined)
  delete (d.raid as { update?: unknown }).update
  const again = new LaneWorks(d)
  again.dispose()
  assert.deepEqual(Object.keys(d.raid).sort(), before)
  d.dispose()
}

// ---- whole raids nobody helps in: all six buy time, and win none alone (`all`: every faction) ----

{
  // (slowing alone lets raiders arrive in a bunch, and the gate falls sooner: the damage has to make up for it)
  const play = (f: FactionId, traps: boolean): { phase: string; felled: number; seconds: number } => {
    const d = city(f)
    const w = traps ? new LaneWorks(d) : null
    if (w) for (const t of w.lanes.traps) Object.assign(t, { phase: 'armed', built: 1 })
    let seconds = 0
    for (; seconds < 500 && !d.raid.over; seconds += 1 / 12) d.update(1 / 12, frame(null))
    const { phase, felled } = d.raid
    w?.dispose()
    d.dispose()
    return { phase, felled, seconds: Math.round(seconds) }
  }
  const { argv } = (globalThis as unknown as { process: { argv: string[] } }).process
  for (const f of argv[2] === 'all' ? FACTION_IDS : (['tide'] as const)) {
    const [none, six] = [play(f, false), play(f, true)]
    console.log(f, JSON.stringify({ none, six }))
    assert.ok(six.felled > none.felled * 1.2 && six.seconds > none.seconds, `${f}: felt`)
    assert.equal(six.phase, 'lost', `${f}: no raid is won by traps`)
  }
}

{
  // the plugin: asks for nothing outside the city, adds nothing to the page
  const off = plugin.mount!({} as never) as () => void
  plugin.update!({ mode: 'duel', hook: () => { throw new Error('not asked') } } as never, 0.016)
  plugin.update!({ mode: 'city', hook: () => null } as never, 0.016)
  plugin.onModeChange!({} as never, 'menu')
  off()
  assert.equal(plugin.id, 'buildable-defense-traps')
}
console.log('buildable-defense-traps ok')
