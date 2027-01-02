import { Object3D, Scene, Texture, TextureLoader } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { ChargeRunner } from '../src/game/element-charge-run.ts'
import type { KitFx, KitHost } from '../src/game/kit-run.ts'
import { isCharging, makeMoveState, stepMove } from '../src/game/move.ts'
import * as settings from '../src/game/settings.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import plugin from '../src/features/incoming-charge-expression/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const { step } = FaceClock.prototype, { start, clear } = ChargeRunner.prototype
let off: () => void
afterEach(() => {
  off()
  expect(FaceClock.prototype.step).toBe(step)
  expect(ChargeRunner.prototype.start).toBe(start)
  expect(ChargeRunner.prototype.clear).toBe(clear)
  vi.restoreAllMocks()
})

function duel(quiet = false) {
  const ctx = { mode: 'duel', phase: 'play', paused: false }
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: quiet })
  vi.spyOn(HeroFace, 'find').mockImplementation(root => ({ root, clock: new FaceClock(17) } as HeroFace))
  off = plugin.mount!(ctx as FeatureContext) as () => void
  function fighter(id: number, z: number) {
    const root = new Object3D()
    return {
      id, x: 0, z, radius: 0.4, yaw: 0, alive: true, guard: 0, downT: -1, hp: 100, maxHp: 100,
      faction: 'fire' as const, mv: makeMoveState(), figure: { anim: { root } }, clock: HeroFace.find(root)!.clock,
    }
  }
  const me = fighter(1, 0), foe = fighter(2, 2.4)
  const pair = [me, foe], hit = vi.fn()
  const host = { units: () => pair, far: () => true, foe: () => true, hit, push() {} } as unknown as KitHost
  vi.spyOn(TextureLoader.prototype, 'load').mockImplementation(() => new Texture())
  const runner = new ChargeRunner(new Scene(), host, {} as KitFx, () => {})
  const s = Object.assign(makeCaptainState(), { foeDist: 2.4 })
  const dt = 1 / 60
  const tick = () => me.clock.step(dt, s)
  for (let i = 0; i < 30; i++) {
    tick()
    foe.clock.step(dt, s)
  }
  foe.mv.vz = -6
  const intent = { faceX: 0, faceZ: -1, wantX: 0, wantZ: -6, jump: false, dodge: true, slide: true, charge: true }
  stepMove(foe.mv, intent, dt)
  runner.start(foe, 'fire', 0, -1, true)
  return { me, foe, s, ctx, tick, dt, pair, hit, runner, intent }
}

it('braces only the receiver and lets the actual hit trigger a startle', () => {
  const { me, foe, dt, tick, s, runner, hit, intent } = duel()
  const control = foe.clock.step(dt, s)
  me.clock['nextBlink'] = 0
  const w = tick()
  expect(me.clock.blinks).toBe(0)
  expect(w.lid).toBeGreaterThan(control.lid + 0.06)
  expect(w.press).toBeGreaterThan(control.press)
  expect(w.inner).toBeLessThan(control.inner)
  expect(w.yaw).toBe(control.yaw)
  expect(w.pitch).toBe(control.pitch)
  expect(hit).not.toHaveBeenCalled()
  intent.dodge = false
  for (let i = 0; i < 8; i++) {
    stepMove(foe.mv, intent, dt)
    foe.z += foe.mv.vz * dt
    runner.update(dt, () => isCharging(foe.mv))
    if (hit.mock.calls.length) break
    tick()
    expect(me.clock.blinks).toBe(0)
  }
  expect(hit).toHaveBeenCalledOnce()
  s.hits++
  tick()
  expect(me.clock.mood).toBe('flinch')
  expect(me.clock.blinks).toBe(1)
})

it.each(['behind', 'distant', 'wide', 'escaping', 'expiring', 'dodge', 'protected', 'spent', 'crowd', 'quiet', 'paused', 'other mode'])(
  'leaves the blink alone when %s', reason => {
    const { me, foe, pair, ctx, s, tick, runner } = duel(reason === 'quiet')
    if (reason === 'behind') me.yaw = Math.PI
    if (reason === 'distant') foe.z = 5
    if (reason === 'wide') foe.x = 1.7
    if (reason === 'escaping') { foe.x = 1.3; me.mv.vx = -6 }
    if (reason === 'expiring') foe.mv.slideT = 0.47
    if (reason === 'dodge') s.dodging = true
    if (reason === 'protected') me.guard = 1
    if (reason === 'spent') runner['runs'][0].hit.add(me.id)
    if (reason === 'crowd') pair.push(foe)
    if (reason === 'paused') ctx.paused = true
    if (reason === 'other mode') ctx.mode = 'base'
    me.clock['nextBlink'] = 0
    tick()
    expect(me.clock.blinks).toBe(1)
  },
)

it('spends a deferred blink as soon as the path clears and releases tension gradually', () => {
  const { me, foe, dt, tick, s } = duel()
  me.clock['nextBlink'] = 0
  const peak = tick().press
  expect(me.clock.blinks).toBe(0)
  foe.x = 3
  const release = tick().press
  expect(me.clock.blinks).toBe(1)
  expect(release).toBeLessThan(peak)
  expect(release).toBeGreaterThan(foe.clock.step(dt, s).press)
  for (let i = 0; i < 40; i++) tick()
  expect(me.clock.weights.press).toBeCloseTo(0.6, 3)
})

it('forgets a cancelled charge on a round reset', () => {
  const { me, runner, tick, foe, dt, s } = duel()
  tick()
  foe.clock.step(dt, s)
  runner.clear()
  me.clock['nextBlink'] = 0
  expect(tick().press).toBe(foe.clock.step(dt, s).press)
  expect(me.clock.blinks).toBe(1)
})

it('respects a fresh blow even while another impact is approaching', () => {
  const { me, tick, s } = duel()
  me.clock['nextBlink'] = 0
  s.hits++
  tick()
  expect(me.clock.blinks).toBe(1)
  expect(me.clock.mood).toBe('flinch')
})
