// A parry turns the blow aside (src/features/parry-turns-aside): the exported fighters' real skeletons and clips through the game's
// own MotionDrive, and what is measured is what the bones do.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import type { Vector3 } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/parry-turns-aside/register.ts'
import { TURN, shown, since, snap } from '../src/features/parry-turns-aside/rules.ts'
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

/** A fighter who faces +Z with their guard up and goes ahead at `v` m/s. */
class Fighter {
  readonly hero: TestHero
  parries = 0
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
    Object.assign(state, { speed: v, blocking: true, parries: this.parries, hitSide: 'front', dashT: -1, stunned: false, comboStep: -1 }, more)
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
  parry(more: Partial<CaptainState> = {}): this {
    this.parries++
    return this.tick(more)
  }
  at(name: string): Vector3 {
    return this.hero.at(name, true).clone().sub(this.hero.holder.position)
  }
  /** how far the shoulders are turned away from the foe (degrees) */
  away(): number {
    const [l, r] = [this.at('upperarm_l'), this.at('upperarm_r')]
    return Math.abs(Math.atan2(l.z - r.z, l.x - r.x)) * DEG
  }
}
/** A parry from its first tick on: how fast a hand gets (m/s), how far the chest turns away and the boots stray (m). */
function measure(f: Fighter, seconds = 0.8, more: Partial<CaptainState> = {}) {
  const boots = [f.at('foot_l'), f.at('foot_r')]
  let hands = [f.at('hand_l'), f.at('hand_r')]
  const from = hands
  let [fast, away, stray, wide] = [0, 0, 0, 0]
  for (let i = 0; i < Math.round(seconds / f.dt); i++) {
    if (i) f.tick(more)
    else f.parry(more)
    const now = [f.at('hand_l'), f.at('hand_r')]
    for (const k of [0, 1]) {
      fast = Math.max(fast, now[k].distanceTo(hands[k]) / f.dt)
      wide = Math.max(wide, now[k].distanceTo(from[k]))
      stray = Math.max(stray, f.at(k ? 'foot_r' : 'foot_l').distanceTo(boots[k]))
    }
    hands = now
    away = Math.max(away, f.away())
  }
  return { fast, away, stray, wide }
}

describe('the rules', () => {
  it('sweeps at once, stays, and comes back without a step', () => {
    expect([shown(0), shown(TURN.sweep), shown(TURN.hold), shown(TURN.end)]).toEqual([0, 1, 1, 0])
    expect([snap(0), snap(TURN.sweep), snap(TURN.snap)]).toEqual([0, 1, 0])
    for (let t = 0; t < TURN.end + 0.1; t += 0.001) {
      expect(Math.abs(shown(t + 0.001) - shown(t))).toBeLessThan(0.016)
      expect(Math.abs(snap(t + 0.001) - snap(t))).toBeLessThan(0.012)
    }
    for (const w of [0, 0.2, 0.7, 1]) expect(shown(since(w))).toBeCloseTo(w, 6)
  })
})

describe('on a real fighter', () => {
  it.each(SIDES)('%s: an arm sweeps the blow aside, the chest to the foe and the boots on their spot', (el) => {
    const plain = measure(new Fighter(el))
    mount()
    const now = measure(new Fighter(el))
    const still = new Fighter(el)
    let guard = 0
    for (let i = 0; i < 48; i++) guard = Math.max(guard, still.tick().away())
    const say = (m: typeof now) => `hand ${m.fast.toFixed(0)} m/s, chest ${m.away.toFixed(0)} deg away, boots ${(m.stray * 100).toFixed(0)} cm`
    console.info(`${el}: ${say(plain)} -> ${say(now)}; the hand goes ${(now.wide * 100).toFixed(0)} cm; the guard alone ${guard.toFixed(0)} deg`)
    expect(plain.fast).toBeGreaterThan(20)
    expect(now.fast).toBeLessThan(14)
    expect(now.wide).toBeGreaterThan(0.25)
    // (Gale's guard stands side-on by itself, 71 degrees: a parry turns nobody further away than that)
    expect(now.away).toBeLessThan(Math.max(guard + 1, 55))
    expect(now.away).toBeLessThan(plain.away - 30)
    expect(now.stray).toBeLessThan(0.04)
  })

  it('ends in the guard they would have stood in, to the last bit', () => {
    mount()
    for (const el of SIDES) {
      const blocked = new Fighter(el)
      const parried = new Fighter(el)
      // (a blow on the guard shudders by its strength, so the same one is laid under both)
      const event = parried.hero.drive.body.event.bind(parried.hero.drive.body)
      blocked.hero.drive.body.event({ kind: 'blocked', side: 'front', strength: 0.4 })
      event({ kind: 'blocked', side: 'front', strength: 0.4, parry: true })
      blocked.run(0.2)
      parried.run(0.2)
      expect(parried.hero.turns()).not.toEqual(blocked.hero.turns())
      blocked.run(0.6)
      parried.run(0.6)
      expect(parried.hero.turns()).toEqual(blocked.hero.turns())
    }
  })

  it('sweeps with the arm on the side the blow comes from', () => {
    mount()
    const out = (hitSide: 'left' | 'right') => {
      const f = new Fighter('fire').parry({ hitSide }).run(0.15, { hitSide })
      return [f.at('hand_l').x, -f.at('hand_r').x]
    }
    const [l, r] = [out('left'), out('right')]
    expect(l[0]).toBeGreaterThan(l[1] + 0.15)
    expect(r[1]).toBeGreaterThan(r[0] + 0.15)
  })

  it('leaves the legs of somebody who walks behind their guard to the stride', () => {
    mount()
    const legs = ['pelvis', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r']
    const go = (parry: boolean) => {
      const f = new Fighter('earth', 2)
      f.hero.drive.body.event({ kind: 'blocked', side: 'front', strength: 0.4, parry })
      return Array.from({ length: 40 }, () => { f.tick(); return legs.flatMap((n) => f.at(n).toArray()) }).flat()
    }
    const [a, b] = [go(false), go(true)]
    a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(1e-4))
  })

  it.each([['a strike', { comboStep: 0 }], ['a dash', { dashT: 0.02 }], ['a blow taken', { stunned: true }]] as const)('gives way to %s', (_, more) => {
    mount()
    const ends = (parry: boolean) => {
      const f = new Fighter('earth')
      f.hero.drive.body.event({ kind: 'blocked', side: 'front', strength: 0.4, parry })
      return f.run(0.15).run(TURN.yield + DT, more).hero.turns()
    }
    expect(ends(true)).toEqual(ends(false))
  })

  it('takes a flurry of parries in one flow, and looks the same at 30, 60 and 120 frames a second', () => {
    mount()
    for (const el of SIDES) {
      const f = new Fighter(el).parry().run(0.33)
      expect(measure(f, 0.6, { hitSide: 'right' }).fast).toBeLessThan(14)
      const hands = [30, 60, 120].map((fps) => {
        const g = new Fighter(el, 0, 1 / fps).parry()
        return g.run(0.2 - 1 / fps).at('hand_l')
      })
      for (const h of hands) expect(h.distanceTo(hands[1])).toBeLessThan(0.04)
    }
  })

  it('leaves everybody who does not parry as they are, to the last bit, and gives everything back', () => {
    const all = () => SIDES.flatMap((el) => [0, 1.6, 6, 9].flatMap((v) => new Fighter(el, v).run(0.4, { blocking: v < 5 }).hero.turns()))
    const parried = () => new Fighter('fire').parry().run(0.2).hero.turns()
    const [plain, whirl] = [all(), parried()]
    mount()
    expect(all()).toEqual(plain)
    expect(parried()).not.toEqual(whirl)
    unmount()
    expect(parried()).toEqual(whirl)
  })

  it('makes next to no garbage', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const each = () => {
      const f = new Fighter('fire')
      const go = () => { for (let i = 0; i < 600; i++) i % 40 ? f.tick() : f.parry() }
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
    console.info(`bytes a tick, parrying again and again: ${plain.toFixed(0)} -> ${now.toFixed(0)}`)
    expect(now).toBeLessThan(6000)
    expect(now - plain).toBeLessThan(400)
  })
})
