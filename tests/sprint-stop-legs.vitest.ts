import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import transfer from '../src/features/astra-ref-run-biomechanics-polish/register.ts'
import starts from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import airborne from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import knees from '../src/features/astra-sprint-flight-knee/register.ts'
import realism from '../src/features/astra-sprint-realism-v2/register.ts'
import launch from '../src/features/astra-sprint-start-launch/register.ts'
import footwork from '../src/features/astra-wave5-base-walk-foot-lock/register.ts'
import posture from '../src/features/astra-wave5-sprint-ref-strip-verify/register.ts'
import { createRunCastBlend } from '../src/features/claude-run-cast-blend/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import response from '../src/features/ref-sprint-responsiveness/register.ts'
import { StopKnees } from '../src/features/sprint-stop-legs/knees.ts'
import plugin from '../src/features/sprint-stop-legs/register.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { BaseWalker } from '../src/bases/walker/index.ts'
import { CaptainAnimator } from '../src/game/captain.ts'
import { ContactShadows } from '../src/game/contact-shadow.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import { LEG_BONES, Legs } from '../src/game/motion-legs.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'
import { turnBone } from '../src/game/motion-pose.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'

const libs = new Map<string, FullLibrary>()
const lib = (name: string): FullLibrary => libs.get(name) ?? libs.set(name, fighter(name)).get(name)!
const undo: (() => void)[] = []
// The layers wrap one another at three different moments, so taking them off one by one leaves some behind: whatever they
// wrap is put back by hand after each run.
const plain = [MotionDrive, MotionBody, Legs, BaseWalker, ContactShadows, CaptainAnimator].map(({ prototype }) => [prototype, Object.getOwnPropertyDescriptors(prototype)] as const)
const unwind = (): void => {
  while (undo.length) undo.pop()!()
  for (const [proto, had] of plain) Object.defineProperties(proto, had)
}
afterEach(unwind)

const SIDES = ['l', 'r'] as const
const JOINTS = ['pelvis', ...SIDES.flatMap((s) => [`thigh_${s}`, `calf_${s}`, `foot_${s}`, `ball_${s}`])]

interface Run { el?: string; hz?: number; on: boolean; mine?: boolean; late?: number; go?: number }
interface Frame { at: Record<string, THREE.Vector3>; caps: number[]; stands: boolean[]; z: number; turns: number[] }

/** A full sprint, let go `late` ticks into its stride, as the game shows it. `mine`: the player's own body, with every
 *  layer of theirs in the registry's order; else another fighter, who has none of them. */
function stop({ el = 'fire', hz = 60, on, mine = true, late = 0, go = 1 }: Run): Frame[] {
  const dt = 1 / hz
  const h = new TestHero(lib(el), false)
  const scene = new THREE.Scene()
  scene.add(h.holder)
  const ctx = {
    scene, mode: 'duel', phase: 'play', paused: false, element: el, camera: new THREE.PerspectiveCamera(),
    hook: () => [], player: () => mine ? h.holder.position : null,
  } as unknown as FeatureContext
  const blend = createRunCastBlend()
  const layers: FeaturePlugin[] = mine ? [inertia, transfer, starts, airborne, stride, knees, realism, launch, footwork, posture, blend, polish, response] : []
  if (on) layers.push(plugin)
  for (const l of layers) {
    const off = l.mount?.(ctx)
    if (off) undo.push(off)
  }
  for (const l of layers) l.onModeChange?.(ctx, 'duel')
  if (mine) blend.update!(ctx, dt)
  const mv = makeMoveState()
  const intent = { wantX: 0, wantZ: 9.79, faceX: 0, faceZ: 1, jump: false, dodge: false }
  const turn = new THREE.Quaternion()
  const front = new Map(SIDES.map((s) => {
    let q: THREE.Object3D | null = null
    h.holder.traverse((o) => { if (o.name === `thigh_${s}`) q = o })
    return [s, new THREE.Vector3(0, 0, 1).applyQuaternion(q!.getWorldQuaternion(turn).clone().invert())]
  }))
  const thighs = SIDES.map((s) => h.holder.getObjectByName(`thigh_${s}`)!)
  const frames: Frame[] = []
  for (let i = -Math.round(1.4 * hz) - late; i < go * hz; i++) {
    if (i === 0) intent.wantZ = 0
    stepMove(mv, intent, dt)
    h.holder.position.z += mv.vz * dt
    h.state.speed = mv.vz
    h.drive.wish(0, i < 0 ? 1 : 0, i < 0)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, dt)
    h.drive.update(dt, h.state)
    h.holder.updateMatrixWorld(true)
    if (i < -2) continue
    const { legs } = h.drive.body.graph as FullGraph
    frames.push({
      at: Object.fromEntries(JOINTS.map((n) => [n, h.at(n).sub(h.holder.position)])),
      caps: thighs.map((t, k) => front.get(SIDES[k])!.clone().applyQuaternion(t.getWorldQuaternion(turn)).z),
      stands: [legs.stands(0), legs.stands(1)], z: h.holder.position.z, turns: h.turns(),
    })
  }
  unwind()
  return frames
}

/** Of many stops: ticks with a knee behind its leg, ticks with a kneecap that looks back, the hardest jolt of a joint (cm:
 *  how far it is off the middle between where it was and where it goes), and how far boots that stand slide (cm a stop). */
function measure(c: Run, stops = 26) {
  let [back, round, jolt, slide] = [0, 0, 0, 0]
  for (let late = 0; late < stops; late++) {
    const F = stop({ ...c, late })
    for (let i = 2; i < F.length; i++) {
      const { at, caps, stands, z } = F[i]
      for (const [k, s] of SIDES.entries()) {
        const hip = at[`thigh_${s}`]
        const line = at[`foot_${s}`].clone().sub(hip)
        const knee = at[`calf_${s}`].clone().sub(hip)
        if (knee.addScaledVector(line, -knee.dot(line) / line.lengthSq()).z < -0.03) back++
        if (caps[k] < -0.3) round++
        const ball = `ball_${s}`
        const was = F[i - 1]
        if (stands[k] && was.stands[k]) slide += Math.abs(at[ball].z + z - was.at[ball].z - was.z) * 100
      }
      if (i + 1 < F.length) for (const n of JOINTS) {
        jolt = Math.max(jolt, at[n].clone().multiplyScalar(2).sub(F[i - 1].at[n]).sub(F[i + 1].at[n]).length() * 50)
      }
    }
  }
  return { back, round, jolt, slide: slide / stops }
}
const said = (o: object): string => Object.entries(o).map(([k, n]) => `${k} ${(n as number).toFixed(1)}`).join('  ')

describe('letting go of a sprint', () => {
  it.each([['fire', 60], ['water', 60], ['earth', 60], ['air', 60], ['fire', 30]])('%s at %i Hz: no knee folds backwards, no thigh is turned round', (el, hz) => {
    const was = measure({ el, hz, on: false })
    const now = measure({ el, hz, on: true })
    console.info(`${el} ${hz} Hz\n   was ${said(was)}\n   now ${said(now)}`)
    // (what this is for: once the layers below do it right by themselves, it can go)
    expect(was.back + was.round).toBeGreaterThan(0)
    expect(now.back).toBe(0)
    expect(now.round).toBe(0)
    expect(now.jolt).toBeLessThan(hz === 60 ? was.jolt * 0.5 : was.jolt)
    expect(now.slide).toBeLessThan(was.slide * 1.02 + 0.1)
  }, 30_000)

  it('is right for everybody else as well', () => {
    const was = measure({ on: false, mine: false })
    const now = measure({ on: true, mine: false })
    console.info(`another fighter\n   was ${said(was)}\n   now ${said(now)}`)
    expect(was.back).toBeGreaterThan(0)
    expect(now.back + now.round).toBe(0)
    expect(now.jolt).toBeLessThanOrEqual(was.jolt)
  }, 30_000)

  it('leaves the hips and the boots where they were', () => {
    // (without the blend above it, which goes by the turns it is given)
    for (const late of [5, 12, 14, 16]) {
      const [a, b] = [false, true].map((on) => stop({ on, mine: false, late }))
      a.forEach((f, i) => {
        for (const n of ['pelvis', 'foot_l', 'foot_r', 'ball_l', 'ball_r']) expect(b[i].at[n].distanceTo(f.at[n]), `${n} at ${i}, ${late}`).toBeLessThan(0.012)
      })
    }
  })
})

it('does not touch a sprint, a run or a walk', () => {
  const made = (on: boolean, speed: number): number[] => {
    const h = new TestHero(lib('fire'), false)
    const off = on ? plugin.mount!({} as FeatureContext) : undefined
    if (on) plugin.onModeChange!({} as FeatureContext, 'duel')
    const all: number[] = []
    for (let i = 0; i < 150; i++) {
      h.holder.position.z += speed / 60
      h.state.speed = speed
      h.drive.wish(0, 1, speed > 5)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
      h.drive.update(1 / 60, h.state)
      if (i > 60) all.push(...h.turns())
    }
    if (off) off()
    return all
  }
  for (const speed of [1.6, 5.15, 9.79]) expect(made(true, speed)).toEqual(made(false, speed))
})

it('comes after the braking steps, and goes away again', () => {
  const { update, reset } = MotionDrive.prototype
  const off = plugin.mount!({} as FeatureContext) as () => void
  // (they take their place when the first mode is told; so does this, and only then)
  expect(MotionDrive.prototype.update).toBe(update)
  plugin.onModeChange!({} as FeatureContext, 'menu')
  const mine = MotionDrive.prototype.update
  expect(mine).not.toBe(update)
  plugin.onModeChange!({} as FeatureContext, 'duel')
  expect(MotionDrive.prototype.update).toBe(mine)
  expect(plugin.id > footwork.id).toBe(true)
  off()
  expect(MotionDrive.prototype.update).toBe(update)
  expect(MotionDrive.prototype.reset).toBe(reset)
})

it('leaves the legs to a kick, a block, a dodge or a hit at once', () => {
  const h = new TestHero(lib('fire'), false)
  h.frame(1, 0, true)
  const { graph, rest } = h.drive.body
  const place = { ...h.drive.place, vx: 0, vz: 6 }
  const { pose } = graph
  turnBone(pose, LEG_BONES[0].thigh, 0, 1, 0, Math.PI)
  const rot = pose.rot.slice()
  for (const state of ['move:fire.kick.r', 'guard', 'guard:loco', 'hit', 'evade:dodge.roll', 'air', 'land']) {
    const k = new StopKnees()
    k.step(pose, rest, place, 'loco', 1 / 60)
    expect(k.step(pose, rest, place, 'stop', 1 / 60), 'in the stop itself').toBe(true)
    pose.rot.set(rot)
    expect(k.step(pose, rest, place, state, 1 / 60), state).toBe(false)
    expect(pose.rot).toEqual(rot)
  }
})

it('makes nothing in a tick', () => {
  const h = new TestHero(lib('fire'), false)
  h.frame(1, 0, true)
  const { graph, rest } = h.drive.body
  const k = new StopKnees()
  const place = { ...h.drive.place, vx: 0, vz: 6 }
  const pose = graph.pose
  // a thigh turned round, so that each tick has a leg to lay anew
  turnBone(pose, LEG_BONES[0].thigh, 0, 1, 0, Math.PI)
  const rot = pose.rot.slice()
  const spin = (n: number): void => {
    for (let i = 0; i < n; i++) {
      pose.rot.set(rot)
      k.step(pose, rest, place, 'stop', 1 / 60)
    }
  }
  spin(30_000)
  expect(k.mended).toBeGreaterThan(29_000)
  const { memoryUsage } = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
  const all: number[] = []
  for (let i = 0; i < 6; i++) {
    const before = memoryUsage().heapUsed
    spin(2000)
    const grown = memoryUsage().heapUsed - before
    if (grown >= 0) all.push(grown / 2000) // (else the heap was swept meanwhile)
  }
  const usual = all.sort((a, b) => a - b)[all.length >> 1]
  console.info(`${usual.toFixed(0)} bytes a tick`)
  expect(usual).toBeLessThan(400)
})
