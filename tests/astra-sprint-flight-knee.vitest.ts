import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { beforeAll, expect, it, vi } from 'vitest'
import { MOVE_FEEL } from '../src/game/move-feel.ts'
import { BaseWalker, WALKER, noInput } from '../src/bases/walker/index.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import transfer from '../src/features/astra-ref-run-biomechanics-polish/register.ts'
import starts from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import airborne from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import plugin from '../src/features/astra-sprint-flight-knee/register.ts'
import realism from '../src/features/astra-sprint-realism-v2/register.ts'
import launch from '../src/features/astra-sprint-start-launch/register.ts'
import footwork from '../src/features/astra-wave5-base-walk-foot-lock/register.ts'
import posture from '../src/features/astra-wave5-sprint-ref-strip-verify/register.ts'
import blend from '../src/features/claude-run-cast-blend/register.ts'
import response from '../src/features/ref-sprint-responsiveness/register.ts'
import * as settings from '../src/game/settings.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainAnimator, makeCaptainState } from '../src/game/captain.ts'
import { measureBody, MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { makeGraph, type FullGraph } from '../src/game/motion-graph.ts'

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

function sample(home: boolean, hz: number, enabled: boolean, speed = home ? 5.148 : 8.58, mine = true) {
  const dt = 1 / hz
  const scene = new THREE.Scene()
  const holder = new THREE.Group()
  const root = clone(model)
  holder.add(root)
  if (home) holder.name = 'base-hero-flame'
  scene.add(holder, Object.assign(new THREE.Group(), { name: 'outpost' }))
  const ctx = {
    scene, mode: home ? 'city' : 'duel', phase: 'play', camera: new THREE.PerspectiveCamera(),
    hook: () => [], player: () => mine && !home ? holder.position : null,
  } as unknown as FeatureContext
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const sprint = speed > WALKER.speed
  const input = { ...noInput(), sprint, moveY: speed / (WALKER.speed * (sprint ? WALKER.sprint : 1)) }
  const animator = new CaptainAnimator(root, [], 'fire')
  const { soles } = animator as unknown as { soles: Point[][] }
  const body = new MotionBody(root, measureBody(root)!.rest, lib, makeGraph(lib, { seed: 7 }))
  const drive = animator.motion = new MotionDrive(body, 'fire')
  const graph = body.graph as FullGraph & { readonly phase: number }
  const state = Object.assign(makeCaptainState(), { alive: true, grounded: true, calm: home, speed, groundAt: () => 0 })
  const joint = (name: string) => new THREE.Vector3().setFromMatrixPosition(root.getObjectByName(name)!.matrixWorld)
  let low = Infinity, high = -Infinity, air = 0, clearance = 0, swing = 0
  let approach = Infinity
  let peak = 0, fold = 0, slide = 0, travel = 0, heldGap = 0, jump = 0
  let cycles = 0, lastPhase = 0, lastHeight = 0
  const held: (THREE.Vector3 | null)[] = [null, null]
  // Mount before the initial mode notification, as in the registry.
  // Unwind the two late hooks first.
  const layers = [inertia, transfer, starts, airborne, stride, realism, launch, posture, polish, response, plugin, footwork]
  const off = layers.filter(layer => enabled || layer !== plugin).map(layer => layer.mount!(ctx))
  if (enabled) plugin.onModeChange!(ctx, ctx.mode)
  footwork.onModeChange!(ctx, ctx.mode)
  off.push(blend.mount!(ctx))
  blend.update!(ctx, dt)
  let kneeHeight = -Infinity, minLean = Infinity, maxLean = -Infinity
  const push = [false, false]
  try {
    // At field speeds fewer ticks land inside a hold. Observe more cycles.
    const ticks = (speed > 12 ? 9 : 3) * hz
    for (let i = 0; i < 2 * hz + ticks; i++) {
      if (home) {
        walker.update(dt, input)
        holder.position.set(walker.state.x, 0, walker.state.z)
        holder.rotation.y = walker.state.yaw
        walker.locomotion(state)
      } else {
        holder.position.z += speed * dt
        drive.wish(0, 1, true)
      }
      holder.updateMatrixWorld(true)
      animator.update(dt, state)
      animator.groundBoots(dt, state)
      if (i < 2 * hz) continue
      const pelvis = joint('pelvis')
      const y = pelvis.y
      const neck = joint('neck_01').sub(pelvis)
      const lean = Math.atan2(neck.z, neck.y) * 180 / Math.PI
      minLean = Math.min(minLean, lean)
      maxLean = Math.max(maxLean, lean)
      if (i > 2 * hz) {
        cycles += (1 + graph.phase - lastPhase) % 1
        jump = Math.max(jump, Math.abs(y - lastHeight))
      }
      lastHeight = y
      lastPhase = graph.phase
      high = Math.max(high, y)
      low = Math.min(low, y)
      const left = lowest(soles[0]), right = lowest(soles[1])
      const gap = Math.min(left, right)
      if (!graph.legs.stands(0) && !graph.legs.stands(1) && graph.phase % 0.5 < 0.05) approach = Math.min(approach, gap)
      if (gap > 0.01) air++
      clearance = Math.max(clearance, gap)
      swing = Math.max(swing, left, right)
      for (const side of [0, 1] as const) {
        const s = side ? '_r' : '_l'
        const hip = joint('thigh' + s), knee = joint('calf' + s), ankle = joint('foot' + s)
        kneeHeight = Math.max(kneeHeight, knee.y - hip.y)
        const rear = side ? '_l' : '_r'
        const back = joint('calf' + rear)
        const angle = joint('thigh' + rear).sub(back).angleTo(joint('foot' + rear).sub(back))
        if (knee.y >= hip.y && gap > 0.05 && angle > 158 * Math.PI / 180 &&
            back.z < pelvis.z - 0.22 && joint('hand' + rear).z > pelvis.z + 0.5) push[side] = true
        peak = Math.max(peak, Math.atan2(knee.z - hip.z, hip.y - knee.y) * 180 / Math.PI)
        fold = Math.max(fold, Math.atan2(knee.z - ankle.z, knee.y - ankle.y) * 180 / Math.PI)
        // Compare the same world-space toe across consecutive planted frames.
        if (!graph.legs.stands(side)) {
          held[side] = null
          continue
        }
        heldGap = Math.max(heldGap, side ? right : left)
        const toe = joint('ball' + s)
        const last = held[side]
        if (last) {
          const x = toe.x - last.x, z = toe.z - last.z
          slide += Math.sqrt(x * x + z * z)
          travel += speed * dt
        }
        held[side] = toe
      }
    }
    return {
      approach, kneeHeight, minLean, maxLean, push, cadence: cycles * hz / (ticks - 1),
      peak, fold, swing, clearance, bob: high - low,
      air: air / ticks, jump, travel, slip: slide / travel, heldGap,
    }
  } finally {
    for (const undo of off.reverse()) undo?.()
  }
}

// Keep the original samples and exercise the new Base and Duel top speeds.
for (const [home, speed, cadence] of [
  [true, 5.148, 1.539], [false, 6.96, 1.671], [false, 8.58, 1.858],
  [true, WALKER.speed * WALKER.sprint, 1.802], [false, 9.74, 1.986],
] as const) {
  const mode = home ? 'Base' : 'Match'
  it.each([30, 60])(`drives each knee and holds each ${mode} plant at ${speed} m/s and %i Hz`, hz => {
    const before = sample(home, hz, false, speed)
    const run = sample(home, hz, true, speed)
    expect(run.cadence).toBeCloseTo(before.cadence, 8)
    expect(run.cadence).toBeCloseTo(cadence, 2)
    expect(run.travel).toBeGreaterThan(2)
    expect(run.slip).toBeLessThan(0.0001)
    expect(run.heldGap).toBeLessThan(0.015)
    // At Duel pace a long frame must not put the boot down before the solver locks it.
    if (speed === 9.74 && hz === 30) {
      expect(Number.isFinite(run.approach)).toBe(true)
      expect(run.approach).toBeGreaterThan(0.02)
    }
    // Preserve the airborne layer's arc and check the lower skinned boot.
    expect(run.bob).toBeCloseTo(before.bob, 2)
    expect(run.jump).toBeLessThan(before.jump + 0.015)
    expect(run.clearance).toBeGreaterThan(home ? 0.235 : 0.189)
    expect(run.clearance).toBeLessThan(0.30)
    expect(run.swing).toBeGreaterThan(0.40)
    expect(run.swing).toBeLessThan(0.55)
    expect(run.air).toBeGreaterThan(0.25)
    expect(run.air).toBeLessThan(speed < 6 ? 0.45 : 0.65)
    expect(run.peak).toBeGreaterThan(91)
    expect(run.peak).toBeLessThan(95)
    expect(run.kneeHeight).toBeGreaterThan(0.01)
    expect(run.fold).toBeGreaterThan(98)
    expect(run.minLean).toBeGreaterThan(18)
    expect(run.maxLean).toBeLessThan(22)
    expect(run.push).toEqual([true, true])
  })
}

it.each([30, 60])('keeps the faster field and road sprints planted at %i Hz', hz => {
  for (const speed of [6.5 * MOVE_FEEL.sprint, 7.3 * MOVE_FEEL.sprint, 7.5 * MOVE_FEEL.sprint, 8.6 * MOVE_FEEL.sprint, 12.88]) {
    const run = sample(false, hz, true, speed)
    expect(run.travel).toBeGreaterThan(2)
    expect(run.slip).toBeLessThan(0.0001)
    expect(run.heldGap).toBeLessThan(0.015)
    expect(run.clearance).toBeGreaterThan(0.18)
    expect(run.kneeHeight).toBeGreaterThan(0.01)
    expect(run.push).toEqual([true, true])
  }
})

it('leaves the relaxed walk, other fighters and reduced motion alone and removes the hooks', () => {
  const { update, reset } = MotionDrive.prototype
  expect(sample(true, 60, true, 1.6)).toEqual(sample(true, 60, false, 1.6))
  expect(sample(false, 60, true, 8.58, false)).toEqual(sample(false, 60, false, 8.58, false))
  const read = vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  try {
    expect(sample(true, 60, true)).toEqual(sample(true, 60, false))
  } finally { read.mockRestore() }
  expect(MotionDrive.prototype.update).toBe(update)
  expect(MotionDrive.prototype.reset).toBe(reset)
})
