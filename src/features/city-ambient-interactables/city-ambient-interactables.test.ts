// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/city-ambient-interactables/city-ambient-interactables.test.ts
// The places, the doing second by second, the body's poses on the real rig, the shapes, and the city's walker with all of
// it in its way. The running game is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { BaseHero, heroLook } from '../../bases/hero/index.ts'
import { distanceToPolygon, starterBaseLayout } from '../../bases/layout/index.ts'
import { BaseWalker, Interactions, WALKER, noInput, stepWalker, buildShapes, makeWalkerState, type InteractionPoint } from '../../bases/walker/index.ts'
import { CALM_CLIP } from '../../game/calm-stance.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { samplePose } from '../../game/motion-clip.ts'
import { readMotion } from '../../game/motion-glb.ts'
import { buildLibrary } from '../../game/motion-library.ts'
import { makeJoints, makePose, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START } from '../../game/motion-rig.ts'
import type { FeatureContext } from '../types.ts'
import { CityAmbience, viewOf } from './city.ts'
import { DOING, Doing, passed, pullOf, strokeOf } from './doing.ts'
import { MOTES, Motes } from './lights.ts'
import { BELL, BENCH, BRAZIERS, PERCH, SIZE, SOLIDS, STAND, ZONE, fromSpot, pointsOf, standFor, type Kind } from './places.ts'
import { SEAT, poseReach, poseSit } from './poses.ts'
import plugin from './register.ts'
import { AmbientScene } from './scene.ts'
import { CALLS, NOTE } from './sound.ts'

let n = 0
const test = (name: string, run: () => void): void => {
  try {
    run()
    n++
  } catch (e) {
    console.error(`FAIL ${name}`)
    throw e
  }
}
const SPOTS: readonly (readonly [Kind, number, number, number])[] = [
  ['bell', 0, BELL.x, BELL.z], ['bench', 0, BENCH.x, BENCH.z], ['bird', 0, PERCH.x, PERCH.z], ...BRAZIERS.map((b, i) => ['brazier', i, b.x, b.z] as const),
]
const near = (a: number, b: number, by: number, what = ''): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)

// ---- the places

test('open ground in every base, and no prompt over another place\'s', () => {
  const reach: Readonly<Record<Kind, number>> = { bell: 1.2, bench: 1.1, bird: 0.3, brazier: 0.45 }
  for (const f of FACTION_IDS) for (const seed of [1, 2, 7]) {
    const layout = starterBaseLayout(f, seed)
    for (const [kind, i, x, z] of SPOTS) {
      for (const o of layout.solids) assert.ok(distanceToPolygon(o.area, x, z) > reach[kind] + WALKER.radius * 2, `${f} ${seed}: ${kind} ${i} at ${o.id}`)
      for (const p of layout.interactions) assert.ok(Math.hypot(p.x - x, p.z - z) > 1.7 + 1, `${f}: ${kind} ${i} at ${JSON.stringify(p)}`)
    }
  }
  const { bell, bird, sit, braziers } = pointsOf('tide')
  const all = [bell, bird, sit, ...braziers]
  assert.equal(new Set(all.map((p) => p.zoneId)).size, all.length)
  for (const a of all) for (const b of all) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > a.range! + b.range!, `${a.zoneId} ${b.zoneId}`)
})

test('whoever uses a thing stands clear of it, faces it, and is in reach of its prompt', () => {
  const shapes = buildShapes(SOLIDS)
  for (const [kind, i, x, z] of SPOTS) for (let a = 0; a < 6; a++) {
    const from = kind === 'bell' ? fromSpot(BELL, 0, 2) : kind === 'bench' ? fromSpot(BENCH, 0, 1) : { x: x + Math.sin(a) * 1.4, z: z + Math.cos(a) * 1.4 }
    const s = standFor(kind, i, from.x, from.z)
    const w = makeWalkerState(s.x, s.z, 0)
    stepWalker(w, noInput(), 0, shapes, 1 / 60)
    assert.ok(Math.hypot(w.x - s.x, w.z - s.z) < 1e-6, `${kind} ${i} pushes them off`)
    const to = kind === 'bench' ? Math.atan2(s.x - x, s.z - z) : Math.atan2(x - s.x, z - s.z)
    assert.ok(Math.cos(s.yaw - to) > 0.98, `${kind} ${i} is faced`)
    const p = pointsOf('stone')
    const point = kind === 'bell' ? p.bell : kind === 'bench' ? p.sit : kind === 'bird' ? p.bird : p.braziers[i]
    assert.ok(Math.hypot(s.x - point.x, s.z - point.z) < point.range!)
  }
  assert.ok(Number.isFinite(standFor('bird', 0, PERCH.x, PERCH.z).x), 'from its very middle too')
})

// ---- the doing

/** Runs one from `x, z` with a stick; gives back what it was like. */
function run(kind: Kind, from: { x: number; z: number }, stick: (t: number, d: Doing) => [number, number] = () => [0, 0], dt = 1 / 60, most = 8): { d: Doing; s: ReturnType<typeof makeWalkerState>; time: number; jump: number } {
  const shapes = buildShapes(SOLIDS)
  const s = makeWalkerState(from.x, from.z, 0.3)
  const d = new Doing(kind, 0, standFor(kind, 0, from.x, from.z))
  let time = 0
  let jump = 0
  for (; time < most && !d.over; time += dt) {
    const input = noInput()
    ;[input.moveX, input.moveY] = stick(time, d)
    const w = d.weight
    d.steer(dt, s, input, 1.1)
    stepWalker(s, input, 1.1, shapes, dt)
    d.settle(dt, s)
    jump = Math.max(jump, Math.abs(d.weight - w))
    assert.ok(d.weight >= 0 && d.weight <= 1 && Number.isFinite(s.x + s.z + s.yaw))
  }
  return { d, s, time, jump }
}

test('they walk there, turn, do it and are free again, whatever the frame rate', () => {
  for (const kind of ['bell', 'bird', 'brazier'] as const) for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
    const at = kind === 'bell' ? BELL : kind === 'bird' ? PERCH : BRAZIERS[0]
    const from = fromSpot(at, 0.6, 1.6)
    const { d, s, time, jump } = run(kind, from, undefined, dt)
    assert.ok(d.over && time < DOING.seconds[kind] + 2.2, `${kind} ${dt}: ${time}`)
    near(Math.hypot(s.x - d.spot.x, s.z - d.spot.z), 0, 0.05, `${kind} stands right`)
    near(Math.cos(s.yaw - d.spot.yaw), 1, 0.01, `${kind} faces it`)
    assert.ok(jump < dt * 7, `${kind} ${dt}: the body never jumps (${jump})`)
  }
})

test('the bench keeps them until they get up; a push of the stick always lets go', () => {
  const from = fromSpot(BENCH, 0.5, 1.2)
  const sat = run('bench', from, undefined, 1 / 60, 30)
  assert.ok(!sat.d.over && sat.d.seated && sat.d.weight === 1)
  for (const kind of ['bell', 'bird', 'brazier', 'bench'] as const) {
    const at = kind === 'bell' ? BELL : kind === 'bird' ? PERCH : kind === 'bench' ? BENCH : BRAZIERS[0]
    let since = 0
    const r = run(kind, fromSpot(at, 0.2, 1.5), (_t, d) => (d.t > 0.7 || since ? ((since += 1 / 60), [0, -1]) : [0, 0]))
    assert.ok(r.d.over && since < 1.3, `${kind} lets go in ${since}`)
    assert.ok(r.jump < 0.13, `${kind} does not jerk (${r.jump})`)
  }
  // the stick held from the walk up does not count at once, but it does soon
  const held = run('bird', fromSpot(PERCH, 0, 1.6), () => [0, 1])
  assert.ok(held.d.over && held.time > DOING.held * 0.9 && held.time < DOING.held + 0.6, String(held.time))
  const far = run('bird', { x: PERCH.x + 9, z: PERCH.z })
  assert.ok(far.d.over && far.d.t === 0, 'from too far off it is given up')
  const moved = new Doing('bell', 0, standFor('bell', 0, 0, 0))
  moved.phase = 'do'
  moved.steer(1 / 60, makeWalkerState(0, 0), noInput(), 0)
  assert.ok(moved.over, 'put somewhere else')
})

test('the rope is down at each stroke, and the hand strokes from head to tail', () => {
  for (const at of DOING.strikes) near(pullOf(at), 0.42, 1e-6, 'down')
  assert.equal(pullOf(0), 0)
  assert.equal(pullOf(DOING.seconds.bell), 0)
  for (let t = 0; t < 3; t += 1 / 60) {
    assert.ok(Math.abs(pullOf(t + 1 / 60) - pullOf(t)) < 0.04)
    const a = strokeOf(t)
    const b = strokeOf(t + 1 / 60)
    assert.ok(a.along >= 0 && a.along <= 1 && a.lift >= 0 && Math.abs(a.along - b.along) < 0.17)
  }
  for (const s of DOING.strokes) assert.ok(strokeOf(s + 0.01).along < 0.1 && strokeOf(s + 0.35).along > 0.95)
  assert.ok(passed(0.1, 0.2, 0.2) && !passed(0.2, 0.3, 0.2))
})

// ---- the poses, on the rig every fighter has

const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array } } }).process.getBuiltinModule('node:fs')
const bytes = fs.readFileSync(new URL('../../../public/models/rigged/captain_anims.glb', import.meta.url))
const file = readMotion(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
const lib = buildLibrary(file.rest!, [{ from: 'game', rest: file.rest!, scale: file.scale, clips: file.clips }])
const { rest } = lib
const calm = samplePose(makePose(), lib.named(CALM_CLIP)!.clip, 0)
const j = makeJoints()
const joint = (p: Pose, b: number): THREE.Vector3 => {
  placeJoints(j, p, rest, FINGER_START)
  return new THREE.Vector3().fromArray(j.pos, b * 3)
}
const feet = (p: Pose): THREE.Vector3[] => [joint(p, BONE.footL), joint(p, BONE.footR)]
const stood = feet(calm)

test('the hand gets to the rope, the bird and the coals, and the boots stay', () => {
  const o = makePose()
  const scene = new AmbientScene('stone', false)
  for (const [kind, x, z] of [['bell', BELL.x, BELL.z], ['bird', PERCH.x, PERCH.z], ['brazier', BRAZIERS[0].x, BRAZIERS[0].z]] as const) for (let side = 0; side < (kind === 'bird' ? 8 : 1); side++) {
    const a = 0.4 + side * Math.PI / 4
    const stand = standFor(kind, 0, x + Math.sin(a), z + Math.cos(a))
    // (the bird has seen them come)
    for (let t = 0; t < 1; t += 1 / 60) scene.update(1 / 60, stand, 0, null, null)
    const [sin, cos] = [Math.sin(stand.yaw), Math.cos(stand.yaw)]
    const was = joint(calm, BONE.handR)
    let missed = 0
    for (let t = 0; t <= DOING.seconds[kind]; t += 1 / 60) {
      scene.update(1 / 60, stand, 0, kind === 'bell' ? t : null, kind === 'bird' ? t : null)
      const [wx, wy, wz] = scene.hand(kind, 0, t, stand)
      const to = [(wx - stand.x) * cos - (wz - stand.z) * sin, wy, (wx - stand.x) * sin + (wz - stand.z) * cos] as const
      poseReach(o, calm, rest, kind, t, to)
      assert.ok(o.rot.every(Number.isFinite))
      const hand = joint(o, BONE.handR)
      if (t > 0.65 && t < DOING.seconds[kind] - 0.6) missed = Math.max(missed, hand.distanceTo(new THREE.Vector3(...to)))
      feet(o).forEach((f, i) => assert.ok(f.distanceTo(stood[i]) < 0.01, `${kind} ${t}: a boot moved ${f.distanceTo(stood[i])}`))
      assert.ok(was.distanceTo(hand) < 0.09, `${kind} ${t}: the hand jumps ${was.distanceTo(hand)}`)
      was.copy(hand)
    }
    assert.ok(missed < 0.03, `${kind} ${side}: the hand is off by ${missed}`)
  }
  scene.dispose()
})

test('sitting: hips over the seat, boots where they were, hands on the thighs', () => {
  const o = makePose()
  let was = joint(calm, BONE.head)
  for (let t = 0; t <= DOING.seconds.bench + 6; t += 1 / 60) {
    poseSit(o, calm, rest, t, t)
    assert.ok(o.rot.every(Number.isFinite))
    const head = joint(o, BONE.head)
    assert.ok(head.distanceTo(was) < 0.06, `${t}: the head jumps`)
    was = head
    feet(o).forEach((f, i) => assert.ok(f.distanceTo(stood[i]) < 0.02, `${t}: a boot moved ${f.distanceTo(stood[i])}`))
  }
  const hips = joint(o, BONE.pelvis)
  near(hips.y, SEAT.up, 0.02, 'on the seat')
  near(hips.z, -SEAT.back, 0.04, 'and over it')
  // (the seat's boards reach from 0.27 behind the bench's middle to 0.27 before it)
  assert.ok(STAND.bench - SEAT.back > SIZE.bench.back + 0.2 && STAND.bench - SEAT.back < 0.27)
  for (const [thigh, calf, hand] of [[BONE.thighL, BONE.calfL, BONE.handL], [BONE.thighR, BONE.calfR, BONE.handR]]) {
    const leg = new THREE.Line3(joint(o, thigh), joint(o, calf))
    assert.ok(joint(o, hand).distanceTo(leg.closestPointToPoint(joint(o, hand), true, new THREE.Vector3())) < 0.17)
    assert.ok(joint(o, calf).z > joint(o, BONE.pelvis).z + 0.25, 'the knees are out in front')
  }
})

// ---- the things

test('every city has its own, light to draw, with no light of its own', () => {
  const looks = new Set<string>()
  for (const f of FACTION_IDS) {
    const s = new AmbientScene(f, false)
    let calls = 0
    let triangles = 0
    s.group.traverse((o) => {
      assert.ok(!(o as THREE.Light).isLight)
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      calls++
      const g = m.geometry as THREE.InstancedBufferGeometry
      triangles += ((g.index ?? g.attributes.position).count / 3) * (g.isInstancedBufferGeometry ? g.instanceCount : 1)
      for (const a of [g.attributes.position, g.attributes.color, g.attributes.normal]) if (a) assert.ok((a.array as Float32Array).every(Number.isFinite), o.name)
    })
    assert.ok(calls <= 14 && triangles < 12000, `${f}: ${calls} calls, ${triangles} triangles`)
    const still = s.group.children.find((o) => o.name === 'ambient-still') as THREE.Mesh
    looks.add(String((still.geometry.attributes.color.array as Float32Array).slice(0, 3)))
    assert.ok(NOTE[f] > 100 && CALLS[f].length)
    s.dispose()
    assert.equal(s.group.parent, null)
  }
  assert.equal(looks.size, 4)
})

test('the bell swings with its rope and comes to rest; the bird closes its eyes; fires stay lit', () => {
  const s = new AmbientScene('gale', false)
  const at = { x: PERCH.x, z: PERCH.z + STAND.bird }
  const step = (secs: number, ring = false, pet = false): number => {
    let most = 0
    for (let t = 0; t < secs; t += 1 / 60) {
      s.update(1 / 60, at, 0.01, ring ? t : null, pet ? t : null)
      if (ring) for (const x of DOING.strikes) if (passed(t - 1 / 60, t, x)) s.strike(x === DOING.strikes[0])
      most = Math.max(most, Math.abs(s.angle))
    }
    return most
  }
  assert.equal(step(1), 0)
  const swung = step(DOING.seconds.bell, true)
  assert.ok(swung > 0.35 && swung < 0.75, String(swung))
  step(14)
  assert.ok(Math.abs(s.angle) < 0.01, `at rest: ${s.angle}`)
  step(1.2, false, true)
  assert.equal(s.bird.shut, 1)
  s.please()
  assert.ok(s.motes.mesh.visible)
  step(6)
  assert.ok(!s.motes.mesh.visible, 'nothing is drawn once they are gone')
  assert.ok(!s.fires.mesh.visible, 'nor before a fire is lit')
  assert.deepEqual([0, 1, 1, 2, 3].map((i) => s.light(i)), [false, false, false, false, true], 'the last one, once')
  step(3)
  assert.ok(s.fires.level.every((l) => Math.abs(l - 1) < 1e-6))
  s.dispose()
  const m = new Motes()
  for (let i = 0; i < MOTES * 3; i++) m.add(0, 0, 0, 0, 1, 0, 1, new THREE.Color(), 0.02)
  assert.equal(m.mesh.geometry.instanceCount, MOTES)
  m.dispose()
})

// ---- the city

test('the walker finds them, uses them, and everything is as it was afterwards', () => {
  const w = BaseWalker.prototype
  const i = Interactions.prototype
  const h = BaseHero.prototype
  const own = [w.update, w.setColliders, i.setPoints, i.tap, h.update, h.dispose]
  let posed = 0
  // (a hero without a body: what the game's own `update` would do to it is left out)
  h.update = function () { posed++ }
  h.dispose = function () {}
  let mode = 'city'
  const amb = new CityAmbience({ here: () => mode === 'city', reduceMotion: () => true })
  const DOOR: InteractionPoint = { zoneId: 'arena', label: 'Enter Arena', x: 0, z: 0 }
  const doors: string[] = []
  const walker = new BaseWalker({ colliders: [], points: [DOOR], spawn: { ...fromSpot(BELL, 0.3, 1.7), yaw: 0 }, onInteract: (id) => void doors.push(id) })
  const other = new BaseWalker({ colliders: [], points: [DOOR], spawn: { ...BELL }, onInteract: () => undefined })
  const defend = Object.assign(new THREE.Group(), { name: 'defend', visible: false })
  const scene = new THREE.Scene().add(Object.assign(new THREE.Group(), { name: 'outpost' }), defend)
  const heroOf = (f: FactionId, parent: THREE.Object3D): BaseHero => {
    const root = new THREE.Group()
    parent.add(root)
    return Object.assign(Object.create(h) as BaseHero, { root, look: heroLook(f), state: { lookYaw: 1 }, stance: { update: () => false } })
  }
  assert.deepEqual([viewOf(null), viewOf(new THREE.Scene()), viewOf(scene)], [null, null, 'outpost'])
  heroOf('tide', new THREE.Scene()).update(0.016)
  assert.equal(amb.scene, null, 'the wardrobe\'s room is no city')
  const hero = heroOf('tide', scene)
  const wrote: Pose[] = []
  const body = { graph: { pose: calm }, rest, write: (p: Pose) => void wrote.push(p) } as unknown as MotionBody
  const step = (secs: number, input = noInput()): void => {
    for (let t = 0; t < secs; t += 1 / 60) {
      walker.update(1 / 60, { ...input })
      hero.root.position.set(walker.state.x, 0, walker.state.z)
      hero.root.rotation.y = walker.state.yaw
      hero.update(1 / 60)
      hero.stance.update(1 / 60, body, false)
    }
  }
  step(0.1)
  assert.ok(amb.scene && scene.children.includes(amb.scene.group))
  assert.equal(walker.prompt?.label, 'Ring the bell')
  assert.equal(walker['shapes'].length, SOLIDS.length)
  walker.setColliders([{ ...SOLIDS[0], points: SOLIDS[0].points.map(([x, z]) => [x + 60, z] as const) }])
  assert.equal(walker['shapes'].length, SOLIDS.length + 1, 'also when a building goes up')
  walker.interactions.setPoints([DOOR])
  assert.equal(walker.interactions['points'].filter((p) => p.zoneId.startsWith(ZONE)).length, 3 + BRAZIERS.length)
  assert.equal(other.interactions['points'].length, 1, 'nobody else has them')
  walker.tap()
  step(0.3)
  assert.equal(amb.doing?.kind, 'bell')
  assert.equal(walker.prompt, null, 'no prompt meanwhile')
  step(4)
  assert.ok(!amb.doing && amb.sound!.heard.bell === 2 && wrote.length > 60, JSON.stringify([amb.sound!.heard, wrote.length]))
  // a brazier, once
  Object.assign(walker.state, fromSpot(BRAZIERS[2], 0, 1.2))
  step(0.1)
  walker.update(1 / 60, { ...noInput(), interact: true })
  step(3.5)
  assert.deepEqual(amb.scene!.lit, [false, false, true, false])
  assert.equal(walker.prompt, null, 'a fire that burns asks for nothing')
  // the bench: down, and up by the same button
  Object.assign(walker.state, fromSpot(BENCH, 0, 1.1))
  step(0.1)
  walker.tap()
  step(3)
  assert.equal(walker.prompt?.label, 'Stand up')
  walker.update(1 / 60, { ...noInput(), interact: true })
  step(1.5)
  assert.ok(!amb.doing && walker.prompt?.label === 'Sit down')
  // up by walking off
  walker.tap()
  step(3)
  step(1.5, { ...noInput(), moveY: 1 })
  assert.ok(!amb.doing && amb.sound!.heard.rise === 2 && amb.sound!.heard.sit === 2, JSON.stringify(amb.sound!.heard))
  // the walls are held: nothing of it is there
  Object.assign(walker.state, fromSpot(BENCH, 0, 1.1))
  step(0.1)
  walker.tap()
  step(2)
  defend.visible = true
  step(0.1)
  assert.ok(!amb.doing && !amb.scene!.group.visible)
  defend.visible = false
  Object.assign(walker.state, { x: 0, z: 1 })
  step(0.1)
  walker.tap()
  assert.deepEqual(doors, ['arena'], 'the city\'s own doors still open')
  // the city closes
  const { group } = amb.scene!
  hero.dispose()
  assert.ok(!amb.scene && !group.parent && walker.interactions['points'].length === 1 && walker['shapes'].length === 1)
  mode = 'menu'
  hero.update(0.016)
  assert.equal(amb.scene, null)
  amb.dispose()
  assert.ok(posed > 0)
  h.update = own[4] as typeof h.update
  h.dispose = own[5] as typeof h.dispose
  assert.deepEqual([w.update, w.setColliders, i.setPoints, i.tap, h.update, h.dispose], own)
})

test('the plugin puts everything back', () => {
  const was = [BaseWalker.prototype.update, Interactions.prototype.tap, BaseHero.prototype.update]
  const off = plugin.mount!({ mode: 'menu' } as FeatureContext)
  assert.ok(plugin.running)
  plugin.onModeChange?.({} as FeatureContext, 'siege')
  if (typeof off === 'function') off()
  assert.equal(plugin.running, null)
  assert.deepEqual([BaseWalker.prototype.update, Interactions.prototype.tap, BaseHero.prototype.update], was)
})

console.log(`city-ambient-interactables: ${n} passed`)
