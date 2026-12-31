// The hero's special moves fell the enemy's ranks round them (src/features/siege-moves-land), and nothing else about a move
// changes: played side by side with the game as it was, every blow, every happening and every thing on the field is the same.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Stage3, madeUp } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { isOpen } from '../src/bases/siege/field/index.ts'
import { Living } from '../src/features/resolve-conflicts-681-685/living.ts'
import { companies } from '../src/features/siege-bf-crowd-soldiers/field.ts'
import { Extras, FIRST, isRanks, type Ranks } from '../src/features/siege-moves-land/ranks.ts'
import plugin from '../src/features/siege-moves-land/register.ts'
import { SEEN, THROW, TALL, farOf, highAt, timeOf, upOf, wayAt } from '../src/features/siege-moves-land/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { newBendFighter, stepFighter } from '../src/game/bending-fight.ts'
import { BEND_MOVES, type BendMoveId } from '../src/game/bending-moves.ts'
import { BendRunner as MoveRunner } from '../src/game/bending-run.ts'
import { elOf, newBendWorld, strike, type BendFx, type BendHit } from '../src/game/bending-world.ts'
import { press } from '../src/game/bending.ts'

const DT = 1 / 60
const ALL = Object.keys(BEND_MOVES) as BendMoveId[]
const moves = MoveRunner.prototype
const stages = Stage3.prototype
const real = { drive: moves.drive, init: stages.init, dispose: stages.dispose }
let off: (() => void) | null = null

beforeEach(() => {
  // (the runner's own `drive` reads the buttons and a siege's `init` builds a field to look at: only what a move does is here)
  stages.init = function () {}
  stages.dispose = function () {}
  moves.drive = function (this: MoveRunner) {
    const r = this as unknown as { world: never; sides: { f: ReturnType<typeof newBendFighter>; ctx: never }[]; bodies: never }
    stepFighter(r.world, r.sides[0].f, DT, { grounded: true, stun: 0, live: true } as never, r.sides[0].f.body.yaw, r.bodies)
    return {} as never
  }
})
afterEach(() => {
  off?.()
  off = null
  moves.drive = real.drive
  stages.init = real.init
  stages.dispose = real.dispose
})

const match = new SiegeMatch(madeUp('attacker', 'flame', 'stone').options)
match.begin()
const { field } = match.ground
/** An open spot, with open ground before it. */
const spot = (() => {
  for (let z = field.wall.faceZ - 40; z > field.camp.maxZ; z -= 1) for (let x = -20; x <= 20; x += 1) {
    let ok = true
    for (let d = -3; d <= 16 && ok; d++) for (const s of [-3, 0, 3]) ok &&= isOpen(field, x + s, z + d, 0.6)
    if (ok) return { x, z }
  }
  throw new Error('no open ground')
})()

/** Real soldiers of the ranks at these places from the hero (to the left, ahead). */
function ranksAt(at: readonly (readonly [number, number])[], side = 'defender'): Ranks {
  return {
    posts: at.map(([x, z]) => ({ x: spot.x + x, z: spot.z + z })),
    figures: at.map(([x, z]) => ({ side, x: spot.x + x, z: spot.z + z, yaw: Math.PI, scale: 1, lift: 0 })),
    state: new Uint8Array(at.length).fill(1),
    down: new Float64Array(at.length).fill(-1),
  }
}
/** Three abreast, from right before the hero to 12 m off. */
const CROWD = Array.from({ length: 12 }, (_, i) => [[-1.1, 1.2 + i], [0, 1.2 + i], [1.1, 1.2 + i]] as const).flat()

interface Told { hits: BendHit[]; fx: BendFx[] }
function field3(ranks: Ranks | null, { side = 'attacker', stage = 'outer', foes = [[0.4, 7], [-2, 9], [0.9, 1.9]] as readonly (readonly [number, number])[] } = {}) {
  const told: Told = { hits: [], fx: [] }
  const f = newBendFighter(1, 0)
  Object.assign(f.body, { x: spot.x, z: spot.z, yaw: 0 })
  f.state.stamina = 1e6
  const actor = { id: 1, x: spot.x, z: spot.z, yaw: 0, alive: true, stunT: 0, mv: { y: 0, vx: 0, vz: 0, grounded: true } }
  const targets = foes.map(([x, z], i) => ({ id: 7_000_000 + i, x: spot.x + x, z: spot.z + z, r: 0.5, y: 0, tall: 1.8, yaw: Math.PI, vx: 0, vz: 0, immune: false, thing: false, cold: false, tough: false }))
  const world = newBendWorld(1)
  world.open = { mark: targets.length ? targets[0].id : -1, solid: () => false }
  const runner = Object.assign(Object.create(moves), {
    world, bodies: [f.body], pool: [], chilled: new Map(), pressed: new Map(), casts: {}, hits: new Set(), t: 0, time: 0, pending: 0,
    stats: { thrown: 0, landed: 0, freezes: 0, damage: {} }, begun: null, water: { spout() {} },
    sides: [{ f, actor, feel: {} }],
    looks: [{ event: (e: BendFx) => void told.fx.push({ ...e }), sync() {} }],
    host: { sound() {}, shake() {}, grass() {}, part: () => false },
    open: { targets: () => targets, strike: (_: number, s: BendHit) => (told.hits.push({ ...s }), true), frozen() {}, camYaw: () => 0, locked: () => -1, solid: () => false, instead: () => false },
  }) as MoveRunner
  const siege = Object.assign(Object.create(stages), {
    side, match: { stage, ground: { field } }, world: { root: { children: [{ userData: {} }, { userData: ranks ? { living: ranks } : {} }] } },
  }) as Stage3
  siege.init()
  const tick = (): void => {
    runner.pending = 0
    moves.drive.call(runner, actor as never, {} as never, true, DT)
    moves.step.call(runner, DT)
  }
  return { runner: runner as MoveRunner & { pending: number }, siege, world, told, tick, f, actor, targets }
}
const mount = (): void => { off = plugin.mount!({} as FeatureContext) as () => void }

/** One move, start to end: what it did to the foes, the field after every tick, and who of the ranks is down. */
function play(id: BendMoveId, ranks: Ranks | null, seconds = 4) {
  const g = field3(ranks)
  g.f.body.el = elOf(id)
  const film: string[] = []
  for (let i = 0; i < seconds / DT; i++) {
    if (i === 1) press(g.f.state, id)
    // (the second press of what has one)
    if (i === 100 && !g.f.state.id) press(g.f.state, id)
    g.tick()
    film.push(JSON.stringify(g.world.things))
  }
  return { ...g, film, down: ranks ? [...ranks.down].filter((d) => d >= 0).length : 0 }
}

/** What only guards, carries or frees the hero. */
const QUIET = new Set<BendMoveId>()

describe('every special move', () => {
  const felled: string[] = []
  it.each(ALL.map((id) => [id]))('%s does to the foes just what it did, whoever stands in between', (id) => {
    const was = play(id, null)
    mount()
    const ranks = ranksAt(CROWD)
    const now = play(id, ranks)
    expect(now.told.hits).toEqual(was.told.hits)
    expect(was.film.findIndex((t, i) => t !== now.film[i]), 'the first tick in which the field differs').toBe(-1)
    // the happenings too, but for the few blows that are seen on the ranks: those shake nothing
    const seen = [...now.told.fx]
    for (const e of was.told.fx) {
      const i = seen.findIndex((q) => JSON.stringify(q) === JSON.stringify(e))
      expect(i, `${e.type} is still there`).toBeGreaterThanOrEqual(0)
      seen.splice(i, 1)
    }
    for (const e of seen) expect([e.type, e.shake]).toEqual(['hit', 0])
    expect(seen.length, 'a move that meets many does not fill the picture').toBeLessThanOrEqual(SEEN.most + SEEN.again * 4)
    if (now.down) expect(seen.length).toBeGreaterThan(0)
    felled.push(`${id} ${now.down}`)
    const strikes = was.told.hits.some((h) => h.damage > 0)
    if (strikes) expect(now.down, 'whoever hurts a foe fells a rank').toBeGreaterThan(0)
    else QUIET.add(id)
  })
  it('that hurts anybody at all fells somebody', () => {
    console.log(`felled of ${CROWD.length}: ${felled.join(', ')}\nno blow of their own here: ${[...QUIET].join(', ')}`)
    expect(felled.length).toBe(ALL.length)
    expect(QUIET.size).toBeLessThan(ALL.length / 2)
  })
})

describe('who is met', () => {
  it('a Ground Pound fells those round the hero and nobody further off', () => {
    mount()
    const ranks = ranksAt([[1, 1], [-1.5, 0.5], [0, -2], [0, 14], [12, 0]])
    const g = field3(ranks)
    g.tick()
    const { length } = (g.runner as unknown as { bodies: unknown[] }).bodies
    moves.pound.call(g.runner, g.actor as never)
    expect((g.runner as unknown as { bodies: unknown[] }).bodies.length).toBe(length)
    expect([...ranks.down].map((d) => d >= 0)).toEqual([true, true, true, false, false])
    expect(g.world.hits.every((h) => h.to < FIRST)).toBe(true)
  })
  it('what a charged move lets go, which runs over the bodies before the step', () => {
    // (charged-techniques stands before `step` and is mounted earlier: so it is inside of this feature)
    const { step } = moves
    const saw: number[] = []
    moves.step = function (this: MoveRunner, dt) {
      const r = this as unknown as { world: ReturnType<typeof newBendWorld>; bodies: Parameters<typeof strike>[2][] }
      for (const b of r.bodies) if (b.side === 1 && b.z - spot.z < 3) {
        saw.push(b.id)
        strike(r.world, { move: 'ground-pound', kind: 'bolt', el: 'fire', by: 1 }, b, { damage: 10, knock: 5 }, 0, 1, b.x, 1, b.z, b.x, b.z - 1, 0.3)
      }
      step.call(this, dt)
    }
    try {
      mount()
      const ranks = ranksAt([[0, 2], [0, 8]])
      const g = field3(ranks)
      g.tick()
      g.tick()
      expect(saw).toContain(FIRST)
      expect([...ranks.down].map((d) => d >= 0)).toEqual([true, false])
      expect(g.told.hits.length).toBeGreaterThan(0)
      expect(g.told.hits.every((h) => (h as unknown as { to: number }).to < FIRST)).toBe(true)
      off!()
      off = null
    } finally {
      moves.step = step
    }
  })
  it('goes wrong quietly: the move goes on, and the ranks are passed by', () => {
    mount()
    const ranks = ranksAt(CROWD)
    Object.defineProperty(ranks, 'posts', { value: new Array(CROWD.length) }) // (nobody has a place any more)
    const g = field3(ranks)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    g.tick()
    expect(() => moves.pound.call(g.runner, g.actor as never)).not.toThrow()
    expect(g.world.hits.length).toBeGreaterThan(0)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(() => g.tick()).not.toThrow()
    warn.mockRestore()
  })
  it('not the hero\'s own side, nobody who is not drawn as a soldier, and nobody twice', () => {
    mount()
    for (const ranks of [ranksAt(CROWD, 'attacker'), Object.assign(ranksAt(CROWD), { state: new Uint8Array(CROWD.length) })]) {
      const g = field3(ranks)
      g.tick()
      moves.pound.call(g.runner, g.actor as never)
      expect([...ranks.down].every((d) => d === -1)).toBe(true)
      g.siege.dispose()
    }
    const ranks = ranksAt([[0, 1]])
    ranks.down[0] = 2
    const g = field3(ranks)
    g.tick()
    moves.pound.call(g.runner, g.actor as never)
    expect(ranks.down[0]).toBe(2)
  })
  it('not in a defense, not inside the walls, not after the siege', () => {
    mount()
    for (const [how, gone] of [[{ side: 'defender' }, false], [{ stage: 'inner' }, false], [{}, true]] as const) {
      const ranks = ranksAt(CROWD)
      const g = field3(ranks, how)
      if (gone) g.siege.dispose()
      g.tick()
      moves.pound.call(g.runner, g.actor as never)
      expect([...ranks.down].every((d) => d === -1)).toBe(true)
    }
  })
  it('the real ranks of a siege are what is asked for', () => {
    const living = new Living(companies(field, () => 0))
    expect(isRanks(living)).toBe(true)
    const r = living as unknown as Ranks
    const i = r.figures.findIndex((f) => f.side === 'defender')
    ;(r.state as Uint8Array)[i] = 1
    const extras = new Extras(r, field)
    expect(extras.look(r.figures[i].x, r.figures[i].z + 3)).toBe(1)
    expect(extras.bodies[0].tall).toBeCloseTo(TALL * r.figures[i].scale)
    expect(extras.fell(extras.bodies[0].id, 0, 1, 5, 0)).toBe(true)
    expect(living.info().down).toBe(1)
    expect(isRanks({})).toBe(false)
    expect(isRanks(null)).toBe(false)
  })
})

describe('the throw', () => {
  it('goes the way of the blow, up and down again, and ends on the ground', () => {
    const ranks = ranksAt([[0, 2]])
    const extras = new Extras(ranks, field)
    extras.look(spot.x, spot.z)
    extras.fell(FIRST, 0, 1, 9, 6)
    let top = 0
    let last = spot.z + 2
    for (let i = 0; i < 90; i++) {
      extras.step(DT)
      top = Math.max(top, ranks.figures[0].lift)
      expect(ranks.posts[0].z).toBeGreaterThanOrEqual(last)
      last = ranks.posts[0].z
    }
    expect(top).toBeGreaterThan(0.4)
    expect(top).toBeLessThan(1.2)
    expect(ranks.figures[0].lift).toBe(0)
    expect(last - spot.z - 2).toBeCloseTo(farOf(9), 5)
  })
  it('stops short of the wall', () => {
    const ranks = ranksAt([[0, field.wall.faceZ - 1.2 - spot.z]])
    const extras = new Extras(ranks, field)
    extras.look(spot.x, field.wall.faceZ - 3)
    extras.fell(FIRST, 0, 1, 30, 0)
    for (let i = 0; i < 60; i++) extras.step(DT)
    expect(ranks.posts[0].z).toBeLessThanOrEqual(field.wall.faceZ - 0.5)
  })
  it('nobody is left hanging in the air when the feature goes', () => {
    const ranks = ranksAt([[0, 2]])
    const extras = new Extras(ranks, field)
    extras.look(spot.x, spot.z)
    extras.fell(FIRST, 0, 1, 9, 6)
    extras.step(0.1)
    expect(ranks.figures[0].lift).toBeGreaterThan(0)
    extras.land()
    expect(ranks.figures[0].lift).toBe(0)
  })
  it('has its limits', () => {
    expect(farOf(100)).toBe(THROW.most)
    expect(farOf(-3)).toBe(0)
    expect(upOf(2, 0)).toBe(0)
    expect(upOf(THROW.hard, 0)).toBe(THROW.hop)
    expect(upOf(0, 99)).toBe(THROW.top)
    expect(timeOf(0)).toBe(THROW.least)
    expect([wayAt(-1, 1), wayAt(1, 1), wayAt(9, 1)]).toEqual([0, 1, 1])
    expect(highAt(timeOf(4), 4)).toBeCloseTo(0, 6)
  })
})

it('gives everything back', () => {
  const own = [moves.drive, moves.pound, moves.step, (moves as unknown as { gather: unknown }).gather, stages.init, stages.dispose]
  mount()
  expect(moves.step).not.toBe(own[2])
  off!()
  off = null
  expect([moves.drive, moves.pound, moves.step, (moves as unknown as { gather: unknown }).gather, stages.init, stages.dispose]).toEqual(own)
})

it('leaves next to nothing behind while no move is out', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const cost = (): number => {
    const g = field3(ranksAt(CROWD))
    const go = (n: number): void => { for (let i = 0; i < n; i++) g.tick() }
    go(3000)
    let least = Infinity
    for (let k = 0; k < 6; k++) {
      gc()
      const from = process.memoryUsage().heapUsed
      go(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - from) / 400)
    }
    return least
  }
  const was = cost()
  mount()
  const now = cost()
  console.log(`bytes a tick with ${CROWD.length} of the ranks near and no move out: ${was.toFixed(0)} before, ${now.toFixed(0)} now`)
  expect(now - was).toBeLessThan(400)
})
