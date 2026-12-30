// A jump out of a stance (src/features/standing-jump): the game's own movement rules carry a real fighter's bones, and what is
// measured is what those bones do.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/standing-jump/register.ts'
import { fallShare, JUMP, jumpAt, PART, PARTS, stageOf, standShare } from '../src/features/standing-jump/rules.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'

const DT = 1 / 60
const DEG = 180 / Math.PI
const SIDES = ['fire', 'water', 'earth', 'air'] as const
const libs = new Map<string, FullLibrary>()
const libOf = (el: string): FullLibrary => {
  if (!libs.has(el)) libs.set(el, fighter(el))
  return libs.get(el)!
}
let undo: void | (() => void)
afterEach(() => { undo?.(); undo = undefined })
const mount = () => (undo = plugin.mount!({} as FeatureContext))

/** A fighter who faces +Z and moves at (vx, vz) m/s, on the game's own movement. */
class Jumper {
  readonly hero: TestHero
  readonly mv = makeMoveState()
  constructor(readonly el: string, readonly vx = 0, readonly vz = 0) {
    this.hero = new TestHero(libOf(el), false)
  }

  tick(jump = false, more: Partial<CaptainState> = {}, dt = DT): void {
    const { hero, mv, vx, vz } = this
    stepMove(mv, { wantX: vx, wantZ: vz, jump, dodge: false, faceX: 0, faceZ: 1 } as Parameters<typeof stepMove>[1], dt)
    const { holder, drive, state } = hero
    holder.position.x += mv.vx * dt
    holder.position.z += mv.vz * dt
    holder.position.y = mv.y
    holder.updateMatrixWorld(true)
    Object.assign(state, {
      speed: Math.hypot(mv.vx, mv.vz), grounded: mv.grounded, vy: mv.vy, jumped: mv.jumped, doubleJumped: mv.doubleJumped, flipped: mv.flipped,
      landed: mv.landed, landImpact: mv.landImpact, landKind: mv.landKind, landFall: mv.landFall, crouching: mv.crouchT >= 0, height: mv.y,
      blocking: false, stunned: false, charging: false,
    }, more)
    const v = Math.hypot(vx, vz)
    drive.follow(holder.matrixWorld.elements, dt)
    drive.wish(v ? vx / v : 0, v ? vz / v : 0, false)
    drive.update(dt, state)
    holder.updateMatrixWorld(true)
  }

  run(seconds: number): this {
    for (let i = 0; i < Math.round(seconds / DT); i++) this.tick()
    return this
  }

  /** How a limb hangs in the figure's space, degrees: + ahead. */
  hang(a: string, b: string): number {
    const p = this.hero.at(a, true)
    const q = this.hero.at(b, true)
    return Math.atan2(q.z - p.z, p.y - q.y) * DEG
  }

  look() {
    const { hero } = this
    const thighs = [this.hang('thigh_l', 'calf_l'), this.hang('thigh_r', 'calf_r')]
    const fold = (s: 'l' | 'r') => {
      const u = hero.at(`calf_${s}`, true).sub(hero.at(`thigh_${s}`, true)).normalize()
      return Math.acos(Math.min(1, u.dot(hero.at(`foot_${s}`, true).sub(hero.at(`calf_${s}`, true)).normalize()))) * DEG
    }
    const reach = (s: 'l' | 'r') => hero.at(`hand_${s}`, true).distanceTo(hero.at(`upperarm_${s}`, true))
    return {
      knee: Math.max(...thighs), split: Math.abs(thighs[0] - thighs[1]), fold: Math.max(fold('l'), fold('r')),
      /** how far the hands are from their shoulders: both arms stretched out is a sleepwalker's (m) */
      arms: Math.min(reach('l'), reach('r')),
      hands: Math.max(hero.at('hand_l', true).y, hero.at('hand_r', true).y) - hero.at('neck_01', true).y,
      foot: Math.min(hero.at('ball_l', true).y, hero.at('ball_r', true).y) + this.mv.y,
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

/** One jump: what the body does in the air, tick by tick, and the quickest turn of any bone until it stands again. */
function jump(el: string, vx = 0, vz = 0) {
  const r = new Jumper(el, vx, vz).run(1.2)
  const air: (ReturnType<Jumper['look']> & { vy: number })[] = []
  let was = r.hero.turns()
  let jolt = 0
  const tick = (press = false) => {
    r.tick(press)
    const now = r.hero.turns()
    jolt = Math.max(jolt, turned(was, now))
    was = now
  }
  tick(true)
  for (let i = 0; i < 20 && r.mv.grounded; i++) tick()
  while (!r.mv.grounded && air.length < 120) {
    air.push({ ...r.look(), vy: r.mv.vy })
    tick()
  }
  const down = r.look()
  for (let i = 0; i < 40; i++) tick()
  return { r, air, down, jolt, top: air.reduce((a, b) => (Math.abs(b.vy) < Math.abs(a.vy) ? b : a)) }
}

describe('the rules', () => {
  it('is whole on the spot, to the side and backward, and nothing out of a run', () => {
    expect([standShare(0, 0), standShare(1.6, 1.6), standShare(3.6, 3.6), standShare(9, 0), standShare(6, -6)]).toEqual([1, 1, 1, 1, 1])
    expect([standShare(JUMP.speed[1], JUMP.speed[1]), standShare(9, 9)]).toEqual([0, 0])
    expect(standShare(4.6, 4.6)).toBeCloseTo(0.5)
  })

  it('goes from the push-off over the top to the ground without a step', () => {
    expect([stageOf(8.2), stageOf(0), stageOf(-20)]).toEqual([0, 1, 2])
    expect([fallShare(5), fallShare(-10), fallShare(-30)]).toEqual([1, 1, 0])
    const [a, b] = [new Float64Array(PARTS), new Float64Array(PARTS)]
    for (const back of [0, 1]) {
      jumpAt(a, 0, back)
      for (let s = 0.01; s <= 2.001; s += 0.01) {
        jumpAt(b, s, back)
        for (let i = 0; i < PARTS; i++) expect(Math.abs(b[i] - a[i])).toBeLessThan(1.6)
        // a knee never folds the wrong way
        expect(b[PART.frontShin]).toBeLessThan(b[PART.frontThigh])
        expect(b[PART.rearShin]).toBeLessThan(b[PART.rearThigh])
        a.set(b)
      }
    }
  })
})

describe('on a real fighter', () => {
  it.each(SIDES)('%s: one tuck of the knees, and the guard stays', (el) => {
    const most = (j: ReturnType<typeof jump>, of: 'arms' | 'hands') => Math.max(...j.air.map((a) => a[of]))
    /** how far the knee in front drops again between the push-off and the top (degrees): the clip tucks, hangs and tucks */
    const straight = (j: ReturnType<typeof jump>) => Math.min(...j.air.filter((a) => a.vy > 0.5 && a.vy < 4.5).map((a) => a.knee))
    const plain = jump(el)
    mount()
    const now = jump(el)
    console.info(`${el}: least knee on the way up ${straight(plain).toFixed(0)} -> ${straight(now).toFixed(0)} deg, at the top ${plain.top.knee.toFixed(0)} -> ${now.top.knee.toFixed(0)}, hands over the neck ${most(plain, 'hands').toFixed(2)} -> ${most(now, 'hands').toFixed(2)} m, sharpest turn of a bone ${plain.jolt.toFixed(0)} -> ${now.jolt.toFixed(0)} deg, foot over the ground at contact ${plain.down.foot.toFixed(3)} -> ${now.down.foot.toFixed(3)} m`)
    expect(plain.air.some((a) => a.hands > 0.2)).toBe(true)
    expect(most(now, 'hands')).toBeLessThan(0.05)
    expect(straight(now)).toBeGreaterThan(18)
    expect(now.top.knee).toBeGreaterThan(60)
    expect(now.top.split).toBeGreaterThan(25)
    expect(now.top.split).toBeLessThan(55)
    // the legs do push: nearly straight a moment after the feet have left the ground
    expect(Math.min(...now.air.slice(0, 12).map((a) => a.fold))).toBeLessThan(50)
    // comes down on soft knees, no higher over the ground than before
    expect(now.air.at(-1)!.fold).toBeGreaterThan(25)
    expect(now.down.foot).toBeLessThan(plain.down.foot + 0.01)
    expect(now.jolt).toBeLessThan(plain.jolt)
  })

  it.each([['backward', 0, -4], ['to the side', 4, 0], ['at a walk', 0, 1.6]] as const)('%s it is the same jump, and lands without a jolt', (_, vx, vz) => {
    const plain = jump('fire', vx, vz)
    mount()
    const now = jump('fire', vx, vz)
    console.info(`${_}: hands over the neck ${Math.max(...plain.air.map((a) => a.hands)).toFixed(2)} -> ${Math.max(...now.air.map((a) => a.hands)).toFixed(2)} m, sharpest turn ${plain.jolt.toFixed(0)} -> ${now.jolt.toFixed(0)} deg`)
    expect(Math.max(...now.air.map((a) => a.hands))).toBeLessThan(0.05)
    expect(now.top.knee).toBeGreaterThan(55)
    expect(now.jolt).toBeLessThan(plain.jolt * 1.1)
  })

  it('leaves standing, walking, running and a jump out of a run as they are, to the last bit', () => {
    const all = () => {
      const out: number[] = []
      for (const [vz, press] of [[0, -1], [1.6, -1], [9, -1], [9, 50]] as const) {
        const r = new Jumper('fire', 0, vz)
        for (let i = 0; i < 110; i++) { r.tick(i === press); out.push(...r.hero.turns()) }
      }
      return out
    }
    const plain = all()
    mount()
    expect(all()).toEqual(plain)
  })

  it.each([['a blow', { stunned: true }], ['a guard', { blocking: true }], ['a charged move', { charging: true }], ['the second jump', null]] as const)('gives the body up to %s in the air', (_, more) => {
    const ends = () => {
      const r = new Jumper('fire').run(1.2)
      r.tick(true)
      for (let i = 0; i < 14; i++) r.tick()
      for (let i = 0; i < 14; i++) r.tick(more === null && i === 0, more ?? {})
      expect(r.mv.grounded).toBe(false)
      return r.hero.turns()
    }
    const plain = ends()
    mount()
    expect(turned(ends(), plain)).toBeLessThan(2.5)
  })

  it('a jump in the middle of a run to the side brings the arms back to the guard', () => {
    mount()
    const side = jump('fire', 5, 0)
    undo?.()
    undo = undefined
    mount()
    const still = jump('fire')
    expect(Math.abs(side.top.hands - still.top.hands)).toBeLessThan(0.12)
  })

  it('is gone when it is taken out', () => {
    const plain = jump('fire').air.map((a) => a.knee)
    mount()
    expect(jump('fire').air.map((a) => a.knee)).not.toEqual(plain)
    ;(undo as () => void)()
    undo = undefined
    expect(jump('fire').air.map((a) => a.knee)).toEqual(plain)
  })

  it('makes next to no garbage', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const each = () => {
      const r = new Jumper('fire').run(1)
      const go = () => { for (let i = 0; i < 600; i++) r.tick(i % 60 === 0) }
      go()
      let least = Infinity
      for (let n = 0; n < 5; n++) {
        gc()
        const from = process.memoryUsage().heapUsed
        go()
        least = Math.min(least, (process.memoryUsage().heapUsed - from) / 600)
      }
      return least
    }
    const plain = each()
    mount()
    const now = each()
    console.info(`bytes a tick, jumping once a second: ${plain.toFixed(0)} -> ${now.toFixed(0)}`)
    expect(now - plain).toBeLessThan(400)
  })
})
