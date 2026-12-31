// The outer guard's fourth order (src/features/siege-guard-ambush): where they hide, that they get there, when they strike,
// what the surprise is worth, and that the guard's own three orders stay as they were. The tray itself is checked in the built
// game: src/features/siege-guard-ambush/lab/check.cjs.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { FACE, siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { isOpen } from '../src/bases/siege/field/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { acrossAt } from '../src/features/siege-field-army/rules.ts'
import { GUARD, ORDERS, guardPosts } from '../src/features/siege-outer-guard/rules.ts'
import { OuterGuard } from '../src/features/siege-outer-guard/siege.ts'
import { GuardTiles } from '../src/features/siege-outer-guard/tiles.ts'
import { ID, SAID, ambushOf, teach } from '../src/features/siege-guard-ambush/ambush.ts'
import { dress } from '../src/features/siege-guard-ambush/register.ts'
import { AMBUSH, busiest, hides, springs, wayTo } from '../src/features/siege-guard-ambush/rules.ts'

const DT = 1 / 20
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
function guarded(o: Partial<SiegeMatch['o']> = {}): { m: SiegeMatch; g: OuterGuard; said: string[] } {
  const m = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['f', 'g', 'h'].map(men),
    wallLevel: 2, turretLevel: 2, player: 'defender', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
  })
  const g = new OuterGuard(m)
  g.post()
  const said: string[] = []
  g.say = (t) => said.push(t)
  m.begin()
  return { m, g, said }
}
function run(m: SiegeMatch, g: OuterGuard, seconds: number, until: () => boolean = () => false): number {
  let t = 0
  for (; t < seconds && !m.result && !until(); t += DT) {
    m.step(DT)
    g.step(DT)
    m.events.length = 0
  }
  return t
}
const foes = (m: SiegeMatch) => [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length)
const fallen = (m: SiegeMatch): number => m.own('attacker').total - m.own('attacker').left

let forget: () => void
beforeEach(() => { forget = teach() })
afterEach(() => forget())

describe('rules', () => {
  it('finds free ground beside every road for every squad, on every map, out of the soldiers\' notice', () => {
    for (const faction of FACTION_IDS) for (let seed = 1; seed <= 12; seed++) {
      const { field } = siegeGround(faction, seed)
      for (const road of ['left', 'center', 'right'] as const) {
        const spots = hides(field, road, guardPosts(10).length, FACE)
        expect(spots.length, `${faction} ${seed} ${road}`).toBeGreaterThanOrEqual(3)
        for (const p of spots) {
          expect(isOpen(field, p.x, p.z, 1)).toBe(true)
          expect(Math.abs(p.x - acrossAt(field.lanes[road].line, p.z))).toBeGreaterThan(15)
          expect(p.z).toBeLessThan(FACE - 8)
        }
      }
    }
  })

  it('leads round a ridge, and straight on where there is none', () => {
    const { field } = siegeGround('stone', 7)
    const out = { x: 0, z: 0 }
    expect(wayTo(field, { x: 0, z: -66 }, { x: 18, z: -68 }, out)).toEqual({ x: 18, z: -68 })
    const ridge = field.obstacles.find((o) => o.kind === 'ridge' && o.a.x > 0 && o.b.z > -90)!
    const via = wayTo(field, { x: 42, z: -90 }, { x: -18, z: -90 }, out)
    expect(via.z).toBeGreaterThan(ridge.b.z + ridge.radius)
    expect(isOpen(field, via.x, via.z, 1)).toBe(true)
  })

  it('goes to the road most of them take, and to the gate\'s before the roads part', () => {
    const { lanes } = siegeGround('stone', 7).field
    expect(busiest([], lanes)).toBe('center')
    expect(busiest([{ x: 42, z: -93, n: 12 }, { x: 5, z: -93, n: 6 }], lanes)).toBe('left')
    expect(busiest([{ x: -44, z: -93, n: 6 }, { x: 5, z: -93, n: 6 }], lanes)).toBe('center')
    expect(busiest([{ x: 42, z: lanes.left.line[0].z, n: 12 }], lanes)).toBe('center')
  })

  it('springs once they are past, or as soon as somebody is found', () => {
    expect(springs(FACE - AMBUSH.before - 1, 40, FACE)).toBe(false)
    expect(springs(FACE - AMBUSH.before + AMBUSH.past + 1, 40, FACE)).toBe(true)
    expect(springs(FACE - 60, AMBUSH.found - 1, FACE)).toBe(true)
  })
})

describe('on the field', () => {
  it('hides in time, waits, strikes once, falls back and needs a rest', () => {
    const { m, g, said } = guarded()
    const a = ambushOf(g)
    expect(g.give(ID)).toBeNull()
    expect(g.give(ID)).toMatch(/already/)
    run(m, g, 60, () => a.striking > 0)
    expect(a.sprung).toBe(1)
    // (nobody was lost on the way there, and all lie beside the road)
    expect(g.left).toBeGreaterThan(g.total - 5)
    for (const u of g.units) expect(Math.abs(u.band.proxy.x - acrossAt(m.ground.field.lanes[a.road].line, u.band.proxy.z)), u.band.id).toBeGreaterThan(9)
    expect(Math.max(...foes(m).map((b) => b.proxy.z))).toBeGreaterThan(FACE - AMBUSH.before)
    run(m, g, AMBUSH.strike + 1)
    expect(g.order).toBe('back')
    expect(said).toContain(SAID.now)
    expect(said).toContain(SAID.back)
    expect(g.give(ID)).toMatch(/^They need \d+ s/)
    expect(a.sprung).toBe(1)
  })

  it('sends nobody across the enemy\'s road for a place on the far side', () => {
    const { m, g } = guarded()
    // (everybody comes by the right-hand road, at x -44)
    for (const b of foes(m)) for (const s of b.q.members) [s.x, s.z] = [-41 + (s.id % 3), -119]
    for (const b of foes(m)) [b.proxy.x, b.proxy.z] = [-41, -119]
    g.give(ID)
    run(m, g, 0.3)
    expect(ambushOf(g).road).toBe('right')
    const order = [...g.units].sort((a, b) => a.band.proxy.x - b.band.proxy.x).map((u) => ambushOf(g)['place'].get(u)!.x)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('fells attackers where holding the roads fells hardly any', () => {
    let [held, struck] = [0, 0]
    for (const [attacker, defender] of [['flame', 'stone'], ['tide', 'gale'], ['gale', 'flame']] as const) for (const ambush of [false, true]) {
      const { m, g } = guarded({ attacker, defender })
      if (ambush) g.give(ID)
      run(m, g, 55, () => m.stage !== 'outer')
      if (ambush) struck += fallen(m)
      else held += fallen(m)
    }
    expect(struck).toBeGreaterThan(held + 5)
  }, 60_000)

  it('counts the surprise only for the guard, only from the first contact on, and only for a while', () => {
    const { m, g } = guarded()
    const a = ambushOf(g)
    const other = m.lanes.squads[0].id
    const mine = g.units[0].band.id
    g.give(ID)
    expect(m.stances.squadEffect(mine)).toEqual({ damage: 1, taken: 1 })
    run(m, g, 60, () => a.surprise > 0)
    expect(m.stances.squadEffect(mine)).toEqual({ damage: AMBUSH.surprise.damage, taken: AMBUSH.surprise.taken })
    // (the garrison's squads deal and take what they would without it, wherever they stand by now)
    const theirs = { ...m.stances.squadEffect(other) }
    const left = a.surprise
    a.surprise = 0
    expect(m.stances.squadEffect(other)).toEqual(theirs)
    a.surprise = left
    run(m, g, AMBUSH.strike)
    expect(m.stances.squadEffect(mine)).toEqual({ damage: 1, taken: 1 })
  })

  it('is dropped the moment another order is given', () => {
    const { m, g } = guarded()
    const a = ambushOf(g)
    g.give(ID)
    run(m, g, 60, () => a.striking > 0)
    expect(g.give('back')).toBeNull()
    run(m, g, 0.5)
    expect([a.striking, a.surprise]).toEqual([0, 0])
    expect(a.wait).toBeGreaterThan(20)
  })

  it('is refused when they would be seen, and inside the walls', () => {
    const { m, g } = guarded()
    run(m, g, 60, () => Math.max(...foes(m).map((b) => b.proxy.z)) > FACE - AMBUSH.before - 5)
    expect(g.give(ID)).toBe(SAID.late)
    expect(g.order).toBe('hold')
    run(m, g, 400, () => m.stage === 'inner')
    if (m.stage === 'inner') expect(g.give(ID)).toMatch(/inside/)
  }, 30_000)

  it('leaves the other orders exactly as they were', () => {
    const play = (): unknown => {
      const { m, g } = guarded({ attacker: 'tide', defender: 'gale' })
      run(m, g, 25)
      g.give('charge')
      run(m, g, 25)
      return [...m.bands.values()].map((b) => [b.id, b.proxy.x, b.proxy.z, b.proxy.hp])
    }
    const taught = play()
    forget()
    const plain = play()
    forget = teach()
    expect(taught).toEqual(plain)
  }, 30_000)
})

describe('the tray', () => {
  it('has one order more on a key of its own, and gives everything back', () => {
    expect(ORDERS.map((o) => o.id)).toEqual(['hold', 'charge', 'back', ID])
    expect(new Set(ORDERS.map((o) => o.key)).size).toBe(4)
    const { step, give } = OuterGuard.prototype
    const { show } = GuardTiles.prototype as unknown as { show: unknown }
    expect(typeof show).toBe('function')
    const undress = dress()
    expect((GuardTiles.prototype as unknown as { show: unknown }).show).not.toBe(show)
    undress()
    expect((GuardTiles.prototype as unknown as { show: unknown }).show).toBe(show)
    forget()
    expect(ORDERS.map((o) => o.id)).toEqual(['hold', 'charge', 'back'])
    expect(OuterGuard.prototype.step).not.toBe(step)
    expect(OuterGuard.prototype.give).not.toBe(give)
    forget = teach()
  })
})

it('costs next to nothing a tick, hidden or striking', () => {
  const { m, g } = guarded({ wallLevel: 10, turretLevel: 10 })
  const a = ambushOf(g)
  g.give(ID)
  const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
  const measure = (): number => {
    const runs: number[] = []
    for (let k = 0; k < 41; k++) {
      const h = node.memoryUsage().heapUsed
      for (let i = 0; i < 240; i++) {
        if (a.striking) a.striking = AMBUSH.strike
        g.step(1 / 60)
      }
      runs.push((node.memoryUsage().heapUsed - h) / 240)
    }
    const whole = runs.filter((b) => b >= 0).sort((x, y) => x - y)
    return whole[whole.length >> 1]
  }
  run(m, g, 1)
  measure()
  const hidden = measure()
  run(m, g, 60, () => a.striking > 0)
  measure()
  const striking = measure()
  if ((globalThis as unknown as { process: { env: Record<string, string> } }).process.env.VERBOSE) console.log(`ambush: ${hidden.toFixed(0)} bytes a tick hidden, ${striking.toFixed(0)} striking`)
  expect(hidden).toBeLessThan(1000)
  expect(striking).toBeLessThan(1000)
  expect(GUARD.look).toBeGreaterThan(0.2)
})
