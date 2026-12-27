import { Group, PerspectiveCamera, Scene } from 'three'
import { expect, it, vi } from 'vitest'
import { BaseWalker, noInput } from '../src/bases/walker/index.ts'
import airborne from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import plugin from '../src/features/astra-wave5-sprint-ref-strip-verify/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { BONE, BONES } from '../src/game/motion-rig.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import { Legs } from '../src/game/motion-legs.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'
import * as settings from '../src/game/settings.ts'

const lib = fighter('fire')

function runner(home: boolean, enabled = true, mine = true) {
  const h = new TestHero(lib, home)
  const scene = new Scene()
  if (home) h.holder.name = 'base-hero-flame'
  scene.add(h.holder, Object.assign(new Group(), { name: 'outpost' }))
  const ctx = {
    scene, camera: new PerspectiveCamera(), mode: home ? 'city' : 'duel', phase: 'play',
    hook: () => [], player: () => mine && !home ? h.holder.position : null,
  } as unknown as FeatureContext
  const layers = enabled ? [airborne, stride, plugin, polish] : [airborne, stride, polish]
  const off = layers.map(layer => layer.mount?.(ctx))
  function tick(v: number, dt: number, stopping = false) {
    h.holder.position.z += v * dt
    h.state.speed = v
    h.holder.updateMatrixWorld(true)
    if (!home) h.drive.wish(0, stopping ? 0 : 1, !stopping && v > 5)
    h.drive.follow(h.holder.matrixWorld.elements, dt)
    h.drive.update(dt, h.state)
    h.holder.updateMatrixWorld(true)
  }
  return { h, tick, close() { for (const undo of off.reverse()) undo?.() } }
}

it.each([30, 60])('holds the same Base contact through mid-stance at %i Hz', hz => {
  const { h, tick, close } = runner(true)
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const input = { ...noInput(), moveY: 1 }
  const graph = h.drive.body.graph as FullGraph & { phase: number }
  const previous = [NaN, NaN]
  let travel = 0, slide = 0, peak = 0
  try {
    for (let i = 0; i < 5 * hz; i++) {
      walker.update(1 / hz, input)
      tick(walker.state.speed, 1 / hz)
      if (i < 2 * hz) continue
      expect(walker.state.speed).toBeCloseTo(1.6, 5)
      for (const side of [0, 1] as const) {
        const ball = h.at(side ? 'ball_r' : 'ball_l')
        peak = Math.max(peak, ball.z - h.at('pelvis').z)
        // Include the window where the original solver would release
        // then replant the boot. Filtering by held alone hides the slide.
        const u = (graph.phase + 0.5 * side) % 1
        if (u < 0.16 || u > 0.5) {
          previous[side] = NaN
          continue
        }
        expect(graph.legs.stands(side)).toBe(true)
        if (Number.isFinite(previous[side])) {
          travel += walker.state.speed / hz
          slide += Math.abs(ball.z - previous[side])
        }
        previous[side] = ball.z
      }
    }
    expect(travel).toBeGreaterThan(2)
    expect(slide / travel).toBeLessThan(0.01)
    expect(peak).toBeGreaterThan(0.42)
  } finally { close() }
})

function sprint(home: boolean, enabled = true, mine = true) {
  const { h, tick, close } = runner(home, enabled, mine)
  const speed = home ? 5.148 : 8.58
  let rear = 0, front = 0, elbow = -Infinity, low = Infinity, high = -Infinity, flight = 0
  try {
    for (let i = 0; i < 240; i++) {
      tick(speed, 1 / 60)
      if (i < 120) continue
      const hip = h.at('pelvis')
      const neck = h.at('neck_01').sub(hip)
      const lean = Math.atan2(neck.z, neck.y) * 180 / Math.PI
      low = Math.min(low, lean)
      high = Math.max(high, lean)
      flight = Math.max(flight, Math.min(h.at('ball_l').y, h.at('ball_r').y))
      for (const s of ['_l', '_r']) {
        const hand = h.at('hand' + s).z - hip.z
        rear = Math.min(rear, hand)
        front = Math.max(front, hand)
        elbow = Math.max(elbow, h.at('lowerarm' + s).y - h.at('upperarm' + s).y)
      }
    }
    return { low, high, elbow, flight, rear, front }
  } finally { close() }
}

it.each([true, false])('keeps the rear elbow below shoulder height and preserves flight (home %s)', home => {
  const run = sprint(home)
  expect(run.elbow).toBeLessThan(0)
  expect(run.rear).toBeLessThan(-0.18)
  expect(run.front).toBeGreaterThan(0.55)
  expect(run.flight).toBeGreaterThan(0.16)
  expect(run.low).toBeGreaterThan(17)
  expect(run.high).toBeLessThan(22.5)
  expect(run.high - run.low).toBeGreaterThan(2)
})

it('leaves other fighters and reduced motion alone and restores the hooks', () => {
  const update = MotionDrive.prototype.update, solve = Legs.prototype.update
  expect(sprint(false, true, false)).toEqual(sprint(false, false, false))
  const base = sprint(true, false)
  const read = vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  try { expect(sprint(true)).toEqual(base) }
  finally { read.mockRestore() }
  expect(MotionDrive.prototype.update).toBe(update)
  expect(Legs.prototype.update).toBe(solve)
})

function stop(enabled: boolean) {
  const { tick, h, close } = runner(false, enabled)
  const mv = makeMoveState()
  const intent = { wantX: 0, wantZ: 8.58, jump: false, dodge: false, faceX: 0, faceZ: 1 }
  const track = []
  try {
    for (let i = 0; i < 325; i++) {
      if (i === 300) intent.wantZ = 0
      stepMove(mv, intent, 1 / 60)
      tick(mv.vz, 1 / 60, i >= 300)
      if (i >= 300) track.push({ y: h.at('pelvis').y, l: h.at('ball_l'), r: h.at('ball_r') })
    }
    return track
  } finally { close() }
}

it('eases the deepest Match stop without moving either boot target', () => {
  const before = stop(false), after = stop(true)
  expect(Math.min(...after.map(f => f.y)) - Math.min(...before.map(f => f.y))).toBeGreaterThan(0.04)
  for (let i = 0; i < after.length; i++) {
    expect(after[i].l.distanceTo(before[i].l)).toBeLessThan(0.002)
    expect(after[i].r.distanceTo(before[i].r)).toBeLessThan(0.002)
  }
})

// WAVE5_PROFILE=1 npx vitest run tests/astra-wave5-sprint-ref-strip-verify.vitest.ts
// Measure the drive, graph, stride, flight and this layer on Node 22. Isolate
// them from rendering by copying only the six affected turns to the skeleton.
if (process.env.WAVE5_PROFILE === '1') it('stays under the motion graph allocation budget', () => {
  const links = [BONE.spine1, BONE.neck, BONE.armL, BONE.foreL, BONE.armR, BONE.foreR]
  const original = MotionBody.prototype.write
  try {
    for (const speed of [5.148, 8.58, 1.6]) {
      const home = speed < 8
      const { drive, holder, state } = new TestHero(lib, home)
      const bones = links.map(b => holder.getObjectByName(BONES[b])!.quaternion)
      MotionBody.prototype.write = function (pose) {
        for (let j = 0; j < links.length; j++) bones[j].fromArray(pose.rot, links[j] * 4)
      }
      const scene = new Scene()
      if (home) holder.name = 'base-hero-flame'
      scene.add(holder)
      const ctx = { scene, mode: home ? 'city' : 'duel', player: () => holder.position } as unknown as FeatureContext
      const off = [airborne, stride, plugin].map(layer => layer.mount!(ctx))
      const e = holder.matrixWorld.elements
      state.speed = speed
      const run = (count: number) => {
        for (let i = 0; i < count; i++) {
          holder.position.z = e[14] += speed / 60
          if (!home) drive.wish(0, 1, true)
          drive.follow(e, 1 / 60)
          drive.update(1 / 60, state)
        }
      }
      try {
        run(9000)
        const samples = []
        for (let i = 0; i < 19; i++) {
          const used = process.memoryUsage().heapUsed
          run(100)
          const delta = process.memoryUsage().heapUsed - used
          if (delta > 0) samples.push(delta / 100)
        }
        expect(samples.length).toBeGreaterThan(9)
        const median = samples.sort((a, b) => a - b)[samples.length >> 1]
        console.log(process.version, speed, 'm/s', Math.round(median), 'bytes per motion tick')
        expect(median).toBeLessThan(6000)
      } finally { for (const undo of off.reverse()) undo?.() }
    }
  } finally { MotionBody.prototype.write = original }
}, 60_000)
