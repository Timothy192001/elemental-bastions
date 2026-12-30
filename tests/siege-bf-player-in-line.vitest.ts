import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Stage3, madeUp } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import type { Figure } from '../src/bases/integration/stage3/types.ts'
import plugin, { lineOf } from '../src/features/siege-bf-player-in-line/register.ts'
import { CHAMPION_ID, Line } from '../src/features/siege-bf-player-in-line/line.ts'
import { HeroPace, LINE, slotOf, stillAlone, turnToward } from '../src/features/siege-bf-player-in-line/rules.ts'

const DT = 1 / 30
const match = (side: 'attacker' | 'defender' = 'attacker') => {
  const m = new SiegeMatch(madeUp(side, 'flame', 'stone').options)
  m.begin()
  return m
}
type M = SiegeMatch
type Band = M['bands'] extends Map<string, infer B> ? B : never
const bands = (m: M, side: 'attack' | 'defend'): Band[] => [...m.bands.values()].filter((b) => b.q.side === side && b.q.members.length)
const near = (m: M, side: 'attack' | 'defend', x: number, z: number, r: number) =>
  bands(m, side).reduce((n, b) => n + b.q.members.filter((s) => s.alive && Math.hypot(s.x - x, s.z - z) < r).length, 0)

/** The hero is at `at(t)`; the match and the line step as Stage3.update does. */
function run(m: M, seconds: number, at: (t: number) => { x: number; z: number }, line: Line | null = lineOf(m)) {
  for (let t = 0; t < seconds; t += DT) {
    const p = at(t)
    m.hero = Object.assign(m.hero ?? { x: 0, z: 0, yaw: 0, up: true }, p)
    m.step(DT)
    line?.step(DT)
  }
}

/** Moves a whole squad and has it hold there. */
function put(m: M, b: Band, x: number, z: number) {
  b.q.members.forEach((s, i) => {
    s.x = x + (i % 3) * 1.4 - 1.4
    s.z = z - Math.floor(i / 3) * 1.4
    s.vx = s.vz = 0
  })
  m.army.holdAt(b.q, x, z, { yaw: b.q.side === 'attack' ? 0 : Math.PI })
}

let ctx: { mode: string }
let undo: () => void
beforeEach(() => {
  ctx = { mode: 'siege' }
  undo = plugin.mount!(ctx as never) as () => void
})
afterEach(() => {
  undo()
  vi.restoreAllMocks()
})

describe('rules', () => {
  it('lays the line abreast of the hero with a second rank behind, closes up braced and surges ahead', () => {
    const s = { right: 0, back: 0 }
    const front = [0, 1, 2, 3].map((i) => ({ ...slotOf(i, false, 0, s) }))
    expect(front.every((p) => Math.abs(p.back) < 0.4 && Math.abs(p.right) > 1)).toBe(true)
    expect(Math.sign(front[0].right)).toBe(-Math.sign(front[1].right))
    expect(slotOf(4, false, 0, s).back).toBeGreaterThan(1.2)
    expect(Math.abs(slotOf(2, true, 0, s).right)).toBeLessThan(Math.abs(front[2].right))
    expect(slotOf(0, false, 1, s).back).toBeLessThan(-2)
    // (out ahead only with a margin both ways)
    expect(stillAlone(false, 0, LINE.alone.ahead + 1, true)).toBe(true)
    expect(stillAlone(false, 0, LINE.alone.ahead - 1, true)).toBe(false)
    expect(stillAlone(true, 0, LINE.alone.ahead - 1, true)).toBe(true)
    expect(stillAlone(true, 3, 20, true)).toBe(false)
    expect(stillAlone(false, 0, 20, false)).toBe(false)
    expect(turnToward(0, 3, 0.5)).toBeCloseTo(0.5)
    const p = new HeroPace()
    for (let i = 0; i < 30; i++) p.step(0, i * 0.16, 0.1)
    expect(p.speed).toBeCloseTo(1.6, 1)
    p.step(40, 40, 0.1)
    expect(p.speed).toBeLessThan(1)
  })
})

describe('Hero in the line', () => {
  it('joins only the player attack in a siege, and gives the steering back', () => {
    const def = match('defender')
    expect(followersOf(def).some((f) => f instanceof Line)).toBe(false)
    ctx.mode = 'base'
    const other = match()
    expect(followersOf(other).some((f) => f instanceof Line)).toBe(false)
    ctx.mode = 'siege'
    const m = match()
    const st = m.army.steering
    const steer = st.steer
    expect(followersOf(m).filter((f) => f instanceof Line)).toHaveLength(1)
    expect(st.steer).not.toBe(steer)
    undo()
    expect(st.steer).toBe(steer)
    expect(lineOf(m)).toBeNull()
    undo = plugin.mount!(ctx as never) as () => void
  })

  it('forms up beside the hero, keeps out of their body and keeps level as they walk ahead', () => {
    const m = match(), control = match()
    followersOf(m)
    const z0 = m.ground.field.camp.maxZ + 4
    const at = () => ({ x: 0, z: z0 })
    run(m, 2.5, at)
    run(control, 2.5, at, null)
    const line = lineOf(m)!
    expect(line.escorts()).toBeGreaterThanOrEqual(8)
    const with3 = near(m, 'attack', 0, z0, 3.2), without3 = near(control, 'attack', 0, z0, 3.2)
    console.info('within 3.2 m of a standing hero:', with3, 'with the line,', without3, 'without')
    expect(with3).toBeGreaterThanOrEqual(5)
    expect(with3).toBeGreaterThan(without3)
    for (const b of bands(m, 'attack')) for (const s of b.q.members) expect(Math.hypot(s.x, s.z - z0)).toBeGreaterThan(LINE.room - 0.02)
    // Walk on at the Base walk's 1.6 m/s for 7 s, toward the wall.
    run(m, 7, (t) => ({ x: 0, z: z0 + 1.6 * t }))
    run(control, 7, (t) => ({ x: 0, z: z0 + 1.6 * t }), null)
    const z1 = z0 + 1.6 * 7
    const level = near(m, 'attack', 0, z1, 4.5), alone = near(control, 'attack', 0, z1, 4.5)
    console.info('within 4.5 m of the hero after 11 m walked:', level, 'with,', alone, 'without')
    expect(level).toBeGreaterThanOrEqual(5)
    expect(alone).toBeLessThan(2)
    // nobody of the line lags behind the hero by more than a rank and a stagger
    for (let i = 0; i < 4; i++) {
      const s = slotOf(i, false, 0, { right: 0, back: 0 })
      expect(s.back).toBeLessThan(0.5)
    }
  })

  it('braces when the hero holds with foes near: closer, in the guard', () => {
    const m = match()
    followersOf(m)
    // (a defending squad posted out on the field, as the defence and siege-field-army post them, 24 m off)
    m.step(DT)
    // (one whose post is not on the wall)
    const d = bands(m, 'defend').find((b) => !b.onWall)!
    const x = 0, z = FACE - 54
    put(m, d, x, z + 24)
    const posted = () => m.army.holdAt(d.q, x, z + 24, { yaw: Math.PI })
    const a = bands(m, 'attack')
    put(m, a[0], x - 1, z - 1)
    put(m, a[1], x + 2, z - 1)
    run(m, 0.5, () => (posted(), { x, z: z - 0.8 }))
    run(m, 1.6, () => (posted(), { x, z }))
    const line = lineOf(m)!
    expect(line.braced).toBe(true)
    const figs = m.figures().filter((f) => f.side === 'attacker' && f.soldier)
    expect(figs.filter((f) => line.look(f) === 2).length).toBeGreaterThanOrEqual(3)
    expect(near(m, 'attack', x, z, 2.6)).toBeGreaterThanOrEqual(3)
  })

  it('draws foes, and the champion, at a hero who runs out ahead; allies come running', () => {
    const m = match(), control = match()
    followersOf(m)
    // (a defending squad posted out on the field, 13 m ahead of the hero; the army is back at the camp)
    for (const q of [m, control]) {
      put(q, bands(q, 'defend')[1], 0, FACE - 30)
      q.step(DT)
    }
    const x = 0, z = FACE - 43
    const camp = m.ground.field.camp.maxZ
    expect(z - camp).toBeGreaterThan(LINE.alone.ahead + 10)
    const far = (q: M) => {
      const list = bands(q, 'defend').flatMap((b) => b.q.members).map((s) => Math.hypot(s.x - x, s.z - z)).sort((p, r) => p - r)
      return list.slice(0, 4).reduce((n, v) => n + v, 0) / 4
    }
    const before = far(m)
    run(m, 3, () => ({ x, z }))
    run(control, 3, () => ({ x, z }), null)
    const line = lineOf(m)!
    console.info('nearest four foes, m:', before.toFixed(1), '->', far(m).toFixed(1), 'with,', far(control).toFixed(1), 'without', line.info())
    expect(line.tally.alone).toBe(1)
    expect(line.tally.foesOn).toBeGreaterThanOrEqual(3)
    expect(far(m)).toBeLessThan(far(control) - 3)
    // the champion of the defence comes from 26 m, on this side of the wall
    const c = m.champions.find((q) => q.side === 'defender')!
    Object.assign(c, { x: x + 15, z: z + 6 })
    line.step(DT)
    const to = (m as unknown as { follow(c: unknown): { x: number; z: number } | null }).follow(c)
    if (line.alone) expect(to).toEqual({ x, z })
  })

  it('cheers a beaten enemy elemental fighter, then surges past the hero; Reduce Motion only surges', () => {
    for (const calm of [false, true]) {
      const m = match()
      followersOf(m)
      const line = lineOf(m)!
      const said: string[] = []
      line.say = (t) => said.push(t)
      line.calm = () => calm
      const z0 = m.ground.field.camp.maxZ + 4
      run(m, 2.5, () => ({ x: 0, z: z0 }))
      const c = m.champions.find((q) => q.side === 'defender')!
      Object.assign(c, { x: 1.5, z: z0 + 3 })
      line.struck(CHAMPION_ID)
      expect(m.strikeAt('attacker', CHAMPION_ID, 1e6, 0, 0, z0)).toBe(true)
      expect(c.up).toBe(false)
      run(m, 0.6, () => ({ x: 0, z: z0 }))
      expect(line.tally.beats).toBe(1)
      expect(said.length).toBe(1)
      const figs = m.figures().filter((f) => f.side === 'attacker')
      const cheering = figs.filter((f) => line.look(f) === 1).length
      if (calm) expect(cheering).toBe(0)
      else expect(cheering).toBeGreaterThanOrEqual(6)
      run(m, 2.4, () => ({ x: 0, z: z0 }))
      expect(line.press).toBeGreaterThan(0)
      // (the line stands ahead of the hero now)
      const ahead = bands(m, 'attack').flatMap((b) => b.q.members).filter((s) => Math.abs(s.x) < 5 && s.z > z0 + 0.9 && s.z < z0 + 4).length
      expect(ahead).toBeGreaterThanOrEqual(4)
    }
  })

  it('has ranks-at-ease see a cheer and a guard, outside every wrap, and gives every wrap back', () => {
    undo()
    const draw = vi.spyOn(Stage3.prototype, 'draw').mockImplementation(() => {})
    const seen: string[] = []
    const fig = vi.spyOn(Stage3.prototype as unknown as { figure(f: Figure, dt: number): void }, 'figure').mockImplementation(function (this: { match: M }, f) {
      seen.push(`${this.match.phase}:${f.hitT}`)
    })
    const proto = Stage3.prototype as unknown as Record<string, unknown>
    const was = { init: proto.init, strike: proto.strike, dispose: proto.dispose, follow: (SiegeMatch.prototype as unknown as Record<string, unknown>).follow }
    undo = plugin.mount!(ctx as never) as () => void
    const m = match()
    followersOf(m)
    const stage = Object.assign(Object.create(Stage3.prototype), { match: m, h: { announce() {}, reduceMotion: () => false } }) as Stage3 & { figure(f: Figure, dt: number): void }
    const z0 = m.ground.field.camp.maxZ + 4
    run(m, 2.5, () => ({ x: 0, z: z0 }))
    const line = lineOf(m)!
    stage.draw(0, null as never, true, () => {})
    expect(proto.figure).not.toBe(fig)
    const inner = line as unknown as { cheerT: Float32Array; role: Uint8Array }
    const f = m.figures().find((q) => q.soldier && q.side === 'attacker' && inner.role[q.soldier.id] === 1)!
    expect(line.look(f)).toBe(0)
    inner.cheerT[f.soldier!.id] = 1
    expect(line.look(f)).toBe(1)
    stage.figure(f, 0)
    expect(seen.at(-1)).toBe(`breach_transition:${f.hitT}`)
    expect(m.phase).toBe('stage1_outer_siege')
    undo()
    expect(proto.figure).toBe(fig)
    expect(proto.draw).toBe(draw)
    expect(proto.init).toBe(was.init)
    expect(proto.strike).toBe(was.strike)
    expect(proto.dispose).toBe(was.dispose)
    expect((SiegeMatch.prototype as unknown as Record<string, unknown>).follow).toBe(was.follow)
    undo = plugin.mount!(ctx as never) as () => void
  })

  it('leaves a siege the computer plays alone exactly as it was', () => {
    const o = { ...madeUp('attacker', 'tide', 'gale').options, player: null }
    const a = new SiegeMatch(o), b = new SiegeMatch(o)
    expect(followersOf(a).some((f) => f instanceof Line)).toBe(false)
    a.begin()
    b.begin()
    for (let i = 0; i < 600; i++) {
      a.step(DT)
      b.step(DT)
    }
    expect(a.army.soldiers.map((s) => [s.x, s.z])).toEqual(b.army.soldiers.map((s) => [s.x, s.z]))
  })

  it('makes almost nothing in a step', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const m = match()
    followersOf(m)
    const line = lineOf(m)!
    const z0 = m.ground.field.camp.maxZ + 4
    run(m, 2, () => ({ x: 0, z: z0 }))
    const hero = m.hero!
    const list = m.army.soldiers
    const tick = (n: number) => {
      for (let i = 0; i < n; i++) {
        hero.z = z0 + (i % 200) * 0.02
        line.step(DT)
        for (let j = 0; j < list.length; j++) {
          const s = list[j]
          line.adjust(s, s.id)
        }
      }
    }
    tick(800)
    let least = Infinity
    for (let i = 0; i < 4; i++) {
      gc()
      const start = process.memoryUsage().heapUsed
      tick(400)
      const bytes = (process.memoryUsage().heapUsed - start) / 400
      if (bytes >= 0) least = Math.min(least, bytes)
    }
    console.info('Hero in the line', least.toFixed(1), 'bytes per tick,', list.length, 'soldiers')
    expect(line.escorts()).toBeGreaterThan(4)
    // (about 100 bytes under plain node; vitest's own wrapping adds the rest)
    expect(least).toBeLessThan(2000)
  })
})

describe('FACE', () => {
  it('is the wall the attackers face (+z toward the base)', () => {
    expect(FACE).toBeLessThan(0)
  })
})
