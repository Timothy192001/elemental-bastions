// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/living-citizens/living-citizens.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { isWalkable, starterBaseLayout } from '../../layout/index.ts'
import { buildCitizen, buildProp } from './body.ts'
import {
  BRAIN, CITIZEN_ROLES, CITIZEN_THEMES, CitizensBrain, SMITH, createLivingCitizensSystem, outfitFor, placeWaypoints, starterCitizenWaypoints,
  type CitizenWaypoint,
} from './index.ts'
import { LAYERS, TEXELS, surfaceBytes } from './material.ts'
import { WALK, poseOf, step, strokesBy, type Doing, type Going } from './poses.ts'
import { BONES, RigSolver, newCloth, newPose } from './rig.ts'

const DT = 1 / 30
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not within ${by} of ${b}`)

const SQUARE: CitizenWaypoint[] = [
  { id: 'stall', x: 6, z: 0, yaw: 0, role: 'merchant', activity: 'work' },
  { id: 'forge', x: -6, z: 0, yaw: 1, role: 'smith', activity: 'work' },
  { id: 'yard', x: 0, z: -7, yaw: 0, role: 'recruit', activity: 'work' },
  { id: 'post-a', x: -4, z: 9, yaw: 0, role: 'guard', patrol: 'p', activity: 'idle' },
  { id: 'post-b', x: 4, z: 9, yaw: 0, role: 'guard', patrol: 'p', activity: 'idle' },
  { id: 'talk-a', x: 0, z: 3, activity: 'converse' },
  { id: 'talk-b', x: 1.4, z: 3, activity: 'converse' },
  { id: 'well', x: -2, z: -3, activity: 'idle' },
  { id: 'bench', x: 3, z: -3.5, activity: 'idle' },
]
const look = (b: CitizensBrain): number[] => b.minds.flatMap((m) => [m.x, m.z, m.yaw, m.speed])

// --- the same seed gives the same city, another seed another one
{
  const run = (seed: number): number[] => {
    const b = new CitizensBrain({ waypoints: SQUARE, seed, maxCount: 9 })
    for (let i = 0; i < 2400; i++) b.update(DT, null)
    return look(b)
  }
  assert.deepEqual(run(4), run(4), 'one seed, one city')
  assert.notEqual(JSON.stringify(run(4)), JSON.stringify(run(5)))
  const b = new CitizensBrain({ waypoints: SQUARE, seed: 1, maxCount: 5 })
  assert.equal(new Set(b.minds.map((m) => m.role)).size, 5, 'five people, one of every trade')
  assert.equal(new CitizensBrain({ waypoints: SQUARE, seed: 1, maxCount: 0 }).minds.length, 0)
  assert.ok(new CitizensBrain({ waypoints: SQUARE, seed: 1, maxCount: 99 }).minds.length <= SQUARE.length)
  assert.equal(new CitizensBrain({ waypoints: [], seed: 1, maxCount: 9 }).minds.length, 0)
  assert.throws(() => new CitizensBrain({ waypoints: [{ ...SQUARE[0], links: ['nowhere'] }], seed: 1, maxCount: 1 }))
}

// --- everybody does their part: all four states come up, workers stay, guards patrol, two at a time talk
{
  const b = new CitizensBrain({ waypoints: SQUARE, seed: 2, maxCount: 9 })
  const seen = new Set<string>(), posts = new Set<string>()
  let talked = 0
  for (let i = 0; i < 30 * 240; i++) {
    b.update(DT, null)
    for (const m of b.minds) {
      seen.add(m.state)
      assert.ok(m.speed <= BRAIN.patrol + 0.9, `nobody shoots across the square (${m.speed})`)
      if (m.role === 'guard' && !m.path.length) posts.add(m.waypoint)
      if (m.role === 'smith') assert.ok(Math.hypot(m.x + 6, m.z) < 0.05, 'the smith stays at the anvil')
      if (m.state === 'converse') {
        talked++
        const p = b.minds[m.partner]
        assert.ok(p && Math.hypot(p.x - m.x, p.z - m.z) < BRAIN.earshot, 'nobody talks to the air')
        assert.notEqual(m.speaking && p.speaking && p.partner === m.id && p.state === 'converse', true, 'one speaks at a time')
      }
      for (const o of b.minds) if (o.id > m.id) assert.ok(Math.hypot(o.x - m.x, o.z - m.z) > 0.5, `${m.role} and ${o.role} stand in each other`)
    }
  }
  assert.deepEqual([...seen].sort(), ['converse', 'idle', 'walk', 'work'])
  assert.equal(posts.size, 2, 'the guard walks from post to post')
  assert.ok(talked > 100)
}

// --- the player: never walked into, stopped for, let be after a while, held through a talk
{
  const b = new CitizensBrain({ waypoints: SQUARE, seed: 3, maxCount: 9 })
  let t = 0
  for (let i = 0; i < 30 * 120; i++) {
    t += DT
    const player = { x: Math.sin(t * 0.41) * 6.5, z: Math.cos(t * 0.29) * 8 }
    b.update(DT, player)
    for (const m of b.minds) assert.ok(Math.hypot(m.x - player.x, m.z - player.z) >= BRAIN.gap - 1e-6, 'nobody overlaps the player')
  }
  const c = new CitizensBrain({ waypoints: SQUARE, seed: 3, maxCount: 9 })
  let w = c.minds[0]
  for (let i = 0; i < 9000; i++) {
    c.update(DT, null)
    const m = c.minds.find((o) => o.state === 'walk' && o.speed > 0.9 && o.path.length > 0)
    if (m) {
      w = m
      break
    }
  }
  assert.equal(w.state, 'walk')
  const before = w.speed, player = { x: w.x + Math.sin(w.yaw) * 1.9, z: w.z + Math.cos(w.yaw) * 1.9 }
  c.update(DT, player)
  assert.ok(w.attending && w.speed > before * 0.6, 'slows down, does not freeze')
  for (let i = 0; i < 45; i++) c.update(DT, player)
  assert.equal(w.state, 'idle')
  assert.ok(w.speed < 0.01, 'stands')
  near(Math.cos(Math.atan2(player.x - w.x, player.z - w.z) - w.yaw), 1, 0.01, 'faces the player')
  const going = w.waypoint
  c.hold(w.id, true)
  for (let i = 0; i < 30 * 20; i++) c.update(DT, player)
  assert.ok(w.attending, 'held as long as the talk is open')
  c.hold(w.id, false)
  for (let i = 0; i < 30 * (BRAIN.patience + 1); i++) c.update(DT, player)
  assert.ok(!w.attending, 'a player who only stands there is let be')
  for (let i = 0; i < 30 * 30 && w.path.length; i++) c.update(DT, null)
  assert.ok(going.length > 0 && !w.path.length, 'and the walk goes on')
}

// --- walls: a sidestep or a push never ends inside one
{
  const blocked = (x: number, z: number): boolean => x > 1 && z > 1
  const b = new CitizensBrain({ waypoints: [{ id: 'a', x: 0.7, z: 2, activity: 'idle' }], seed: 1, maxCount: 1, blocked })
  for (let i = 0; i < 200; i++) {
    b.update(DT, { x: -1 + i * 0.012, z: 2.02 })
    assert.ok(!blocked(b.minds[0].x, b.minds[0].z))
  }
}

// --- a district set down elsewhere, turned
{
  const [p] = placeWaypoints([{ id: 'a', x: 0, z: 2, yaw: 0, activity: 'idle', links: ['a'] }], { x: 10, z: 20, yaw: Math.PI / 2, prefix: 'n-' })
  near(p.x, 12, 1e-9, 'x')
  near(p.z, 20, 1e-9, 'z')
  near(p.yaw!, Math.PI / 2, 1e-9, 'yaw')
  assert.deepEqual([p.id, p.links], ['n-a', ['n-a']])
}

// --- the starter base: every place and every way between places is clear, in all four cities
for (const faction of FACTION_IDS) for (const seed of [1, 2, 7, 12]) {
  const layout = starterBaseLayout(faction, seed), ways = starterCitizenWaypoints(layout), by = new Map(ways.map((w) => [w.id, w]))
  for (const w of ways) {
    assert.ok(isWalkable(layout, w.x, w.z, 0.4), `${faction} ${seed}: ${w.id} at ${w.x}, ${w.z}`)
    for (const l of w.links ?? []) {
      const o = by.get(l)!
      for (let k = 0; k <= 40; k++) assert.ok(isWalkable(layout, w.x + ((o.x - w.x) * k) / 40, w.z + ((o.z - w.z) * k) / 40, 0.35), `${faction} ${seed}: ${w.id} to ${l}`)
    }
  }
  const b = new CitizensBrain({ waypoints: ways, seed, maxCount: 18, blocked: (x, z) => !isWalkable(layout, x, z, 0.3) })
  assert.equal(b.minds.length, 18)
  for (let i = 0; i < 1500; i++) b.update(DT, null)
  for (const m of b.minds) assert.ok(isWalkable(layout, m.x, m.z, 0.3), `${faction} ${seed}: ${m.role} is off the ground`)
}

// --- bodies: arms and legs always bend like arms and legs
const solver = new RigSolver()
const doing = (role: Doing['role'], t: number, more: Partial<Doing> = {}): Doing => ({ role, t, clock: t + 3, manner: 0.3, speaking: false, basket: false, ...more })
const still: Going = { state: 'idle', attending: false, speed: 0, walked: 0, along: 1, across: 0 }
{
  const p = newPose()
  for (const role of CITIZEN_ROLES) for (const state of ['idle', 'walk', 'work', 'converse'] as const) for (const attending of [false, true]) {
    const cloth = newCloth()
    for (let t = 0; t < 12; t += 0.05) {
      const speed = state === 'walk' ? 1.15 : 0
      poseOf(p, doing(role, t, { speaking: t % 4 < 2, basket: role === 'villager' }), { ...still, state, attending, speed, walked: t * speed })
      assert.ok(p.every(Number.isFinite))
      solver.solve(p, cloth, speed, 0.05)
      for (const s of ['L', 'R'] as const) {
        const elbow = solver.jointAngle(`arm${s}`, `fore${s}`, `hand${s}`), knee = solver.jointAngle(`thigh${s}`, `shin${s}`, `foot${s}`)
        assert.ok(elbow > 25 && elbow < 172, `${role} ${state}: the elbow is at ${elbow.toFixed(0)} degrees`)
        assert.ok(knee > 60, `${role} ${state}: the knee is at ${knee.toFixed(0)} degrees`)
        // The knee points ahead of the line from hip to ankle.
        const [h, k, a] = [solver.point(`thigh${s}`, 0, 0, 0), solver.point(`shin${s}`, 0, 0, 0), solver.point(`foot${s}`, 0, 0, 0)]
        assert.ok(k[2] > h[2] + ((a[2] - h[2]) * (h[1] - k[1])) / (h[1] - a[1]) - 0.02, `${role} ${state}: the knee bends backwards`)
        assert.ok(a[1] > 0.06, 'no foot goes into the ground')
      }
    }
  }
}

// --- a foot on the ground stays where it is
{
  const p = newPose(), cloth = newCloth(), v = 1.12, dt = 1 / 120
  let last: number | null = null, slid = 0
  for (let t = 0; t < 4; t += dt) {
    const walked = v * t
    poseOf(p, doing('villager', t), { ...still, state: 'walk', speed: v, walked })
    solver.solve(p, cloth, v, dt)
    const k = 0.3 + v * 0.62, ph = (walked / (WALK.stride * k)) % 1
    if (ph > 0.12 && ph < 0.34) {
      const z = solver.point('footL', 0, 0, 0)[2] + walked
      if (last !== null) slid = Math.max(slid, Math.abs(z - last))
      else last = z
    } else last = null
  }
  assert.ok(slid < 0.02, `the standing foot slides ${(slid * 100).toFixed(1)} cm`)
  // Down to up and round again without a jump.
  for (let i = 0; i < 400; i++) {
    const a = step(i / 400, 1), b = step((i + 1) / 400, 1)
    for (let j = 0; j < 3; j++) assert.ok(Math.abs(a[j] - b[j]) < 0.05, `the stride jumps at ${i / 400}`)
  }
}

// --- the hammer meets the bar on the anvil as the sparks fly
{
  const p = newPose()
  for (let n = 0; n < SMITH.strokes; n++) {
    const t = (n + SMITH.hit) * SMITH.beat
    poseOf(p, doing('smith', t), { ...still, state: 'work' })
    solver.solve(p, newCloth(), 0, 0.1)
    const face = solver.point('propR', 0, SMITH.head, SMITH.face)
    SMITH.bar.forEach((v, i) => near(face[i], v, 0.025, `stroke ${n}, axis ${i}`))
    assert.equal(strokesBy(t + 1e-6) - strokesBy(t - 1e-3), 1)
  }
  assert.equal(strokesBy(SMITH.beat * SMITH.beats * 3), SMITH.strokes * 3)
  // The guard's weapon stands on the ground.
  poseOf(p, doing('guard', 1), still)
  solver.solve(p, newCloth(), 0, 0.1)
  near(solver.point('propR', 0, -1.145, 0)[1], 0, 0.03, 'the foot of the polearm')
}

// --- meshes: sound, inside their budget, no two trades or weapons alike
{
  for (const most of [17000, 8200, 2300]) for (const role of CITIZEN_ROLES) {
    const g = buildCitizen(role, CITIZEN_THEMES.stone, most === 17000, most === 2300), tris = g.index!.count / 3
    assert.ok(tris < most, `${role}: ${tris} triangles`)
    for (const [name, a] of Object.entries(g.attributes)) assert.ok(Array.from(a.array).every(Number.isFinite), `${role} ${name}`)
    g.computeBoundingBox()
    const b = g.boundingBox!
    if (role !== 'guard') near(b.max.y - Math.max(0, b.min.y), 1.78, 0.06, `${role} stands about 1.75 m tall`)
    const normal = g.attributes.normal
    let flat = 0
    for (let i = 0; i < normal.count; i++) if (Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) < 0.9) flat++
    assert.equal(flat, 0, `${role}: normals of no length`)
    g.dispose()
  }
  assert.equal(new Set(FACTION_IDS.map((f) => JSON.stringify(Array.from(buildCitizen('guard', CITIZEN_THEMES[f], false).attributes.position.array)))).size, 4, 'four cities, four weapons')
  for (const k of ['anvil', 'table'] as const) assert.ok(buildProp(k).index!.count / 3 < 5000)
}

// --- clothes and cloth
assert.deepEqual(outfitFor('tide', 5, 'villager', 3), outfitFor('tide', 5, 'villager', 3))
assert.notEqual(JSON.stringify(outfitFor('tide', 5, 'villager', 3)), JSON.stringify(outfitFor('flame', 5, 'villager', 3)))
{
  const a = surfaceBytes(32)
  assert.equal(a.length, 32 * 32 * 4 * LAYERS)
  assert.deepEqual(Array.from(a.slice(0, 400)), Array.from(surfaceBytes(32).slice(0, 400)))
}

// --- the whole thing, for every faction
for (const faction of FACTION_IDS) {
  let sparks = 0
  const s = createLivingCitizensSystem({ faction, waypoints: SQUARE, seed: 6, maxCount: 8, quality: 'low', groundAt: () => 2, onSpark: (_, y) => {
    sparks++
    near(y, 2 + SMITH.bar[1], 1e-6, 'sparks fly at the bar')
  } })
  const scene = new THREE.Scene()
  scene.add(s.group)
  for (let i = 0; i < 600; i++) s.update(DT, new THREE.Vector3(30, 0, 30))
  assert.ok(sparks > 5, `${faction}: ${sparks} strokes`)
  const info = s.info()
  assert.ok(info.draws <= 8, `${info.draws} draw calls`)
  assert.deepEqual(s.group.children.filter((c) => c instanceof THREE.InstancedMesh && /far/.test(c.name) && c.visible).length, 5, 'from 30 m everybody is the light version')
  assert.equal(info.citizens, s.citizens.length)
  assert.ok(info.triangles < 45000, `${info.triangles} triangles with everybody far off`)
  for (const c of s.group.children) if (c instanceof THREE.InstancedMesh && c.visible) {
    assert.ok(Array.from(c.instanceMatrix.array).every(Number.isFinite))
    assert.equal(c.instanceMatrix.array[13], 2, 'on the ground given')
    const sphere = c.boundingSphere!
    for (let i = 0; i < c.count; i++) assert.ok(sphere.containsPoint(new THREE.Vector3().setFromMatrixPosition(((m) => (c.getMatrixAt(i, m), m))(new THREE.Matrix4()))))
  }
  const c = s.citizens[0]
  assert.equal(s.nearest({ x: c.x + 0.3, z: c.z })?.id, c.id)
  assert.equal(s.nearest({ x: 500, z: 0 }), null)
  assert.ok(s.colliders().some((k) => k.kind === 'anvil') && s.colliders().some((k) => k.kind === 'table'))
  s.dispose()
  s.dispose()
  s.update(DT, null)
  assert.equal(scene.children.length, 0, 'gone from the scene')
}
assert.equal(TEXELS > BONES.length * 3, true)

// --- cheap enough for a phone: 24 people a frame
{
  const b = createLivingCitizensSystem({ faction: 'gale', waypoints: starterCitizenWaypoints(starterBaseLayout('gale', 1)), seed: 1, maxCount: 24, quality: 'low' })
  for (let i = 0; i < 200; i++) b.update(1 / 60, { x: 0, z: 5 })
  const t0 = performance.now()
  for (let i = 0; i < 600; i++) b.update(1 / 60, { x: 0, z: 5 })
  const ms = (performance.now() - t0) / 600
  assert.ok(ms < 3, `${ms.toFixed(2)} ms a frame`)
  console.log(`living citizens: ok (${b.info().citizens} people, ${ms.toFixed(2)} ms a frame, ${b.info().triangles} triangles, ${b.info().draws} draws)`)
  b.dispose()
}
