// Who runs through a skill keeps running (src/features/skill-keeps-stride): the game's own rules carry the exported fighters
// through every skill that leaves them their walk, the drive is told what the game tells it (that the stick is let go of while a
// skill has the feet), and the bones are measured with the plugin on and off. (Some of the game's files carry an older name.)
import { afterAll, beforeAll, expect, it } from 'vitest'
import footwork from '../src/features/duel-sidestep-footwork/register.ts'
import reversals from '../src/features/fighting-reversals/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import kicks from '../src/features/running-kicks/register.ts'
import plugin from '../src/features/skill-keeps-stride/register.ts'
import { runsOn } from '../src/features/skill-keeps-stride/rules.ts'
import stepIn from '../src/features/strike-step-in/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { carryFighter, newBendFighter as newMover, newCarry, stepFighter } from '../src/game/bending-fight.ts'
import { BEND_KITS as KITS, BEND_MOVES as SKILLS, clipAt, frameTime, type BendMoveId as Skill } from '../src/game/bending-moves.ts'
import { newBendWorld as newField } from '../src/game/bending-world.ts'
import { press, released } from '../src/game/bending.ts'
import type { CaptainState } from '../src/game/captain.ts'
import { COMBOS } from '../src/game/combo.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { bookFrom, planClip, type PlanClip } from '../src/game/motion-plans.ts'
import { EXTRAS, ROLES, type ExtraId } from '../src/game/motion-roles.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const NAMES = { fire: 'Flame', water: 'Tide', earth: 'Stone', air: 'Gale' }
const WAYS = { ahead: [0, 1], aside: [1, 0], 'the other side': [-1, 0], back: [0, -1] } as const
type Way = keyof typeof WAYS
/** a fighter's walk in a match (m/s) */
const WALK = 5.2
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
/** when in each skill what happens, on the clips this body plays */
const books = new Map(BODIES.map((b) => {
  const lib = libs.get(b)!
  const clips: PlanClip[] = [
    ...ROLES.filter((r) => lib.real(r.id)).map((r) => ({ ...planClip(lib.get(r.id)), role: r.id })),
    ...(Object.keys(EXTRAS) as ExtraId[]).flatMap((e) => { const m = lib.extra(e); return m ? [{ ...planClip(m), extra: e }] : [] }),
  ]
  return [b, bookFrom(clips).book]
}))
/** the skills a fighter walks under, but for the glider: that one is in the air */
const walked = (body: Body): Skill[] => KITS[body].order.filter((id) => SKILLS[id].stride && id !== 'air-glide')
/** ... whose own rush or steps carry the body as well: the run is only a part of it */
const RUSHES: readonly Skill[] = ['tidal-rush', 'fire-barrage']

const mount = (p: typeof plugin): (() => void) => p.mount!({} as FeatureContext) as () => void
let others: (() => void)[] = []
beforeAll(() => { others = [footwork, reversals, kicks, stepIn].map(mount) })
afterAll(() => others.reverse().forEach((off) => off()))

interface Tick { balls: number[][]; up: number[]; turns: number[]; hips: number; v: number }
interface Asked { hz?: number; phase?: number; pace?: number; from?: number; calm?: boolean; more?: (s: CaptainState, t: number) => void; stop?: number }
/** A second and a bit of walking one way, then `skill` (null: none) with the stick held on. Rows from two ticks before it to its end. */
function play(body: Body, on: boolean, skill: Skill | null, way: Way, { hz = 60, phase = 0, pace = WALK, from = pace, calm = false, more, stop = 9 }: Asked = {}): Tick[] {
  const off = on ? mount(plugin) : () => {}
  try {
    const lib = libs.get(body)!
    const h = new TestHero(lib, calm)
    h.drive.element = body
    if (!calm) h.state.foeDist = 4
    const f = newMover(1, 0, books.get(body)!)
    const field = newField(1)
    const carry = newCarry()
    const [dx, dz] = WAYS[way]
    const dt = 1 / hz
    const rows: Tick[] = []
    let [x, z] = [0, 0]
    let [vx, vz] = [dx * from, dz * from]
    for (let i = -Math.round((1.1 + phase) * hz); i < 4 * hz; i++) {
      const t = i / hz
      if (i === 0 && skill) press(f.state, skill)
      const push = t < stop && (i < 0 ? from > 0 : true) ? 1 : 0
      Object.assign(f.body, { x, z })
      if (stepFighter(field, f, dt, { grounded: true, stun: 0, live: true }, 0, [f.body]).started) [f.walkX, f.walkZ] = [vx, vz]
      const c = carryFighter(field, f, dt, dx * push, dz * push, null, carry)
      const st = f.state
      if (i > 2 && (skill ? !st.id || released(st) : t > 0.6)) break
      const own = i < 0 ? from : pace
      ;[vx, vz] = c.free ? [dx * own * push, dz * own * push] : [c.vx, c.vz]
      x += vx * dt
      z += vz * dt
      h.holder.position.set(x, Math.max(0, carry.y), z)
      h.holder.rotation.y = st.id ? st.yaw + f.spin : 0
      const v = Math.hypot(vx, vz)
      const at = st.id && st.plan ? clipAt(st.plan, st.frame, st.mirrored) : null
      Object.assign(h.state, { speed: v, bend: at && { clip: at.clip, t: frameTime(at.frame), serial: st.serial, lift: 0, legs: f.legs } })
      more?.(h.state, t)
      // (game.ts `tellWish`: a move that has the feet leaves no wish)
      const wish = c.free ? push : 0
      h.drive.wish(dx * wish, dz * wish, v > 6.4)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, dt)
      h.drive.update(dt, h.state)
      h.holder.updateMatrixWorld(true)
      if (i < -2) continue
      const balls = [h.at('ball_l'), h.at('ball_r')]
      rows.push({
        balls: balls.map((b) => b.toArray()), up: balls.map((b) => b.y - lib.rest.ball), v,
        turns: h.turns(), hips: h.at('pelvis').y - Math.max(0, carry.y),
      })
    }
    return rows
  } finally {
    off()
  }
}
const most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), -Infinity)
const gap = (a: number[], b: number[]): number => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0))
const apart = (a: number[], b: number[]): number => most(a.map((x, i) => Math.abs(x - b[i])))
/** metres the boots go along the floor (no more than 2.5 cm up, faster than 0.5 m/s), and metres the body goes */
function slid(r: Tick[], hz: number): [number, number] {
  let [s, w] = [0, 0]
  for (let i = 2; i < r.length; i++) {
    w += r[i].v / hz
    for (const k of [0, 1]) {
      const go = Math.hypot(r[i].balls[k][0] - r[i - 1].balls[k][0], r[i].balls[k][2] - r[i - 1].balls[k][2])
      if (r[i].up[k] < 0.025 && go * hz > 0.5) s += go
    }
  }
  return [s, w]
}
/** how far a boot is from where its own way of the last two ticks would have it, at worst (m) */
const jolt = (r: Tick[]): number => most(r.slice(2).flatMap((x, i) => [0, 1].map((k) => gap(x.balls[k], r[i + 1].balls[k].map((n, q) => 2 * n - r[i].balls[k][q])))))
const PHASES = [0, 0.13, 0.26, 0.39]
/** Over some skills and four places of the stride: the share of the way the boots slide, how far the hips sink (m), the hardest jolt. */
function sum(body: Body, on: boolean, skills: readonly (Skill | null)[], way: Way, asked: Asked = {}): { slide: number; sink: number; jolt: number } {
  let [s, w, j, sink] = [0, 0, 0, 0]
  for (const id of skills) for (const phase of PHASES) {
    const rows = play(body, on, id, way, { ...asked, phase })
    const [a, b] = slid(rows, asked.hz ?? 60)
    s += a
    w += b
    j = Math.max(j, jolt(rows))
    sink = Math.max(sink, rows[0].hips - Math.min(...rows.map((r) => r.hips)))
  }
  return { slide: s / w, sink, jolt: j }
}

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('skill-keeps-stride')
  const drive = MotionDrive.prototype as unknown as { moves: unknown }
  const { moves } = drive
  expect(typeof moves).toBe('function')
  const off = mount(plugin)
  expect(drive.moves).not.toBe(moves)
  off()
  expect(drive.moves).toBe(moves)
  // what it reads by name
  expect(new TestHero(libs.get('fire')!, false).drive).toMatchObject({ own: null, input: { move: null, y: 0 }, place: { wishX: 0, wishZ: 0, vx: 0, vz: 0, yaw: 0 } })
})

it('knows who runs on under a skill', () => {
  expect(runsOn(true, false, 0.14, 0, 0, 5, true, 0), 'thrown on the run').toBe(true)
  expect(runsOn(false, true, 1, 1, 0, 1, true, 0), 'and on through it').toBe(true)
  expect(runsOn(true, false, 0, 0, 0, 5, true, 0), 'a skill that plants the feet').toBe(false)
  expect(runsOn(true, false, 0.14, 0, 0, 0.8, true, 0), 'from a stand').toBe(false)
  expect(runsOn(false, false, 1, 1, 0, 5, true, 0), 'they set off in the middle of it').toBe(false)
  expect(runsOn(false, true, 0.86, 1, 0, 5, true, 0), 'it takes the legs back').toBe(false)
  expect(runsOn(true, true, 0.14, 1, 0, 5, true, 0), 'one skill after another').toBe(true)
  expect(runsOn(false, true, 1, 1, 0, 0.5, true, 0), 'they stand').toBe(false)
  expect(runsOn(true, false, 0.14, 0, 0, 11.8, true, 0), 'Gale at a full sprint').toBe(true)
  expect(runsOn(false, true, 1, 1, 0, 18, true, 0), 'rushed along').toBe(false)
  expect(runsOn(false, true, 1, 1, 0, 5, false, 0), 'off the ground').toBe(false)
  expect(runsOn(false, true, 1, 1, 0, 5, true, 1.5), 'on the glider').toBe(false)
  expect(runsOn(true, false, 0.14, 0, 4, 0, true, 0), 'circling').toBe(false)
  expect(runsOn(true, false, 0.14, 0, 0, -4, true, 0), 'backing off').toBe(false)
  // (39 degrees off: too much to begin with, not too much to go on)
  expect([true, false].map((began) => runsOn(began, true, 1, 1, 3.2, 3.9, true, 0))).toEqual([false, true])
})

for (const body of BODIES)
  it(`${NAMES[body]}: runs through a skill instead of being dragged along in a crouch`, () => {
    const all = walked(body)
    const calm = all.filter((id) => !RUSHES.includes(id))
    for (const [what, asked] of [['out of a sprint', { from: body === 'air' ? 11.5 : 9.1 }], ['out of a run', {}]] as [string, Asked][]) {
      const [was, now] = [false, true].map((on) => sum(body, on, calm, 'ahead', asked))
      console.log(`${NAMES[body]}, ${what}: boots slide ${Math.round(was.slide * 100)} -> ${Math.round(now.slide * 100)}% of the way, the hips sink ${Math.round(was.sink * 100)} -> ${Math.round(now.sink * 100)} cm, hardest jolt ${Math.round(was.jolt * 100)} -> ${Math.round(now.jolt * 100)} cm`)
      expect(now.slide, what).toBeLessThan(was.slide * 0.65)
      expect(now.sink, what).toBeLessThan(was.sink * 0.8)
      // (a boot of Gale's at 11.5 m/s has 40 cm a frame to go: in the built game it is 26 cm, with and without)
      expect(now.jolt, what).toBeLessThan(0.5)
    }
    for (const id of all) {
      const [a, b] = [false, true].map((on) => sum(body, on, [id], 'ahead'))
      // (Flame's jabs are over in a third of a second and hardly slid: about what a plain run does)
      expect(b.slide, id).toBeLessThan(Math.max(0.45, a.slide * 0.97))
    }
  }, 60_000)

it('holds at 30 and 120 frames a second, and when they stop in the middle of it', () => {
  for (const body of BODIES) {
    const id = KITS[body].shot
    for (const [what, asked, most] of [['30 frames', { hz: 30 }, 0.75], ['120 frames', { hz: 120 }, 0.9], ['a stop', { stop: 0.3 }, 0.95]] as [string, Asked, number][]) {
      const [a, b] = [false, true].map((on) => sum(body, on, [id], 'ahead', asked))
      console.log(`${NAMES[body]}, ${what}: ${Math.round(a.slide * 100)} -> ${Math.round(b.slide * 100)}%, jolt ${Math.round(a.jolt * 100)} -> ${Math.round(b.jolt * 100)} cm`)
      expect(b.slide, `${NAMES[body]}, ${what}`).toBeLessThan(a.slide * most)
      expect(play(body, true, id, 'ahead', asked).every((r) => r.turns.every(Number.isFinite) && Math.min(...r.up) > -0.05)).toBe(true)
    }
  }
}, 60_000)

it('leaves all else exactly as it was', () => {
  for (const body of BODIES) {
    const heavy = KITS[body].order.find((id) => !SKILLS[id].stride) ?? null
    const punch = (s: CaptainState, t: number): void => {
      const { dur } = COMBOS[body][0]
      Object.assign(s, t >= 0 && t < dur ? { comboStep: 0, comboT: t, comboDur: dur } : { comboStep: -1, comboT: 0 })
    }
    const cases: [string, Skill | null, Way, Asked][] = [
      ['a stand', null, 'ahead', { pace: 0 }], ['a walk', null, 'ahead', { pace: 1.6 }], ['a jog', null, 'ahead', { pace: 4.6 }],
      ['a sprint', null, 'ahead', { pace: 9.74 }], ['the walk at home', null, 'ahead', { pace: 1.6, calm: true }],
      ['the sprint at home', null, 'ahead', { pace: 9.1, calm: true }], ['a sidestep', null, 'aside', { pace: 3 }],
      ['a guard on the move', null, 'aside', { pace: 2, more: (s) => { s.blocking = true } }],
      ['a punch from a stand', null, 'ahead', { pace: 0, more: punch }], ['a punch on the move', null, 'aside', { pace: 3, more: punch }],
      ['a skill that plants the feet', heavy, 'ahead', {}], ['a skill while circling', KITS[body].shot, 'aside', {}], ['... the other way round', KITS[body].shot, 'the other side', {}],
      ['a skill while backing off', KITS[body].shot, 'back', {}], ['a skill from a stand', KITS[body].shot, 'ahead', { from: 0, stop: -1 }], ['... that they walk off in', KITS[body].shot, 'ahead', { from: 0 }],
    ]
    for (const [what, id, way, asked] of cases) {
      const [a, b] = [false, true].map((on) => play(body, on, id, way, asked))
      expect(most(a.map((r, i) => apart(r.turns, b[i].turns))), `${NAMES[body]}: ${what}`).toBe(0)
    }
  }
}, 60_000)

it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('water')!, false)
  h.drive.element = 'water'
  h.state.foeDist = 4
  const show = { clip: books.get('water')!['water-jet'].clip, t: 0, serial: 0, lift: 0, legs: 0 }
  let n = 0
  let p = 0
  const tick = (): void => {
    const t = (n++ % 90) / 60
    p += 3.1 / 60
    h.holder.position.z = p
    h.state.speed = 3.1
    if (t === 0) show.serial++
    show.t = t
    show.legs = Math.min(1, 0.15 + t * 3)
    h.state.bend = t < 1 ? show : null
    h.drive.wish(0, t < 1 ? 0 : 1, false)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 270; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 270)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 12_000; i++) tick()
  const was = median()
  const off = mount(plugin)
  for (let i = 0; i < 12_000; i++) tick()
  const now = median()
  off()
  console.log(`a skill every second and a half on the run: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)
