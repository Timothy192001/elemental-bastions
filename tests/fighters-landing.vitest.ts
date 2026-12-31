// A fighter's landing (src/features/fighters-landing): the game's own movement rules carry a real fighter's bones, and what is
// measured is what those bones do.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/fighters-landing/register.ts'
import { fallOf, LAND, landForce, landShare, sinkAt } from '../src/features/fighters-landing/rules.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { landingDepth, landingTime } from '../src/game/body-physics.ts'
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
  constructor(readonly el: string, readonly vx = 0, public vz = 0) {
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
      speed: Math.sqrt(mv.vx ** 2 + mv.vz ** 2), grounded: mv.grounded, vy: mv.vy, jumped: mv.jumped, doubleJumped: mv.doubleJumped, flipped: mv.flipped,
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
}

const turned = (a: number[], b: number[]) => {
  let most = 0
  for (let k = 0; k < a.length; k += 4) {
    const d = Math.abs(a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3])
    most = Math.max(most, 2 * Math.acos(Math.min(1, d)) * DEG)
  }
  return most
}

/** What the body looks like now (m over its own ground, degrees). */
const look = (r: Jumper) => {
  const at = (n: string) => r.hero.at(n, true)
  const [hips, neck, head] = [at('pelvis'), at('neck_01'), at('Head')]
  const fold = (s: 'l' | 'r') => {
    const u = at(`calf_${s}`).sub(at(`thigh_${s}`)).normalize()
    return Math.acos(Math.min(1, u.dot(at(`foot_${s}`).sub(at(`calf_${s}`)).normalize()))) * DEG
  }
  return {
    hips: hips.y, head: head.y, lean: Math.atan2(neck.z - hips.z, neck.y - hips.y) * DEG,
    hands: Math.max(at('hand_l').y, at('hand_r').y) - neck.y, low: Math.min(at('hand_l').y, at('hand_r').y),
    fold: Math.max(fold('l'), fold('r')),
    balls: [at('ball_l'), at('ball_r')],
  }
}

/** A jump and `after` seconds of its landing, tick by tick. */
function land(el: string, vx = 0, vz = 0, dt = DT, after = 0.9) {
  const r = new Jumper(el, vx, vz)
  const go = (press = false) => r.tick(press, {}, dt)
  for (let i = 0; i < 1.2 / dt; i++) go()
  const stood = look(r)
  go(true)
  for (let i = 0; i < 1 / dt && r.mv.grounded; i++) go()
  while (!r.mv.grounded) go()
  const seen: ReturnType<typeof look>[] = []
  let was = r.hero.turns()
  let jolt = 0
  for (let i = 0; i < after / dt; i++) {
    seen.push(look(r))
    go()
    const now = r.hero.turns()
    jolt = Math.max(jolt, turned(was, now) * (DT / dt))
    was = now
  }
  const least = (of: 'hips' | 'head' | 'hands' | 'low') => Math.min(...seen.map((s) => s[of]))
  const most = (of: 'lean' | 'fold') => Math.max(...seen.map((s) => s[of]))
  /** how far a boot goes over the ground once it stands (m) */
  const from = seen[Math.round(0.1 / dt)].balls
  const slide = Math.max(...seen.slice(Math.round(0.1 / dt)).map((s) => Math.max(...s.balls.map((b, i) => Math.sqrt((b.x - from[i].x) ** 2 + (b.z - from[i].z) ** 2)))))
  const up = seen.findIndex((s, i) => i * dt > 0.12 && s.hips > stood.hips - 0.03) * dt
  return { stood, seen, jolt, slide, up, hips: least('hips'), head: least('head'), hands: least('hands'), low: least('low'), lean: most('lean'), fold: most('fold'), end: r.hero.turns() }
}

describe('the rules', () => {
  it('is whole for a jump, gone for a long fall, and nothing on the run', () => {
    const share = (fall: number, quick = 1) => landShare(landingDepth(fall), landingTime(fall) * quick)
    expect([share(3.5), share(8), share(LAND.fall[0])]).toEqual([1, 1, 1])
    expect([share(LAND.fall[1]), share(30)]).toEqual([0, 0])
    expect(share(13)).toBeGreaterThan(share(14))
    for (let fall = 0; fall < 20; fall += 0.5) expect(share(fall, 0.62)).toBe(0)
    for (let fall = 3.5; fall < 15; fall += 0.5) expect(fallOf(landingDepth(fall))).toBeCloseTo(fall, 6)
  })

  it('goes down at once and comes up without a step', () => {
    const time = landingTime(LAND.full) * LAND.time
    expect([sinkAt(-0.02, time), sinkAt(LAND.sink, time), sinkAt(time, time)]).toEqual([LAND.soft, 1, 0])
    for (let t = -0.02; t < time + 0.1; t += 0.002) {
      expect(Math.abs(sinkAt(t + 0.002, time) - sinkAt(t, time))).toBeLessThan(0.03)
      if (t > LAND.sink) expect(sinkAt(t + 0.002, time)).toBeLessThanOrEqual(sinkAt(t, time))
    }
    // a step down from a kerb is not a jump's landing, and a stride has the legs to itself
    expect(landForce(landingDepth(3.5), 0)).toBeLessThan(0.5)
    expect([landForce(landingDepth(LAND.full), 0), landForce(1, 1)]).toEqual([1, 0])
  })
})

describe('on a real fighter', () => {
  it.each(SIDES)('%s: the knees give, the guard and the eyes stay up', (el) => {
    const plain = land(el)
    mount()
    const now = land(el)
    const tell = (l: typeof now) => `hips ${(100 * (l.stood.hips - l.hips)).toFixed(0)} cm down, head ${(100 * (l.stood.head - l.head)).toFixed(0)}, lower hand ${(100 * (l.stood.low - l.low)).toFixed(0)}, knee ${l.fold.toFixed(0)} deg, chest ${l.lean.toFixed(0)} deg, up again after ${l.up.toFixed(2)} s, sharpest turn ${l.jolt.toFixed(0)} deg`
    console.info(`${el}: ${tell(plain)}\n ->   ${tell(now)}`)
    // it is still a landing, and no sitting down
    expect(now.stood.hips - now.hips).toBeGreaterThan(0.08)
    expect(now.stood.hips - now.hips).toBeLessThan((plain.stood.hips - plain.hips) * 0.65)
    expect(now.fold).toBeLessThan(plain.fold - 8)
    // the hands stay by the chest, whatever the body does
    expect(now.stood.hands - now.hands).toBeLessThan(0.04)
    expect(plain.stood.low - plain.low).toBeGreaterThan(0.25)
    expect(now.stood.low - now.low).toBeLessThan(0.2)
    // the chest comes over the front knee
    expect(now.lean).toBeGreaterThan(now.stood.lean + 8)
    expect(now.lean).toBeLessThan(28)
    // boots stand, nothing jumps, and it takes no longer
    expect(now.slide).toBeLessThan(0.02)
    expect(now.jolt).toBeLessThan(plain.jolt * 1.2)
    expect(now.up).toBeLessThan(plain.up + 0.05)
    // and it ends in the same stance
    expect(turned(now.end, plain.end)).toBeLessThan(1.5)
  })

  it('is the same landing at 30 and at 120 frames a second', () => {
    mount()
    const [slow, mid, fast] = [1 / 30, DT, 1 / 120].map((dt) => land('fire', 0, 0, dt))
    for (const l of [slow, fast]) {
      expect(Math.abs(l.hips - mid.hips)).toBeLessThan(0.04)
      expect(Math.abs(l.lean - mid.lean)).toBeLessThan(4)
      expect(l.slide).toBeLessThan(0.02)
    }
  })

  it('leaves standing, walking, running and every landing on the run as they are, to the last bit', () => {
    const all = () => {
      const out: number[] = []
      for (const [vx, vz, press] of [[0, 0, -1], [0, 1.6, -1], [0, 9, -1], [0, 9, 50], [4, 0, 50], [0, -4, 50]] as const) {
        const r = new Jumper('fire', vx, vz)
        for (let i = 0; i < 130; i++) { r.tick(i === press); out.push(...r.hero.turns()) }
      }
      return out
    }
    const plain = all()
    mount()
    expect(all()).toEqual(plain)
  })

  it('leaves the hero at home as they are', () => {
    const home = () => {
      const r = new Jumper('fire')
      const out: number[] = []
      for (let i = 0; i < 130; i++) { r.tick(i === 40, { calm: true, foeDist: Infinity }); out.push(...r.hero.turns()) }
      return out
    }
    const plain = home()
    mount()
    expect(home()).toEqual(plain)
  })

  it.each([['a guard', { blocking: true }], ['a blow', { stunned: true }], ['nothing but the stick', null]] as const)('gives way to %s without a jolt', (_, more) => {
    const go = () => {
      const r = new Jumper('fire').run(1.2)
      r.tick(true)
      for (let i = 0; i < 60 && r.mv.grounded; i++) r.tick()
      while (!r.mv.grounded) r.tick()
      for (let i = 0; i < 5; i++) r.tick()
      // (`vz` is the stick: they set off out of the landing)
      if (!more) r.vz = 5
      let was = r.hero.turns()
      let jolt = 0
      let hips = Infinity
      for (let i = 0; i < 40; i++) {
        r.tick(false, more ?? {})
        const now = r.hero.turns()
        jolt = Math.max(jolt, turned(was, now))
        hips = Math.min(hips, look(r).hips)
        was = now
      }
      return { jolt, hips }
    }
    const plain = go()
    mount()
    const now = go()
    expect(now.jolt).toBeLessThan(Math.max(20, plain.jolt * 1.15))
    // the old crouch does not come back in half way
    expect(now.hips).toBeGreaterThan(plain.hips - 0.01)
  })

  it('is gone when it is taken out', () => {
    const plain = land('fire').hips
    mount()
    expect(land('fire').hips).not.toBe(plain)
    ;(undo as () => void)()
    undo = undefined
    expect(land('fire').hips).toBe(plain)
  })

  it('makes next to no garbage', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const each = () => {
      const r = new Jumper('fire').run(1)
      const go = () => { for (let i = 0; i < 600; i++) r.tick(i % 75 === 0) }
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
    console.info(`bytes a tick, one jump after another: ${plain.toFixed(0)} -> ${now.toFixed(0)}`)
    expect(now - plain).toBeLessThan(400)
    expect(now).toBeLessThan(6000)
  })
})
