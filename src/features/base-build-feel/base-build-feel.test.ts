// node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-build-feel/base-build-feel.test.ts
// The rules, then all four real bases with every structure at every level: what the ghost is made of, that a building comes
// up without a jump and stands exactly where the city put it, where flags stand, what is freed, and what a frame costs.
// The picture itself is lab/check.cjs.
import assert from 'node:assert/strict'
// @ts-expect-error Node's own modules are not typed here
import { readdirSync, readFileSync } from 'node:fs'
import * as THREE from 'three'
import { FACTION_IDS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { BuildHud } from '../../bases/integration/city-details/build-hud.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { plots, spawn, structures, type Building, type Structure } from '../../bases/integration/city-details/construction.ts'
// @ts-expect-error a plain script
import { BANNED } from '../../../docs/elemental-bases/ip-audit/safe.mjs'
import type { FeatureContext } from '../types.ts'
import { BuildFeel, type Wishes } from './feel.ts'
import plugin from './register.ts'
import {
  AIR, BUDGET, CARDS, FLAGS, GHOST_HUE, NO_HUE, RISE, SNAP, arrival, dustMote, flagsOf, footOf, idleCard, idleMote, nextOf, popMote, riseFrom, risePose, settle, thrown,
  type Mote, type Pose, type Quality, type Room, type Start,
} from './rules.ts'
import { edgesOf, shapeOf } from './shape.ts'

const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const KINDS = Object.keys(structures) as Structure[]
const LEVELS = [1, 2, 3] as const
const QUALITIES: readonly Quality[] = ['low', 'medium', 'high']
const ALL: readonly Building[] = KINDS.flatMap((kind) => LEVELS.map((level) => ({ kind, level })))
const rest = async (): Promise<void> => undefined
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) <= by

// ---- its own words, and what it must not do: no light, no sound, nothing written on the page
const here = new URL('.', import.meta.url)
for (const file of readdirSync(here, { recursive: true }) as string[]) {
  if (!/\.(ts|md|cjs)$/.test(file)) continue
  const text = readFileSync(new URL(file, here), 'utf8') as string
  text.split('\n').forEach((line, i) => assert.ok(!BANNED.test(line), `${file}:${i + 1}: ${line}`))
  if (file.includes('/') || !file.endsWith('.ts') || file.endsWith('.test.ts')) continue
  assert.ok(!/\b(?:Point|Spot|Directional|Hemisphere|Ambient|RectArea)Light\b/.test(text), `${file} makes a light`)
  assert.ok(!/\bdocument\b|innerHTML|textContent|classList|\.style\b|Audio/.test(text), `${file} writes on the page`)
  assert.ok(!/Math\.(?:random|hypot)|\w \*\* \w/.test(text), file)
}

// ---- how things move: from 0 to 1, over it once, no jump
for (const past of [SNAP.past, RISE.past]) {
  assert.ok(near(settle(0, past), 0) && near(settle(1, past), 1))
  assert.ok(near(settle(arrival(past), past), 1), 'the click is when it is there for the first time')
  let most = 0
  for (let t = 0; t < 1; t += 0.01) {
    const now = settle(t, past)
    assert.ok(Math.abs(settle(t + 0.01, past) - now) < 0.06, 'no jump')
    if (t < arrival(past)) assert.ok(now <= 1 + 1e-9)
    most = Math.max(most, now)
  }
  assert.ok(most > 1.05 && most < 1.14, `it goes ${most} far`)
}

// ---- what the ghost is of
assert.deepEqual(nextOf(null, 'forge'), { kind: 'forge', level: 1 })
assert.deepEqual(nextOf(undefined, 'stall'), { kind: 'stall', level: 1 })
assert.deepEqual(nextOf({ kind: 'tower', level: 1 }, 'forge'), { kind: 'tower', level: 2 }, 'what stands there, not what is chosen')
assert.deepEqual(nextOf({ kind: 'tower', level: 2 }, 'forge'), { kind: 'tower', level: 3 })
assert.equal(nextOf({ kind: 'tower', level: 3 }, 'forge'), null)

// ---- the way up: starts no higher than what was seen until then, no jump, a small overshoot, and ends as if nothing had been
{
  const from: Start = { sunk: 0, wide: 1, tall: 1, time: 0 }
  const pose: Pose = { y: 0, wide: 1, tall: 1 }
  const DT = 1 / 60
  for (const b of ALL) for (const top of [1.4, 4, 13]) for (const was of [0, top * 0.72, top]) for (const low of was ? [0, 0.6] : [0]) {
    if (b.level === 1 && was) continue
    const say = `${b.kind} ${b.level}, ${top} m on ${was} m`
    riseFrom(from, b, top, was, low)
    assert.ok(from.time >= RISE.least && from.time <= RISE.most, `${say}: ${from.time} s`)
    const height = (): number => pose.y + pose.tall * top
    risePose(pose, 0, top, from)
    if (!was) assert.ok(height() <= 0, `${say}: it starts under the ground`)
    else assert.ok(height() <= was + 1e-6, `${say}: it starts at ${height()}`)
    let last = height()
    let most = last
    for (let t = DT; t < from.time + DT; t += DT) {
      risePose(pose, t / from.time, top, from)
      assert.ok(Math.abs(height() - last) < 0.09 * (from.sunk + top * 0.3) + 0.1, `${say}: a jump of ${height() - last}`)
      assert.ok(pose.wide > 0.8 && pose.wide < 1.08 && pose.tall > 0.8)
      last = height()
      most = Math.max(most, last)
    }
    assert.ok(most < top + Math.max(0.3, top * 0.08), `${say}: ${most - top} m too tall`)
    assert.deepEqual(pose, { y: 0, wide: 1, tall: 1 })
  }
}

// ---- a ghost never looks like one that is refused: not by its hue, nor, to who cannot tell that, by how bright it is
for (const f of FACTION_IDS) {
  const [a, b] = [new THREE.Color(GHOST_HUE[f]), new THREE.Color(NO_HUE)]
  const light = (c: THREE.Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
  assert.ok(a.g > b.g * 3 && light(a) > light(b) * 1.8, f)
}

// ---- where the edges of a shape run: a box has twelve, and none across its sides; a ball has none
{
  const lines = (g: THREE.BufferGeometry): number => {
    const flat = g.index ? g.toNonIndexed() : g
    const e = edgesOf(flat.getAttribute('position').array as Float32Array)
    let n = 0
    for (let i = 0; i < e.length; i += 12) for (let k = 0; k < 3; k++) {
      const three = [e[i + k], e[i + 4 + k], e[i + 8 + k]]
      if (three.every((v) => v === 255)) continue
      assert.deepEqual(three, [0, 1, 2].map((c) => (c === k ? 255 : 0)))
      n++
    }
    return n
  }
  assert.equal(lines(new THREE.BoxGeometry(2, 3, 4)), 24, 'each edge from both of its sides')
  assert.equal(lines(new THREE.SphereGeometry(1, 24, 16)), 0)
}

// ---- what is in the air: in every faction's own shares, near its building, small, and never more than there is room for
const finite = (m: Mote): boolean => [m.x, m.y, m.z, m.gx, m.gy, m.gz, m.life, m.size].every(Number.isFinite)
for (const f of FACTION_IDS) {
  const { idle } = AIR[f]
  assert.ok(near(idle.reduce((n, [, share]) => n + share, 0), 1))
  for (const quality of QUALITIES) {
    const n = BUDGET[quality].idle
    for (const [card, share] of idle) {
      const got = Array.from({ length: n }, (_, k) => idleCard(f, k)).filter((c) => c === card).length
      assert.ok(got >= 1 && Math.abs(got / n - share) < 0.15, `${f} ${quality}: ${got} ${card}s of ${n}`)
    }
  }
  const rnd = makeRng(7)
  for (const b of ALL) {
    const room: Room = { x: 0, z: 0, ...footOf(b), top: b.kind === 'tower' ? 13 : 4 }
    const far = Math.max(room.wide, room.deep)
    for (let k = 0; k < 40; k++) {
      const m = idleMote(f, b.kind, room, k, rnd, { x: 0.8, z: 0.6 })
      assert.ok(finite(m) && m.y > 0 && m.y + m.gy >= 0 && m.y + m.gy < room.top + 4, `${f} ${b.kind}: ${JSON.stringify(m)}`)
      assert.ok(Math.abs(m.x) < far + 2.5 && Math.abs(m.z) < far + 2.5 && Math.abs(m.gx) < 5 && Math.abs(m.gz) < 5)
      assert.ok(m.life >= 3 && (m.card === 'mist' ? m.size < 1.8 : m.size < 0.1))
    }
    for (let k = 0; k < 20; k++) for (const m of [dustMote(f, room, rnd), popMote(f, room, rnd)]) assert.ok(finite(m) && m.y > 0 && m.life <= 1.5 && m.size < 1.1)
    for (const quality of QUALITIES) {
      const { dust, pop } = thrown(quality, room)
      // (a second building right after the first must not take the first one's dust away)
      assert.ok(dust >= 6 && pop >= 6 && (dust + pop) * 1.8 < BUDGET[quality].pool, `${b.kind} ${quality}: ${dust} and ${pop}`)
    }
  }
}
assert.ok(CARDS.length === 4)

// ---- the real bases

const buzzed: string[] = []
let calm = false
const wishes: Wishes = { calm: () => calm, buzz: (p) => void buzzed.push(p.join('-')) }
const open = async (faction: FactionId, quality: Quality = 'low'): Promise<CityWorld> => {
  const world = new CityWorld({ faction, seed: 1, quality, time: 'goldenHour' })
  assert.ok(await world.build(rest))
  return world
}
const DT = 1 / 60
const camera = new THREE.PerspectiveCamera(50, 2, 0.1, 400)
camera.position.set(0, 3, 0)
camera.lookAt(-12, 2, 19)
camera.updateMatrixWorld()
const rootOf = (w: CityWorld, plot: number): THREE.Object3D => w.scene.getObjectByName(`outpost-plot-${plot}`)!
const still = (o: THREE.Object3D): boolean => o.position.x === 0 && o.position.y === 0 && o.position.z === 0 && o.scale.x === 1 && o.scale.y === 1 && o.scale.z === 1
const boxOf = (o: THREE.Object3D): THREE.Box3 => new THREE.Box3().setFromObject(o)
/** As the plugin does it (register.ts). */
const place = (w: CityWorld, f: BuildFeel, plot: number, b: Building | null, who = { x: spawn.x, z: spawn.z }): void => {
  const was = f.reach(plot)
  w.place(plot, b, who)
  if ((w.settlement.buildings[plot] ?? null) !== b) f.refused()
  else if (b) f.built(plot, b, was)
  else f.cleared(plot, was)
}
/** How many flags belong on all that stands. */
const flown = (w: CityWorld): number => w.settlement.buildings.reduce((n, b) => n + (b ? flagsOf(b).length : 0), 0)
const run = (f: BuildFeel, seconds: number, who = spawn): void => {
  for (let t = 0; t < seconds; t += DT) f.update(DT, who, camera)
}

for (const faction of FACTION_IDS) {
  const world = await open(faction)
  const before = world.scene.children.length
  const feel = new BuildFeel(world, wishes)
  assert.equal(world.scene.children.length, before + 1)
  const meshes: THREE.Mesh[] = []
  feel.group.traverse((o) => {
    assert.ok(!(o instanceof THREE.Light), 'no lights')
    if (o instanceof THREE.Mesh) meshes.push(o)
  })
  assert.ok(meshes.length <= 6 && meshes.every((m) => !Array.isArray(m.material) && !m.castShadow), 'six draw calls at the very most')
  assert.ok(meshes.every((m) => !m.visible || !m.parent!.visible), 'an empty base draws none of it')
  const freed = new Set<string>()
  for (const m of meshes) for (const what of [m.geometry, m.material as THREE.Material]) what.addEventListener('dispose', () => void freed.add(what.uuid))

  // ---- every structure at every level, on plots before and behind the yard's middle
  const ray = new THREE.Raycaster()
  for (const [k, kind] of KINDS.entries()) {
    const plot = k
    const at = plots[plot]
    let seen = 0
    for (const level of LEVELS) {
      const b: Building = { kind, level }
      const say = `${faction} ${kind} ${level}`
      feel.aim(plot, kind)
      // the ghost clicks into place before anybody could press the button twice
      run(feel, SNAP.time + SNAP.rest + 0.1)
      assert.ok(feel.ghost.is(plot, b), `${say}: ${feel.info().ghost.of}`)
      const { position: p, scale: s } = feel.ghost.group
      assert.ok(p.x === at.x && p.y === 0 && p.z === at.z && s.x === 1 && s.y === 1, `${say}: the ghost is where it belongs`)

      // it is the real thing's own shape
      const ghost = shapeOf(world, at, b)
      const reach = feel.reach(plot)
      assert.ok(near(reach, seen, 1e-6), `${say}: ${reach} m were seen, ${seen} m`)
      place(world, feel, plot, b)
      const root = rootOf(world, plot)
      assert.equal(feel.rising.count, 1)
      const first = boxOf(root).max.y
      assert.ok(first <= seen + 0.02, `${say}: it shows ${first} m at once, over ${seen} m`)
      let last = first
      for (let t = 0; t < RISE.most + 0.1; t += DT) {
        feel.update(DT, spawn, camera)
        const now = boxOf(root).max.y
        assert.ok(Math.abs(now - last) < 1.4, `${say}: jumps ${now - last} m`)
        last = now
      }
      assert.ok(!feel.rising.count && still(root), `${say}: ${root.position.toArray()} ${root.scale.toArray()}`)
      const box = boxOf(root)
      seen = box.max.y
      ghost.geometry.computeBoundingBox()
      const { min, max } = ghost.geometry.boundingBox!
      for (const axis of ['x', 'z'] as const) {
        assert.ok(near(min[axis] + at[axis], box.min[axis], 0.12) && near(max[axis] + at[axis], box.max[axis], 0.12), `${say}: the ghost's ${axis} ${min[axis]} to ${max[axis]}`)
      }
      assert.ok(near(ghost.top, seen, 0.12) && near(max.y, ghost.top), `${say}: the ghost's top ${ghost.top}, ${seen}`)
      assert.ok(ghost.geometry.getAttribute('position').count / 3 < 9000, `${say}: light enough for a phone`)
      assert.ok(ghost.solids.length > 0)
      ghost.geometry.dispose()

      // its room is the real one, so that what drifts round it does not drift in its walls
      const foot = footOf(b)
      const solid = boxOf(root)
      assert.ok(foot.wide <= (solid.max.x - solid.min.x) / 2 + 0.1 && foot.deep <= (solid.max.z - solid.min.z) / 2 + 0.1, `${say}: ${JSON.stringify(foot)}`)

      // flags: a foot in the roof or on the ground, a tip over what is round it
      const flags = flagsOf(b)
      assert.ok(flags.length >= 1 && flags.length <= FLAGS && feel.info().flags === flown(world), `${say}: ${feel.info().flags} flags are up`)
      const front = at.z > 0 ? -1 : 1
      for (const flag of flags) {
        const x = at.x + flag.x * front
        const z = at.z + flag.front * front
        ray.set(new THREE.Vector3(x, flag.y + flag.long, z), new THREE.Vector3(0, -1, 0))
        const hit = ray.intersectObject(root, true)[0]
        if (flag.y > 0) assert.ok(hit && hit.point.y >= flag.y - 0.03 && hit.point.y - flag.y < 1.1, `${say}: a flag from ${flag.y} m stands on ${hit?.point.y} m`)
        assert.ok(flag.y + flag.long > (hit?.point.y ?? 0) + 0.5, `${say}: its cloth flies clear`)
      }
    }
    // no more to come: no ghost
    feel.aim(plot, kind)
    run(feel, 1)
    assert.equal(feel.info().ghost.of, null)
  }
  assert.ok(feel.info().ghost.kept <= SNAP.keep)
  assert.ok(feel.motes.idle.mesh.visible && feel.flags.mesh.visible)
  assert.equal(feel.motes.idle.count, BUDGET.low.idle * plots.length)
  // whoever draws less of the city's own drift draws less of this: as much from every plot, and as much of what is thrown up
  {
    const { geometry } = feel.motes.idle.mesh
    const { array } = geometry.getAttribute('aFrom')
    const left = plots.map(() => 0)
    for (let i = 0; i < feel.motes.idle.count / 2; i++) {
      const [x, z] = [array[i * 4], array[i * 4 + 2]]
      const by = plots.map((p) => Math.abs(p.x - x) + Math.abs(p.z - z))
      left[by.indexOf(Math.min(...by))]++
    }
    assert.deepEqual(left, plots.map(() => BUDGET.low.idle / 2))
    const threw = (): number => {
      const { array: go } = feel.motes.pool.mesh.geometry.getAttribute('aGo')
      feel.motes.pool.mesh.geometry.getAttribute('aGo').array.fill(0)
      feel.motes.throwUp(false, { x: 0, z: 0, wide: 2, deep: 2, top: 3 }, 0.1)
      return Array.from({ length: go.length / 4 }, (_, i) => go[i * 4 + 3]).filter(Boolean).length
    }
    const all = threw()
    geometry.instanceCount = feel.motes.idle.count / 2
    assert.ok(all > 4 && Math.abs(threw() - all / 2) <= 1, `${all} were thrown up`)
    geometry.instanceCount = feel.motes.idle.count
  }

  // ---- another view: the Giant City has none of these buildings, and while the walls are held nothing drifts
  const player = { ...spawn }
  feel.leave()
  world.switchView('city', player)
  feel.turned()
  run(feel, 0.5)
  assert.ok(meshes.every((m) => !m.visible || !m.parent!.visible), 'nothing of it in the Giant City')
  if (faction === 'stone') {
    world.switchView('defend', player)
    feel.turned()
    assert.ok(feel.flags.mesh.visible && !feel.motes.idle.mesh.visible)
  }
  world.switchView('outpost', player)
  feel.turned()
  assert.ok(feel.motes.idle.mesh.visible && feel.flags.mesh.visible)

  // ---- taken away, on open ground again, and refused where somebody stands
  place(world, feel, 0, null)
  assert.equal(feel.reach(0), 0)
  assert.equal(feel.info().flags, flown(world))
  feel.aim(0, 'lodge')
  run(feel, 0.5)
  assert.ok(feel.ghost.is(0, { kind: 'lodge', level: 1 }) && feel.ghost.red < 0.01)
  const inside = { x: plots[0].x, z: plots[0].z }
  for (let t = 0; t < 0.6; t += DT) feel.update(DT, inside, camera)
  assert.ok(feel.info().blocked && feel.ghost.red > 0.95, 'red before the button is pressed')
  buzzed.length = 0
  place(world, feel, 0, { kind: 'lodge', level: 1 }, inside)
  assert.equal(world.settlement.buildings[0], null)
  assert.ok(buzzed.length === 1 && buzzed[0].split('-').length === 3, 'refused')
  feel.update(DT * 4, inside, camera)
  assert.ok(!near(feel.ghost.group.position.x, plots[0].x, 0.01) || !near(feel.ghost.group.position.z, plots[0].z, 0.01), 'it shakes its head')
  run(feel, 1)
  assert.ok(feel.ghost.group.position.x === plots[0].x && feel.ghost.group.position.z === plots[0].z && feel.ghost.red < 0.01, 'and is as before once the way is free')

  // ---- the next plot: it comes from the side of the last one, and clicks once
  buzzed.length = 0
  place(world, feel, 1, null)
  feel.aim(1, 'lodge')
  assert.ok(feel.ghost.group.position.x < plots[1].x - 1 && feel.ghost.group.position.y > 0.3, 'from where the last one was')
  run(feel, 1)
  assert.deepEqual(buzzed, ['8'], 'one click')
  const { position } = feel.ghost.group
  assert.ok(position.x === plots[1].x && position.y === 0)
  feel.aim(1, 'lodge')
  run(feel, 1)
  assert.deepEqual(buzzed, ['8'], 'painted again, it does not click again')
  feel.aim(1, 'cannon')
  assert.ok(feel.ghost.is(1, { kind: 'cannon', level: 1 }) && feel.ghost.group.scale.y < 0.9 && position.y === 0, 'another kind grows where it is')

  // ---- raised again before it has come up; taken away on its way; the view turned meanwhile
  place(world, feel, 1, { kind: 'tower', level: 1 })
  run(feel, 0.2)
  const seen = boxOf(rootOf(world, 1)).max.y
  assert.ok(seen > 1 && seen < boxOf(rootOf(world, 1)).max.y + 1)
  assert.ok(near(feel.reach(1), seen, 0.05), `half way up: ${feel.reach(1)}, ${seen}`)
  place(world, feel, 1, { kind: 'tower', level: 2 })
  assert.ok(near(boxOf(rootOf(world, 1)).max.y, seen, 0.05), 'the next level goes on from there')
  assert.equal(feel.rising.count, 1)
  run(feel, 0.1)
  place(world, feel, 1, null)
  assert.equal(feel.rising.count, 0)
  place(world, feel, 1, { kind: 'stall', level: 1 })
  run(feel, 0.1)
  world.switchView('city', player)
  feel.turned()
  assert.ok(!feel.rising.count, 'up at once')
  world.switchView('outpost', player)
  feel.turned()
  assert.ok(still(rootOf(world, 1)))

  // ---- Reduce Motion: it is there at once, nothing slides, nothing is thrown up
  calm = true
  feel.wished()
  run(feel, 3)
  assert.ok(!feel.info().thrown)
  place(world, feel, 1, { kind: 'stall', level: 2 })
  assert.ok(!feel.rising.count && still(rootOf(world, 1)) && !feel.info().thrown)
  feel.aim(0, 'tower')
  assert.ok(position.x === plots[0].x && position.y === 0)
  feel.refused()
  feel.update(DT * 4, spawn, camera)
  assert.ok(position.x === plots[0].x && position.z === plots[0].z && feel.ghost.red > 0.3, 'it turns red, no more')
  calm = false
  feel.wished()

  // ---- what a frame leaves behind: with the panel open, a ghost out, and one building after the other coming up
  if (gc && node && faction === 'tide') {
    world.place(0, null, spawn)
    feel.cleared(0, 0)
    const b: Building = { kind: 'cannon', level: 3 }
    world.place(2, b, spawn)
    feel.built(2, b, 0)
    const root = rootOf(world, 2)
    const start = { sunk: 4, wide: 0.94, tall: 1, time: 0.8 }
    feel.aim(0, 'tower')
    run(feel, 2)
    const tick = (i: number): void => {
      if (i % 60 === 0) feel.rising.raise(2, root, b, 4, start.sunk)
      feel.update(DT, spawn, camera)
    }
    for (let i = 0; i < 3000; i++) tick(i)
    let best = Infinity
    for (let k = 0; k < 5; k++) {
      gc()
      const from = node.memoryUsage().heapUsed
      for (let i = 0; i < 600; i++) tick(i)
      best = Math.min(best, (node.memoryUsage().heapUsed - from) / 600)
    }
    assert.ok(best < 1500, `${Math.round(best)} bytes a tick`)
    console.log(`  ${Math.max(0, Math.round(best))} bytes a tick with a ghost out and a building coming up each second`)
  }

  // ---- all of it freed, and the buildings left in their places
  place(world, feel, 3, null)
  place(world, feel, 3, { kind: 'tower', level: 1 })
  run(feel, 0.1)
  assert.ok(!still(rootOf(world, 3)))
  feel.dispose()
  feel.dispose()
  assert.ok(still(rootOf(world, 3)))
  assert.ok(!world.scene.children.includes(feel.group))
  for (const m of meshes) assert.ok(freed.has((m.material as THREE.Material).uuid) && !m.parent?.parent)
  world.dispose()
}

// ---- the plugin: hears of the panel and of building, only in one's own base; a fault costs only the feature; all given back
{
  // (the panel itself needs a page: what it says is told here)
  const panel = BuildHud.prototype as unknown as { paint(status?: string): void; show(on: boolean): void }
  const real = { paint: panel.paint, show: panel.show }
  let painted = 0
  panel.paint = () => void painted++
  panel.show = () => undefined
  const own = { ...real, paint: panel.paint, show: panel.show }
  const city = CityWorld.prototype
  const { build, update, place: put, switchView, dispose } = city
  const page = { mode: 'city' }
  const off = plugin.mount!({ get mode() { return page.mode } } as unknown as FeatureContext) as () => void
  assert.equal(plugin.id, 'base-build-feel')

  const world = await open('gale')
  // (there is nothing here to mirror its sky with)
  Object.assign(world, { stale: false })
  const feel = plugin.feel!
  assert.ok(feel?.world === world)
  // (`open` is read off the panel's element)
  const hud = Object.assign(Object.create(BuildHud.prototype), { world, index: 4, kind: 'lodge', panel: { hidden: false } })
  hud.paint('Select a plot')
  assert.ok(painted === 1 && feel.info().aimed === 4 && feel.ghost.is(4, { kind: 'lodge', level: 1 }))
  assert.ok(typeof world.place(4, { kind: 'lodge', level: 1 }, { ...spawn }) === 'string', 'the panel still gets its answer')
  assert.equal(feel.rising.count, 1)
  for (let i = 0; i < 90; i++) world.update(1 / 60, { ...spawn }, camera, { toneMappingExposure: 1 } as never)
  assert.ok(!feel.rising.count && still(rootOf(world, 4)) && feel.info().flags === 2)
  hud.show(false)
  assert.equal(feel.info().aimed, -1)
  world.switchView('city', { ...spawn })
  assert.ok(!feel.flags.mesh.visible)
  world.switchView('outpost', { ...spawn })

  // a fault in it: said once, given up, and the city goes on
  const { warn } = console
  let warned = 0
  console.warn = () => void warned++
  feel.motes.update = () => { throw new Error('for the test') }
  const at = (world.scene.getObjectByName('city-atmosphere')!.getObjectByName('city-motes') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms.uTime
  const was = at.value as number
  for (let i = 0; i < 3; i++) world.update(1 / 60, { ...spawn }, camera, { toneMappingExposure: 1 } as never)
  console.warn = warn
  assert.ok(warned === 1 && plugin.feel === null && (at.value as number) > was)
  world.place(4, null, { ...spawn })
  assert.equal(world.settlement.buildings[4], null)
  world.dispose()

  // somebody else's base shows no plots
  page.mode = 'visit'
  const theirs = await open('stone')
  assert.equal(plugin.feel, null)
  theirs.dispose()
  page.mode = 'city'
  const again = await open('stone')
  assert.ok((plugin.feel as BuildFeel | null)?.world === again)
  again.dispose()
  assert.equal(plugin.feel, null, 'gone with its city')

  off()
  assert.ok(city.build === build && city.update === update && city.place === put && city.switchView === switchView && city.dispose === dispose, 'the city has its own doors back')
  assert.ok(panel.paint === own.paint && panel.show === own.show)
  Object.assign(panel, real)
}

console.log('base-build-feel: ok')
