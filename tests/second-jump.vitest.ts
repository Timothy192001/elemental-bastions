// The second jump (src/features/second-jump): the game's own movement rules carry a real fighter's bones, and what is
// measured is what those bones do.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/second-jump/register.ts'
import { fallShare, PART, PARTS, SECOND, secondAt, stageOf, strideShare } from '../src/features/second-jump/rules.ts'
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

/** A jump and, `after` ticks into the air, the second one: what the body does from there on, and the quickest turn of any bone
 *  until it stands again. */
function second(el: string, vx = 0, vz = 0, after = 18, dt = DT) {
  const r = new Jumper(el, vx, vz)
  for (let t = 0; t < 1.2; t += dt) r.tick(false, {}, dt)
  const air: (ReturnType<Jumper['look']> & { vy: number })[] = []
  let was = r.hero.turns()
  let jolt = 0
  const tick = (press = false) => {
    r.tick(press, {}, dt)
    const now = r.hero.turns()
    jolt = Math.max(jolt, turned(was, now))
    was = now
  }
  tick(true)
  for (let i = 0; i < 40 && r.mv.grounded; i++) tick()
  for (let i = 0; i < Math.round((after * DT) / dt); i++) tick()
  jolt = 0
  tick(true)
  expect(r.mv.doubleJumped).toBe(true)
  while (!r.mv.grounded && air.length < 400) {
    air.push({ ...r.look(), vy: r.mv.vy })
    tick()
  }
  const down = r.look()
  for (let i = 0; i < 40; i++) tick()
  return { r, air, down, jolt, top: air.reduce((a, b) => (Math.abs(b.vy) < Math.abs(a.vy) ? b : a)) }
}
type Second = ReturnType<typeof second>
/** once the legs have come into it, until the ground is near */
const aloft = (j: Second) => j.air.filter((a) => a.vy < 6 && a.vy > -11)
const most = (j: Second, of: 'arms' | 'hands') => Math.max(...j.air.map((a) => a[of]))

describe('the rules', () => {
  it('goes from the step off over the top to the ground without a step', () => {
    expect([stageOf(9.4), stageOf(0), stageOf(-SECOND.falling), stageOf(-30)]).toEqual([0, 1, 2, 3])
    expect([fallShare(9), fallShare(-16), fallShare(-30)]).toEqual([1, 1, 0])
    expect([strideShare(-5), strideShare(0), strideShare(1.6), strideShare(9)]).toEqual([0, 0, 0, 1])
    const [a, b] = [new Float64Array(PARTS), new Float64Array(PARTS)]
    for (const [stride, back] of [[0, 0], [0, 1], [0.5, 0], [1, 0]]) {
      secondAt(a, 0, stride, back)
      for (let s = 0.01; s <= 3.001; s += 0.01) {
        secondAt(b, Math.min(3, s), stride, back)
        for (let i = 0; i < PARTS; i++) expect(Math.abs(b[i] - a[i])).toBeLessThan(1.6)
        // a knee never folds the wrong way
        expect(b[PART.kneeShin]).toBeLessThan(b[PART.kneeThigh])
        expect(b[PART.pushShin]).toBeLessThan(b[PART.pushThigh])
        a.set(b)
      }
    }
  })
})

describe('on a real fighter', () => {
  it.each(SIDES)('%s: a step up, one knee driving, instead of both legs folded side by side', (el) => {
    const least = (j: Second) => Math.min(...aloft(j).map((a) => a.split))
    const plain = second(el)
    mount()
    const now = second(el)
    console.info(`${el}: thighs apart at least ${least(plain).toFixed(0)} -> ${least(now).toFixed(0)} deg, hands over the neck ${most(plain, 'hands').toFixed(2)} -> ${most(now, 'hands').toFixed(2)} m, sharpest turn of a bone ${plain.jolt.toFixed(0)} -> ${now.jolt.toFixed(0)} deg, foot over the ground at contact ${plain.down.foot.toFixed(3)} -> ${now.down.foot.toFixed(3)} m`)
    expect(least(now)).toBeGreaterThan(28)
    expect(least(now)).toBeGreaterThan(least(plain) + 8)
    expect(now.top.knee).toBeGreaterThan(65)
    // comes down on soft knees, no higher over the ground than before
    expect(now.air.at(-1)!.fold).toBeGreaterThan(25)
    expect(now.down.foot).toBeLessThan(plain.down.foot + 0.03)
    expect(now.jolt).toBeLessThan(Math.max(plain.jolt * 1.1, 30))
  })

  it.each([['backward', 0, -4], ['to the side', 5, 0], ['at a run', 0, 7], ['at a sprint', 0, 9.5]] as const)('%s it lands without a jolt', (what, vx, vz) => {
    for (const el of SIDES) {
      const plain = second(el, vx, vz)
      mount()
      const now = second(el, vx, vz)
      undo?.()
      undo = undefined
      console.info(`${el} ${what}: thighs apart at the top ${plain.top.split.toFixed(0)} -> ${now.top.split.toFixed(0)} deg, sharpest turn ${plain.jolt.toFixed(0)} -> ${now.jolt.toFixed(0)} deg, foot at contact ${plain.down.foot.toFixed(3)} -> ${now.down.foot.toFixed(3)} m`)
      expect(now.top.split).toBeGreaterThan(vz > 3 ? 80 : 45)
      expect(now.jolt).toBeLessThan(Math.max(plain.jolt * 1.1, 30))
      expect(now.down.foot).toBeLessThan(plain.down.foot + 0.03)
    }
  })

  it.each([['at once', 2], ['at the top', 18], ['late, on the way down', 30]] as const)('pressed %s it is the same jump', (_, after) => {
    const plain = second('fire', 0, 0, after)
    mount()
    const now = second('fire', 0, 0, after)
    expect(now.top.knee).toBeGreaterThan(60)
    expect(now.top.split).toBeGreaterThan(45)
    expect(now.jolt).toBeLessThan(Math.max(plain.jolt * 1.1, 30))
  })

  it('looks the same at 30, 60 and 120 frames a second', () => {
    mount()
    const at = [30, 60, 120].map((f) => second('fire', 0, 0, 18, 1 / f).top)
    for (const t of at) {
      expect(Math.abs(t.knee - at[1].knee)).toBeLessThan(5)
      expect(Math.abs(t.split - at[1].split)).toBeLessThan(6)
    }
  })

  it('drives up the leg that trailed in the first jump', () => {
    mount()
    for (const vz of [0, 9]) {
      const r = new Jumper('fire', 0, vz).run(1.2)
      r.tick(true)
      for (let i = 0; i < 18; i++) r.tick()
      const was = r.hang('thigh_l', 'calf_l') - r.hang('thigh_r', 'calf_r')
      r.tick(true)
      for (let i = 0; i < 16; i++) r.tick()
      const now = r.hang('thigh_l', 'calf_l') - r.hang('thigh_r', 'calf_r')
      expect(Math.sign(now)).toBe(-Math.sign(was))
    }
  })

  it('leaves standing, walking, running, a first jump and the first jump of a run as they are, to the last bit', () => {
    const all = () => {
      const out: number[] = []
      for (const [vz, press] of [[0, 50], [1.6, -1], [9, -1], [9, 50], [-4, 50]] as const) {
        const r = new Jumper('fire', 0, vz)
        for (let i = 0; i < 110; i++) { r.tick(i === press); out.push(...r.hero.turns()) }
      }
      return out
    }
    const plain = all()
    mount()
    expect(all()).toEqual(plain)
  })

  it.each([['a blow', { stunned: true }], ['a guard', { blocking: true }], ['a charged move', { charging: true }], ['the flip', null]] as const)('gives the body up to %s in the air', (_, more) => {
    const ends = () => {
      const r = new Jumper('fire').run(1.2)
      r.tick(true)
      for (let i = 0; i < 14; i++) r.tick()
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

  it('is gone when it is taken out', () => {
    const plain = second('fire').air.map((a) => a.knee)
    mount()
    expect(second('fire').air.map((a) => a.knee)).not.toEqual(plain)
    ;(undo as () => void)()
    undo = undefined
    expect(second('fire').air.map((a) => a.knee)).toEqual(plain)
  })

  it('makes next to no garbage', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const each = () => {
      const r = new Jumper('fire').run(1)
      const go = () => { for (let i = 0; i < 600; i++) r.tick(i % 100 === 0 || i % 100 === 24) }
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
    console.info(`bytes a tick, jumping twice every 1.7 seconds: ${plain.toFixed(0)} -> ${now.toFixed(0)}`)
    expect(now - plain).toBeLessThan(400)
  })
})
