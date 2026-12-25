import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BUDGET } from '../../game/frame-budget.ts'
import { frameGate } from '../../game/frame-gate.ts'
import { FAR_BODIES, animInterval } from '../../game/smooth.ts'
import { ARM, BONES, P, RigSolver, newCloth, newPose } from '../../bases/city-details/living-citizens/rig.ts'
import { PEOPLE, PeopleView, watchPictures } from '../../bases/city-details/living-citizens/view.ts'
import { buildShapes, castLine } from '../../bases/walker/collide.ts'
import { Combat } from '../astra-combat-realism/register.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeatureContext } from '../types.ts'
import { LOAD, newLoad, stepLoad, sweepWait } from './rules.ts'
import { SinglePass } from './single-pass.ts'
import plugin from './register.ts'

const G = globalThis as unknown as Record<string, unknown> & { gc?: () => void; process: { memoryUsage(): { heapUsed: number } } }

// ---- the ladder: near bodies are never touched, each step gives up a little more, the top is the game as it was
assert.deepEqual(LOAD.steps[0], { ease: 1, every: 3 })
for (let i = 1; i < LOAD.steps.length; i++) assert.ok(LOAD.steps[i].ease > LOAD.steps[i - 1].ease && LOAD.steps[i].every > LOAD.steps[i - 1].every)
assert.ok(LOAD.steps.at(-1)!.ease / 20 < 0.1, 'far captains still move ten times a second')
// pixels go first: they are what most phones are short of
assert.ok(LOAD.over > BUDGET.over && LOAD.downFor > BUDGET.downFor)

/** `seconds` of frames as long as `ms(step)`; the steps it went through. */
function play(l = newLoad(), seconds: number, ms: (step: number) => number): { l: typeof l; steps: number[]; changes: number } {
  const steps = [l.step]
  for (let t = 0; t < seconds; ) {
    const dt = ms(l.step) / 1000
    if (stepLoad(l, dt)) steps.push(l.step)
    t += dt
  }
  return { l, steps, changes: steps.length - 1 }
}
assert.equal(play(undefined, 60, () => 16.7).changes, 0, 'a good phone is left alone')
assert.equal(play(undefined, 60, () => 19).changes, 0, 'nearly good: nothing is given up')
{
  // one stall is not a slow phone
  const { l } = play(undefined, 5, () => 16.7)
  stepLoad(l, 1.5)
  assert.equal(play(l, 10, () => 16.7).changes, 0)
}
{
  // short of time, and it helps: down a step at a time, and it stays there
  const r = play(undefined, 20, (s) => [28, 23, 18.5][s])
  assert.deepEqual(r.steps, [0, 1, 2])
  // the crowd is gone: back up, not at once
  const early = play(r.l, 3, () => 16.7)
  assert.equal(early.changes, 0)
  assert.deepEqual(play(r.l, 30, () => 16.7).steps, [2, 1, 0])
}
{
  // no see-sawing: a phone that is good only with less gets longer and longer between two tries
  const r = play(undefined, 300, (s) => (s === 0 ? 24 : 16.7))
  assert.ok(r.changes <= 13, `${r.changes} changes in five minutes`)
}
{
  // 30 a second whatever is given up (low power mode): everything comes back, and is left alone
  const r = play(undefined, 40, () => 33.3)
  assert.deepEqual(r.steps, [0, 1, 2, 0])
}
assert.ok(sweepWait(0) < sweepWait(60))

// ---- one draw for glows: only see-through, two-sided and hiding nothing; and put back
{
  const scene = new THREE.Scene()
  const make = (o: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial => {
    const m = new THREE.MeshBasicMaterial(o)
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), m))
    return m
  }
  const glow = make({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const glass = make({ transparent: true, side: THREE.DoubleSide })
  const front = make({ transparent: true, depthWrite: false })
  const cloth = make({ side: THREE.DoubleSide })
  const twice = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: false })
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), [twice, glow]))
  const pass = new SinglePass(), version = glow.version
  pass.sweep(scene)
  pass.sweep(scene)
  assert.deepEqual([glow, glass, front, cloth, twice].map((m) => m.forceSinglePass), [true, false, false, false, false])
  assert.equal(pass.changed, 1)
  assert.equal(glow.version, version, 'nothing is compiled for it')
  pass.undo(scene)
  assert.equal(glow.forceSinglePass, false)
}

// ---- the people in view: behind the camera nobody, near the picture's edge everybody, without a picture everybody
{
  const scene = new THREE.Scene(), group = new THREE.Group()
  const cam = new THREE.PerspectiveCamera(58, 844 / 390, 0.1, 300)
  cam.position.set(0, 3, 0)
  cam.lookAt(0, 2, 20)
  cam.updateMatrixWorld()
  let before = 0
  scene.onBeforeRender = () => void before++
  watchPictures(scene)
  scene.add(group)
  const view = new PeopleView()
  const picture = (target: unknown): void => scene.onBeforeRender(null as never, scene, cam, target as never, null as never, null as never)
  assert.equal(view.look(group), false)
  assert.ok(view.has(0, 0, -20))
  picture(null)
  assert.equal(before, 1)
  assert.equal(view.look(group), true)
  assert.ok(view.has(0, 0, 20) && view.has(0, 0, 1.5))
  assert.ok(!view.has(0, 0, -20) && !view.has(60, 0, 5))
  const edge = Math.tan(((58 * Math.PI) / 360)) * (844 / 390) * 20
  assert.ok(view.has(edge + 3, 0, 20), 'a fast turn does not find an empty street')
  // no new picture (or only a mirror's): everybody, for the view may be an old one
  picture({})
  assert.equal(view.look(group), false)
  assert.ok(view.has(0, 0, -20))
}

// ---- what a tick may leave behind for the collector
/** Bytes a call, warmed up: the middle one of nine short stretches (a long one is swept while it is measured). */
function kept(what: () => void, warm = 20000): number {
  for (let i = 0; i < warm; i++) what()
  const left: number[] = []
  for (let k = 0; k < 9; k++) {
    G.gc!()
    const was = G.process.memoryUsage().heapUsed
    for (let i = 0; i < 300; i++) what()
    left.push((G.process.memoryUsage().heapUsed - was) / 300)
  }
  return left.sort((a, b) => a - b)[4]
}
if (G.gc) {
  const rig = new RigSolver(), pose = newPose(), cloth = newCloth(), out = new Float32Array(BONES.length * 12)
  for (const arm of [P.aL, P.aR]) pose[arm + ARM.y] = pose[arm + ARM.follow] = pose[arm + ARM.grip] = 1
  const solve = kept(() => {
    rig.solve(pose, cloth, 1.2, 0.016)
    rig.write(out, 0)
  })
  assert.ok(solve < 2500, `a person's body: ${solve.toFixed(0)} bytes a pose (5,300 with lists made on the way)`)

  const wall = buildShapes(Array.from({ length: 200 }, (_, i) => ({ kind: 'box' as const, x: i, z: 10, w: 0.8, d: 0.8, yaw: 0, height: 4 })) as never)
  const ray = kept(() => void castLine(wall, 0, 0, 0, 1, 30), 3000)
  assert.ok(ray < 1000, `the camera's ray: ${ray.toFixed(0)} bytes`)

  const l = newLoad()
  const step = kept(() => void stepLoad(l, 0.0167))
  assert.ok(step < 100, `the governor: ${step.toFixed(0)} bytes a frame`)
  let t = 0
  frameGate.on = true
  const gate = kept(() => void frameGate.due((t += 8.33)))
  frameGate.on = false
  assert.ok(gate < 100, `the gate: ${gate.toFixed(0)} bytes a call`)
  console.log(`bytes: pose ${solve.toFixed(0)}, ray ${ray.toFixed(0)}, governor ${step.toFixed(0)}, gate ${gate.toFixed(0)}`)
} else console.log('mobile-fps-smoothness: run with --expose-gc to measure garbage')

// ---- the plugin: nothing on a computer, all of it on a phone, and nothing left behind
{
  const scene = new THREE.Scene()
  const glow = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), glow))
  const ctx = { scene, mode: 'menu', phase: 'menu', paused: false } as unknown as { -readonly [K in keyof FeatureContext]: FeatureContext[K] }
  const { update } = CityWorld.prototype
  const saved = G.matchMedia
  G.matchMedia = () => ({ matches: false })
  assert.equal(plugin.mount!(ctx), undefined)
  plugin.update!(ctx, 0.016)
  assert.ok(!frameGate.on && !glow.forceSinglePass)

  // the number of lights is in every lit shader: a round on a phone brings none of its own, on a computer it does
  const lights = (): number => {
    const field = new THREE.Scene(), fight = new Combat(field, 'stone', true, null)
    let n = 0
    fight.update(0.02)
    field.traverse((o) => void (n += (o as THREE.Light).isLight ? 1 : 0))
    fight.dispose()
    return n
  }
  assert.equal(lights(), 3)
  G.matchMedia = (q: string) => ({ matches: q.includes('coarse') })
  assert.equal(lights(), 0)
  const off = plugin.mount!(ctx) as () => void
  assert.ok(frameGate.on && glow.forceSinglePass && plugin.info().on)
  const frames = (n: number, dt: number): void => {
    for (let i = 0; i < n; i++) plugin.update!(ctx, dt)
  }
  // a slow menu, a slow load and a paused match count for nothing
  frames(300, 0.05)
  assert.equal(plugin.info().step, 0)
  ctx.mode = 'duel'
  plugin.onModeChange!(ctx, 'duel')
  ctx.phase = 'intro'
  frames(300, 0.05)
  assert.equal(plugin.info().step, 0)
  ctx.phase = 'play'
  const late = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), late))
  frames(130, 0.03)
  assert.ok(late.forceSinglePass, 'materials that came later')
  assert.ok(plugin.info().step > 0)
  assert.ok(PEOPLE.every > 3)
  assert.equal(animInterval(10, true), 0, 'whoever is near is drawn at every frame')
  assert.ok(animInterval(30, true) > 1 / 30 && animInterval(30, true) < 1 / 15)

  off()
  assert.equal(CityWorld.prototype.update, update)
  assert.ok(!frameGate.on && !glow.forceSinglePass && !late.forceSinglePass)
  assert.deepEqual([FAR_BODIES.ease, PEOPLE.every], [1, 3])
  frames(100, 0.05)
  assert.equal(plugin.info().step, 0)
  G.matchMedia = saved
}
console.log('mobile-fps-smoothness: ok')
