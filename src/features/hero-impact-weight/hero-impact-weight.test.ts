// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-impact-weight/hero-impact-weight.test.ts
// The numbers, the ground of the four cities, the give on real fighters' skeletons, their real steps, and the plugin.
// VERBOSE=1 prints what was measured.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { planRamparts } from '../../bases/city-expansion/wall-defense/rampartWalkway.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { CITY_SEED } from '../../bases/integration/city-details/plan.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { WALKER, makeWalkerState, noInput, walkAt } from '../../bases/walker/walker.ts'
import { makeCaptainState } from '../../game/captain.ts'
import { chargeNow, tellThrown } from '../../game/hold-charge.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { readMotion } from '../../game/motion-glb.ts'
import { makeGraph } from '../../game/motion-graph.ts'
import { buildLibrary, type FullLibrary } from '../../game/motion-library.ts'
import { mergeManifests, parseManifest } from '../../game/motion-manifest.ts'
import { copyPose, makeJoints, makePose, placeJoints } from '../../game/motion-pose.ts'
import { BONE, BONES, PARENT } from '../../game/motion-rig.ts'
import type { FeatureContext } from '../types.ts'
import { CityBoots, cityScene, type Walker } from './city.ts'
import { CITY_GROUND, CityGround } from './ground.ts'
import plugin, { createHeroImpactWeight } from './register.ts'
import { Boot, Fall, Settle, WEIGHT, landDepth, puffOf, releaseDepth, stepAt } from './rules.ts'
import { laySettle } from './settle.ts'
import { STEP_SOUND, stepJobs } from './sound.ts'

interface Fs { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] }
const node = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs; memoryUsage(): { heapUsed: number }; env: Record<string, string | undefined> } }).process
const fs = node.getBuiltinModule('node:fs')
const say = (...a: unknown[]): void => { if (node.env.VERBOSE) console.log(...a) }

// ---- boots: one step a stride, none from a sole that only trembles
{
  const b = new Boot()
  let n = 0
  for (let t = 0; t < 4; t += 1 / 60) {
    const h = 0.08 * Math.sin(t * Math.PI * 2)
    if (b.step(1 / 60, Math.max(0, h), Math.max(0, h) * 0.9)) n++
  }
  assert.equal(n, 4)
  // (in the city a standing sole is measured up to 2 cm high)
  const high = new Boot()
  n = 0
  for (let t = 0; t < 4; t += 1 / 60) if (high.step(1 / 60, 0.02 + Math.max(0, 0.08 * Math.sin(t * Math.PI * 2)), 0.02 + Math.max(0, 0.07 * Math.sin(t * Math.PI * 2)))) n++
  assert.equal(n, 4)
  for (let i = 0; i < 300; i++) assert.ok(!b.step(1 / 60, 0.02 * (i % 2), 0.02 * (i % 3 ? 0 : 1)), 'standing is no step')
}

// ---- how loud, how much dust
{
  assert.equal(stepAt(0.2, 'stone'), null, 'a shuffle on the spot is not heard')
  const [walk, run, sprint] = [1.6, 3.9, 5.1].map((v) => stepAt(v, 'dirt')!)
  assert.deepEqual([walk.pace, run.pace, sprint.pace], ['walk', 'run', 'sprint'])
  assert.ok(walk.loud < run.loud && run.loud < sprint.loud && walk.hard < run.hard && sprint.hard <= 1)
  assert.deepEqual((['dirt', 'stone', 'wood'] as const).map((s) => [puffOf('walk', s), puffOf('run', s), puffOf('sprint', s)]),
    [['run', 'sprint', 'start'], [null, 'run', 'sprint'], [null, null, null]])
}

// ---- landings
{
  const f = new Fall()
  assert.equal(f.step(5, true), 0, 'whoever is met standing has not landed')
  const from = (high: number): number => {
    f.step(high, false)
    f.step(high / 2, false)
    return f.step(0, true)
  }
  assert.equal(from(0.2), 0)
  assert.ok(from(1) > 0 && from(1) < from(3) && from(9) === 1)
  assert.equal(f.step(0, true), 0, 'once')
}

// ---- the give: as deep as said at any frame rate, a little back up, then still; never adds up
{
  const play = (fps: number, depth: number): { low: number; high: number; still: number } => {
    const s = new Settle()
    s.push(depth)
    const out = { low: 0, high: 0, still: 0 }
    for (let i = 1; i <= fps * 2; i++) {
      const x = s.step(1 / fps)
      out.low = Math.max(out.low, x)
      out.high = Math.min(out.high, x)
      if (!s.still) out.still = i / fps
    }
    return out
  }
  for (const fps of [30, 60, 120]) {
    const p = play(fps, 0.03)
    assert.ok(Math.abs(p.low - 0.03) < 0.0025, `${fps}: ${p.low}`)
    assert.ok(p.high < -0.0005 && p.high > -0.004 && p.still < 1.3, `${fps}: ${JSON.stringify(p)}`)
  }
  const s = new Settle()
  for (let i = 0; i < 40; i++) {
    s.push(0.034)
    assert.ok(s.step(1 / 60) <= WEIGHT.settle.most)
  }
  s.reset()
  s.push(0.02, 0.4)
  for (let i = 0; i < 20; i++) assert.equal(s.step(1 / 60), 0)
  for (let i = 0; i < 12; i++) s.step(1 / 60)
  assert.ok(s.now > 0.005, 'a release waits for the slam to be over')
  assert.ok(landDepth(0) === 0 && landDepth(0.2) < landDepth(1) && landDepth(1) <= WEIGHT.settle.most)
  assert.ok(releaseDepth(0.1) === 0 && releaseDepth(0.3) > 0 && releaseDepth(0.5) < releaseDepth(1))
}

// ---- what lies underfoot
for (const f of FACTION_IDS) {
  const g = new CityGround(f, null)
  const layout = starterBaseLayout(f, CITY_SEED)
  assert.equal(g.at('city', 0, 2, 0), 'stone', 'the plaza')
  assert.equal(g.at('outpost', 0, 20, 0), 'stone', 'the avenue')
  const yard = layout.zones.find((z) => z.id === 'training-ground')!.centre
  assert.equal(g.at('outpost', yard.x, yard.z, 0), 'dirt', 'the training sand')
  assert.equal(g.at('outpost', 0, 60, 0.05), 'stone', 'a street outside')
  assert.equal(g.at('outpost', 20, 60, 0), 'dirt')
  assert.deepEqual([g.at('defend', 0, 60, 0), g.at('defend', CITY_GROUND.road + 1, 60, 0)], ['stone', 'dirt'], 'the gate road, and the field beside it')
  for (const s of planRamparts(layout).stairs) {
    const want = s.material === 'timber' ? 'wood' : 'stone'
    assert.equal(g.at('defend', (s.ramp.minX + s.ramp.maxX) / 2, (s.ramp.minZ + s.ramp.maxZ) / 2, 2.5), want, s.id)
    assert.equal(g.at('defend', s.join.x, s.join.z, s.join.y), 'stone', 'the wall walk')
  }
  // the outpost as `open-starter-courtyard` has it: earth first, stone as the Citadel grows
  const grows = new CityGround(f, (_l, level) => (level >= 2 ? 1 : 0))
  assert.equal(grows.at('outpost', 0, 20, 0), 'dirt')
  grows.level = 2
  assert.equal(grows.at('outpost', 0, 20, 0), 'stone')
}
const jobs = stepJobs()
assert.ok(Object.values(STEP_SOUND).every((id) => jobs.some((j) => j.id === id)) && jobs.length < 24, 'only its own few sounds are made')

// ---- real fighters
const forge = new URL('../../../public/models/forge/', import.meta.url)
const read = (p: URL): ReturnType<typeof readMotion> => {
  const b = fs.readFileSync(p)
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
const own = read(new URL('../rigged/captain_anims.glb', forge))
const packs = fs.readdirSync(new URL('packs/', forge)).filter((n) => n.endsWith('.glb')).map((n) => read(new URL(`packs/${n}`, forge)))
const told = mergeManifests([parseManifest(JSON.parse(new TextDecoder().decode(fs.readFileSync(new URL('animation-manifest.json', forge)))))])
const library = (name: string): FullLibrary => buildLibrary(read(new URL(`fighters/${name}.glb`, forge)).rest!, [
  ...packs.map((f) => ({ from: 'pack' as const, rest: f.rest!, scale: f.scale, clips: f.clips })),
  { from: 'game', rest: own.rest!, scale: own.scale, clips: own.clips },
], told)

class Figure {
  readonly root = new THREE.Group()
  readonly drive: MotionDrive
  readonly state = Object.assign(makeCaptainState(), { calm: true, grounded: true, alive: true, foeDist: Infinity, groundAt: () => 0 })
  readonly walk = makeWalkerState()
  readonly look = { faction: 'stone' as const }
  readonly captain: Walker['captain']
  private readonly input = noInput()

  constructor(lib: FullLibrary) {
    const body = new THREE.Group()
    const bones = BONES.map((name, i) => {
      const b = new THREE.Bone()
      b.name = name
      b.position.fromArray(lib.rest.offset, i * 3)
      b.quaternion.fromArray(lib.rest.turn, i * 4)
      return b
    })
    bones.forEach((b, i) => (PARENT[i] < 0 ? body : bones[PARENT[i]]).add(b))
    this.root.add(body)
    this.drive = new MotionDrive(new MotionBody(body, lib.rest, lib, makeGraph(lib, { seed: 7 })))
    const touching = { boots: (['l', 'r'] as const).map((s) => ({ foot: body.getObjectByName(`foot_${s}`)!, ball: body.getObjectByName(`ball_${s}`)! })), parts: [] }
    this.captain = { animator: { touching: () => touching, motion: this.drive } }
  }

  frame(ahead: number, sprint: boolean, dt: number, y = 0): void {
    const { walk, root, state, drive } = this
    this.input.moveY = ahead
    this.input.sprint = sprint
    // (a full stick is a run here, not the walk about the base: every pace has to be heard)
    walkAt(walk, this.input, 0, [], sprint ? WALKER.speed * WALKER.sprint : WALKER.run, dt)
    root.position.set(walk.x, y, walk.z)
    root.rotation.y = walk.yaw
    root.updateMatrixWorld(true)
    state.speed = walk.speed
    drive.follow(root.matrixWorld.elements, dt)
    drive.update(dt, state)
    root.updateMatrixWorld(true)
  }
}

const J = makeJoints()
const K = makeJoints()
for (const name of ['stone', 'gale'].map((n) => (n === 'gale' ? 'air' : n))) {
  const lib = library(name)
  const f = new Figure(lib)
  for (let i = 0; i < 90; i++) f.frame(0, false, 1 / 60)

  // the give: hips down by just that much, boots where they were
  const p = makePose()
  copyPose(p, f.drive.body.graph.pose)
  placeJoints(J, p, lib.rest)
  laySettle(p, lib.rest, 0.03)
  placeJoints(K, p, lib.rest)
  const gone = (bone: number): number => Math.hypot(...[0, 1, 2].map((k) => K.pos[bone * 3 + k] - J.pos[bone * 3 + k]))
  assert.ok(Math.abs(J.pos[BONE.pelvis * 3 + 1] - K.pos[BONE.pelvis * 3 + 1] - 0.03) < 1e-4)
  for (const b of [BONE.footL, BONE.footR, BONE.ballL, BONE.ballR]) assert.ok(gone(b) < 0.001, `${name}: ${BONES[b]} stays (${gone(b)})`)
  laySettle(p, lib.rest, 0)

  // steps: left and right by turns, as many as the pace has, the same at 30 and 60 frames a second
  for (const [what, stick, sprint, least, most] of [['walk', 0.5, false, 1.4, 2.8], ['run', 1, false, 2.1, 3.7], ['sprint', 1, true, 2.4, 4.4]] as const) {
    const rates = [30, 60].map((fps) => {
      const g = new Figure(lib)
      const scene = new THREE.Scene()
      scene.add(g.root)
      const heard: string[] = []
      const boots = new CityBoots(g as unknown as Walker, scene, 'high', { step: (on, s) => heard.push(`${on} ${s.pace}`), land: () => heard.push('land'), release: () => undefined })
      const go = (seconds: number): void => {
        for (let i = 0; i < seconds * fps; i++) {
          g.frame(stick, sprint, 1 / fps)
          boots.update(1 / fps)
        }
      }
      go(2)
      heard.length = 0
      go(5)
      assert.ok(heard.length > 0 && heard.every((h) => h.endsWith(what)), `${name} ${what}: ${heard[0]}`)
      assert.equal(boots.made.landings, 0)
      // standing still: silence
      for (let i = 0; i < fps; i++) (g.frame(0, false, 1 / fps), boots.update(1 / fps))
      const was = heard.length
      for (let i = 0; i < fps * 3; i++) (g.frame(0, false, 1 / fps), boots.update(1 / fps))
      assert.equal(heard.length, was, `${name}: nothing is heard of somebody who stands`)
      boots.dispose()
      assert.ok(!scene.getObjectByName('hero-impact-dust'), 'gone from the scene')
      return was / 5
    })
    say(name, what, rates.map((r) => r.toFixed(2)), 'steps a second')
    for (const r of rates) assert.ok(r > least && r < most, `${name} ${what}: ${r} steps a second`)
    assert.ok(Math.abs(rates[0] - rates[1]) < 0.5)
  }
}

// ---- the plugin: the player's own body and nobody else's, for landings and heavy releases
{
  const lib = library('stone')
  const was = { drive: MotionDrive.prototype.update, hero: BaseHero.prototype.update, gone: BaseHero.prototype.dispose }
  const [me, foe, bare] = [new Figure(lib), new Figure(lib), new Figure(lib)]
  const ctx = { mode: 'duel', player: () => ({ x: me.walk.x, y: 0, z: me.walk.z, yaw: 0, hp: 1, maxHp: 1 }), hook: () => null } as unknown as FeatureContext
  foe.walk.x = 3
  bare.walk.x = 9
  const w = createHeroImpactWeight()
  const off = w.mount!(ctx) as () => void
  w.onModeChange!(ctx, 'duel')
  const hips = (f: Figure): number => f.drive.body.graph.pose.hips[1] * lib.rest.leg
  /** the most the player's hips are under the others' */
  const watch = (n: number, y: (i: number) => number = () => 0, ahead = 0): { mine: number; theirs: number } => {
    const most = { mine: 0, theirs: 0 }
    for (let i = 0; i < n; i++) {
      for (const f of [me, foe, bare]) {
        f.state.grounded = y(i) <= 0
        f.frame(ahead, false, 1 / 60, y(i))
      }
      w.update!(ctx, 1 / 60)
      most.mine = Math.max(most.mine, hips(bare) - hips(me))
      most.theirs = Math.max(most.theirs, Math.abs(hips(bare) - hips(foe)))
    }
    return most
  }
  assert.ok(watch(90).mine < 1e-6, 'nothing while nothing happens')
  tellThrown(chargeNow.match, 'stone', 0.15)
  chargeNow.match.blows++
  assert.ok(watch(60).mine < 1e-6, 'nor for a light move')
  tellThrown(chargeNow.match, 'stone', 1)
  chargeNow.match.blows++
  const release = watch(90)
  say('release', release)
  assert.ok(Math.abs(release.mine - WEIGHT.settle.release[1]) < 0.004 && release.theirs < 1e-6, JSON.stringify(release))
  const landing = watch(120, (i) => (i < 40 ? 3 * Math.sin((Math.PI * (i + 1)) / 41) : 0))
  say('landing', landing)
  assert.ok(landing.mine > 0.015 && landing.mine < WEIGHT.settle.most && landing.theirs < 1e-6, JSON.stringify(landing))
  assert.ok(w.now.mine === me.drive && w.now.boots === null, 'the match keeps its own steps and dust')

  // on the run the legs are the stride's: neither a release nor a landing is laid on them
  watch(60, undefined, 1)
  chargeNow.match.blows++
  const run = watch(90, undefined, 1)
  const leap = watch(120, (i) => (i < 40 ? 3 * Math.sin((Math.PI * (i + 1)) / 41) : 0), 1)
  say('on the run', run, leap)
  assert.ok(run.mine < 1e-6 && leap.mine < 1e-6, JSON.stringify([run, leap]))

  // little left for the garbage man: what it adds to a frame of its own (the pose, the give, a boot's look)
  const g = new Figure(lib)
  const scene = new THREE.Scene()
  scene.add(g.root)
  const boots = new CityBoots(g as unknown as Walker, scene, 'high', { step: () => undefined, land: () => undefined, release: () => undefined })
  for (let i = 0; i < 120; i++) g.frame(1, false, 1 / 60)
  const s = new Settle()
  const pose = makePose()
  const turn = (n: number): void => {
    for (let i = 0; i < n; i++) {
      if (i % 60 === 0) s.push(0.03)
      copyPose(pose, g.drive.body.graph.pose)
      laySettle(pose, lib.rest, s.step(1 / 60))
      boots.update(1 / 60)
    }
  }
  turn(3000)
  const left = Array.from({ length: 9 }, () => {
    const heap = node.memoryUsage().heapUsed
    turn(600)
    return (node.memoryUsage().heapUsed - heap) / 600
  }).sort((a, b) => a - b)
  say('bytes a tick', left[4].toFixed(0))
  assert.ok(left[4] < 1200, `${left[4]} bytes a tick`)

  off()
  assert.ok(MotionDrive.prototype.update === was.drive && BaseHero.prototype.update === was.hero && BaseHero.prototype.dispose === was.gone, 'everything is as it was')
}

// ---- only the hero of a city: other rooms have one too
{
  const root = new THREE.Group()
  assert.equal(cityScene(root), null)
  const scene = new THREE.Scene()
  scene.add(root)
  assert.equal(cityScene(root), null, 'the Wardrobe')
  const yard = new THREE.Group()
  yard.name = 'outpost'
  scene.add(yard)
  assert.equal(cityScene(root), scene)
}
assert.equal(plugin.id, 'hero-impact-weight')
console.log('hero-impact-weight ok')
