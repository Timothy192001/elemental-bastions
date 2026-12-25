// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/hero-breathing-micro-motion/hero-breathing-micro-motion.test.ts
// The numbers, the glances, both on the real library with all five exported bodies (the same clearances as
// src/art/astra-3d/locomotion.test.ts holds the city's walk to), and the plugin on stand-in bodies. FIGHTER=stone for one.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { easeArms } from '../../game/arm-bend.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { readMotion } from '../../game/motion-glb.ts'
import { GRAPH, makeGraph } from '../../game/motion-graph.ts'
import { buildLibrary } from '../../game/motion-library.ts'
import { mergeManifests, parseManifest } from '../../game/motion-manifest.ts'
import { quatApart } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints, type Joints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, boneIndex } from '../../game/motion-rig.ts'
import type { MotionInput, MotionPlace } from '../../game/motion-types.ts'
import type { FeatureContext } from '../types.ts'
import { Surroundings } from './city.ts'
import { GAZE, Gaze, angleTo, type Spot } from './gaze.ts'
import { Layer, type State } from './layer.ts'
import { MICRO, MicroMotion, shareIn, type Doing } from './motion.ts'
import plugin, { createHeroMicroMotion, walksInCity } from './register.ts'

const DEG = Math.PI / 180
const H = 1 / 60

// ---- the numbers
{
  const at: Doing = { vx: 0, vz: 0, yaw: 0, fighting: false, share: 1, breaths: 0, sways: 0 }
  /** plays seconds of something; the most of each number on the way */
  const play = (m: MicroMotion, seconds: number, d: Partial<Doing> = {}, each?: () => void, dt = H): Record<'ribs' | 'lift' | 'hips' | 'late' | 'arms', number> => {
    const most = { ribs: 0, lift: 0, hips: 0, late: 0, arms: 0 }
    for (let t = 0; t < seconds; t += dt) {
      at.breaths += dt / 3.7
      at.sways += dt / 8.3
      each?.()
      m.update(dt, Object.assign(at, { vx: 0, vz: 0, fighting: false, share: 1 }, d))
      for (const k of Object.keys(most) as (keyof typeof most)[]) most[k] = Math.max(most[k], Math.abs(m[k]))
      assert.ok(m.room >= 0, 'arms make room, and never come in')
    }
    return most
  }
  const m = new MicroMotion()
  play(m, 2)
  const calm = play(m, 9)
  assert.ok(calm.lift > 0.9 * MICRO.breath.shoulders && calm.lift < 1.1 * MICRO.breath.shoulders, 'at rest a quiet breath')
  assert.ok(Math.abs(calm.hips - MICRO.sway.hips) < 1e-3, 'and the weight goes over')
  assert.ok(calm.late === 0)

  // out of breath after a run, and after a fight, and calm again some time later
  for (const work of [{ vz: 7 }, { fighting: true }]) {
    const w = new MicroMotion()
    play(w, 2)
    play(w, 1, { vz: 2 })
    const rested = play(w, 5, { vz: 2 }).lift
    play(w, 15, work)
    assert.ok(w.effort > 0.8)
    play(w, 1, { vz: 2 })
    const tired = play(w, 4, { vz: 2 }).lift
    assert.ok(tired > 2 * rested, 'it shows on the move')
    assert.ok(play(w, 4).lift > 1.4 * calm.lift, 'the breath goes deeper')
    play(w, 45)
    assert.ok(w.effort < 0.05 && play(w, 4).lift < 1.15 * calm.lift, 'and calms down')
  }
  play(m, 1, { vz: 3 })
  assert.ok(m.hips === 0, 'nobody shifts their weight on the run')

  // the shoulders come late into a turn, go past once, and come to rest
  const t = new MicroMotion()
  play(t, 2)
  let least = 0
  const turning = play(t, 0.5, {}, () => (at.yaw += 5 * H, (least = Math.min(least, t.late))))
  assert.ok(turning.late > 1 * DEG && turning.late <= MICRO.follow.turnMost * 1.4 && least < 0, 'behind the turn')
  let past = 0
  play(t, 0.6, {}, () => (past = Math.max(past, t.late)))
  assert.ok(past > 0.1 * DEG, 'and on past it')
  play(t, 2)
  assert.ok(Math.abs(t.late) < 0.01 * DEG)
  // the arms swing on when the feet stop
  play(t, 2, { vz: 4 })
  let on = 0
  play(t, 0.4, {}, () => (on = Math.max(on, t.arms)))
  assert.ok(on > 0.5 * DEG && on < MICRO.follow.swingMost * 1.4, `arms ahead (${(on / DEG).toFixed(2)})`)

  // a move takes the body at once, and gives it back softly
  play(t, 2)
  play(t, MICRO.ease.off + H, { share: 0 })
  assert.ok(t.weight === 0 && t.lift === 0 && t.hips === 0 && t.late === 0 && t.room === 0)
  play(t, 0.1)
  assert.ok(t.weight < 0.1)

  // the same at 30 and at 120 a second, and nothing breaks on a tab that comes back
  const ends = [30, 60, 120].map((fps) => {
    const f = new MicroMotion()
    Object.assign(at, { yaw: 0, breaths: 0, sways: 0 })
    play(f, 1 - 1e-6, {}, undefined, 1 / fps)
    play(f, 0.5 - 1e-6, {}, () => (at.yaw += 4 / fps), 1 / fps)
    return f.late
  })
  assert.ok(Math.max(...ends) - Math.min(...ends) < 0.25 * DEG, ends.map((e) => (e / DEG).toFixed(3)).join(' '))
  for (const dt of [0, -1, NaN, 60]) t.update(dt, { ...at, yaw: at.yaw + 3 })
  assert.ok([t.late, t.arms, t.ribs, t.effort].every(Number.isFinite))

  assert.deepEqual(['idle', 'loco', 'stop'].map(shareIn), [1, 1, 1])
  assert.deepEqual(['air', 'move:earth.wall', 'hit', 'evade:dash.f', 'play:x', 'knockdown', 'die', ''].map(shareIn), Array(8).fill(0))
  assert.ok(shareIn('guard') < 1 && shareIn('guard:loco') > 0)
}

// ---- the glances
{
  const me = { x: 0, z: 0, yaw: 0 }
  const person: Spot = { x: 2, z: 2, kind: 'person' }
  const door: Spot = { x: -1, z: 1.5, kind: 'thing' }
  const run = (g: Gaze, seconds: number, spots: Spot[], o: { camera?: number; free?: boolean; moving?: boolean; each?: () => void } = {}): Set<string> => {
    const seen = new Set<string>()
    for (let t = 0; t < seconds; t += H) {
      const was = g.turn
      g.update(H, me, spots, o.camera ?? null, o.free ?? true, o.moving ?? false, 0, 0)
      assert.ok(Math.abs(g.turn - was) < 3.2 * H, 'the head never snaps round')
      assert.ok(Math.abs(g.turn) <= GAZE.most + 1e-6)
      seen.add(String(g.at))
      o.each?.()
    }
    return seen
  }
  assert.ok(Math.abs(angleTo(me, person) - Math.PI / 4) < 1e-9, '+ = to the left')
  let g = new Gaze(3)
  let far = 0
  assert.deepEqual([...run(g, 20, [person, door], { each: () => (far = Math.max(far, g.turn)) })].sort(), ['null', 'person'], 'people first, and not all the time')
  assert.ok(far > 25 * DEG, 'to their side')
  g = new Gaze(3)
  assert.ok(run(g, 5, [door], { each: () => (far = Math.min(far, g.turn)) }).has('thing') && far < -20 * DEG)
  // the camera only when it is in front
  assert.ok(run(new Gaze(1), 9, [], { camera: 0.6 }).has('camera'))
  assert.deepEqual([...run(new Gaze(1), 9, [], { camera: 2.8 })], ['null'])
  assert.deepEqual([...run(new Gaze(1), 9, [], { camera: 0.6, moving: true })], ['null'])
  // nobody behind, nobody far off, and no one at all while a foe is about
  assert.deepEqual([...run(new Gaze(1), 9, [{ x: 0, z: -2, kind: 'person' }, { x: 0, z: 9, kind: 'person' }])], ['null'])
  assert.deepEqual([...run(new Gaze(1), 9, [person], { free: false })], ['null'])
  // whoever walks past is followed, and let go once they are behind
  g = new Gaze(2)
  const walker: Spot = { x: 2.4, z: 2, kind: 'person' }
  while (g.at !== 'person') run(g, H, [walker])
  const before = g.turn
  run(g, 0.7, [walker], { each: () => (walker.z -= 1.2 * H) })
  assert.ok(g.at === 'person' && g.turn > before)
  walker.z = -3
  run(g, H, [walker])
  assert.equal(g.at, null)
  run(g, 1.5, [])
  assert.ok(Math.abs(g.turn) < 0.5 * DEG, 'ahead again')
  // a neck that is turned as far as it goes is not turned further, nor pulled back
  g = new Gaze(3)
  for (let i = 0; i < 90; i++) g.update(H, me, [{ x: 3, z: 1, kind: 'person' }], null, true, false, 1.05, 0)
  assert.ok(g.at === 'person' && g.turn === 0)
}

// ---- on the real library, on every body
interface Fs { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] }
const node = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs; env: Record<string, string | undefined> } }).process
const fs = node.getBuiltinModule('node:fs')
const forge = new URL('../../../public/models/forge/', import.meta.url)
const read = (p: URL): ReturnType<typeof readMotion> => {
  const b = fs.readFileSync(p)
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
const own = read(new URL('../../../public/models/rigged/captain_anims.glb', import.meta.url))
const packs = fs.readdirSync(new URL('packs/', forge)).filter((n) => n.endsWith('.glb')).map((n) => read(new URL(`packs/${n}`, forge)))
const told = mergeManifests([parseManifest(JSON.parse(new TextDecoder().decode(fs.readFileSync(new URL('animation-manifest.json', forge)))))])
const atEase = (o: Partial<State> = {}): State => ({ alive: true, downT: -1, stunned: false, flying: '', lookYaw: 0, foeDist: Infinity, ...o })
/** the nearest two stretches of bone come to each other */
const apart = (j: Joints, a: number, b: number, c: number, d: number): number => {
  const p = (n: number): THREE.Vector3 => new THREE.Vector3().fromArray(j.pos, n * 3)
  const line = new THREE.Line3(p(c), p(d))
  const q = new THREE.Vector3()
  let best = Infinity
  for (let i = 0; i <= 8; i++) {
    const at = p(a).lerp(p(b), i / 8)
    best = Math.min(best, line.closestPointToPoint(at, true, q).distanceTo(at))
  }
  return best
}

for (const name of ['stone', 'earth', 'fire', 'air', 'water'] as const) {
  if (node.env.FIGHTER && node.env.FIGHTER !== name) continue
  const rest = read(new URL(`fighters/${name}.glb`, forge)).rest!
  const lib = buildLibrary(rest, [
    ...packs.map((f) => ({ from: 'pack' as const, rest: f.rest!, scale: f.scale, clips: f.clips })),
    { from: 'game', rest: own.rest!, scale: own.scale, clips: own.clips },
  ], told)
  const [j, k] = [makeJoints(), makeJoints()]
  const shown = (o: Joints, p: Pose, loose: number): Joints => {
    const q = copyPose(makePose(), p)
    easeArms(q.rot, rest, loose)
    return placeJoints(o, q, rest)
  }
  for (const calm of [true, false]) {
    const graph = makeGraph(lib, { seed: 3 })
    // (it is read by name from the running library: a rename there has to be seen here)
    assert.ok(typeof (graph as unknown as { breathT: unknown }).breathT === 'number' && typeof (graph as unknown as { swayT: unknown }).swayT === 'number')
    const input: MotionInput = {
      vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false, grounded: true, y: 0, vy: 0, bend: name === 'stone' ? 'earth' : name,
      ready: calm ? 0 : 1, guard: false, lookYaw: 0, lookPitch: 0, move: null, calm,
    }
    const place: MotionPlace & { vx: number; vz: number } = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, ground: () => 0 }
    const written = makePose()
    let writes = 0
    const layer = new Layer({ body: { graph, rest, write: (p) => (writes++, void copyPose(written, p)) }, place })
    const bare = makePose()
    const prev = { bare: makePose(), pose: makePose() }
    const delta = (o: Joints, a: number, b: number, axis = 0): number => (o.pos[b * 3 + axis] - o.pos[a * 3 + axis]) / rest.leg
    const spots: Spot[] = [{ x: 2, z: 0, kind: 'person' }]
    const most = { shoulder: [0, 0], hips: 0, head: 0, jolt: 0 }
    let i = 0
    for (const [speed, seconds] of [[0, 12], [1.3, 3], [3.9, 3], [5.15, 3], [0, 9]] as const) {
      for (let f = 0; f < seconds * 60; f++, i++) {
        input.vz = place.vz = speed
        input.wishZ = speed ? 1 : 0
        place.z += speed * H
        spots[0].z = place.z + 1.6
        graph.update(H, input, place)
        copyPose(bare, graph.pose)
        shown(j, bare, graph.loose)
        layer.update(H, atEase(), place.x, place.z, spots)
        shown(k, graph.pose, graph.loose)
        const msg = `${name}${calm ? '' : ' in the fighting stance'} at ${speed}, frame ${f}`
        assert.deepEqual(written, graph.pose)
        assert.ok(graph.pose.rot.every(Number.isFinite))

        // upright: the trunk where the library has it, within a degree and a half
        const lean = (o: Joints, axis: number): number => Math.atan2(delta(o, BONE.pelvis, BONE.neck, axis), delta(o, BONE.pelvis, BONE.neck, 1))
        for (const axis of [0, 2]) assert.ok(Math.abs(lean(k, axis) - lean(j, axis)) < 1.5 * DEG, `${msg}: upright`)
        // boots: on the same spot, soles as they were
        for (const b of [BONE.footL, BONE.footR, BONE.ballL, BONE.ballR]) {
          for (const axis of [0, 1, 2]) assert.ok(Math.abs(delta(k, 0, b, axis) - delta(j, 0, b, axis)) < 0.002, `${msg}: boot ${b} moved by ${((delta(k, 0, b, axis) - delta(j, 0, b, axis)) * rest.leg * 1000).toFixed(1)} mm`)
        }
        // arms: as clear of the body as the city's walk is held to, and in a stance no nearer than it has them
        for (const [a, e, h, s] of [[BONE.armL, BONE.foreL, BONE.handL, 1], [BONE.armR, BONE.foreR, BONE.handR, -1]] as const) {
          if (calm) {
            assert.ok(s * delta(k, BONE.spine3, a) > 0.17, `${msg}: shoulder`)
            assert.ok(s * delta(k, BONE.spine3, e) > 0.275, `${msg}: elbow`)
            assert.ok(s * delta(k, BONE.spine3, h) > 0.29 && s * delta(k, BONE.pelvis, h) > 0.29, `${msg}: wrist`)
            const finger = boneIndex(s === 1 ? 'middle_03_l' : 'middle_03_r')
            if (speed && f > 30) assert.ok(s * delta(k, BONE.spine3, e) > 0.32 && s * delta(k, BONE.pelvis, h) > 0.34 && s * delta(k, BONE.pelvis, finger) > 0.28, `${msg}: sleeve`)
            if (!speed && f > 60) assert.ok(s * delta(k, BONE.pelvis, h) > 0.321, `${msg}: sash`)
          }
          const parts = [[BONE.pelvis, BONE.spine3], [BONE.spine3, BONE.neck], [BONE.thighL, BONE.calfL], [BONE.thighR, BONE.calfR]] as const
          if (i % 3 === 0) for (const [c, d] of parts) {
            const [is, was] = [apart(k, e, h, c, d), apart(j, e, h, c, d)]
            assert.ok(is > was - 0.012 || is > 0.2, `${msg}: forearm ${s} to ${c}: ${is.toFixed(3)}, was ${was.toFixed(3)}`)
          }
        }
        // no jolt: what is laid on changes little from frame to frame
        if (i > 1) for (let b = 1; b < FINGER_START; b++) {
          const step = quatApart(graph.pose.rot, b * 4, prev.pose.rot, b * 4) - quatApart(bare.rot, b * 4, prev.bare.rot, b * 4)
          most.jolt = Math.max(most.jolt, step)
        }
        copyPose(prev.bare, bare)
        copyPose(prev.pose, graph.pose)
        const lift = delta(k, BONE.pelvis, BONE.armL, 1) - delta(j, BONE.pelvis, BONE.armL, 1)
        if (!speed && f > 60) {
          most.shoulder = [Math.min(most.shoulder[0], lift), Math.max(most.shoulder[1], lift)]
          most.hips = Math.max(most.hips, Math.abs(delta(k, 0, BONE.pelvis) - delta(j, 0, BONE.pelvis)) * rest.leg)
        }
        most.head = Math.max(most.head, Math.abs(layer.gaze.turn))
      }
    }
    // seen, but only just
    const rise = (most.shoulder[1] - most.shoulder[0]) * rest.leg * 1000
    assert.ok(rise > 3 && rise < 30, `${name}: the shoulders rise and fall by ${rise.toFixed(1)} mm`)
    assert.ok(most.hips > 0.008 && most.hips < 0.014, `${name}: hips ${most.hips.toFixed(4)}`)
    assert.ok(most.head > 20 * DEG)
    assert.ok(most.jolt < 3 * DEG, `${name}: ${(most.jolt / DEG).toFixed(2)} degrees in a frame`)

    // a move has the body to itself within a few frames, and then nothing is written
    for (let f = 0; f < 12; f++) layer.update(H, atEase({ stunned: true }), 0, 0, [])
    graph.update(H, input, place)
    copyPose(bare, graph.pose)
    const n = writes
    layer.update(H, atEase({ stunned: true }), 0, 0, [])
    assert.ok(writes === n)
    assert.deepEqual(graph.pose, bare)
    // taken off: the library's own pose again, bit for bit
    for (let f = 0; f < 60; f++) {
      graph.update(H, input, place)
      copyPose(bare, graph.pose)
      layer.update(H, atEase(), 0, 0, spots)
    }
    assert.ok(graph.pose.rot.some((v, n) => v !== bare.rot[n]))
    layer.dispose()
    assert.deepEqual(graph.pose, bare)
    assert.deepEqual(written, bare)
    layer.dispose()
    // a run is heard in the breath: the library's own lungs, which this goes with, take more breaths
    const lungs = graph as unknown as { breathT: number }
    const breaths = (): number => {
      const from = lungs.breathT
      for (let f = 0; f < 120; f++) graph.update(H, input, place)
      return (lungs.breathT - from) / GRAPH.breath.time
    }
    const go = (v: number, seconds: number): void => {
      input.vz = v
      input.wishZ = v ? 1 : 0
      for (let f = 0; f < seconds * 60; f++) {
        place.z += v * H
        graph.update(H, input, place)
      }
    }
    go(0, 30)
    const quiet = breaths()
    go(7, 15)
    go(0, 1)
    assert.ok(breaths() > 1.25 * quiet, `${name}: quicker after a run`)
  }
}

// ---- the city: who stands about
{
  const scene = new THREE.Scene()
  const hero = new THREE.Group()
  const crew = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 3)
  crew.name = 'citizens-guard'
  const m = new THREE.Matrix4()
  ;[[1, 0, 2], [30, 0, 0], [1, 5, 1]].forEach(([x, y, z], i) => crew.setMatrixAt(i, m.makeTranslation(x, y, z)))
  scene.add(hero, new THREE.Group().add(crew))
  let asked = 0
  const s = new Surroundings(() => (asked++, [['Forge', 0, 3], ['Gate', 0, 80]]))
  for (let i = 0; i < 60; i++) s.update(H, hero, 0, 0, 0)
  assert.deepEqual(s.spots, [{ x: 1, z: 2, kind: 'person' }, { x: 0, z: 3, kind: 'thing' }], 'near, and on this floor')
  assert.equal(asked, 1, 'not looked for every frame')
  crew.count = 0
  s.update(H, hero, 0, 0, 0)
  assert.deepEqual(s.spots, [{ x: 0, z: 3, kind: 'thing' }])
  s.clear()
  assert.equal(s.spots.length, 0)
}

// ---- the plugin: the hero's body only, and the class as it was afterwards
{
  assert.equal(plugin.id, 'hero-breathing-micro-motion')
  const real = MotionDrive.prototype.update
  const rest = own.rest!
  const lib = buildLibrary(rest, [{ from: 'game', rest, scale: own.scale, clips: own.clips }])
  const input: MotionInput = { vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false, grounded: true, y: 0, vy: 0, bend: 'earth', ready: 0, guard: false, lookYaw: 0, lookPitch: 0, move: null }
  const place = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, ground: () => 0 }
  const stub = (MotionDrive.prototype.update = function (this: MotionDrive, dt): void {
    this.body.graph.update(dt, input, place)
  })
  const state = atEase() as CaptainState
  const body = (name: string, x = 0): MotionDrive => {
    const root = new THREE.Group()
    const up = new THREE.Group()
    up.name = name
    up.position.x = x
    up.add(root)
    new THREE.Scene().add(up)
    up.updateMatrixWorld(true)
    return Object.assign(Object.create(MotionDrive.prototype) as object, { place, body: { root, rest, graph: makeGraph(lib, { seed: 1 }), write() {} } as unknown as MotionBody }) as unknown as MotionDrive
  }
  let mode = 'city'
  let player: ReturnType<FeatureContext['player']> = null
  const ctx = { get mode() { return mode }, player: () => player, hook: () => [] } as unknown as FeatureContext
  const f = createHeroMicroMotion()
  let off = f.mount!(ctx) as () => void
  assert.notEqual(MotionDrive.prototype.update, stub)

  const [walker, studio] = [body('base-hero-stone'), body('base-hero-stone')]
  walker.body.root.parent!.parent!.add(Object.assign(new THREE.Group(), { name: 'outpost' }))
  assert.ok(walksInCity(walker.body.root) && !walksInCity(studio.body.root))
  studio.update(H, state)
  assert.equal(f.live, null, 'the Wardrobe has a hero of its own')
  walker.update(H, state)
  assert.equal(f.live?.drive, walker)
  mode = 'duel'
  f.onModeChange!(ctx, mode)
  assert.equal(f.live, null)

  // a match: whoever stands where the player's fighter stands
  const [me, foe] = [body('', 4), body('', 6)]
  me.update(H, state)
  assert.equal(f.live, null, 'no fighter yet')
  player = { x: 4, y: 0, z: 0, yaw: 0, hp: 1, maxHp: 1 }
  foe.update(H, state)
  assert.equal(f.live, null)
  me.update(H, state)
  assert.equal(f.live?.drive, me)
  player.x = 6
  foe.update(H, state)
  assert.equal(f.live?.drive, me, 'nobody takes the place of a hero who is there')
  player.x = 4
  // another body for the same fighter (other clothes)
  const dressed = body('', 4)
  for (let i = 0; i < 20; i++) f.update!(ctx, H)
  dressed.update(H, state)
  assert.equal(f.live?.drive, dressed)
  for (const m of ['menu', 'base', 'visit']) {
    mode = m
    dressed.update(H, state)
    assert.equal(f.live, null)
  }
  mode = 'duel'
  for (let i = 0; i < 60; i++) dressed.update(H, state)
  assert.ok(f.live!.motion.weight > 0.9)
  const { graph } = dressed.body
  off()
  assert.equal(f.live, null)
  assert.equal(MotionDrive.prototype.update, stub, 'the class as it was')
  // the pose is the library's own again: the same as a twin's that was never touched
  const twin = body('', 4)
  for (let i = 0; i < 64; i++) twin.update(H, state)
  assert.deepEqual(graph.pose, twin.body.graph.pose)

  // on again, and wrapped by somebody else after us: theirs stays, ours only passes on
  off = f.mount!(ctx) as () => void
  const ours = MotionDrive.prototype.update
  const theirs = (MotionDrive.prototype.update = function (this: MotionDrive, dt, s): void { ours.call(this, dt, s) })
  off()
  assert.equal(MotionDrive.prototype.update, theirs)
  me.update(H, state)
  assert.equal(f.live, null)
  MotionDrive.prototype.update = stub

  // something it cannot pose: said once, and the game goes on
  off = f.mount!(ctx) as () => void
  const error = console.error
  let said = 0
  console.error = () => void said++
  const broken = body('', 4)
  Object.assign(broken.body, { rest: null })
  for (let i = 0; i < 5; i++) broken.update(H, state)
  console.error = error
  assert.equal(said, 1)
  off()
  MotionDrive.prototype.update = real
}

console.log('hero-breathing-micro-motion: ok')
