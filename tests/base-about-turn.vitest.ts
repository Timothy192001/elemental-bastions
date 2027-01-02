// Turning round at home (src/features/base-about-turn): the walker with it at several frame rates, and the hero's boots on the real
// skeletons and clips beside the same turn without it. `npm run test:features`
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BaseWalker, WALKER, noInput } from '../src/bases/walker/index.ts'
import posture from '../src/features/astra-hero-motion-v7/register.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import refine from '../src/features/astra-ref-run-biomechanics-polish/register.ts'
import brake from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import flight from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import knee from '../src/features/astra-sprint-flight-knee/register.ts'
import form from '../src/features/astra-sprint-realism-v2/register.ts'
import launch from '../src/features/astra-sprint-start-launch/register.ts'
import lock from '../src/features/astra-wave5-base-walk-foot-lock/register.ts'
import wave from '../src/features/astra-wave5-sprint-ref-strip-verify/register.ts'
import plugin from '../src/features/base-about-turn/register.ts'
import { Turn } from '../src/features/base-about-turn/rules.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import responsive from '../src/features/ref-sprint-responsiveness/register.ts'
import bounce from '../src/features/sprint-smooth-bounce/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { Legs } from '../src/game/motion-legs.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'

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
const wrapped = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** The stick: right, ahead (the camera looks along +z, so right is -x), and whether they sprint. */
type Stick = readonly [x: number, y: number, sprint: boolean]
interface Went { askew: number; back: number; faces: number; full: number }
/** `seconds` with the stick there: metres gone more than 35 degrees off the way they face, when they faced it and were at full speed (s) */
function push(w: BaseWalker, seconds: number, [x, y, sprint]: Stick, hz = 60): Went {
  const input = { ...noInput(), moveX: x, moveY: y, sprint }
  const out: Went = { askew: 0, back: 0, faces: 0, full: 0 }
  const full = Math.min(1, Math.hypot(x, y)) * (sprint ? TOP : WALKER.speed)
  for (let i = 1; i <= Math.round(seconds * hz); i++) {
    const { x: ax, z: az } = w.state
    w.update(1 / hz, input)
    const [mx, mz] = [w.state.x - ax, w.state.z - az]
    const far = Math.hypot(mx, mz)
    if (far > 1e-4 && Math.abs(wrapped(Math.atan2(mx, mz) - w.state.yaw)) > 0.6) out.askew += far
    if (Math.abs(wrapped(Math.atan2(-x, y) - w.state.yaw)) > 0.35) out.faces = i / hz
    if (w.state.speed < full * 0.97) out.full = i / hz
    // (what the hands do is theirs: nobody after the walker finds another stick than they pushed)
    expect([input.moveX, input.moveY, input.sprint]).toEqual([x, y, sprint])
  }
  return out
}
const STAND: Stick = [0, 0, false]
const WALK: Stick = [0, 1, false]
const BACK: Stick = [0, -1, false]
const SPRINT: Stick = [0, 1, true]
const SPRINT_BACK: Stick = [0, -1, true]

describe('the walker', () => {
  it('goes the way it faces all the way round, and is soon there', () => {
    const cases: [Stick, Stick, number, number][] = [[WALK, BACK, 0.45, 0.5], [STAND, BACK, 0.45, 0.5], [WALK, [-1, 0, false], 0.3, 0.35], [SPRINT, SPRINT_BACK, 0.45, 0.75], [STAND, SPRINT_BACK, 0.45, 0.75], [SPRINT, [0.7, -0.7, true], 0.4, 0.7]]
    for (const [a, b, faces, full] of cases) {
      const turn = (): Went => {
        const w = walkerOf()
        push(w, 2, a)
        return push(w, 1.2, b)
      }
      const was = turn()
      expect(was.askew).toBeGreaterThan(0.05)
      mount(plugin)
      const now = turn()
      clear()
      expect(now.askew).toBeLessThan(0.005)
      expect(now.faces).toBeLessThan(faces)
      expect(now.full).toBeLessThan(full)
    }
  })

  it('ends up in the same place at any frame rate', () => {
    mount(plugin)
    for (const [a, b] of [[WALK, BACK], [SPRINT, SPRINT_BACK]] as const) {
      const at = (hz: number): [number, number] => {
        const w = walkerOf()
        push(w, 2, a, hz)
        const { x, z } = w.state
        push(w, 1, b, hz)
        expect(Math.abs(wrapped(w.state.yaw - Math.PI))).toBeLessThan(0.05)
        return [w.state.x - x, w.state.z - z]
      }
      const [x, z] = at(60)
      for (const hz of [20, 30, 120]) {
        const [x2, z2] = at(hz)
        expect(Math.hypot(x2 - x, z2 - z)).toBeLessThan(b[2] ? 0.4 : 0.1)
      }
    }
  })

  it('walks, sprints, steers, stops and corners at a sprint to the last digit as before', () => {
    const play = (): number[] => {
      const w = walkerOf()
      const all: number[] = []
      for (const [s, stick] of [[1, WALK], [0.6, [0.5, 0.9, false]], [0.5, STAND], [2, SPRINT], [0.8, [-1, 0, true]], [0.8, [-0.8, -0.6, true]], [1, STAND]] as [number, Stick][]) {
        push(w, s, stick)
        all.push(w.state.x, w.state.z, w.state.yaw, w.state.pace, w.state.speed)
      }
      return all
    }
    const was = play()
    mount(plugin)
    expect(play()).toEqual(was)
  })

  it('answers a stick that changes its mind, is let go of, or is pushed half way', () => {
    mount(plugin)
    const w = walkerOf()
    push(w, 2, SPRINT)
    push(w, 0.15, SPRINT_BACK)
    expect(push(w, 1, SPRINT).faces).toBeLessThan(0.4)
    expect(w.state.speed).toBeCloseTo(TOP, 1)
    push(w, 0.15, SPRINT_BACK)
    push(w, 0.6, STAND)
    expect(w.state.speed).toBeLessThan(0.01)
    push(w, 1, [0, 0.5, false])
    push(w, 1, [0, -0.5, false])
    expect(w.state.speed).toBeCloseTo(WALKER.speed / 2, 2)
    expect(Math.abs(wrapped(w.state.yaw - Math.PI))).toBeLessThan(0.05)
    // round and round: a stick that circles faster than anybody turns
    const input = noInput()
    for (let i = 0; i < 600; i++) {
      input.moveX = Math.sin(i * 0.5)
      input.moveY = Math.cos(i * 0.5)
      input.sprint = i % 200 > 100
      w.update(1 / 60, input)
      expect(Number.isFinite(w.state.x + w.state.z + w.state.yaw + w.state.speed + w.state.pace)).toBe(true)
      expect(w.state.speed).toBeLessThan(TOP + 0.05)
    }
  })

  it('turns away from a wall it stands at, and never goes through one', () => {
    mount(plugin)
    const w = walkerOf([{ kind: 'box', minX: -9, maxX: 9, minZ: 10, maxZ: 11 }])
    push(w, 3, SPRINT)
    expect(w.state.z).toBeLessThan(10 - WALKER.radius + 0.02)
    expect(push(w, 1, BACK).faces).toBeLessThan(0.5)
    expect(w.state.z).toBeLessThan(9)
    // and a turn begun just before it
    const v = walkerOf([{ kind: 'box', minX: -9, maxX: 9, minZ: 10, maxZ: 11 }])
    while (v.state.z < 9.2) push(v, 1 / 60, SPRINT)
    for (let i = 0; i < 60; i++) {
      push(v, 1 / 60, SPRINT_BACK)
      expect(v.state.z).toBeLessThan(10 - WALKER.radius + 0.02)
    }
    expect(v.state.z).toBeLessThan(8)
  })

  it('takes the shorter way round, and stays on its side when either is as short', () => {
    for (const [wish, side] of [[2.4, 1], [-2.4, -1], [Math.PI - 0.02, 1], [-Math.PI + 0.02, -1]] as const) {
      const t = new Turn()
      expect(t.ask(0, wish, 1.6, 0, false)).toBe(true)
      let far = 0
      for (let i = 0; i < 60 && t.on; i++) {
        const { way } = t
        // (the stick trembles)
        t.step(1 / 60, wrapped(wish + (i % 2 ? 0.05 : -0.05)), 1.6, false)
        far += wrapped(t.way - way)
      }
      expect(t.on).toBe(false)
      expect(far * side).toBeGreaterThan(2)
      expect(far * side).toBeLessThan(3.4)
    }
  })

  it('gives everything back', () => {
    const legs = Legs.prototype as unknown as Record<string, unknown>
    const all = (): unknown[] => [BaseWalker.prototype.update, MotionDrive.prototype.update, legs.hold, legs.aim, legs.reachDown]
    const was = all()
    expect(was.every((f) => typeof f === 'function')).toBe(true)
    mount(plugin)
    all().forEach((f, i) => expect(f).not.toBe(was[i]))
    clear()
    expect(all()).toEqual(was)
  })
})

describe('the hero', () => {
  // (what moves the hero's body at home, in the order the game mounts it; this one comes before the last three)
  const before = [posture, inertia, refine, brake, flight, stride, knee, form, launch, lock, wave]
  const after = [polish, responsive, bounce]
  const BONES = ['pelvis', 'spine_03', 'Head', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r']
  const home = (element: string, on: boolean, hz = 60): { hero: TestHero; w: BaseWalker; frame: (s: Stick) => void } => {
    clear()
    const hero = new TestHero(fighterOf(element), true)
    const { holder, state, drive } = hero
    const scene = new THREE.Scene()
    // (some layers know the hero by this name)
    holder.name = `base-hero-${{ fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' }[element]}`
    scene.add(holder, Object.assign(new THREE.Group(), { name: 'outpost' }))
    const ctx = { mode: 'city', phase: 'play', scene, camera: new THREE.PerspectiveCamera(), element, player: () => null, hook: () => [] } as unknown as FeatureContext
    for (const f of [...before, ...(on ? [plugin] : []), ...after]) mount(f, ctx)
    const w = walkerOf()
    const input = noInput()
    const dt = 1 / hz
    return { hero, w, frame: ([x, y, sprint]) => {
      input.moveX = x
      input.moveY = y
      input.sprint = sprint
      w.update(dt, input)
      w.locomotion(state)
      holder.position.set(w.state.x, 0, w.state.z)
      holder.rotation.y = w.state.yaw
      holder.updateMatrixWorld(true)
      drive.follow(holder.matrixWorld.elements, dt)
      drive.update(dt, state)
      holder.updateMatrixWorld(true)
    } }
  }
  const libs = new Map<string, ReturnType<typeof fighter>>()
  const fighterOf = (e: string): ReturnType<typeof fighter> => {
    if (!libs.has(e)) libs.set(e, fighter(e))
    return libs.get(e)!
  }

  /** A turn begun `more` seconds later in the stride: how far the lower boot slid (and the other, if it is as low) while either
   *  was near the floor (m), and the furthest a boot went in one frame (m). */
  function turn(element: string, on: boolean, a: Stick, b: Stick, more: number, hz: number): { slid: number; jolt: number } {
    const { hero, frame } = home(element, on, hz)
    for (let i = 0; i < Math.round((2 + more) * hz); i++) frame(a)
    let slid = 0
    let jolt = 0
    let was = [hero.at('ball_l'), hero.at('ball_r')]
    for (let i = 0; i < hz; i++) {
      frame(b)
      const now = [hero.at('ball_l'), hero.at('ball_r')]
      const by = now.map((p, k) => Math.hypot(p.x - was[k].x, p.z - was[k].z))
      const low = now[0].y < now[1].y ? 0 : 1
      if (now[low].y < 0.1) slid += by[low] + (now[1 - low].y - now[low].y < 0.015 ? by[1 - low] : 0)
      jolt = Math.max(jolt, now[0].distanceTo(was[0]), now[1].distanceTo(was[1]))
      was = now
    }
    clear()
    return { slid, jolt }
  }

  for (const element of ['fire', 'water', 'earth', 'air']) it(`${element}: turns on a boot that stands instead of skating round`, () => {
    const cases: [string, Stick, Stick, number, number][] = [
      ['walk', WALK, BACK, 60, 0.6], ['walk, 30 a second', WALK, BACK, 30, 0.6], ['stand', STAND, BACK, 60, 0.5],
      ['sprint', SPRINT, SPRINT_BACK, 60, 0.9], ['stand, then sprint', STAND, SPRINT_BACK, 60, 0.5],
    ]
    for (const [name, a, b, hz, share] of cases) {
      const mean = (on: boolean): { slid: number; jolt: number } => {
        const all = [0, 1, 2, 3, 4, 5, 6, 7].map((p) => turn(element, on, a, b, p / 12, hz))
        return { slid: all.reduce((n, r) => n + r.slid, 0) / all.length, jolt: all.reduce((n, r) => n + r.jolt, 0) / all.length }
      }
      const was = mean(false)
      const now = mean(true)
      console.log(`${element}, ${name}: slid ${(was.slid * 100).toFixed(0)} -> ${(now.slid * 100).toFixed(0)} cm, hardest jolt ${(was.jolt * 100).toFixed(0)} -> ${(now.jolt * 100).toFixed(0)} cm`)
      expect(now.slid, name).toBeLessThan(was.slid * share)
      expect(now.jolt, name).toBeLessThan(was.jolt * 1.1)
    }
  }, 60_000)

  it('walks, sprints, corners at a sprint and stops bone for bone as before', () => {
    const play = (on: boolean): number[] => {
      const { hero, frame } = home('fire', on)
      const all: number[] = []
      for (const [n, stick] of [[80, WALK], [30, [0.5, 0.9, false]], [30, STAND], [100, SPRINT], [40, [-1, 0, true]], [60, STAND]] as [number, Stick][])
        for (let i = 0; i < n; i++) {
          frame(stick)
          for (const b of BONES) all.push(...hero.at(b).toArray())
        }
      clear()
      return all
    }
    const was = play(false)
    const now = play(true)
    expect(now.length).toBe(was.length)
    expect(Math.max(...now.map((v, i) => Math.abs(v - was[i])))).toBe(0)
  }, 30_000)

  it('leaves hardly any garbage of its own, however often they turn round', () => {
    // (what all layers of the hero leave in a tick of turning round and round, the walker and this test's own frame with them)
    const cost = (on: boolean): number => {
      const { frame } = home('fire', on)
      let i = 0
      const go = (n: number): void => { for (let k = 0; k < n; k++, i++) frame(i % 100 < 50 ? SPRINT : SPRINT_BACK) }
      // (until the engine has compiled it all: before that the same ticks leave up to a sixth more)
      go(8000)
      const windows: number[] = []
      for (let k = 0; k < 40; k++) {
        const was = process.memoryUsage().heapUsed
        go(100)
        const by = (process.memoryUsage().heapUsed - was) / 100
        // (the collector ran)
        if (by > 0) windows.push(by)
      }
      clear()
      windows.sort((a, b) => a - b)
      return windows[windows.length >> 1]
    }
    const was = cost(false)
    const now = cost(true)
    console.log(`${was.toFixed(0)} -> ${now.toFixed(0)} bytes a tick`)
    expect(now).toBeLessThan(6000)
    expect(now - was).toBeLessThan(600)
  }, 60_000)
})
