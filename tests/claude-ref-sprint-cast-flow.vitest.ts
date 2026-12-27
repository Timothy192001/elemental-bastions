// Out of a run into a cast and on again (src/features/claude-ref-sprint-cast-flow): the rules by themselves, and the plugin
// round the game's own move runner and Base walker, beside the same tick without it. `npm run test:features`
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { BaseWalker, WALKER, noInput } from '../src/bases/walker/index.ts'
import { MoveRunner, inside, makeField } from '../src/features/charged-techniques/seam.ts'
import plugin, { createSprintCastFlow, type CastFlow } from '../src/features/claude-ref-sprint-cast-flow/register.ts'
import { Chain, Deliberate, FLOW, Glide, Memory, ease, heavyTime, plantTime, type Hands } from '../src/features/claude-ref-sprint-cast-flow/rules.ts'
import responsive from '../src/features/ref-sprint-responsiveness/register.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { COMBOS, comboActive, makeCombo, stepCombo } from '../src/game/combo.ts'
import type { ElementId } from '../src/game/elements.ts'
import { HoldCharge, chargeNow, showCharge } from '../src/game/hold-charge.ts'
import { makeMoveState, stepMove, type MoveIntent } from '../src/game/move.ts'

const FOLDER = new URL('../src/features/claude-ref-sprint-cast-flow/', import.meta.url)
const DT = 1 / 60
const SPRINT = 6.9
const CTX = { mode: 'duel', phase: 'play', hook: () => [] } as unknown as FeatureContext

const offs: (() => void)[] = []
afterEach(() => {
  for (const off of offs.splice(0).reverse()) off()
  showCharge(chargeNow.match, false)
})
/** The feature as the game runs it: mounted with the others, at work from the first frame. */
function turnOn(...others: FeaturePlugin[]): CastFlow {
  const mine = createSprintCastFlow()
  for (const p of [mine, ...others]) {
    const off = p.mount?.(CTX)
    if (off) offs.push(off)
  }
  mine.update?.(CTX, DT)
  return mine.now!
}

// ---- a match's tick: the game's runner, its walk, its punches ------------------------------------------------------------

type Hold = { id: string | null; down: boolean; at: number }
class Match {
  readonly me = this.body(1, 0)
  readonly foe = this.body(2, 60)
  readonly runner: MoveRunner
  readonly stick = { x: 0, z: 1, sprint: true, jump: false, riding: false }
  /** m/s of the last tick, ahead and in all */
  ahead = 0
  speed = 0
  /** a sprint's top speed: with nobody near it opens up further (`openPace`) */
  top = SPRINT
  started: string | null = null
  free = true
  punch = false
  readonly el: ElementId
  private readonly holds: Hold[] = []
  private readonly taken = { moves: [] as string[], punch: false, jump: false }
  private readonly intent: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }

  /** `open`: a field with nobody near instead of a duel. */
  constructor(el: ElementId = 'fire', open = false) {
    this.el = el
    const r = (this.runner = Object.create(MoveRunner.prototype) as MoveRunner)
    const { holds, taken } = this
    const input = {
      stance: '', blocking: false, takeElement: () => 0,
      take: () => ((taken.moves.length = 0), taken),
      takeHolds: () => holds.splice(0),
    }
    Object.assign(r, {
      held: new HoldCharge(), heldYaw: 0, loosed: 0, world: makeField(), input, sides: [], bodies: [], ai: null, begun: null, stats: { thrown: 0 }, casts: {}, all: false,
      open: open ? { camYaw: () => 0, locked: () => -1, instead: () => false } : null, targets: [],
    })
    const inner = r as unknown as { sides: { f: { body: { el: string }; state: { stance: string } } }[]; bodies: unknown[]; newSide(a: unknown, i: number, book: undefined, lead: number): never }
    inner.sides = (open ? [this.me] : [this.me, this.foe]).map((a, i) => inner.newSide(a, i, undefined, 0.5))
    inner.bodies = inner.sides.map((s) => s.f.body)
    inner.sides.forEach((s) => (s.f.body.el = el))
    if (open) inside(r).world.open = { mark: -1, solid: () => false }
    input.stance = this.hands.id ?? 'x'
  }

  private body(id: number, z: number) {
    return { id, x: 0, z, yaw: id === 1 ? 0 : Math.PI, alive: true, hp: 220, maxHp: 220, stunT: 0, kx: 0, kz: 0, mv: makeMoveState(), combo: makeCombo() }
  }
  get hands(): Hands & { cd: Record<string, number>; stamina: number } {
    return inside(this.runner).sides[0].f.state as never
  }
  get legs(): number {
    return this.runner.legs(1)
  }
  /** A move's button, tapped (`down` / `up` apart: held). */
  tap(id: string): void {
    this.down(id)
    this.up(id)
  }
  down(id: string): void {
    this.holds.push({ id, down: true, at: 0 })
  }
  up(id: string): void {
    this.holds.push({ id, down: false, at: 0 })
  }

  /** As `game.ts` has it (`openMove`): the runner says what the body does, the walk and the ground do the rest. */
  tick(dt = DT): void {
    const { me, intent } = this
    const { mv } = me
    this.hands.stamina = 100
    const d = this.runner.drive(me, this.stick, true, dt)
    this.started = d.started
    this.free = d.free
    if (d.started) Object.assign(me.combo, makeCombo())
    const len = Math.max(1, Math.sqrt(d.x * d.x + d.z * d.z))
    const pace = !d.free || me.stunT > 0 ? 0 : ((d.sprint ? this.top : d.speed) * (comboActive(me.combo) ? COMBOS[this.el][me.combo.step].move : 1)) / len
    intent.wantX = d.x * pace
    intent.wantZ = d.z * pace
    if (!d.free) {
      const grip = Math.exp(-18 * dt)
      mv.vx *= grip
      mv.vz *= grip
    }
    stepMove(mv, intent, dt)
    const vx = mv.vx + d.vx + me.kx
    const vz = mv.vz + d.vz + me.kz
    me.x += vx * dt
    me.z += vz * dt
    this.ahead = vz
    this.speed = Math.sqrt(vx * vx + vz * vz)
    if (d.yaw !== null) me.yaw = d.yaw
    stepCombo(me.combo, COMBOS[this.el], this.punch && d.free, dt)
    this.punch = false
    me.stunT = Math.max(0, me.stunT - dt)
  }
  run(seconds: number, each?: () => void): this {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      this.tick()
      each?.()
    }
    return this
  }
}

/** Into `id` out of a full sprint: the speed of each tick from the one in which it begins, until the feet are free. */
function into(el: ElementId, id: string, on: boolean, before?: (m: Match) => void) {
  if (on) turnOn()
  const m = new Match(el).run(1)
  expect(m.speed).toBeCloseTo(SPRINT, 1)
  before?.(m)
  m.tap(id)
  m.tick()
  expect(m.started).toBe(id)
  const speeds = [m.speed]
  const legs = [m.legs]
  const from = m.me.z
  while (!m.free && speeds.length < 300) {
    m.tick()
    speeds.push(m.speed)
    legs.push(m.legs)
  }
  for (const off of offs.splice(0).reverse()) off()
  const at = (s: number): number => speeds[Math.round(s / DT)]
  let drop = SPRINT - speeds[0]
  for (let i = 1; i < speeds.length; i++) drop = Math.max(drop, speeds[i - 1] - speeds[i])
  return { m, speeds, legs, at, drop, way: m.me.z - from }
}

const HEAVY = [['earth', 'seismic-slam'], ['earth', 'stone-wall'], ['earth', 'mountain-spikes'], ['water', 'maelstrom'], ['fire', 'fire-combustion'], ['fire', 'fire-wall'], ['air', 'downburst'], ['air', 'air-wall']] as const
const LIGHT = [['earth', 'slab-shot'], ['earth', 'splitstone'], ['water', 'water-whip'], ['water', 'water-jet'], ['fire', 'fire-jabs'], ['fire', 'fire-ball'], ['air', 'air-blade'], ['air', 'air-push']] as const

describe('a sprint into a cast', () => {
  it.each(HEAVY)('%s: %s plants the feet out of the run, not in three frames', (el, id) => {
    const was = into(el, id, false)
    const now = into(el, id, true)
    console.log(`${id}: after 0.1 s ${was.at(0.1).toFixed(2)} -> ${now.at(0.1).toFixed(2)} m/s, hardest tick ${was.drop.toFixed(2)} -> ${now.drop.toFixed(2)}, on by ${was.way.toFixed(2)} -> ${now.way.toFixed(2)} m`)
    expect(was.at(0.1)).toBeLessThan(1.2)
    expect(now.at(0.1)).toBeGreaterThan(SPRINT * 0.6)
    expect(now.drop).toBeLessThan(was.drop * 0.6)
    expect(now.way - was.way).toBeLessThan(1.6)
    // (the feet stand well before it lets go, as they always did)
    expect(now.speeds.length).toBe(was.speeds.length)
    expect(now.at(0.45)).toBeLessThan(was.at(0.45) + 0.05)
    // the legs run while the body does, and have given themselves back to the move by then
    expect(Math.max(...now.legs.slice(0, 10))).toBeGreaterThan(0.95)
    expect(now.legs[Math.round(0.6 / DT)] ?? 0).toBeLessThan(0.15)
  })

  it.each(LIGHT)('%s: %s goes off on the run', (el, id) => {
    const was = into(el, id, false)
    const now = into(el, id, true)
    console.log(`${id}: after 0.1 / 0.3 s ${was.at(0.1).toFixed(2)} / ${was.at(0.3).toFixed(2)} -> ${now.at(0.1).toFixed(2)} / ${now.at(0.3).toFixed(2)} m/s, hardest tick ${was.drop.toFixed(2)} -> ${now.drop.toFixed(2)}`)
    expect(now.at(0.1)).toBeGreaterThan(was.at(0.1) + 0.8)
    expect(now.at(0.3)).toBeGreaterThan(was.at(0.3) + 0.5)
    expect(Math.min(...now.speeds)).toBeGreaterThan(2.2)
    expect(Math.max(...now.speeds)).toBeLessThan(SPRINT + 0.05)
    expect(now.drop).toBeLessThan(was.drop)
    expect(now.speeds.length).toBe(was.speeds.length)
  })

  it('goes straight on into the sprint again', () => {
    const last = (on: boolean): number => {
      const { m } = into('fire', 'fire-jabs', on)
      return m.run(0.05).speed
    }
    expect(last(true)).toBeGreaterThan(last(false))
  })

  it('the stick decides: let go of or pulled back, the run goes out sooner', () => {
    const way = (x: number, z: number): number => into('earth', 'seismic-slam', true, (m) => Object.assign(m.stick, { x, z })).way
    expect(way(0, 0)).toBeLessThan(way(0, 1) * 0.8)
    expect(way(0, -1)).toBeLessThan(way(0, 0))
  })

  it('stands still for a cast from a stand, and leaves a dodge\u2019s way as it was without a sprint', () => {
    const trail = (on: boolean, id: string): number[] => {
      if (on) turnOn()
      const m = new Match('earth')
      Object.assign(m.stick, { x: 0, z: 0, sprint: false })
      m.run(0.2).tap(id)
      const out: number[] = []
      m.run(1.6, () => out.push(m.me.x, m.me.z, m.legs))
      for (const off of offs.splice(0).reverse()) off()
      return out
    }
    for (const id of ['seismic-slam', 'slab-shot', 'dodge']) expect(trail(true, id)).toEqual(trail(false, id))
  })

  it('leaves a walk, a run and a sprint exactly as they are', () => {
    const trail = (on: boolean): number[] => {
      if (on) turnOn()
      const m = new Match('water')
      const out: number[] = []
      for (const [x, z, sprint] of [[0, 0.3, false], [0, 1, false], [0, 1, true], [1, 0, true], [-1, 0, true], [0, 0, false]] as const) {
        Object.assign(m.stick, { x, z, sprint })
        m.run(0.6, () => out.push(m.me.x, m.me.z, m.me.mv.vx, m.me.mv.vz, m.legs))
      }
      for (const off of offs.splice(0).reverse()) off()
      return out
    }
    expect(trail(true)).toEqual(trail(false))
  })

  it('runs into nobody, and carries nothing on out of a wall', () => {
    turnOn()
    const m = new Match('earth')
    m.foe.z = 9
    m.run(1.6, () => void (m.me.z = Math.min(m.me.z, 6.8)))
    // (against a wall for a while: the walk asks for a sprint and the body stands)
    m.tap('seismic-slam')
    const from = m.me.z
    m.run(1)
    expect(m.me.z - from).toBeLessThan(0.4)

    const n = new Match('earth').run(0.6)
    n.foe.z = n.me.z + 2.2
    n.tap('stone-wall')
    n.run(0.5)
    expect(n.free).toBe(false)
    const [me, foe] = inside(n.runner).bodies
    expect(n.foe.z - n.me.z).toBeGreaterThan(me.r + foe.r + 0.1)
  })

  it('a blow, a guard or a jump ends it', () => {
    const flow = turnOn()
    for (const stop of [(m: Match) => void (m.me.stunT = 0.5), (m: Match) => void (m.me.alive = false)]) {
      const m = new Match('earth').run(1)
      m.tap('seismic-slam')
      m.run(0.05)
      expect(flow.glide.kind).toBe('heavy')
      stop(m)
      m.tick()
      expect(flow.glide.kind).toBe('')
    }
  })

  it('is the same at 30 and 120 frames a second', () => {
    const way = (hz: number, kind: 'heavy' | 'light'): number => {
      const g = new Glide()
      g.begin(kind, 0, SPRINT, 0.3, 0)
      let z = 0
      for (let i = 0; i < hz * 0.4; i++) {
        g.step(1 / hz, 0, 1, 0, kind === 'light' ? 3 : 0, true, 0)
        z += g.z / hz
      }
      return z
    }
    for (const kind of ['heavy', 'light'] as const) expect(Math.abs(way(30, kind) - way(120, kind))).toBeLessThan(0.12)
  })

  it.each(['seismic-slam', 'slab-shot'])('an open road\u2019s sprint into %s loses nothing at once either', (id) => {
    turnOn()
    const m = new Match('earth', true)
    m.top = 9.4
    m.run(1.2)
    expect(m.speed).toBeCloseTo(9.4, 1)
    m.tap(id)
    let was = m.speed
    m.run(0.4, () => {
      expect(was - m.speed).toBeLessThan(0.8)
      expect(m.speed).toBeLessThan(9.45)
      was = m.speed
    })
  })

  it('a dodge\u2019s first push is not carried on', () => {
    const m = new Memory()
    m.step(DT, 0, 12, 0)
    expect(m.z).toBe(FLOW.most)
    m.reset()
    m.step(DT, 0, 9.4, 9.4)
    expect(m.z).toBeCloseTo(9.4)
  })

  it('works on an open field as in a duel', () => {
    turnOn()
    const m = new Match('earth', true).run(1)
    m.tap('seismic-slam')
    m.run(0.1)
    expect(m.speed).toBeGreaterThan(SPRINT * 0.6)
  })
})

describe('a sprint into a held charge and into a punch', () => {
  it('the feet are planted out of the run, and stay so', () => {
    const go = (on: boolean) => {
      if (on) turnOn()
      const m = new Match('earth').run(1)
      m.down('slab-shot')
      const speeds: number[] = []
      m.run(1, () => chargeNow.match.on && speeds.push(m.speed))
      for (const off of offs.splice(0).reverse()) off()
      return speeds
    }
    const [was, now] = [go(false), go(true)]
    expect(was[4]).toBeLessThan(2)
    expect(now[4]).toBeGreaterThan(3.5)
    expect(now[Math.round(0.3 / DT)]).toBeLessThan(0.05)
    expect(Math.max(...now.slice(20))).toBeLessThan(0.01)
  })

  it.each(['earth', 'fire', 'water', 'air'] as const)('%s: a punch takes the pace off, it does not brake', (el) => {
    const go = (on: boolean) => {
      if (on) turnOn()
      const m = new Match(el).run(1)
      m.punch = true
      m.tick()
      const speeds: number[] = []
      m.run(0.3, () => speeds.push(m.speed))
      for (const off of offs.splice(0).reverse()) off()
      return speeds
    }
    const [was, now] = [go(false), go(true)]
    expect(now[5]).toBeGreaterThan(was[5] - 1e-6)
    expect(now.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(was.reduce((a, b) => a + b, 0))
    expect(Math.max(...now)).toBeLessThan(SPRINT + 0.05)
  })
})

describe('the 150 ms buffer', () => {
  /** What begins, in order, when `second` is pressed `gap` seconds after `first`, during `during` if there is one. */
  const pressed = (on: boolean, el: ElementId, first: string, second: string, gap: number, during?: string): string[] => {
    if (on) turnOn()
    const m = new Match(el).run(0.5)
    const out: string[] = []
    const see = (): void => void (m.started && out.push(m.started))
    if (during) {
      m.tap(during)
      m.run(0.3, see)
    }
    m.tap(first)
    m.run(gap, see)
    m.tap(second)
    m.run(2.4, see)
    for (const off of offs.splice(0).reverse()) off()
    return out
  }

  it('dodge, then a cast right after: the cast comes as the dodge lets go (it used to be forgotten)', () => {
    expect(pressed(false, 'fire', 'dodge', 'fire-jabs', 0.1)).toEqual(['dodge'])
    expect(pressed(true, 'fire', 'dodge', 'fire-jabs', 0.1)).toEqual(['dodge', 'fire-jabs'])
  })

  it('two buttons within it while a move has the body both come, in order; a dodge first', () => {
    expect(pressed(false, 'fire', 'fire-ball', 'dodge', 0.1, 'fire-jabs')).toEqual(['fire-jabs', 'dodge'])
    expect(pressed(true, 'fire', 'fire-ball', 'dodge', 0.1, 'fire-jabs')).toEqual(['fire-jabs', 'dodge', 'fire-ball'])
    expect(pressed(true, 'fire', 'dodge', 'fire-ball', 0.1, 'fire-jabs')).toEqual(['fire-jabs', 'dodge', 'fire-ball'])
  })

  it('further apart the last button counts, as ever', () => {
    const late = FLOW.buffer + 0.05
    for (const on of [false, true]) expect(pressed(on, 'earth', 'slab-shot', 'splitstone', late, 'earth-block')).not.toContain('slab-shot')
  })

  const hands = (o: Partial<Hands> = {}): Hands => ({ id: null, frame: 1, plan: null, want: null, wantT: 0, wantX: 0, wantZ: 0, wantCharge: 0, ...o })
  it('a stun or a guard clears it, and nothing waits behind a long move', () => {
    const c = new Chain()
    const h = hands({ id: 'long', plan: { cancel: 60, rate: 1 }, want: 'a', wantT: DT })
    const press = (id: string): void => {
      c.before(h)
      h.want = id
      h.wantT = DT
      c.after(h, DT, null, true)
    }
    c.after(h, DT, null, true)
    press('b')
    expect([h.want, c.next], 'two seconds to go: the last one counts').toEqual(['b', null])
    h.frame = 50
    press('c')
    expect([h.want, c.next]).toEqual(['b', 'c'])
    c.before(h)
    c.after(h, DT, null, false)
    expect(c.next).toBe(null)
  })

  it('a sprint let go of within it still carries, and never faster than it was', () => {
    const m = new Memory()
    for (let i = 0; i < 30; i++) m.step(DT, 0, SPRINT)
    m.step(DT, 0, 5.5)
    expect(m.z).toBeCloseTo(5.5 + FLOW.lift)
    m.step(DT, 0, 6.5)
    expect(m.z).toBeCloseTo(SPRINT)
    for (let t = 0; t < FLOW.buffer + 2 * DT; t += DT) m.step(DT, 0, 3.2)
    expect(m.z).toBeCloseTo(3.2)
    m.step(DT, 0, 0)
    expect(m.z).toBe(0)
  })

  it('a dodge out of a sprint runs on instead of standing for a moment', () => {
    const slowest = (on: boolean): number => {
      if (on) turnOn()
      const m = new Match('fire').run(1)
      m.tap('dodge')
      let least = 99
      m.run(0.9, () => void (least = Math.min(least, m.speed)))
      for (const off of offs.splice(0).reverse()) off()
      return least
    }
    expect(slowest(false)).toBeLessThan(0.8)
    expect(slowest(true)).toBeGreaterThan(1.8)
  })
})

it('the feet are down for the first mark that needs them', () => {
  expect(plantTime([['gather', 7], ['stomp', 13]], 1)).toBeCloseTo(0.4)
  expect(plantTime([['gather', 7]], 1)).toBe(Infinity)
  expect(heavyTime(0.2)).toBeCloseTo(0.18)
  expect(heavyTime(Infinity)).toBe(FLOW.heavy.time)
  expect(heavyTime(0.01)).toBe(FLOW.heavy.least)
  expect([ease(-1), ease(0), ease(0.5), ease(1), ease(2)]).toEqual([0, 0, 0.5, 1, 1])
})

describe('the Base', () => {
  const walk = () => {
    const w = new BaseWalker({ colliders: [], points: [], onInteract() {} })
    const input = noInput()
    input.moveY = 1
    const run = (s: number, sprint: boolean): number => {
      input.sprint = sprint
      for (let i = 0; i < Math.round(s / DT); i++) {
        w.update(DT, input)
        expect(input.sprint).toBe(sprint) // (the hands' own object is given back as it was)
      }
      return w.state.speed
    }
    return { w, run }
  }
  // (whichever way round the two features are found)
  it.each([['alone', []], ['with the responsive sprint', [responsive]]] as const)('%s: a walk until a sprint is held', (_n, others) => {
    turnOn(...(others as readonly FeaturePlugin[]))
    const { w, run } = walk()
    expect(run(2, false)).toBeCloseTo(WALKER.speed, 3)
    for (let i = 0; i < 6; i++) {
      expect(run(0.1, true), 'a brush of the rim').toBeCloseTo(WALKER.speed, 3)
      run(0.3, false)
    }
    expect(w.state.pace).toBe(WALKER.speed)
    expect(run(1.2, true)).toBeCloseTo(WALKER.speed * WALKER.sprint, 2)
    expect(run(1.5, false)).toBeCloseTo(WALKER.speed, 2)
  })

  it('a thumb that slips off the rim for a moment does not start over', () => {
    const d = new Deliberate()
    const held = (n: number, on: boolean): boolean => {
      let is = false
      for (let i = 0; i < n; i++) is = d.step(DT, on)
      return is
    }
    expect(held(7, true)).toBe(false)
    expect(held(1, true)).toBe(true)
    held(6, false)
    expect(held(1, true)).toBe(true)
    held(20, false)
    expect(held(1, true)).toBe(false)
  })
})

describe('the plugin', () => {
  it('puts the game\u2019s functions back, and a mistake of its own never stops the game', () => {
    const was = [MoveRunner.prototype.drive, BaseWalker.prototype.update]
    const flow = turnOn()
    expect(MoveRunner.prototype.drive).not.toBe(was[0])
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    flow.chain.after = () => {
      throw new Error('no')
    }
    const m = new Match().run(0.5)
    expect(m.speed).toBeCloseTo(SPRINT, 1)
    expect(said).toHaveBeenCalledTimes(1)
    said.mockRestore()
    for (const off of offs.splice(0)) off()
    expect([MoveRunner.prototype.drive, BaseWalker.prototype.update]).toEqual(was)
  })

  it('is found by its folder, puts nothing on the page and has no words of anybody else\u2019s', () => {
    expect(plugin.id).toBe('claude-ref-sprint-cast-flow')
    for (const f of readdirSync(FOLDER, { recursive: true }) as string[]) {
      if (!/\.\w+$/.test(f)) continue
      const text = readFileSync(new URL(f, FOLDER), 'utf8')
      expect(text, f).not.toMatch(BANNED)
      expect(text, f).not.toMatch(/avatar|bend/i)
      if (f.endsWith('.ts')) expect(text.replace(/\/\*\*/g, ''), f).not.toMatch(/createElement|innerHTML|AudioContext|Math\.hypot|\*\*|Math\.random/)
    }
  })
})

// (the whole tick: the game's runner and walk with the feature round them)
it('costs next to nothing: under 6,000 bytes a tick while a charge climbs, under 3,000 while it is held', () => {
  const measure = (on: boolean, held: boolean): number => {
    if (on) turnOn()
    const m = new Match('earth')
    const button = (): HoldCharge<string> => (m.runner as unknown as { held: HoldCharge<string> }).held
    const run = (): void => {
      for (let i = 0; i < 600; i++) {
        if (held) {
          if (!button().id) m.down('slab-shot')
        } else {
          // sprint, charge, let go, dodge, punch, over and over
          const k = i % 150
          if (k === 10) m.down('slab-shot')
          if (k === 60) m.up('slab-shot')
          if (k === 64 || k === 112) m.tap('dodge')
          if (k === 140) m.punch = true
        }
        m.tick()
        const { world } = inside(m.runner)
        world.fx.length = world.hits.length = world.things.length = 0
      }
    }
    for (let i = 0; i < 40; i++) run() // (until the engine has compiled it all, on a busy machine too)
    const kept: number[] = []
    for (let i = 0; i < 15; i++) {
      const heap = process.memoryUsage().heapUsed
      run()
      kept.push((process.memoryUsage().heapUsed - heap) / 600)
    }
    for (const off of offs.splice(0).reverse()) off()
    return kept.sort((a, b) => a - b)[7]
  }
  for (const [name, held, most] of [['charge', false, 6000], ['hold', true, 3000]] as const) {
    const [was, now] = [measure(false, held), measure(true, held)]
    console.log(`${name}: ${was.toFixed(0)} -> ${now.toFixed(0)} bytes a tick`)
    expect(now).toBeLessThan(most)
    expect(now - was).toBeLessThan(400)
  }
})
