// Coming to rest out of a sprint at home (src/features/sprint-run-out): the rule, the walker with it at several frame rates, and
// the hero's boots on the real skeleton and clips beside the same stop without it. `npm run test:features`
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BaseWalker, WALKER, noInput, stickToWorld } from '../src/bases/walker/index.ts'
import posture from '../src/features/astra-hero-motion-v7/register.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import refine from '../src/features/astra-ref-run-biomechanics-polish/register.ts'
import turn from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import flight from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import knee from '../src/features/astra-sprint-flight-knee/register.ts'
import form from '../src/features/astra-sprint-realism-v2/register.ts'
import launch from '../src/features/astra-sprint-start-launch/register.ts'
import lock from '../src/features/astra-wave5-base-walk-foot-lock/register.ts'
import wave from '../src/features/astra-wave5-sprint-ref-strip-verify/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import responsive from '../src/features/ref-sprint-responsiveness/register.ts'
import plugin from '../src/features/sprint-run-out/register.ts'
import bounce from '../src/features/sprint-smooth-bounce/register.ts'
import { RUN_OUT, runOut } from '../src/features/sprint-run-out/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const TOP = WALKER.speed * WALKER.sprint
const offs: (() => void)[] = []
const clear = (): void => { for (const off of offs.splice(0).reverse()) off() }
afterEach(clear)
const mount = (f: typeof plugin, ctx = {} as FeatureContext): void => {
  const off = f.mount?.(ctx)
  if (off) offs.push(off)
}
const walkerOf = (colliders: ConstructorParameters<typeof BaseWalker>[0]['colliders'] = []): BaseWalker =>
  new BaseWalker({ colliders, points: [], onInteract() {} })

/** `seconds` with the stick at (x, y): the metres of each frame */
function push(w: BaseWalker, seconds: number, x: number, y: number, sprint: boolean, hz = 60, lookX = 0): number[] {
  const input = { ...noInput(), moveX: x, moveY: y, sprint, lookX }
  const way: number[] = []
  for (let i = 0; i < Math.round(seconds * hz); i++) {
    const { x: ax, z: az } = w.state
    w.update(1 / hz, input)
    way.push(Math.hypot(w.state.x - ax, w.state.z - az))
    // (what the hands do is theirs: nobody after the walker finds another stick than they pushed)
    expect([input.moveX, input.moveY, input.sprint]).toEqual([x, y, sprint])
  }
  return way
}
const sum = (l: number[]): number => l.reduce((a, b) => a + b, 0)

describe('the rule', () => {
  it('pushes the way the body goes, wherever the camera looks', () => {
    for (let cam = -3; cam <= 3; cam += 0.5) for (let way = -3; way <= 3; way += 0.5) {
      const hands = { moveX: 0, moveY: 0 }
      expect(runOut(hands, 6 * Math.sin(way), 6 * Math.cos(way), 7, cam, 0.2)).toBe(true)
      const [x, z] = stickToWorld(hands.moveX, hands.moveY, cam)
      expect(x * 7).toBeCloseTo(5.8 * Math.sin(way), 6)
      expect(z * 7).toBeCloseTo(5.8 * Math.cos(way), 6)
    }
  })

  it('leaves a stick that is pushed, a walk and a frame of no time alone', () => {
    const calls: [number, number, number, number][] = [[0.2, 0, 6, 0.2], [0, -1, 6, 0.2], [0, 0, WALKER.speed, 0.2], [0, 0, 0, 0.2], [0, 0, 6, 0], [0, 0, NaN, 0.2]]
    for (const [x, y, v, less] of calls) {
      const hands = { moveX: x, moveY: y }
      expect(runOut(hands, 0, v, 7, 1, less)).toBe(false)
      expect(hands).toEqual({ moveX: x, moveY: y })
    }
    expect(RUN_OUT.from).toBeGreaterThan(WALKER.speed)
  })
})

describe('the walker', () => {
  it('runs out over two metres and more, the same at any frame rate, and ends at rest', () => {
    const far = (hz: number): number => {
      const w = walkerOf()
      push(w, 2.5, 0, 1, true, hz)
      expect(w.state.speed).toBeCloseTo(TOP, 2)
      const way = push(w, 1.5, 0, 0, false, hz)
      for (let i = 1; i < way.length; i++) expect(way[i]).toBeLessThanOrEqual(way[i - 1] + 1e-6)
      expect(sum(way.slice(Math.ceil(0.8 * hz)))).toBeLessThan(1e-6)
      expect(Math.abs(w.state.x)).toBeLessThan(1e-6)
      return sum(way)
    }
    const short = far(60)
    expect(short).toBeLessThan(1.3)
    mount(plugin)
    const long = far(60)
    expect(long).toBeGreaterThan(2.1)
    expect(long).toBeLessThan(2.8)
    for (const hz of [20, 30, 120]) expect(Math.abs(far(hz) - long)).toBeLessThan(0.25)
  })

  it('steers, walks, sprints and stops from a walk to the last digit as before', () => {
    const play = (): number[] => {
      const w = walkerOf()
      const all: number[] = []
      const note = (): void => void all.push(w.state.x, w.state.z, w.state.yaw, w.state.pace, w.state.speed)
      push(w, 1, 0, 1, false); note()
      push(w, 0.6, 0, 0, false); note()
      push(w, 2, 0, 1, true); note()
      push(w, 0.5, 1, 0, true, 60, 3); note()
      push(w, 0.5, 0, -1, true); note()
      push(w, 1.2, 0.3, 0.4, false); note()
      push(w, 1, 0, 0, false); note()
      return all
    }
    const was = play()
    mount(plugin)
    expect(play()).toEqual(was)
  })

  it('answers the stick in the middle of it', () => {
    mount(plugin)
    const w = walkerOf()
    push(w, 2.5, 0, 1, true)
    push(w, 0.2, 0, 0, false)
    const { z } = w.state
    push(w, 0.5, 0, -1, false)
    expect(w.state.z).toBeLessThan(z)
    expect(w.state.mv.vz).toBeLessThan(-1.5)
  })

  it('does not push through a wall, nor run on the spot at it', () => {
    mount(plugin)
    const w = walkerOf([{ kind: 'box', minX: -6, maxX: 6, minZ: 12.5, maxZ: 13.5 }])
    push(w, 3, 0, 1, true)
    const { z } = w.state
    expect(z).toBeLessThan(12.5)
    expect(sum(push(w, 1, 0, 0, false))).toBeLessThan(0.05)
  })

  it('gives the walker back', () => {
    const { update } = BaseWalker.prototype
    mount(plugin)
    expect(BaseWalker.prototype.update).not.toBe(update)
    clear()
    expect(BaseWalker.prototype.update).toBe(update)
  })
})

describe('the hero', () => {
  // (what moves the hero's body at home, in the order the game mounts it)
  const layers = [posture, inertia, refine, turn, flight, stride, knee, form, launch, lock, wave, polish, responsive]
  /** A stop out of a sprint, let go of `more` frames later in the stride: how far a boot slid while it was down (m), how far
   *  the hips sank below where they come to rest (m), and how often a boot came forward past the other. */
  function stop(on: boolean, more: number): { slid: number; hips: number; steps: number } {
    const hero = new TestHero(lib, true)
    const { holder, state, drive } = hero
    const scene = new THREE.Scene()
    holder.name = 'base-hero-flame'
    scene.add(holder, Object.assign(new THREE.Group(), { name: 'outpost' }))
    const ctx = { mode: 'city', phase: 'play', scene, camera: new THREE.PerspectiveCamera(), element: 'fire', player: () => null, hook: () => [] } as unknown as FeatureContext
    for (const f of layers) mount(f, ctx)
    if (on) mount(plugin, ctx)
    mount(bounce, ctx)
    const w = walkerOf()
    const input = noInput()
    const dt = 1 / 60
    const frame = (ahead: number): void => {
      input.moveY = ahead
      input.sprint = ahead > 0
      w.update(dt, input)
      w.locomotion(state)
      holder.position.set(w.state.x, 0, w.state.z)
      holder.rotation.y = w.state.yaw
      holder.updateMatrixWorld(true)
      drive.follow(holder.matrixWorld.elements, dt)
      drive.update(dt, state)
      holder.updateMatrixWorld(true)
    }
    for (let i = 0; i < 120 + more; i++) frame(1)
    let slid = 0
    let low = Infinity
    let steps = 0
    let front = 0
    let l = hero.at('ball_l')
    let r = hero.at('ball_r')
    for (let i = 0; i < 90; i++) {
      frame(0)
      const l2 = hero.at('ball_l')
      const r2 = hero.at('ball_r')
      // (the ball of a boot that stands is 1.5 cm up; one that is carried home over the ground 3 cm and more)
      if (Math.min(l2.y, r2.y) < 0.025) slid += l2.y < r2.y ? Math.hypot(l2.x - l.x, l2.z - l.z) : Math.hypot(r2.x - r.x, r2.z - r.z)
      low = Math.min(low, hero.at('pelvis').y)
      const ahead = l2.z - r2.z
      if (Math.abs(ahead) > 0.2 && Math.sign(ahead) !== front) {
        front = Math.sign(ahead)
        steps++
      }
      l = l2
      r = r2
    }
    const hips = hero.at('pelvis').y - low
    clear()
    return { slid, hips, steps }
  }
  const lib = fighter('fire')

  it('steps out of the sprint instead of sinking into a squat, and skates hardly more, wherever in the stride', () => {
    const phases = Array.from({ length: 20 }, (_, i) => i * 2)
    const was = phases.map((p) => stop(false, p))
    const now = phases.map((p) => stop(true, p))
    const mean = (l: { slid: number; hips: number; steps: number }[], k: 'slid' | 'hips' | 'steps'): number => sum(l.map((s) => s[k])) / l.length
    const most = (l: { slid: number }[]): number => Math.max(...l.map((s) => s.slid))
    console.log(['slid', 'hips', 'steps'].map((k) => `${k} ${mean(was, k as 'slid').toFixed(3)} -> ${mean(now, k as 'slid').toFixed(3)}`).join(', '), `worst slide ${most(was).toFixed(3)} -> ${most(now).toFixed(3)}`)
    expect(mean(now, 'steps')).toBeGreaterThan(1.7)
    expect(mean(was, 'steps')).toBeLessThan(1.4)
    expect(mean(now, 'hips')).toBeLessThan(0.6 * mean(was, 'hips'))
    expect(mean(now, 'slid')).toBeLessThan(mean(was, 'slid') + 0.03)
    expect(most(now)).toBeLessThan(most(was))
  }, 60_000)

  it('makes no garbage of its own', () => {
    mount(plugin)
    const hands = { moveX: 0, moveY: 0 }
    const go = (n: number): void => {
      for (let i = 0; i < n; i++) {
        hands.moveX = hands.moveY = 0
        runOut(hands, 3 + (i % 7) * 0.5, 2, 7, 0.4, 0.2)
      }
    }
    go(50_000)
    const before = process.memoryUsage().heapUsed
    go(20_000)
    expect((process.memoryUsage().heapUsed - before) / 20_000).toBeLessThan(40)
  })
})
