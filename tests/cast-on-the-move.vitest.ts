// A skill thrown on the move is walked through (src/features/cast-on-the-move): the game's own skills, on the exported fighters'
// skeletons and clips, with the plugin on and off, beside the other features that have a hand in a walker's feet.
import { afterAll, beforeAll, expect, it } from 'vitest'
import plugin from '../src/features/cast-on-the-move/register.ts'
import { WALK, turnPelvis, walksUnder } from '../src/features/cast-on-the-move/rules.ts'
import runCast from '../src/features/claude-run-cast-blend/register.ts'
import footwork from '../src/features/duel-sidestep-footwork/register.ts'
import { Footwork } from '../src/features/duel-sidestep-footwork/steps.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { FIGHT, carryFighter, newBendFighter, newCarry, stepFighter } from '../src/game/bending-fight.ts'
import { BEND_MOVES, clipAt, frameTime, markFrame, type BendMoveId } from '../src/game/bending-moves.ts'
import { elOf, newBendWorld } from '../src/game/bending-world.ts'
import { planBook, press, type BendCtx } from '../src/game/bending.ts'
import { COMBOS } from '../src/game/combo.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const NAMES = { fire: 'Flame', water: 'Tide', earth: 'Stone', air: 'Gale' }
const WAYS = { ahead: [0, 1], aside: [1, 0], 'the other side': [-1, 0], back: [0, -1] } as const
type Way = keyof typeof WAYS
const ways = Object.keys(WAYS) as Way[]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const mount = (p: typeof plugin): (() => void) => (p.mount!({} as FeatureContext) as (() => void) | undefined) ?? (() => {})
let others: (() => void)[] = []
beforeAll(() => { others = [footwork, runCast].map(mount) })
afterAll(() => others.reverse().forEach((off) => off()))

/** flown: the game holds the body in the air */
const FLOWN = ['fire-hover', 'air-glide']
/** the skills of a body that the legs walk on under, each with its share of the walk */
const skills = (body: Body): BendMoveId[] => (Object.keys(BEND_MOVES) as BendMoveId[]).filter((id) => BEND_MOVES[id].stride && elOf(id) === body && !FLOWN.includes(id))

interface Tick { balls: number[][]; up: number[]; own: number[][]; turns: number[]; v: number; dt: number; under: boolean; strike: boolean }
interface Asked { hz?: number; phase?: number; slope?: number; calm?: boolean; guard?: boolean; blow?: number; speed?: number; stand?: boolean }
const LIVE: BendCtx = { grounded: true, stun: 0, live: true }
/** A walk at the pace the skill leaves, then the skill `id` (null: none) as the game plays it. Rows from two ticks before it. */
function play(body: Body, on: boolean, way: Way, id: BendMoveId | null, { hz = 60, phase = 0, slope = 0, calm = false, guard = false, blow = -1, speed = id ? BEND_MOVES[id].stride! * FIGHT.walk : 1.9, stand = false }: Asked = {}): Tick[] {
  const off = on ? mount(plugin) : () => {}
  try {
    const lib = libs.get(body)!
    const h = new TestHero(lib, calm)
    h.drive.element = body
    if (!calm) h.state.foeDist = 5
    const [dx, dz] = stand ? [0, 0] : WAYS[way]
    const ground = (_x: number, z: number): number => z * slope
    h.state.groundAt = ground
    const world = newBendWorld(1)
    const f = newBendFighter(1, 0, planBook())
    const carry = newCarry()
    const foe = { x: 0, z: 60 }
    const show = { clip: '', t: 0, serial: 0, legs: 0, lift: 0, lean: 0 }
    const dt = 1 / hz
    const rows: Tick[] = []
    let marked = false
    for (let i = -Math.round((1.1 + phase) * hz); i < (id ? 4 : 1) * hz; i++) {
      if (id && i === 0) press(f.state, id)
      if (id && i >= 0) {
        stepFighter(world, f, dt, LIVE, 0, [f.body])
        carryFighter(world, f, dt, dx, dz, foe, carry)
        if (!f.state.id && i > 5) break
      }
      const { plan } = f.state
      const cast = f.state.id !== null && plan !== null
      const [vx, vz] = cast ? [carry.vx, carry.vz] : [dx * speed, dz * speed]
      f.body.x += vx * dt
      f.body.z += vz * dt
      const v = Math.hypot(vx, vz)
      h.holder.position.set(f.body.x, ground(f.body.x, f.body.z), f.body.z)
      let strike = false
      if (cast) {
        const at = clipAt(plan, f.state.frame, f.state.mirrored)
        Object.assign(show, { serial: f.state.serial, clip: at.clip, t: frameTime(at.frame), legs: f.legs })
        strike = !marked && f.state.frame >= markFrame(plan, BEND_MOVES[f.state.id!].kata.on)
        marked ||= strike
      }
      const striking = blow >= 0 && i >= 0 && i / hz < COMBOS[body][blow].dur - 1e-6
      Object.assign(h.state, {
        speed: v, blocking: guard, bend: cast ? show : null,
        comboStep: striking ? blow : -1, comboT: striking ? i / hz : 0, comboDur: blow >= 0 ? COMBOS[body][blow].dur : 0,
      })
      h.drive.wish(v > 0.1 ? dx : 0, v > 0.1 ? dz : 0, false)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, dt)
      h.drive.update(dt, h.state)
      h.holder.updateMatrixWorld(true)
      if (i < -2) continue
      const balls = [h.at('ball_l'), h.at('ball_r')]
      rows.push({
        balls: balls.map((b) => b.toArray()), up: balls.map((b) => b.y - ground(b.x, b.z) - lib.rest.ball), v, dt, strike,
        own: ['hand_l', 'hand_r', 'Head'].map((n) => h.at(n, true).toArray()), turns: h.turns(), under: id ? cast && f.legs > 0.9 : i >= 0,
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
/** metres the boots go along the floor while the legs walk (no more than 2.5 cm up, faster than 0.5 m/s), and metres the body goes */
function slid(r: Tick[]): [number, number] {
  let [s, w] = [0, 0]
  for (let i = 1; i < r.length; i++) {
    const { under, v, dt, balls, up } = r[i]
    if (!under) continue
    w += v * dt
    for (const k of [0, 1]) {
      const go = Math.hypot(balls[k][0] - r[i - 1].balls[k][0], balls[k][2] - r[i - 1].balls[k][2])
      if (up[k] < 0.025 && go / dt > 0.5) s += go
    }
  }
  return [s, w]
}
/** how far a boot is from where its own way of the last two ticks would have it, at worst (m) */
const jolt = (r: Tick[]): number => most(r.slice(2).flatMap((x, i) => [0, 1].map((k) => gap(x.balls[k], r[i + 1].balls[k].map((n, j) => 2 * n - r[i].balls[k][j])))))
const PHASES = [0, 0.2, 0.4]
/** a share of the way, over three places of the stride */
function share(body: Body, on: boolean, way: Way, id: BendMoveId | null, more: Asked = {}): number {
  let [s, w] = [0, 0]
  for (const phase of PHASES) {
    const [a, b] = slid(play(body, on, way, id, { ...more, phase }))
    s += a
    w += b
  }
  return s / w
}

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('cast-on-the-move')
  const h = new TestHero(libs.get('fire')!, false)
  const drive = MotionDrive.prototype as unknown as Record<string, unknown>
  const graph = Object.getPrototypeOf(h.drive.body.graph) as Record<string, unknown>
  const parts: [Record<string, unknown>, string][] = [[drive, 'moves'], [graph, 'legsShare'], [graph, 'turnHips'], [graph, 'standPose'], [graph, 'swivel'], [Footwork.prototype as unknown as Record<string, unknown>, 'apply']]
  const was = parts.map(([o, k]) => o[k])
  for (const f of was) expect(typeof f).toBe('function')
  const off = mount(plugin)
  h.drive.update(1 / 60, h.state)
  parts.forEach(([o, k], i) => expect(o[k], k).not.toBe(was[i]))
  off()
  parts.forEach(([o, k], i) => expect(o[k], k).toBe(was[i]))
})

it('knows a skill that is walked under from one that is stood, flown or dashed', () => {
  expect(walksUnder(1, 0, 2, true)).toBe(true)
  expect(walksUnder(0, 0, 2, true), 'the skill has the legs').toBe(false)
  expect(walksUnder(1, 0, 0.1, true), 'at a stand').toBe(false)
  expect(walksUnder(1, 0.4, 2, true), 'held in the air').toBe(false)
  expect(walksUnder(1, 0, 2, false), 'off the ground').toBe(false)
  expect(walksUnder(1, 0, 14, true), 'a dash').toBe(false)
})

it('turns the pelvis no further than hip joints do, and back', () => {
  const turn = { x: 0, v: 0 }
  for (let i = 0; i < 60; i++) turnPelvis(turn, true, 0.4, -1.4, 0.7, 0.07, 1 / 60)
  expect(turn.x).toBeCloseTo(-WALK.joint, 2)
  for (let i = 0; i < 60; i++) turnPelvis(turn, true, 0.4, 0.5, 0.7, 0.07, 1 / 60)
  expect(Math.abs(turn.x), 'the waist gives as much').toBeLessThan(1e-3)
})

for (const body of BODIES)
  it(`${NAMES[body]}: steps through every skill instead of skating`, () => {
    for (const id of skills(body)) {
      const said: string[] = []
      let [all, before] = [0, 0]
      for (const way of ways) {
        const speed = BEND_MOVES[id].stride! * FIGHT.walk
        const [walk, was, now] = [share(body, false, way, null, { speed }), share(body, false, way, id), share(body, true, way, id)]
        said.push(`${way} ${[was, now].map((x) => Math.round(x * 100)).join(' -> ')} (${Math.round(walk * 100)})`)
        // (the tunnel pushes them ahead while they walk back at a creep: they go nowhere)
        if (id !== 'air-tunnel') expect.soft(now, `${id}, ${way}: hardly more than a walk`).toBeLessThan(walk + 0.4)
        expect.soft(now, `${id}, ${way}: no worse`).toBeLessThan(was + 0.15)
        all += now
        before += was
      }
      console.log(`${NAMES[body]}, ${id}: boots slide, % of the way, before -> now (walking): ${said.join(', ')}`)
      expect.soft(all, `${id}: far less over all ways`).toBeLessThan(before * 0.8)
    }
  }, 60_000)

for (const body of BODIES)
  it(`${NAMES[body]}: the throw itself is the same, and no boot is torn along`, () => {
    // (a shield and a cyclone go once round: a chest on legs that walk straight on is a little behind)
    const spins = (id: BendMoveId): boolean => id === 'air-shield' || id === 'air-cyclone'
    let [hand, round, was, now] = [0, 0, 0, 0]
    let worst = ''
    for (const id of skills(body)) for (const way of ways) {
      const [a, b] = [false, true].map((on) => play(body, on, way, id))
      const n = a.findIndex((r) => r.strike)
      if (n >= 0) {
        const d = most([0, 1].map((k) => gap(a[n].own[k], b[n].own[k])))
        if (spins(id)) round = Math.max(round, d)
        else if (d > hand) [hand, worst] = [d, `${id} ${way}`]
      }
      was = Math.max(was, jolt(a))
      now = Math.max(now, jolt(b))
    }
    console.log(`${NAMES[body]}: as it goes off a hand is at worst ${(hand * 100).toFixed(1)} cm away (${worst}), of a skill that spins ${(round * 100).toFixed(1)}; hardest jolt of a boot ${Math.round(was * 100)} -> ${Math.round(now * 100)} cm`)
    // (backing off in Blazing Crescent they stand as high as sideways: a hand's length higher than when half of a crouch was left)
    expect.soft(hand).toBeLessThan(0.32)
    expect.soft(round).toBeLessThan(0.65)
    expect.soft(now).toBeLessThan(was + 0.02)
  }, 60_000)

it('holds at 30 and 120 frames a second, and on a slope', () => {
  for (const [body, id] of [['fire', 'fire-ball'], ['water', 'water-jet'], ['earth', 'slab-shot'], ['air', 'air-push']] as const) {
    for (const hz of [30, 120]) expect(share(body, true, 'aside', id, { hz }), `${id} at ${hz}`).toBeLessThan(share(body, false, 'aside', id, { hz }) * 0.7)
    for (const slope of [0.15, -0.15]) {
      const [a, b] = [false, true].map((on) => play(body, on, 'ahead', id, { slope }))
      const deep = (r: Tick[]): number => most(r.flatMap((x) => x.up.map((y) => -y)))
      expect(b.every((r) => r.turns.every(Number.isFinite))).toBe(true)
      expect(deep(b), 'not into the ground').toBeLessThan(Math.max(deep(a), 0) + 0.02)
    }
  }
}, 60_000)

it('leaves all else exactly as it was', () => {
  const rooted = { fire: 'fire-ball', water: 'water-jet', earth: 'stone-wall', air: 'air-push' } as const
  for (const body of BODIES) {
    const cases: [string, Way, BendMoveId | null, Asked][] = [
      ['a stand', 'ahead', null, { speed: 0 }], ['a walk', 'ahead', null, { speed: 1.6 }], ['a jog', 'ahead', null, { speed: 4.6 }], ['a sprint', 'ahead', null, { speed: 9.74 }],
      ['the walk at home', 'ahead', null, { speed: 1.6, calm: true }], ['the sprint at home', 'ahead', null, { speed: 9.1, calm: true }],
      ['a sidestep', 'aside', null, { speed: 3 }], ['a guard on the move', 'aside', null, { speed: 2, guard: true }],
      ['a punch on the move', 'aside', null, { blow: 0 }], ['a kick on the move', 'aside', null, { speed: 3, blow: 3 }],
      ['a skill from a stand', 'ahead', rooted[body], { stand: true, speed: 0 }],
    ]
    if (body === 'earth') cases.push(['a skill that plants the feet', 'aside', 'stone-wall', { speed: 2 }])
    for (const [what, way, id, more] of cases) {
      const [a, b] = [false, true].map((on) => play(body, on, way, id, more))
      expect(b.length).toBe(a.length)
      expect(most(a.map((r, i) => apart(r.turns, b[i].turns))), `${NAMES[body]}: ${what}`).toBe(0)
    }
  }
}, 60_000)

it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  h.state.foeDist = 5
  const show = { clip: BEND_MOVES['fire-ball'].plans[0].clip, t: 0, serial: 0, legs: 1, lift: 0, lean: 0 }
  let n = 0
  let p = 0
  const tick = (): void => {
    const t = (n++ % 90) / 60 - 0.5
    if (t === 0) show.serial++
    show.t = Math.max(0, t)
    p += 2.2 / 60
    h.holder.position.x = p
    h.state.speed = 2.2
    h.state.bend = t >= 0 ? show : null
    h.drive.wish(1, 0, false)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 240; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 240)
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
  console.log(`a skill every 1.5 s on the move: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)
