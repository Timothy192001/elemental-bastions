// Awakening moves the body (src/features/awakening-burst): the exported fighters' real skeletons and clips through the game's own
// MotionDrive, and what is measured is what the bones do.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/awakening-burst/register.ts'
import { BURST, SHAPES, shown, snap, standing } from '../src/features/awakening-burst/rules.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'

const DT = 1 / 60
const DEG = 180 / Math.PI
const SIDES = ['fire', 'water', 'earth', 'air'] as const
type Side = (typeof SIDES)[number]
const libs = new Map<string, FullLibrary>()
const libOf = (el: string): FullLibrary => {
  if (!libs.has(el)) libs.set(el, fighter(el))
  return libs.get(el)!
}
let undo: void | (() => void)
const mount = () => (undo = plugin.mount!({} as FeatureContext))
const unmount = () => { undo?.(); undo = undefined }
afterEach(unmount)

/** A fighter who faces +Z on their guard and goes ahead at `v` m/s. */
class Fighter {
  readonly hero: TestHero
  constructor(readonly el: Side, readonly v = 0, readonly dt = DT) {
    this.hero = new TestHero(libOf(el), false)
    this.hero.drive.element = el
    this.run(1.5)
  }
  tick(more: Partial<CaptainState> = {}): this {
    const { hero, v, dt } = this
    const { holder, drive, state } = hero
    holder.position.z += v * dt
    holder.updateMatrixWorld(true)
    Object.assign(state, { speed: v, awakened: false, blocking: false, stunned: false, dashT: -1 }, more)
    drive.follow(holder.matrixWorld.elements, dt)
    drive.wish(0, v ? 1 : 0, false)
    drive.update(dt, state)
    holder.updateMatrixWorld(true)
    return this
  }
  run(seconds: number, more: Partial<CaptainState> = {}): this {
    for (let i = 0; i < Math.round(seconds / this.dt); i++) this.tick(more)
    return this
  }
  look() {
    const at = (n: string) => this.hero.at(n, true)
    return {
      /** from hand to hand, how high they are over the shoulders, the hips over the ground (m) */
      span: at('hand_l').distanceTo(at('hand_r')),
      hands: (at('hand_l').y + at('hand_r').y - at('upperarm_l').y - at('upperarm_r').y) / 2,
      hips: at('pelvis').y,
      feet: [at('foot_l'), at('foot_r')],
    }
  }
}
const turned = (a: number[], b: number[]) => {
  let most = 0
  for (let k = 0; k < a.length; k += 4) {
    const d = Math.abs(a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3])
    most = Math.max(most, 2 * Math.acos(Math.min(1, d)) * DEG)
  }
  return most
}
const AWAKE = { awakened: true }

describe('the rules', () => {
  it('opens at once, holds, and comes back without a step', () => {
    expect([shown(0), shown(BURST.open), shown(BURST.hold), shown(BURST.end)]).toEqual([0, 1, 1, 0])
    expect([snap(0), snap(BURST.open), snap(BURST.snap)]).toEqual([0, 1, 0])
    for (let t = BURST.open; t < BURST.end + 0.1; t += 0.001) {
      expect(Math.abs(shown(t + 0.001) - shown(t))).toBeLessThan(0.004)
      expect(Math.abs(snap(t + 0.001) - snap(t))).toBeLessThan(0.01)
    }
    expect([standing(0), standing(BURST.stand), standing(BURST.run), standing(12)]).toEqual([1, 1, 0, 0])
  })
})

describe('on a real fighter', () => {
  it.each(SIDES)('%s: throws the arms open as the shock rolls out, and is back in the guard after', (el) => {
    const go = () => {
      const f = new Fighter(el)
      const guard = f.look()
      f.run(0.12, AWAKE)
      const open = f.look()
      f.run(0.3, AWAKE)
      const held = f.look()
      f.run(1.2, AWAKE)
      return { guard, open, held, after: f.look(), turns: f.hero.turns() }
    }
    const plain = go()
    mount()
    const now = go()
    console.info(`${el}: hand to hand ${plain.open.span.toFixed(2)} -> ${now.open.span.toFixed(2)} m, hands over the shoulders ${plain.held.hands.toFixed(2)} -> ${now.held.hands.toFixed(2)} m, hips ${plain.held.hips.toFixed(2)} -> ${now.held.hips.toFixed(2)} m`)
    expect(Math.abs(plain.open.span - plain.guard.span)).toBeLessThan(0.05)
    expect(now.open.span).toBeGreaterThan(plain.open.span + 0.3)
    expect(now.held.span).toBeGreaterThan(plain.held.span + 0.3)
    if (SHAPES[el].sink > 0) expect(now.held.hips).toBeLessThan(plain.held.hips - SHAPES[el].sink * 0.8)
    // the guard they come back to is the one they would have stood in, to the last bit
    expect(now.turns).toEqual(plain.turns)
  })

  it('keeps both boots on their spot, at every moment', () => {
    for (const el of SIDES) {
      const plain = new Fighter(el)
      const a: ReturnType<Fighter['look']>[] = []
      for (let i = 0; i < 90; i++) a.push(plain.tick(AWAKE).look())
      mount()
      const now = new Fighter(el)
      let off = 0
      for (let i = 0; i < 90; i++) {
        const { feet } = now.tick(AWAKE).look()
        for (const k of [0, 1]) off = Math.max(off, feet[k].distanceTo(a[i].feet[k]))
      }
      unmount()
      console.info(`${el}: a boot moves ${(off * 100).toFixed(2)} cm at most`)
      expect(off).toBeLessThan(0.012)
    }
  })

  it('leaves the stride of somebody who runs to the legs, and is over sooner', () => {
    const legs = ['pelvis', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r']
    const go = () => {
      const f = new Fighter('fire', 6)
      const joints: number[][] = []
      let span = 0
      for (let i = 0; i < 60; i++) {
        span = Math.max(span, f.tick(AWAKE).look().span)
        joints.push(legs.flatMap((n) => f.hero.at(n, true).toArray()))
      }
      return { joints, span, turns: f.hero.turns() }
    }
    const plain = go()
    mount()
    const now = go()
    now.joints.forEach((j, i) => j.forEach((v, k) => expect(Math.abs(v - plain.joints[i][k])).toBeLessThan(1e-4)))
    expect(now.span).toBeGreaterThan(plain.span + 0.1)
    expect(now.turns).toEqual(plain.turns)
  })

  it.each([['a guard', { blocking: true }], ['a dash', { dashT: 0.02 }], ['a blow taken', { stunned: true }]] as const)('gives way to %s', (_, more) => {
    const ends = () => {
      const f = new Fighter('earth').run(0.25, AWAKE)
      f.run(BURST.yield + DT, { ...AWAKE, ...more })
      return f.hero.turns()
    }
    const plain = ends()
    mount()
    expect(ends()).toEqual(plain)
  })

  it('is one burst for one Awakening, none for a body that is awakened when first seen, and stops with a Release', () => {
    mount()
    const f = new Fighter('water')
    const { span } = f.look()
    const wide = () => f.look().span > span + 0.3
    expect(wide()).toBe(false)
    f.run(0.15, AWAKE)
    expect(wide()).toBe(true)
    f.run(BURST.yield + DT)
    expect(wide()).toBe(false)
    f.run(0.15, AWAKE)
    expect(wide()).toBe(true)
    f.hero.drive.reset()
    f.run(0.15, AWAKE)
    expect(wide()).toBe(false)
  })

  it('turns no bone in a jolt, and looks the same at 30, 60 and 120 frames a second', () => {
    mount()
    for (const el of SIDES) {
      const spans = [30, 60, 120].map((fps) => {
        const f = new Fighter(el, 0, 1 / fps)
        let was = f.hero.turns()
        let most = 0
        for (let i = 0; i < fps * 1.5; i++) {
          const now = f.tick(AWAKE).hero.turns()
          // (once it is open: the snap itself is meant to be quick)
          if (i / fps > BURST.open) most = Math.max(most, turned(was, now) * fps)
          was = now
        }
        expect(most).toBeLessThan(700)
        return new Fighter(el, 0, 1 / fps).run(0.4, AWAKE).look().span
      })
      for (const s of spans) expect(Math.abs(s - spans[1])).toBeLessThan(0.03)
    }
  })

  it('leaves everybody who does not awaken as they are, to the last bit', () => {
    const all = () => SIDES.flatMap((el) => [0, 1.6, 6, 9].flatMap((v) => new Fighter(el, v).run(0.5).hero.turns()))
    const plain = all()
    mount()
    expect(all()).toEqual(plain)
  })

  it('makes next to no garbage', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const each = () => {
      const f = new Fighter('fire')
      const on = { ...AWAKE }
      const off = { awakened: false }
      const go = () => { for (let i = 0; i < 600; i++) f.tick(i % 90 < 85 ? on : off) }
      go()
      let least = Infinity
      for (let n = 0; n < 5; n++) {
        gc()
        const from = process.memoryUsage().heapUsed
        go()
        const by = (process.memoryUsage().heapUsed - from) / 600
        if (by > 0) least = Math.min(least, by)
      }
      return least
    }
    const plain = each()
    mount()
    const now = each()
    console.info(`bytes a tick, awakening again and again: ${plain.toFixed(0)} -> ${now.toFixed(0)}`)
    expect(now).toBeLessThan(6000)
    expect(now - plain).toBeLessThan(400)
  })
})
