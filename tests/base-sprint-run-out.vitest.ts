import * as THREE from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { BaseWalker, WALKER, noInput, type BaseCollider, type InteractionPoint, type WalkerInput } from '../src/bases/walker/index.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import brake from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import flight from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import launch from '../src/features/astra-sprint-start-launch/register.ts'
import lock from '../src/features/astra-wave5-base-walk-foot-lock/register.ts'
import plugin from '../src/features/base-sprint-run-out/register.ts'
import { RUN_OUT } from '../src/features/base-sprint-run-out/rules.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { modesOf } from '../src/features/registry.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'

type Element = 'fire' | 'water' | 'earth' | 'air'
const undo: (() => void)[] = []
const initial = BaseWalker.prototype.update
const drive = MotionDrive.prototype.update
afterEach(() => {
  while (undo.length) undo.pop()!()
  vi.restoreAllMocks()
  expect(BaseWalker.prototype.update).toBe(initial)
  expect(MotionDrive.prototype.update).toBe(drive)
})

const put = (mode = 'city'): { mode: string } => {
  const ctx = { mode } as FeatureContext & { mode: string }
  undo.push(plugin.mount!(ctx) as () => void)
  return ctx
}
const base = (colliders: BaseCollider[] = [], points: InteractionPoint[] = []) => new BaseWalker({ colliders, points, onInteract() {} })
const sprint: WalkerInput = { ...noInput(), moveY: 1, sprint: true }
const go = (w: BaseWalker, input: WalkerInput, seconds: number, hz = 60) => {
  const speeds: number[] = []
  for (let i = 0; i < Math.round(seconds * hz); i++) {
    w.update(1 / hz, { ...input })
    speeds.push(w.state.speed)
  }
  return speeds
}
/** how far they come, and how long it takes them to stand, once the stick is let go */
const release = (w: BaseWalker, hz = 60) => {
  const { x, z } = w.state
  const speeds = go(w, noInput(), 1.5, hz)
  return { far: Math.hypot(w.state.x - x, w.state.z - z), long: speeds.findIndex((v) => v < 0.05) / hz, speeds }
}

it('stops within a quarter of a second without it: the fault it is for', () => {
  const w = base()
  go(w, sprint, 2)
  const r = release(w)
  expect(r.far).toBeLessThan(0.9)
  expect(r.long).toBeLessThan(0.28)
})

it.each([30, 60, 120])('runs a sprint out over some two metres at %i Hz', (hz) => {
  put()
  const w = base()
  expect(go(w, sprint, 2, hz).at(-1)).toBeCloseTo(WALKER.speed * WALKER.sprint, 3)
  const r = release(w, hz)
  expect(r.far).toBeGreaterThan(1.8)
  expect(r.far).toBeLessThan(2.3)
  expect(r.long).toBeGreaterThan(0.45)
  expect(r.long).toBeLessThan(0.62)
  for (let i = 1; i < r.speeds.length; i++) expect(r.speeds[i]).toBeLessThanOrEqual(r.speeds[i - 1] + 1e-6)
  expect(r.speeds.at(-1)).toBe(0)
})

it('leaves the walk, its stop and every step with a thumb on the stick as they were', () => {
  const play = (w: BaseWalker) => [
    ...go(w, { ...noInput(), moveY: 1 }, 1.5), ...go(w, noInput(), 0.5), ...go(w, sprint, 1.5), ...go(w, { ...sprint, moveX: 1, moveY: 0 }, 0.6),
    ...go(w, { ...sprint, moveX: 0, moveY: -1 }, 0.8), ...go(w, { ...noInput(), moveY: 1 }, 1), w.state.x, w.state.z, w.state.yaw,
  ]
  const before = play(base())
  put()
  expect(play(base())).toEqual(before)
})

it('takes the stick back in the very step it is pushed again', () => {
  put()
  const w = base()
  go(w, sprint, 2)
  go(w, noInput(), 0.2)
  const { z } = w.state
  go(w, { ...sprint, moveY: -1 }, 0.4)
  expect(w.state.mv.vz).toBeLessThan(-1)
  expect(w.state.z).toBeLessThan(z + 0.6)
})

it('keeps its way over the ground while the camera is turned', () => {
  put()
  const w = base()
  go(w, sprint, 2)
  const { x } = w.state
  go(w, { ...noInput(), lookX: 12 }, 1)
  expect(Math.abs(w.orbit.yaw)).toBeGreaterThan(0.5)
  expect(Math.abs(w.state.x - x)).toBeLessThan(0.08)
})

it('stops as short as ever by a station, at a press of the button, and at a wall', () => {
  put()
  const point: InteractionPoint = { zoneId: 'forge', label: 'Forge', x: 0, z: 9, range: 2.5 }
  const near = base([], [point])
  while (!near.prompt) go(near, sprint, 1 / 60)
  expect(release(near).far).toBeLessThan(0.9)

  const press = base()
  go(press, sprint, 2)
  const { z } = press.state
  press.update(1 / 60, { ...noInput(), interact: true })
  go(press, noInput(), 1)
  expect(press.state.z - z).toBeLessThan(0.9)

  const wall: BaseCollider = { kind: 'poly', height: 3, points: [[-5, 9], [5, 9], [5, 10], [-5, 10]] }
  const stopped = base([wall])
  while (stopped.state.z < 7.6) go(stopped, sprint, 1 / 60)
  const r = release(stopped)
  expect(stopped.state.z).toBeLessThan(9 - WALKER.radius + 0.01)
  expect(r.speeds.at(-1)).toBe(0)
})

it('ends when somebody else moves the hero, and stays out of every other mode', () => {
  const ctx = put()
  const w = base()
  go(w, sprint, 2)
  go(w, noInput(), 0.1)
  w.state.x = 20
  w.state.z = 0
  go(w, noInput(), 1)
  expect(w.state.z).toBeLessThan(0.9)
  ctx.mode = 'base'
  const other = base()
  go(other, sprint, 2)
  expect(release(other).far).toBeLessThan(0.9)
  expect(modesOf(plugin)).toEqual(['city', 'visit'])
})

it('hands the game’s step back when it goes', () => {
  put()
  undo.pop()!()
  expect(BaseWalker.prototype.update).toBe(initial)
})

/** The element's own body once a sprint ends (`held`: only Shift is let go): how far it comes, how far the boot that carries it slides
 *  over the ground, and the furthest a boot goes in a tick. */
function stop(element: Element, offset: number, ours: boolean, held: boolean) {
  const hero = new TestHero(fighter(element), true)
  hero.holder.name = 'base-hero-flame'
  const scene = new THREE.Scene()
  scene.add(hero.holder)
  const ctx = { mode: 'city', scene, phase: 'play', element, camera: new THREE.PerspectiveCamera(), player: () => null } as unknown as FeatureContext
  const layers: FeaturePlugin[] = [inertia, brake, flight, stride, launch, lock, ...(ours ? [plugin] : []), polish]
  const off: (() => void)[] = []
  let joined: (() => void) | undefined
  for (const l of layers) {
    const o = l.mount?.(ctx)
    if (o && l === lock) joined = o
    else if (o) off.push(o)
  }
  for (const l of layers) l.onModeChange?.(ctx, 'city')
  if (joined) off.push(joined)
  const w = base()
  const dt = 1 / 60
  const at = [new THREE.Vector3(), new THREE.Vector3()]
  let slid = 0
  let from = 0
  let jump = 0
  try {
    for (let i = -120 - offset; i < 60; i++) {
      if (i === 0) from = w.state.z
      w.update(dt, i < 0 ? { ...sprint } : { ...noInput(), moveY: held ? 1 : 0 })
      w.locomotion(hero.state)
      hero.holder.position.set(w.state.x, 0, w.state.z)
      hero.holder.updateMatrixWorld(true)
      hero.drive.follow(hero.holder.matrixWorld.elements, dt)
      hero.drive.update(dt, hero.state)
      hero.holder.updateMatrixWorld(true)
      const balls = [hero.at('ball_l').clone(), hero.at('ball_r').clone()]
      const ways = balls.map((b, k) => Math.hypot(b.x - at[k].x, b.z - at[k].z))
      if (i >= 0) {
        // (whichever boot is down and moves least is the one they stand on)
        const down = ways.filter((_, k) => balls[k].y < 0.04 && at[k].y < 0.04)
        if (down.length) slid += Math.min(...down)
        jump = Math.max(jump, ...ways)
      }
      balls.forEach((b, k) => at[k].copy(b))
    }
  } finally {
    while (off.length) off.pop()!()
  }
  return { slid, jump, far: w.state.z - from }
}

it.each(['fire', 'water', 'earth', 'air'] as const)('%s runs it out on boots that hold the ground', (element) => {
  // (let go at twelve places of the stride: a single one says little)
  const all = (ours: boolean, held: boolean) => {
    const l = Array.from({ length: 12 }, (_, i) => stop(element, i * 2, ours, held))
    const sum = (k: 'slid' | 'far') => l.reduce((a, r) => a + r[k], 0)
    return { slid: sum('slid') / 12, share: sum('slid') / sum('far'), jump: Math.max(...l.map((r) => r.jump)) }
  }
  const [was, now, shiftWas, shiftNow] = [all(false, false), all(true, false), all(false, true), all(true, true)]
  if (process.env.SHOW) console.log(element, JSON.stringify({ was, now, shiftWas, shiftNow }, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v)))
  expect(now.slid).toBeLessThan(0.1)
  expect(now.share).toBeLessThan(was.share)
  expect(now.jump).toBeLessThan(was.jump + 0.03)
  // letting go of Shift alone: the legs run on there too
  expect(shiftNow.slid).toBeLessThan(shiftWas.slid * 0.7)
  expect(shiftNow.jump).toBeLessThan(shiftWas.jump + 0.01)
})

it('is a deliberate run only', () => {
  expect(RUN_OUT.from).toBeGreaterThan(WALKER.speed)
  expect(RUN_OUT.until).toBe(WALKER.speed)
  expect(RUN_OUT.legs).toBeGreaterThan(RUN_OUT.from)
})
