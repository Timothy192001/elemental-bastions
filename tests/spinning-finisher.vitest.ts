// A blow that turns its fighter right round is seen to: measured on the exported fighters' skeletons and clips, with the plugin
// on and off, beside the features that step into a blow and run into a kick.
import { expect, it } from 'vitest'
import blowsOnTime from '../src/features/blows-on-time/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import runningKicks from '../src/features/running-kicks/register.ts'
import plugin from '../src/features/spinning-finisher/register.ts'
import { SPIN, goesRound, hipTurn, strideHas, turnAt } from '../src/features/spinning-finisher/rules.ts'
import strikeStepIn from '../src/features/strike-step-in/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { COMBOS, COMBO_LAST } from '../src/game/combo.ts'
import { FPS } from '../src/game/motion-clip.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { Legs } from '../src/game/motion-legs.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const ctx = {} as FeatureContext
const put = (on: boolean, beside = true): (() => void) => {
  const offs = [...(beside ? [blowsOnTime, runningKicks] : []), ...(on ? [plugin] : []), ...(beside ? [strikeStepIn] : [])].map((p) => p.mount!(ctx) as () => void)
  return () => offs.reverse().forEach((off) => off())
}
const DEG = 180 / Math.PI

interface Way { from: number; lunge?: number; after?: number }
interface Seen { arms: number; boots: number; turned: number; slid: number; turns: number[][] }
/** The blow thrown while going at `from` m/s, `lunge` until it lands and `after` until it is over; means over six places in the
 *  stride for the slide, the worst of them for the jolts. */
function play(body: Body, on: boolean, { from, lunge = from, after = 0 }: Way, { hz = 60, blow = COMBO_LAST, beside = true, cast = '' } = {}): Seen {
  const off = put(on, beside)
  const { dur, hitAt } = cast ? { dur: 1.1, hitAt: 0.35 } : COMBOS[body][Math.max(0, blow)]
  const o: Seen = { arms: 0, boots: 0, turned: Infinity, slid: 0, turns: [] }
  try {
    for (const phase of [0, 0.1, 0.2, 0.3, 0.4, 0.5]) {
      const h = new TestHero(libs.get(body)!, false)
      h.drive.element = body
      const floor = libs.get(body)!.rest.ball + 0.03
      let v = from
      let z = 0
      let [a, b, was]: number[][][] = [[], [], []]
      let yaw = 0
      let sum = 0
      for (let i = -Math.round((1 + phase) * hz); i < (dur + 0.12) * hz; i++) {
        const t = i / hz
        const striking = !cast && blow >= 0 && i >= 0 && t < dur - 1e-6
        const to = i < 0 ? from : t < hitAt ? lunge : t < dur ? after : from
        v = i === 0 && from === 0 ? lunge : v + Math.max(-42 / hz, Math.min(30 / hz, to - v))
        z += v / hz
        h.holder.position.z = z
        Object.assign(h.state, { speed: v, comboStep: striking ? blow : -1, comboT: striking ? t : 0, comboDur: dur, cast: i === 0 ? cast : '', castLead: hitAt })
        h.drive.wish(0, from ? 1 : 0, from > 6.4)
        h.holder.updateMatrixWorld(true)
        h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
        h.drive.update(1 / hz, h.state)
        h.holder.updateMatrixWorld(true)
        if (i < -2) continue
        o.turns.push([...h.turns()])
        const now = ['upperarm_l', 'upperarm_r', 'hand_l', 'hand_r', 'ball_l', 'ball_r'].map((n) => h.at(n, true).toArray())
        const [l, r] = [h.at('thigh_l', true), h.at('thigh_r', true)]
        const at = Math.atan2(r.x - l.x, r.z - l.z)
        const balls = [h.at('ball_l'), h.at('ball_r')].map((p) => p.toArray())
        if (i >= 0) {
          sum += Math.atan2(Math.sin(at - yaw), Math.cos(at - yaw))
          now.forEach((p, k) => {
            const jolt = Math.hypot(...[0, 1, 2].map((n) => p[n] - 2 * a[k][n] + b[k][n]))
            if (k < 4) o.arms = Math.max(o.arms, jolt)
            else o.boots = Math.max(o.boots, jolt)
          })
          const low = balls.flatMap((p, k) => (p[1] < floor ? [Math.hypot(p[0] - was[k][0], p[2] - was[k][2])] : []))
          if (low.length && t < dur) o.slid += Math.min(...low) / 6
        }
        yaw = at
        b = a
        a = now
        was = balls
      }
      o.turned = Math.min(o.turned, Math.abs(sum) * DEG)
    }
  } finally {
    off()
  }
  return o
}

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('spinning-finisher')
  const drive = MotionDrive.prototype as unknown as { moves: unknown; clipOf: unknown; update: unknown }
  const legs = Legs.prototype as unknown as { hold: unknown; aim: unknown }
  const { moves, update } = drive
  const { hold, aim } = legs
  expect([hold, aim].map((f) => typeof f)).toEqual(['function', 'function'])
  expect(typeof moves).toBe('function')
  expect(typeof drive.clipOf).toBe('function')
  const off = put(true, false)
  expect(drive.moves).not.toBe(moves)
  off()
  expect([drive.moves, drive.update, legs.hold, legs.aim]).toEqual([moves, update, hold, aim])
})

it('finds what it reads and sets of the drive', () => {
  const h = new TestHero(libs.get('water')!, false)
  h.drive.element = 'water'
  Object.assign(h.state, { comboStep: COMBO_LAST, comboT: 0, comboDur: COMBOS.water[COMBO_LAST].dur })
  h.drive.update(1 / 60, h.state)
  // (`legs: false` is the fault: were it true, the game would have mended it and this feature could go)
  expect(h.drive).toMatchObject({ speed: 0, legs: 0, own: { kind: 'combo', legs: false }, show: { clip: 'water.whip.4', legs: 0 } })
})

it('knows a clip that goes right round, whichever way', () => {
  for (const b of BODIES) {
    const lib = libs.get(b)!
    const turn = (role: 'water.whip.4' | 'fire.kick' | 'water.whip.1' | 'fire.jab.l'): Float32Array => hipTurn(lib.get(role).clip, lib.rest)
    expect(goesRound(turn('water.whip.4'))).toBe(true)
    expect(turn('water.whip.4').at(-1)! * DEG).toBeGreaterThan(330)
    expect(turn('fire.kick').at(-1)! * DEG).toBeLessThan(-330)
    expect(goesRound(turn('water.whip.1'))).toBe(false)
    expect(goesRound(turn('fire.jab.l'))).toBe(false)
  }
  const left = Float32Array.of(0, 1, 3, 6)
  const right = left.map((x) => -x)
  for (const t of [-1, 0, 0.5 / FPS, 2 / FPS, 1]) expect(turnAt(right, t)).toBeCloseTo(turnAt(left, t), 6)
  expect(turnAt(left, 1.5 / FPS)).toBeCloseTo(2, 5)
  expect(turnAt(left, 9)).toBe(6)
})

it('has the stride let go before the hips are half round, for good', () => {
  let was = 1
  for (let a = 0; a < 2 * Math.PI; a += 0.05) {
    const has = strideHas(a, 6)
    expect(has).toBeLessThanOrEqual(was)
    if (a >= SPIN.gives[1]) expect(has).toBe(0)
    was = has
  }
  expect(strideHas(0, 6)).toBe(1)
  expect(strideHas(0, SPIN.going[0])).toBe(0)
  expect(SPIN.gives[1]).toBeLessThan(Math.PI)
})

const WAYS: Record<string, Way> = {
  'stepping in at 2 m/s': { from: 0, lunge: 2 },
  'thrown at a foe at 8 m/s': { from: 0, lunge: 8 },
  'at a walk': { from: 2, after: 1 },
  'at a run': { from: 5.2, after: 2.1 },
  'at a sprint': { from: 8, after: 3 },
}
for (const [name, way] of Object.entries(WAYS)) for (const hz of [30, 60, 120])
  it(`Tide's finisher, ${name}, ${hz} Hz: right round, without a snap of the arms`, () => {
    const was = play('water', false, way, { hz })
    const now = play('water', true, way, { hz })
    expect(was.turned, 'the fault: it never got round').toBeLessThan(60)
    expect(now.turned).toBeGreaterThan(320)
    // (what is left is the spin's own speed, as in the blow thrown standing still, which always was whole. At 30 Hz a tick of
    // that goes as far as the snap did)
    expect(now.arms).toBeLessThan(play('water', false, { from: 0 }, { hz }).arms * 1.3)
    if (hz >= 60) expect(now.arms).toBeLessThan(was.arms * 0.5)
    expect(now.boots).toBeLessThan(was.boots * (hz >= 60 ? 1 : 1.2))
    expect(now.slid).toBeLessThan(was.slid)
  })

// the charged finisher, and what the other elements throw with their whole body
for (const [body, cast, clip] of [['water', 'Kata_Chop', 'water.whip.4'], ['fire', 'Melee_Hook', 'fire.arc.l'], ['earth', 'Kata_LiftThrow', 'earth.boulder']] as const)
  it(`${clip} thrown as a cast: right round, stepped and not slid`, () => {
    for (const way of [{ from: 0, lunge: 4.4, after: 1.5 }, { from: 5.2, after: 5.2 }, { from: 8, after: 8 }]) {
      const was = play(body, false, way, { cast })
      const now = play(body, true, way, { cast })
      expect(now.turned).toBeGreaterThan(320)
      expect(now.arms).toBeLessThan(0.3)
      if (way.from) {
        expect(was.arms, 'the fault').toBeGreaterThan(0.6)
        // (the stride before and after it counts too: about 1.5 cm a tick by this measure)
        expect(now.slid).toBeLessThan(was.slid * 0.75)
      }
    }
  })

it('leaves every other blow, and a body without one, as they are', () => {
  const same = (body: Body, way: Way, blow: number): void =>
    expect(play(body, true, way, { blow }).turns, `${body} ${blow}`).toEqual(play(body, false, way, { blow }).turns)
  for (const body of BODIES) {
    for (const from of [0, 1.6, 5, 8]) same(body, { from, after: from }, -1)
    for (const cast of ['Kata_Palm', 'Kata_Cannon', 'Kata_SpinKick']) expect(play(body, true, { from: 5 }, { cast }).turns, `${body} ${cast}`).toEqual(play(body, false, { from: 5 }, { cast }).turns)
    for (let blow = 0; blow <= COMBO_LAST; blow++) if (body !== 'water' || blow < COMBO_LAST) same(body, { from: 5, after: 2 }, blow)
  }
  // standing still it always went right round
  same('water', { from: 0 }, COMBO_LAST)
})

it('leaves no more garbage a tick than the game does', () => {
  const v8 = process.getBuiltinModule('node:v8') as typeof import('node:v8')
  const vm = process.getBuiltinModule('node:vm') as typeof import('node:vm')
  v8.setFlagsFromString('--expose-gc')
  const gc = vm.runInNewContext('gc') as () => void
  const perTick = (on: boolean): number => {
    const off = put(on)
    const h = new TestHero(libs.get('water')!, false)
    h.drive.element = 'water'
    let i = 0
    // one charged finisher after another, on the run
    const tick = (): void => {
      h.holder.position.z += 5 / 60
      h.state.speed = 5
      h.state.cast = i++ % 80 === 0 ? 'Kata_Chop' : ''
      h.state.castLead = 0.35
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
      h.drive.update(1 / 60, h.state)
    }
    for (let n = 0; n < 1600; n++) tick()
    let best = Infinity
    for (let round = 0; round < 5; round++) {
      gc()
      const was = process.memoryUsage().heapUsed
      for (let n = 0; n < 320; n++) tick()
      best = Math.min(best, (process.memoryUsage().heapUsed - was) / 320)
    }
    off()
    return best
  }
  // (the first runs of all make more, with the plugin or without)
  perTick(true)
  perTick(false)
  const [was, now] = [perTick(false), perTick(true)]
  console.log(`bytes a tick: ${was.toFixed(0)} without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now).toBeLessThan(was + 300)
})

it('does without the features beside it', () => {
  expect(play('water', true, WAYS['stepping in at 2 m/s'], { beside: false }).turned).toBeGreaterThan(320)
  expect(play('water', true, WAYS['at a run'], { beside: false }).turned).toBeGreaterThan(320)
})
