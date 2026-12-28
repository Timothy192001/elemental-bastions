import * as THREE from 'three'
import { expect, it, vi } from 'vitest'
import { BaseWalker, noInput, WALKER } from '../src/bases/walker/index.ts'
import { MOVE_FEEL } from '../src/game/move-feel.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import start from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import { flight } from '../src/features/astra-ref-sprinter-airborne/flight.ts'
import airborne from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import { runningStride } from '../src/features/astra-sprint-biomechanics/stride.ts'
import { Flight } from '../src/features/astra-sprint-flight-knee/flight.ts'
import { SprintPose } from '../src/features/astra-sprint-realism-v2/pose.ts'
import plugin from '../src/features/astra-sprint-realism-v2/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import { footPath } from '../src/game/motion-legs.ts'
import { BONES, FINGER_START } from '../src/game/motion-rig.ts'
import type { MotionInput } from '../src/game/motion-types.ts'
import * as settings from '../src/game/settings.ts'

const lib = fighter('fire')
const baseSprint = WALKER.speed * WALKER.sprint
const matchSprint = 9.74 // Flame in Duel, including the fighter's speed modifier

it('covers 40% more ground only when sprinting', () => {
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const input = { ...noInput(), moveY: 1 }
  for (const sprint of [false, true, false]) {
    input.sprint = sprint
    for (let i = 0; i < 60; i++) walker.update(1 / 60, input)
    const start = walker.state.z
    for (let i = 0; i < 60; i++) walker.update(1 / 60, input)
    expect(walker.state.z - start).toBeCloseTo(sprint ? 5.148 * 1.4 : 1.6, 5)
  }
  expect(WALKER.run).toBe(3.9)
  expect(MOVE_FEEL.sprint / 1.32).toBeCloseTo(1.4, 5)
})

const deg = 180 / Math.PI
const angle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) =>
  a.clone().sub(b).angleTo(c.clone().sub(b)) * deg

// Sample the final bones, including the Match clothing clearance pass.
function run(home: boolean, hz: number, enabled: boolean, speed = home ? baseSprint : matchSprint, player = true) {
  const hero = new TestHero(lib, home)
  const { drive, state, holder } = hero
  const graph = drive.body.graph as FullGraph & { readonly phase: number }
  const dt = 1 / hz
  const scene = new THREE.Scene()
  scene.add(holder)
  if (home) holder.name = player ? 'base-hero-flame' : 'visitor'
  const ctx = {
    mode: home ? 'city' : 'duel', phase: 'play', paused: false, scene, hook: () => [],
    player: () => !home && player ? holder.position : null,
  } as unknown as FeatureContext
  const layers = [inertia, start, airborne, stride, ...(enabled ? [plugin] : []), polish]
  const off = layers.map(layer => layer.mount!(ctx))
  const poses = [], contacts = [], phases = []
  const arms = [0, 1].map(() => ({
    low: Infinity, high: -Infinity, back: Infinity, front: -Infinity, rise: -Infinity,
    minPitch: Infinity, maxPitch: -Infinity, wide: 0, minAngle: Infinity, maxAngle: 0, push: false, fold: Infinity,
  }))
  let minLean = Infinity, maxLean = -Infinity
  try {
    for (let frame = 0; frame < 3 * hz; frame++) {
      const moving = frame < 2.5 * hz
      state.speed = moving ? speed : 0
      holder.position.z += state.speed * dt
      holder.updateMatrixWorld(true)
      drive.follow(holder.matrixWorld.elements, dt)
      drive.wish(0, moving ? 1 : 0, moving && speed > 4)
      drive.update(dt, state)
      holder.updateMatrixWorld(true)
      poses.push(Array.from(graph.pose.rot))
      phases.push(graph.phase)
      if (frame < hz || !moving) continue
      const hip = hero.at('pelvis')
      const neck = hero.at('neck_01').sub(hip)
      const lean = Math.atan2(neck.z, neck.y) * deg
      minLean = Math.min(minLean, lean)
      maxLean = Math.max(maxLean, lean)
      for (const i of [0, 1] as const) {
        const s = i === 0 ? '_l' : '_r', other = i === 0 ? '_r' : '_l'
        const arm = arms[i]
        const shoulder = hero.at('upperarm' + s), elbow = hero.at('lowerarm' + s), wrist = hero.at('hand' + s)
        const pitch = Math.atan2(elbow.z - shoulder.z, shoulder.y - elbow.y) * deg
        arm.minPitch = Math.min(arm.minPitch, pitch)
        arm.maxPitch = Math.max(arm.maxPitch, pitch)
        const flex = angle(shoulder, elbow, wrist)
        arm.minAngle = Math.min(arm.minAngle, flex)
        arm.maxAngle = Math.max(arm.maxAngle, flex)
        arm.wide = Math.max(arm.wide, Math.abs(elbow.x - shoulder.x))
        arm.rise = Math.max(arm.rise, elbow.y - shoulder.y)
        arm.low = Math.min(arm.low, wrist.y - hip.y)
        arm.high = Math.max(arm.high, wrist.y - hip.y)
        arm.back = Math.min(arm.back, wrist.z - hip.z)
        arm.front = Math.max(arm.front, wrist.z - hip.z)

        const thigh = hero.at('thigh' + s), knee = hero.at('calf' + s), ankle = hero.at('foot' + s)
        const leg = angle(thigh, knee, ankle)
        const lead = hero.at('calf' + other).sub(hero.at('thigh' + other))
        const driveAngle = Math.atan2(lead.z, -lead.y) * deg
        const extension = Math.atan2(thigh.z - knee.z, thigh.y - knee.y) * deg
        // Require the whole silhouette on one tick, on both sides.
        if (driveAngle > 86 && driveAngle < 96 && extension > 39 && leg > 158 &&
            ankle.z < hip.z - 0.64 && wrist.z > hip.z + 0.5) arm.push = true
        if (ankle.y > hip.y - 0.3) arm.fold = Math.min(arm.fold, leg)
        if (graph.legs.stands(i)) contacts.push(frame, i, ...hero.at('ball' + s).toArray())
      }
    }
  } finally {
    for (const undo of off.reverse()) undo?.()
  }
  return { arms, minLean, maxLean, poses, phases, contacts }
}

for (const home of [true, false]) {
  const mode = home ? 'Base' : 'Match'
  it.each([30, 60])(`${mode} drives over a long rear leg with a compact arm stroke at %i Hz`, hz => {
    const before = run(home, hz, false)
    const after = run(home, hz, true)
    expect(after.maxLean).toBeLessThan(22)
    expect(after.minLean).toBeGreaterThan(18)
    // Only the later carriage pass should vary torso pitch at knee crossing.
    expect(after.maxLean - after.minLean).toBeLessThan(1)
    for (const arm of after.arms) {
      expect(arm.push).toBe(true)
      expect(arm.fold).toBeGreaterThan(35)
      expect(arm.fold).toBeLessThan(55)
      // The previous stroke spanned 111–113 degrees in side view.
      expect(arm.maxPitch - arm.minPitch).toBeGreaterThan(74)
      expect(arm.maxPitch - arm.minPitch).toBeLessThan(90)
      expect(arm.minAngle).toBeGreaterThan(85)
      expect(arm.maxAngle).toBeLessThan(95)
      expect(arm.rise).toBeLessThan(-0.05)
      expect(arm.wide).toBeLessThan(0.055)
      expect(arm.low).toBeLessThan(0.16)
      expect(arm.high).toBeGreaterThan(0.39)
      expect(arm.back).toBeLessThan(-0.01)
      expect(arm.front).toBeGreaterThan(0.52)
    }
    expect(after.arms[0].rise).toBeLessThan(before.arms[0].rise - 0.08)
    expect(after.phases).toEqual(before.phases)
    expect(after.contacts.length).toBeGreaterThan(30)
    expect(after.contacts.length).toBe(before.contacts.length)
    after.contacts.forEach((n, i) => expect(n).toBeCloseTo(before.contacts[i], 4))
    expect(after.poses.slice(0, hz / 10)).toEqual(before.poses.slice(0, hz / 10))
  })

  it(`${mode} leaves slower gaits, other fighters and reduced motion alone`, () => {
    for (const speed of [1.6, 3.9]) expect(run(home, 30, true, speed).poses).toEqual(run(home, 30, false, speed).poses)
    expect(run(home, 30, true, undefined, false).poses).toEqual(run(home, 30, false, undefined, false).poses)
    const saved = settings.getSettings()
    const get = vi.spyOn(settings, 'getSettings').mockReturnValue({ ...saved, reduceMotion: true })
    try {
      expect(run(home, 30, true).poses).toEqual(run(home, 30, false).poses)
    } finally { get.mockRestore() }
  })
}

// Same graph boundary as the Trial 2 budget, plus the four sprint pose
// layers and a fresh copy of each body joint. No renderer or cloth here.
it.each([true, false])('sprint graph allocation budget (home %s)', home => {
  const { drive, state } = new TestHero(lib, home)
  const { body, place } = drive
  const { graph, update } = body
  const dt = 1 / 60
  place.vz = state.speed = home ? baseSprint : matchSprint
  drive.wish(0, 1, true)
  let input!: MotionInput
  body.update = (_dt, told) => { input = told }
  drive.update(dt, state)
  body.update = update
  const path = footPath(lib.get('sprint').clip, body.rest, true)
  const bones = BONES.slice(0, FINGER_START).map(name => body.root.getObjectByName(name)!.quaternion)
  const pose = new SprintPose()
  pose.bind(body)
  const driveKnee = new Flight()
  driveKnee.bind(body)
  function batch(count: number) {
    for (let i = 0; i < count; i++) {
      place.z += dt * place.vz
      graph.update(dt, input, place)
      runningStride(body, input, path)
      flight(body, 1, false)
      for (let b = 1; b < bones.length; b++) bones[b].fromArray(graph.pose.rot, b * 4)
      pose.apply(body, 1)
      driveKnee.apply(body, place, 1, dt * place.vz)
      driveKnee.hold(body)
    }
  }
  batch(12000)
  const samples = []
  for (let i = 0; i < 25; i++) {
    const before = process.memoryUsage().heapUsed
    batch(100)
    const bytes = (process.memoryUsage().heapUsed - before) / 100
    if (bytes >= 0) samples.push(bytes)
  }
  expect(samples.length).toBeGreaterThan(10)
  const median = samples.sort((a, b) => a - b)[samples.length >> 1]
  console.log(home ? 'Base' : 'Match', median, 'bytes per sprint tick')
  expect(median).toBeLessThan(6000)
}, 60000)
