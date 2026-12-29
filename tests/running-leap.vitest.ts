// A jump out of a run is a leap (src/features/running-leap): the game's own movement rules carry a real fighter's bones, and
// what is measured is what those bones do.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/running-leap/register.ts'
import { LEAP, landingPhase, leadLeg, leapAt, leapShare, PART, PARTS, stageOf } from '../src/features/running-leap/rules.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'

const DT = 1 / 60
const DEG = 180 / Math.PI
const lib = fighter('fire')
let undo: void | (() => void)
afterEach(() => { undo?.(); undo = undefined })
const mount = () => (undo = plugin.mount!({} as FeatureContext))

/** A fighter who runs along +Z at `v` m/s, on the game's own movement. */
class Runner {
  readonly hero = new TestHero(lib, false)
  readonly mv = makeMoveState()
  readonly graph = this.hero.drive.body.graph as FullGraph & { readonly phase: number }
  yaw = 0
  t = 0
  constructor(readonly v: number) {}

  tick(jump = false, more: Partial<CaptainState> = {}, v = this.v, dt = DT): void {
    const { hero, mv } = this
    const it = { wantX: 0, wantZ: v, jump, dodge: false, faceX: 0, faceZ: 1 }
    stepMove(mv, it as Parameters<typeof stepMove>[1], dt)
    const { holder, drive, state } = hero
    holder.position.x += mv.vx * dt
    holder.position.z += mv.vz * dt
    holder.position.y = mv.y
    holder.rotation.y = this.yaw
    holder.updateMatrixWorld(true)
    Object.assign(state, {
      speed: Math.hypot(mv.vx, mv.vz), grounded: mv.grounded, vy: mv.vy, jumped: mv.jumped, doubleJumped: mv.doubleJumped, flipped: mv.flipped,
      landed: mv.landed, landImpact: mv.landImpact, landKind: mv.landKind, landFall: mv.landFall, crouching: mv.crouchT >= 0, height: mv.y,
      blocking: false, stunned: false,
    }, more)
    drive.follow(holder.matrixWorld.elements, dt)
    drive.wish(0, v ? 1 : 0, v > 5)
    drive.update(dt, state)
    holder.updateMatrixWorld(true)
    this.t += dt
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
    const thigh = { l: this.hang('thigh_l', 'calf_l'), r: this.hang('thigh_r', 'calf_r') }
    const lead = thigh.l > thigh.r ? 'l' : 'r'
    const rear = lead === 'l' ? 'r' : 'l'
    const pelvis = this.hero.at('pelvis', true)
    return {
      lead, split: Math.abs(thigh.l - thigh.r), knee: thigh[lead],
      /** the hand across from the leg in front, ahead of the hand on its side (m) */
      arms: this.hero.at(`hand_${rear}`, true).z - this.hero.at(`hand_${lead}`, true).z,
      /** how far apart the hands are, sideways, and how high the upper one is over the neck (m) */
      wide: Math.abs(this.hero.at('hand_l', true).x - this.hero.at('hand_r', true).x),
      hands: Math.max(this.hero.at('hand_l', true).y, this.hero.at('hand_r', true).y) - this.hero.at('neck_01', true).y,
      toes: this.hero.at(`ball_${lead}`, true).z - pelvis.z,
    }
  }
}

/** One jump out of a run that has gone on for `lead` seconds: what the body does in the air, tick by tick. */
function jump(v: number, runUp = 1.5) {
  const r = new Runner(v).run(runUp)
  const air: (ReturnType<Runner['look']> & { vy: number })[] = []
  r.tick(true)
  for (let i = 0; i < 20 && r.mv.grounded; i++) r.tick()
  while (!r.mv.grounded && air.length < 120) {
    air.push({ ...r.look(), vy: r.mv.vy })
    r.tick()
  }
  return { r, air, top: air.reduce((a, b) => (Math.abs(b.vy) < Math.abs(a.vy) ? b : a)) }
}

describe('the rules', () => {
  it('a jump on the spot, at a walk, to the side or backward is no leap', () => {
    expect(leapShare(0, 0)).toBe(0)
    expect(leapShare(1.6, 1.6)).toBe(0)
    expect(leapShare(9, 0)).toBe(0)
    expect(leapShare(9, -9)).toBe(0)
    expect(leapShare(LEAP.speed[1], LEAP.speed[1])).toBe(1)
    expect(leapShare(9, 9)).toBe(1)
  })

  it('goes from the push-off over the top to the ground without a step', () => {
    expect([stageOf(8.2), stageOf(0), stageOf(-20)]).toEqual([0, 1, 2])
    const [a, b] = [new Float64Array(PARTS), new Float64Array(PARTS)]
    leapAt(a, 0)
    for (let s = 0.01; s <= 2.001; s += 0.01) {
      leapAt(b, s)
      for (let i = 0; i < PARTS; i++) expect(Math.abs(b[i] - a[i])).toBeLessThan(1.6)
      a.set(b)
    }
    // the leg in front is under the knee when it lands, never locked or thrown out ahead
    expect(b[PART.leadShin]).toBeLessThan(b[PART.leadThigh])
  })

  it('leads with the leg that would have landed next', () => {
    expect(leadLeg(0.7)).toBe(0)
    expect(leadLeg(0.2)).toBe(1)
    expect(landingPhase(0)).toBeGreaterThan(0.95)
    expect(landingPhase(1)).toBeLessThan(0.5)
  })
})

describe('on a real fighter', () => {
  it.each([5.6, 7.5, 10])('splits the legs and swings the arms against them at %s m/s', (v) => {
    const plain = jump(v).top
    mount()
    const { top, air } = jump(v)
    console.info(`${v} m/s, top of the jump: split ${plain.split.toFixed(0)} -> ${top.split.toFixed(0)} deg, knee ${plain.knee.toFixed(0)} -> ${top.knee.toFixed(0)}, arms ${plain.arms.toFixed(2)} -> ${top.arms.toFixed(2)} m, hands wide ${plain.wide.toFixed(2)} -> ${top.wide.toFixed(2)}, over the neck ${plain.hands.toFixed(2)} -> ${top.hands.toFixed(2)}`)
    expect(top.split).toBeGreaterThan(85)
    expect(top.knee).toBeGreaterThan(55)
    expect(top.arms).toBeGreaterThan(0.35)
    expect(top.hands).toBeLessThan(0.15)
    // one leg leads from the push-off to the ground
    const settled = air.slice(8)
    expect(new Set(settled.map((a) => a.lead)).size).toBe(1)
  })

  it('takes off and lands without a jolt, whatever the stride was at', () => {
    /** the most any bone turns in one tick (degrees), from just before the jump until the run is itself again */
    const worst = (n: number) => {
      const r = new Runner(9).run(1.5 + n * 0.03)
      let was = r.hero.turns()
      let most = 0
      let down = 0
      for (let i = 0; i < 90 && down < 18; i++) {
        r.tick(i === 0)
        const now = r.hero.turns()
        for (let k = 0; k < now.length; k += 4) {
          const d = Math.abs(now[k] * was[k] + now[k + 1] * was[k + 1] + now[k + 2] * was[k + 2] + now[k + 3] * was[k + 3])
          most = Math.max(most, 2 * Math.acos(Math.min(1, d)) * DEG)
        }
        was = now
        if (i > 12 && r.mv.grounded) down++
      }
      return most
    }
    const starts = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
    const plain = Math.max(...starts.map(worst))
    mount()
    const now = Math.max(...starts.map(worst))
    console.info(`the quickest turn of any bone in a tick: ${plain.toFixed(1)} -> ${now.toFixed(1)} deg`)
    expect(now).toBeLessThan(plain * 1.1)
  })

  it('comes down on the leg in front, and the run goes on from there', () => {
    mount()
    for (let n = 0; n < 8; n++) {
      const { r, air } = jump(9, 1.5 + n * 0.04)
      const { lead } = air[air.length - 1]
      const { graph } = r
      expect(graph.state).toBe('loco')
      // (within a tenth of a stride of that foot's own contact)
      const at = lead === 'l' ? 0 : 0.5
      const off = Math.abs(((graph.phase - at + 1.5) % 1) - 0.5)
      expect(off).toBeLessThan(0.1)
    }
  })

  it('the foot that comes down holds its ground', () => {
    /** centimetres a ball of a foot slides while it is down, in the first stand after a jump: the mean of eight */
    const slid = () => {
      let all = 0
      for (let n = 0; n < 8; n++) {
        const { r } = jump(9, 1.5 + n * 0.04)
        const rest = lib.rest.ball
        let was: number[] | null = null
        for (let i = 0; i < 12; i++) {
          const down = (['ball_l', 'ball_r'] as const).map((b) => r.hero.at(b)).map((b) => (b.y < rest + 0.02 ? b.z : NaN))
          if (was) for (const k of [0, 1]) if (down[k] === down[k] && was[k] === was[k]) all += Math.abs(down[k] - was[k]) * 100
          was = down
          r.tick()
        }
      }
      return all / 8
    }
    const plain = slid()
    mount()
    const now = slid()
    console.info(`slide of the landing foot: ${plain.toFixed(1)} -> ${now.toFixed(1)} cm`)
    expect(now).toBeLessThan(3)
  })

  it('leaves the run, a jump on the spot and a jump backward as they are, to the last bit', () => {
    const three = () => {
      const out: number[] = []
      const run = new Runner(9)
      for (let i = 0; i < 90; i++) { run.tick(); out.push(...run.hero.turns()) }
      const hop = new Runner(0)
      for (let i = 0; i < 80; i++) { hop.tick(i === 10); out.push(...hop.hero.turns()) }
      const back = new Runner(6)
      back.yaw = Math.PI
      for (let i = 0; i < 100; i++) { back.tick(i === 50); out.push(...back.hero.turns()) }
      return out
    }
    const plain = three()
    mount()
    expect(three()).toEqual(plain)
  })

  it.each([['a blow', { stunned: true }], ['a guard', { blocking: true }], ['a charged move', { charging: true }]] as const)('gives the body up to %s in the air', (_, more) => {
    const ends = () => {
      const r = new Runner(9).run(1.5)
      r.tick(true)
      for (let i = 0; i < 16; i++) r.tick()
      for (let i = 0; i < 12; i++) r.tick(false, more)
      expect(r.mv.grounded).toBe(false)
      return r.hero.turns()
    }
    const plain = ends()
    mount()
    const now = ends()
    now.forEach((x, i) => expect(Math.abs(x - plain[i])).toBeLessThan(0.02))
  })

  it('is gone when it is taken out', () => {
    const plain = jump(9).r.hero.turns()
    mount()
    expect(jump(9).r.hero.turns()).not.toEqual(plain)
    ;(undo as () => void)()
    undo = undefined
    expect(jump(9).r.hero.turns()).toEqual(plain)
  })

  it('makes next to no garbage', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const each = () => {
      const r = new Runner(9).run(1)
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
