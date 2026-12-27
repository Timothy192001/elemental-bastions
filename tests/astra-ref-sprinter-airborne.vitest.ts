import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { beforeAll, expect, it } from 'vitest'
import { BaseWalker, WALKER, noInput } from '../src/bases/walker/index.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import airborne from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { CaptainAnimator, makeCaptainState } from '../src/game/captain.ts'
import { measureBody, MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'

// Exercise the faster launch when installed, and the same poses on the standalone walker.
const response = Object.values(import.meta.glob<FeaturePlugin>(
  '../src/features/ref-sprint-responsiveness/register.ts', { eager: true, import: 'default' },
))
const lib = fighter('fire')
let model: THREE.Group

beforeAll(async () => {
  // Keep the actual skin weights and boot geometry without loading textures.
  const loader = new GLTFLoader().register(parser => {
    parser.json.materials = parser.json.materials.map(({ name }: { name: string }) => ({ name }))
    return { name: 'geometry-only' }
  })
  const file = readFileSync('public/models/forge/fighters/fire.glb')
  model = (await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')).scene
})

type Point = { bone: THREE.Object3D; local: THREE.Vector3; weight: number }[]
const world = new THREE.Vector3()

// Measure the same skin samples as groundBoots. Joint heights alone can show
// flight even while a later pass puts the sole back onto the ground.
function lowest(points: Point[]): number {
  let low = Infinity
  for (const point of points) {
    let y = 0
    for (const p of point) y += world.copy(p.local).applyMatrix4(p.bone.matrixWorld).y * p.weight
    low = Math.min(low, y)
  }
  return low
}

function run(home: boolean, speed: number, hz: number, player = true, defending = false) {
  const dt = 1 / hz
  const root = clone(model)
  const scene = new THREE.Scene()
  const holder = new THREE.Group()
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const sprint = speed > WALKER.speed
  const input = { ...noInput(), moveY: speed / (WALKER.speed * (sprint ? WALKER.sprint : 1)), sprint }
  if (home) {
    holder.name = 'base-hero-flame'
    scene.add(Object.assign(new THREE.Group(), { name: defending ? 'defend' : 'outpost' }))
  }
  scene.add(holder)
  holder.add(root)
  const ctx = {
    scene, camera: new THREE.PerspectiveCamera(), hook: () => [], element: 'fire',
    mode: home ? 'city' : 'duel', player: () => player && !home ? holder.position : null,
  } as unknown as FeatureContext
  const animator = new CaptainAnimator(root, [], 'fire')
  const { soles } = animator as unknown as { soles: Point[][] }
  expect(soles).toHaveLength(2)
  const body = new MotionBody(root, measureBody(root)!.rest, lib)
  const drive = animator.motion = new MotionDrive(body, 'fire')
  const state = Object.assign(makeCaptainState(), { alive: true, grounded: true, calm: home, speed, groundAt: () => 0 })
  const joint = (name: string) => root.getObjectByName(name)!.getWorldPosition(new THREE.Vector3())
  const graph = body.graph as FullGraph & { readonly phase: number }
  const legs = graph.legs
  // Keep the closest actual frame to each eighth, independent of its height.
  const samples = Array.from({ length: 8 }, () => ({ distance: Infinity, gap: 0, thigh: 0, spread: 0 }))
  const arms = [0, 1].map(() => ({ rear: Infinity, front: -Infinity, height: -Infinity, minFlex: Infinity, maxFlex: 0 }))
  let high = -Infinity, low = Infinity, apex = 0, clearance = 0, air = 0, longest = 0
  let lowLean = Infinity, highLean = -Infinity, peakThigh = -Infinity, heel = -Infinity
  let slip = 0, contacts = 0, launched = 0, heldGap = 0
  const held = [NaN, NaN]
  const off = [inertia, airborne, stride, polish, ...response].map(plugin => plugin.mount!(ctx))
  try {
    for (let i = 0; i < 4 * hz; i++) {
      if (home) {
        walker.update(dt, input)
        holder.position.set(walker.state.x, 0, walker.state.z)
        holder.rotation.y = walker.state.yaw
        walker.locomotion(state)
        if (i === hz / 2 - 1) launched = walker.state.speed
      } else {
        holder.position.z += speed * dt
        drive.wish(0, 1, speed > 5)
      }
      holder.updateMatrixWorld(true)
      animator.update(dt, state)
      animator.groundBoots(dt, state)
      if (i < 2 * hz) continue
      const hip = joint('pelvis')
      const neck = joint('neck_01').sub(hip)
      const lean = Math.atan2(neck.z, neck.y) * 180 / Math.PI
      lowLean = Math.min(lowLean, lean)
      highLean = Math.max(highLean, lean)
      const gap = Math.min(lowest(soles[0]), lowest(soles[1]))
      if (legs.stands(0) || legs.stands(1)) heldGap = Math.max(heldGap, gap)
      const frame = graph.phase * 8
      const sample = samples[Math.round(frame) % 8]
      const distance = Math.abs(frame - Math.round(frame))
      if (hip.y > high) apex = gap
      high = Math.max(high, hip.y)
      low = Math.min(low, hip.y)
      clearance = Math.max(clearance, gap)
      air = gap > 0.05 ? air + dt : 0
      longest = Math.max(longest, air)
      let leading = -Infinity
      for (const side of [0, 1] as const) {
        const suffix = side ? '_r' : '_l'
        const arm = arms[side]
        const hand = joint('hand' + suffix)
        const elbow = joint('lowerarm' + suffix)
        const upper = elbow.clone().sub(joint('upperarm' + suffix))
        const flex = THREE.MathUtils.radToDeg(upper.angleTo(hand.clone().sub(elbow)))
        arm.minFlex = Math.min(arm.minFlex, flex)
        arm.maxFlex = Math.max(arm.maxFlex, flex)
        arm.front = Math.max(arm.front, hand.z - hip.z)
        arm.rear = Math.min(arm.rear, hand.z - hip.z)
        arm.height = Math.max(arm.height, hand.y - hip.y)
        const leg = joint('calf' + suffix).sub(joint('thigh' + suffix))
        const thigh = THREE.MathUtils.radToDeg(Math.atan2(leg.z, -leg.y))
        peakThigh = Math.max(peakThigh, thigh)
        if (distance <= sample.distance && thigh > leading) {
          leading = thigh
          const opposite = joint(side ? 'hand_l' : 'hand_r')
          Object.assign(sample, { distance, gap, thigh, spread: opposite.z - hand.z })
        }
        heel = Math.max(heel, joint('foot' + suffix).y - hip.y)
        const toe = joint('ball' + suffix)
        if (legs.stands(side) && toe.y < body.rest.ball + 0.02) {
          if (Number.isFinite(held[side])) {
            slip += Math.abs(toe.z - held[side])
            contacts++
          }
          held[side] = toe.z
        } else held[side] = NaN
      }
    }
  } finally {
    for (const undo of off.reverse()) undo?.()
    root.removeFromParent()
  }
  return {
    bounce: high - low, clearance, apex, longest, lowLean, highLean, peakThigh, heel,
    samples, arms, launched, heldGap, contacts, slip: slip / (contacts * speed * dt),
  }
}

it.each([1.4, WALKER.speed])('swings both arms on a grounded Base walk at %s m/s without sprint input', speed => {
  const walk = run(true, speed, 60)
  expect(walk.launched).toBeLessThanOrEqual(WALKER.speed)
  expect(walk.clearance).toBeLessThan(0.01)
  expect(walk.slip).toBeLessThan(0.03)
  expect(walk.highLean).toBeLessThan(5)
  for (const arm of walk.arms) {
    expect(arm.front).toBeGreaterThan(0.19)
    expect(arm.rear).toBeLessThan(-0.17)
    expect(arm.minFlex).toBeGreaterThan(18)
    expect(arm.maxFlex).toBeLessThan(40)
  }
})

it.each([true, false])('shows high knees and opposing arms in both flight frames (city %s)', home => {
  const sprint = run(home, home ? 5.148 : 8.58, home ? 60 : 30)
  if (home && response.length) expect(sprint.launched).toBeGreaterThan(5)
  // At least 16 cm under the lower skinned sole at 3/8 and 7/8.
  for (const i of [3, 7]) {
    const frame = sprint.samples[i]
    expect(frame.gap).toBeGreaterThan(0.16)
    expect(frame.thigh).toBeGreaterThan(77)
    expect(frame.spread).toBeGreaterThan(0.68)
  }
  expect(sprint.peakThigh).toBeGreaterThan(88)
  expect(sprint.peakThigh).toBeLessThan(95)
  for (const arm of sprint.arms) {
    expect(arm.minFlex).toBeGreaterThan(75)
    expect(arm.maxFlex).toBeLessThan(105)
    expect(arm.height).toBeGreaterThan(0.47)
    expect(arm.front).toBeGreaterThan(0.55)
    expect(arm.rear).toBeLessThan(-0.19)
    expect(arm.front - arm.rear).toBeGreaterThan(0.78)
  }
  expect(sprint.heldGap).toBeLessThan(0.01)
  expect(sprint.longest).toBeGreaterThanOrEqual(0.06)
  expect(sprint.apex).toBeGreaterThan(0.16)
  expect(sprint.bounce).toBeGreaterThan(0.10)
  expect(sprint.bounce).toBeLessThan(0.15)
  expect(sprint.lowLean).toBeGreaterThanOrEqual(18)
  expect(sprint.highLean).toBeLessThanOrEqual(25)
  expect(sprint.heel).toBeGreaterThan(-0.22)
  expect(sprint.contacts).toBeGreaterThan(8)
  expect(sprint.slip).toBeLessThan(0.05)
})

it('keeps the match walk and both jogs grounded', () => {
  expect(run(false, 1.4, 60).clearance).toBeLessThan(0.01)
  for (const home of [true, false]) expect(run(home, 3.9, 60).clearance).toBeLessThan(0.01)
})

it('keeps the athletic arm motion on the walls even in city mode', () => {
  const walls = run(true, WALKER.speed, 60, true, true)
  for (const arm of walls.arms) expect(arm.front - arm.rear).toBeLessThan(0.3)
})

it('leaves other fighters on the shared gait', () => {
  expect(run(false, 5.148, 60, false).clearance).toBeLessThan(0.01)
})
