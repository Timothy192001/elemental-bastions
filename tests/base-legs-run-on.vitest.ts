import * as THREE from 'three'
import { afterEach, expect, it } from 'vitest'
import { BaseWalker, WALKER, noInput, type WalkerInput } from '../src/bases/walker/index.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import brake from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import flight from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import launch from '../src/features/astra-sprint-start-launch/register.ts'
import lock from '../src/features/astra-wave5-base-walk-foot-lock/register.ts'
import plugin from '../src/features/base-legs-run-on/register.ts'
import { RUN_ON, runsOn } from '../src/features/base-legs-run-on/rules.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'

type Element = 'fire' | 'water' | 'earth' | 'air'
const { update } = BaseWalker.prototype
const { update: drive, follow } = MotionDrive.prototype
afterEach(() => {
  expect(BaseWalker.prototype.update).toBe(update)
  expect(MotionDrive.prototype.update).toBe(drive)
  expect(MotionDrive.prototype.follow).toBe(follow)
})

const DT = 1 / 60
const sprint: WalkerInput = { ...noInput(), moveY: 1, sprint: true }
const stroll: WalkerInput = { ...noInput(), moveY: 1 }

/** The element's own body in the base through `play` (the hands at each frame), with every layer that moves its legs there. */
function run(element: Element, play: (frame: number) => WalkerInput, frames: number, ours: boolean, each: (hero: TestHero, i: number, speed: number) => void, mode = 'city', more: FeaturePlugin[] = []) {
  const hero = new TestHero(fighter(element), true)
  hero.holder.name = 'base-hero-flame'
  const scene = new THREE.Scene()
  scene.add(hero.holder)
  const ctx = { mode, scene, phase: 'play', element, camera: new THREE.PerspectiveCamera(), player: () => null } as unknown as FeatureContext
  const layers: FeaturePlugin[] = [inertia, brake, flight, stride, launch, lock, ...(ours ? [plugin] : []), polish, ...more]
  const off: (() => void)[] = []
  let joined: (() => void) | undefined
  for (const l of layers) {
    const o = l.mount?.(ctx)
    if (o && l === lock) joined = o
    else if (o) off.push(o)
  }
  for (const l of layers) l.onModeChange?.(ctx, mode)
  if (joined) off.push(joined)
  const w = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  try {
    for (let i = 0; i < frames; i++) {
      w.update(DT, { ...play(i) })
      w.locomotion(hero.state)
      hero.holder.position.set(w.state.x, 0, w.state.z)
      hero.holder.rotation.y = w.state.yaw
      hero.holder.updateMatrixWorld(true)
      hero.drive.follow(hero.holder.matrixWorld.elements, DT)
      hero.drive.update(DT, hero.state)
      hero.holder.updateMatrixWorld(true)
      each(hero, i, w.state.speed)
    }
  } finally {
    while (off.length) off.pop()!()
  }
}

/** A sprint of two seconds and a bit, then `after`: how far the boot they stand on slides (m), the furthest a boot goes in a frame, and
 *  how many of the frames at a run the legs do not run. */
function ease(element: Element, offset: number, ours: boolean, after: WalkerInput, more: FeaturePlugin[] = []) {
  const from = 120 + offset
  const at = [new THREE.Vector3(), new THREE.Vector3()]
  let slid = 0
  let jump = 0
  let idle = 0
  run(element, (i) => (i < from ? sprint : after), from + 60, ours, (hero, i, speed) => {
    const balls = [hero.at('ball_l').clone(), hero.at('ball_r').clone()]
    if (i >= from) {
      const ways = balls.map((b, k) => Math.hypot(b.x - at[k].x, b.z - at[k].z))
      const down = ways.filter((_, k) => balls[k].y < 0.04 && at[k].y < 0.04)
      if (down.length) slid += Math.min(...down)
      jump = Math.max(jump, ...ways)
      if (speed > RUN_ON.from + 0.2 && hero.drive.body.graph.state !== 'loco') idle++
    }
    balls.forEach((b, k) => at[k].copy(b))
  }, 'city', more)
  return { slid, jump, idle }
}
/** (at twelve places of the stride: a single one says little) */
const all = (element: Element, ours: boolean, after: WalkerInput, more: FeaturePlugin[] = []) => {
  const l = Array.from({ length: 12 }, (_, i) => ease(element, i * 2, ours, after, more))
  return { slid: l.reduce((a, r) => a + r.slid, 0) / 12, jump: Math.max(...l.map((r) => r.jump)), idle: Math.max(...l.map((r) => r.idle)) }
}

it.each(['fire', 'water', 'earth', 'air'] as const)('%s runs on, and slides less, as a sprint eases into the walk', (element) => {
  const was = all(element, false, stroll)
  const now = all(element, true, stroll)
  if (process.env.SHOW) console.log(element, JSON.stringify({ was, now }, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v)))
  expect(was.idle).toBeGreaterThan(8) // (the fault this is for)
  expect(now.idle).toBe(0)
  expect(now.slid).toBeLessThan(was.slid * 0.7)
  expect(now.jump).toBeLessThan(was.jump + 0.01)
})

it('leaves everything else as it was, bone for bone: the walk, the start, the sprint, corners, and a stick let go', () => {
  const play = (i: number): WalkerInput =>
    i < 60 ? stroll : i < 90 ? noInput() : i < 210 ? sprint : i < 240 ? { ...sprint, moveX: 1, moveY: 0 } : i < 280 ? { ...sprint, moveX: 0, moveY: -1 } : i < 340 ? sprint : noInput()
  const film = (ours: boolean, mode?: string) => {
    const out: number[] = []
    run('fire', play, 390, ours, (hero) => { for (const b of ['pelvis', 'ball_l', 'ball_r', 'hand_l', 'neck_01']) out.push(...hero.at(b).toArray()) }, mode)
    return out
  }
  expect(film(true)).toEqual(film(false))
})

it('knows easing off from braking, and a run from a walk', () => {
  expect(runsOn(7.2, 7.2 - WALKER.ease * DT, DT)).toBe(true)
  expect(runsOn(7.2, 7.2 - 27 * DT, DT)).toBe(false)
  expect(runsOn(4.5, 4.4, DT)).toBe(false)
  expect(runsOn(6, 6.1, DT)).toBe(false)
  expect(RUN_ON.brake).toBeGreaterThan(WALKER.ease)
})

it('tells nobody but the hero of the base', () => {
  const ctx = { mode: 'city' } as FeatureContext & { mode: string }
  const off = plugin.mount!(ctx) as () => void
  const told = (x: number) => {
    const w = new BaseWalker({ colliders: [], points: [], onInteract() {} })
    const body = new TestHero(fighter('fire'), true)
    for (let i = 0; i < 130; i++) {
      w.update(DT, { ...(i < 120 ? sprint : stroll) })
      body.holder.position.set(w.state.x + x, 0, w.state.z)
      body.holder.updateMatrixWorld(true)
      body.drive.follow(body.holder.matrixWorld.elements, DT)
    }
    return Math.hypot(body.drive.place.wishX, body.drive.place.wishZ)
  }
  expect(told(0)).toBeCloseTo(1, 6)
  expect(told(3)).toBe(0)
  ctx.mode = 'duel'
  expect(told(0)).toBe(0)
  off()
})
