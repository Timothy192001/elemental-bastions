// The player's guard outside the wall of a base they defend (src/features/siege-outer-guard): where it stands, what its three
// orders do, and what it must leave as it was: the garrison's own orders, whose loss counts, the player's attacks. The tray
// itself is checked in the built game: src/features/siege-outer-guard/lab/check.cjs.
import { describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { FACE, siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SIEGE_LIMITS } from '../src/bases/perf/tiers.ts'
import { isOpen } from '../src/bases/siege/field/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { GUARD, ORDERS, clearOf, footOf, guardPosts, reliefFor, secondLine, targetsOf } from '../src/features/siege-outer-guard/rules.ts'
import { acrossAt } from '../src/features/siege-field-army/rules.ts'
import { LINES, OuterGuard, PREFIX, RELIEF } from '../src/features/siege-outer-guard/siege.ts'
import { SiegeTactic } from '../src/features/war-gate-tactics/siege.ts'

const DT = 1 / 20
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
const siege = (o: Partial<SiegeMatch['o']> = {}): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g', 'h'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'defender', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
})
function guarded(o: Partial<SiegeMatch['o']> = {}): { m: SiegeMatch; g: OuterGuard; said: string[] } {
  const m = siege(o)
  const g = new OuterGuard(m)
  g.post()
  const said: string[] = []
  g.say = (t) => said.push(t)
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
const front = (m: SiegeMatch): number => Math.max(...foes(m).map((b) => b.proxy.z))
const mean = (g: OuterGuard): number => {
  const up = g.units.filter((u) => u.band.q.members.length)
  return up.reduce((n, u) => n + u.band.proxy.z, 0) / up.length
}

describe('rules', () => {
  it('has three orders on keys the tray does not use', () => {
    expect(ORDERS.map((o) => o.id)).toEqual(['hold', 'charge', 'back'])
    expect(new Set(ORDERS.map((o) => o.key))).toEqual(new Set(['Digit7', 'Digit8', 'Digit9']))
  })

  it('has open ground outside the wall for every place, on every map', () => {
    for (const faction of FACTION_IDS) for (let seed = 1; seed <= 8; seed++) {
      const { field } = siegeGround(faction, seed)
      for (const road of ['left', 'center', 'right'] as const) for (let n = 1; n <= guardPosts(10).length; n++) for (let k = 0; k < n; k++) {
        for (const at of [footOf(road, k, n, field.lanes, FACE), secondLine(road, k, n, field.lanes, FACE)]) {
          const p = clearOf(field, at, acrossAt(field.lanes[road].line, at.z))
          expect(p.z).toBeLessThan(FACE - 10)
          expect(isOpen(field, p.x, p.z, 1), `${faction} ${seed} ${road} ${k} of ${n}`).toBe(true)
        }
      }
      expect(secondLine('center', 0, 2, field.lanes, FACE).x).toBeLessThan(secondLine('center', 1, 2, field.lanes, FACE).x)
    }
  })

  it('shares the foes out, and doubles up only when there are too few', () => {
    const at = (x: number) => ({ x, z: 0 })
    expect(targetsOf([at(0), at(1), at(2)], [at(0), at(50)], [])).toEqual([0, 0, 1])
    expect(targetsOf([at(0), at(1), at(2)], [at(0)], [])).toEqual([0, 0, 0])
    expect(targetsOf([at(0)], [], [])).toEqual([-1])
  })
})

describe('on the field', () => {
  it('stands there from the walk-up on, drawn by the siege, and the attackers bring more', () => {
    const plain = siege()
    const { m, g } = guarded()
    const n = guardPosts(2).length
    expect(g.left).toBe(n * GUARD.size)
    expect(m.own('defender').total).toBe(plain.own('defender').total + n * GUARD.size)
    expect(m.waiting.filter((c) => c.id.startsWith(RELIEF))).toHaveLength(reliefFor(n))
    expect(reliefFor(n)).toBeGreaterThan(0)
    for (const u of g.units) for (const s of u.band.q.members) expect(s.z).toBeLessThan(FACE - 5)
    const keys = m.figures().map((f) => f.key)
    expect(new Set(keys).size).toBe(keys.length)
    g.post()
    expect(g.units).toHaveLength(n)
  })

  it('keeps its places, is no bother to the lowest tier, and leaves the garrison its own', () => {
    const { m, g } = guarded({ wallLevel: 10, turretLevel: 10 })
    const plain = siege({ wallLevel: 10, turretLevel: 10 })
    expect(m.figures().length).toBeLessThan(SIEGE_LIMITS.low.soldiers)
    m.begin()
    plain.begin()
    run(m, g, 5)
    for (let t = 0; t < 5; t += DT) plain.step(DT)
    for (const u of g.units) expect(Math.hypot(u.band.proxy.x - u.order.x, u.band.proxy.z - u.order.z), u.band.id).toBeLessThan(2)
    expect(m.lanes.squads.map((s) => s.id)).toEqual(plain.lanes.squads.map((s) => s.id))
    for (const s of plain.lanes.squads) expect(m.stances.orders.get(s.id)).toEqual(plain.stances.orders.get(s.id))
    expect(g.units.every((u) => m.stances.squadEffect(u.band.id).damage === 1 && m.stances.squadEffect(u.band.id).taken === 1)).toBe(true)
  })

  it('is not moved by the War Gate\'s tactics, nor counted among the squads they place', () => {
    const plain = siege()
    new SiegeTactic(plain, 'hold')
    const m = siege()
    const g = new OuterGuard(m)
    new SiegeTactic(m, 'hold')
    g.post()
    for (const [id, b] of plain.bands) expect(m.bands.get(id)!.proxy.x).toBeCloseTo(b.proxy.x, 5)
    for (const u of g.units) expect(u.band.proxy.z).toBeLessThan(FACE - 10)
  })

  it('meets the attackers on the road, and the first line gives ground', () => {
    const { m, g, said } = guarded()
    m.begin()
    let struck = false
    run(m, g, 90, () => {
      for (const b of foes(m)) for (const s of b.q.members) if (s.hitT < 0.5) struck = true
      for (const u of g.units) for (const s of u.band.q.members) expect(s.z, `${u.band.id} is outside`).toBeLessThan(FACE)
      return struck && said.includes(LINES.first)
    })
    expect(struck).toBe(true)
    expect(said).toContain(LINES.first)
  })
})

describe('orders', () => {
  it('called back, they gather before the wall and close on the road that is attacked', () => {
    const { m, g, said } = guarded()
    m.begin()
    expect(g.give('back')).toBeNull()
    expect(said).toEqual([ORDERS[2].said])
    run(m, g, 14)
    for (const u of g.units) if (u.band.q.members.length && !u.band.chasing) expect(FACE - u.band.proxy.z, u.band.id).toBeLessThan(GUARD.foot.front + 5)
    expect(g.give('back')).toMatch(/already/)
    // the attackers are near: all of them at the foot of one road, in two ranks
    run(m, g, 60, () => front(m) > FACE - GUARD.shown)
    run(m, g, 1)
    const to = g.units.filter((u) => u.band.q.members.length).map((u) => u.order.x)
    expect(Math.max(...to) - Math.min(...to)).toBeLessThan(GUARD.foot.beside * GUARD.foot.abreast + 2)
  })

  it('forward again they take their first line back', () => {
    const { m, g } = guarded()
    m.begin()
    g.give('back')
    run(m, g, 6)
    const near = mean(g)
    expect(g.give('hold')).toBeNull()
    run(m, g, 3)
    expect(mean(g)).toBeLessThan(near - 5)
  })

  it('a sortie goes out to them, ends by itself, and has to be waited for', () => {
    const { m, g, said } = guarded()
    m.begin()
    expect(g.give('charge')).toBe('Nobody is in reach yet.')
    expect(g.wait).toBe(0)
    run(m, g, 60, () => front(m) > FACE - 75)
    const gap = (): number => Math.min(...g.units.filter((u) => u.band.q.members.length).flatMap((u) => foes(m).map((b) => Math.hypot(b.proxy.x - u.band.proxy.x, b.proxy.z - u.band.proxy.z))))
    expect(g.give('charge')).toBeNull()
    expect(g.give('charge')).toMatch(/already/)
    run(m, g, 6)
    expect(gap()).toBeLessThan(6)
    run(m, g, GUARD.charge.time)
    expect(g.order).toBe('hold')
    expect(said).toContain(LINES.spent)
    expect(g.give('charge')).toMatch(/^They need \d+ s/)
    // called off, it is spent as well
    g.wait = 0
    if (g.left) {
      g.give('charge')
      expect(g.give('back')).toBeNull()
      expect(g.wait).toBe(GUARD.charge.wait)
    }
  })

  it("meets the attackers' relief as levies like themselves, once", () => {
    const { m, g } = guarded()
    m.begin()
    run(m, g, 1)
    const own = foes(m)[0].q.members[1].maxHp
    for (const b of foes(m)) for (const s of [...b.q.members]) m.army.hit(s.id, { damage: 1e4, knock: 0, fromX: 0, fromZ: 0, faction: 'stone' })
    // (two rounds: the enemy's own reserve comes first)
    run(m, g, 1)
    for (const b of foes(m)) if (!b.id.startsWith(RELIEF)) for (const s of [...b.q.members]) m.army.hit(s.id, { damage: 1e4, knock: 0, fromX: 0, fromZ: 0, faction: 'stone' })
    run(m, g, 2)
    const relief = foes(m).filter((b) => b.id.startsWith(RELIEF))
    expect(relief).toHaveLength(reliefFor(guardPosts(2).length))
    for (const b of relief) expect(b.q.members[1].maxHp).toBeCloseTo(own * GUARD.health, 5)
  })

  it('says why when there is nobody left to order, or nothing yet', () => {
    const { m, g, said } = guarded()
    expect(g.give('back')).toBe('Not now.')
    m.begin()
    for (const u of g.units) for (const s of [...u.band.q.members]) for (let i = 0; i < 5; i++) m.army.hit(s.id, { damage: 1e4, knock: 0, fromX: 0, fromZ: -200, faction: 'flame' })
    run(m, g, 1)
    expect(g.left).toBe(0)
    expect(said).toContain(LINES.lost)
    expect(g.give('charge')).toMatch(/fallen/)
    expect([...m.stances.orders.keys()].some((id) => id.startsWith(PREFIX))).toBe(false)
  })
})

describe('what it leaves alone', () => {
  it("is nobody's loss at the payout, also when the fight goes inside", () => {
    const { m, g } = guarded()
    const plain = siege()
    for (const q of [m, plain]) q.begin()
    // the wall falls at once
    for (const q of [m, plain]) for (let i = 0; i < 400 && !q.opening; i++) for (const t of q.walls.parts) if (t.id === 'war-gate') (q as unknown as { strikeWall(id: string, d: number): number }).strikeWall('gate', 1e4)
    run(m, g, 12, () => m.stage === 'inner' && m.t > 0.5)
    for (let t = 0; t < 12 && !(plain.stage === 'inner' && plain.t > 0.5); t += DT) plain.step(DT)
    expect(m.stage).toBe('inner')
    expect(m.garrison.filter((k) => !k.levy)).toHaveLength(plain.garrison.filter((k) => !k.levy).length)
    expect(m.garrison.length).toBeLessThanOrEqual(plain.garrison.length)
    expect(g.shut).toMatch(/inside/)
    expect(m.waiting.some((c) => c.id.startsWith(RELIEF))).toBe(false)
    expect(m.inner!.reserve).toBe(plain.inner!.reserve)
    for (const q of [m, plain]) q.retreat()
    expect(m.result!.deployed).toEqual(plain.result!.deployed)
  })

  it('plays a siege to its end, the same for the same seed', () => {
    const play = () => {
      const { m, g } = guarded({ attacker: 'tide', defender: 'gale' })
      m.begin()
      run(m, g, 600)
      return m.result
    }
    const r = play()
    expect(r).toBeTruthy()
    expect(play()).toEqual(r)
  }, 60_000)

  it('is there only for a base the player defends', async () => {
    const { muster } = await import('../src/features/siege-outer-guard/register.ts')
    for (const player of ['attacker', null] as const) {
      const m = siege({ player })
      const n = m.bands.size
      expect(muster(m)).toBeNull()
      await Promise.resolve()
      expect(m.bands.size).toBe(n)
    }
    const m = siege()
    const n = m.bands.size
    expect(muster(m)).toBeInstanceOf(OuterGuard)
    await Promise.resolve()
    expect(m.bands.size).toBe(n + guardPosts(2).length)
  })

  it('costs next to nothing a tick', () => {
    const { m, g } = guarded({ wallLevel: 10, turretLevel: 10 })
    m.begin()
    run(m, g, 1)
    const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
    const measure = (): number => {
      const ticks = (n: number): void => {
        for (let i = 0; i < n; i++) g.step(1 / 60)
      }
      ticks(6000)
      // the middle of many short runs: some have a collection in them
      const runs: number[] = []
      for (let k = 0; k < 41; k++) {
        const h = node.memoryUsage().heapUsed
        ticks(240)
        runs.push((node.memoryUsage().heapUsed - h) / 240)
      }
      const whole = runs.filter((b) => b >= 0).sort((a, b) => a - b)
      return whole[whole.length >> 1]
    }
    const hold = measure()
    g.charging = 1e9
    g.order = 'charge'
    const charge = measure()
    console.log(`siege-outer-guard: ${hold.toFixed(0)} bytes a tick, ${charge.toFixed(0)} in a sortie`)
    expect(hold).toBeLessThan(1000)
    expect(charge).toBeLessThan(1000)
  })
})
