// Orders for the streets behind the wall (src/features/siege-after-breach): who goes where, when everybody storms on, that
// the player's own word always wins, and what a tick leaves for the garbage collector. The tray itself is checked in the
// built game: src/features/siege-after-breach/lab/check.cjs.
import { readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { INNER, orderUnit, zoneState, type InnerZoneId } from '../src/bases/siege/inner/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { EXTRAS, giveExtra } from '../src/features/clean-hud-orders/rules.ts'
import { DETOURS, SAY, STREETS } from '../src/features/siege-after-breach/rules.ts'
import { StreetFight } from '../src/features/siege-after-breach/siege.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import { PLANS } from '../src/features/siege-battle-plans/rules.ts'
import { SiegeTactic } from '../src/features/war-gate-tactics/siege.ts'

const DT = 1 / 20
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 3 as const, count: 6 }] })

function siege(attackers = ['a', 'b', 'c', 'd'], o: Partial<SiegeMatch['o']> = {}) {
  const m = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', attackers: attackers.map(men), defenders: ['f', 'g'].map(men),
    wallLevel: 1, turretLevel: 1, player: 'attacker', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
  })
  const f = new StreetFight(m)
  const said: string[] = []
  f.say = (t) => said.push(t)
  m.begin()
  m.step(DT)
  return { m, f, said }
}
/** The same, through the wall at once: `enter` is what the siege itself calls once the breach is made. */
function inside(...a: Parameters<typeof siege>) {
  const s = siege(...a)
  ;(s.m as unknown as { enter(): void }).enter()
  expect(s.m.stage).toBe('inner')
  return s
}
function run(m: SiegeMatch, f: { step(dt: number): void }, seconds: number, until: () => boolean = () => false): number {
  let t = 0
  for (; t < seconds && !m.result && !until(); t += DT) {
    m.step(DT)
    f.step(DT)
    m.events.length = 0
  }
  return t
}
const own = (m: SiegeMatch) => m.inner!.units.filter((u) => u.side === 'attacker' && u.soldiers > 0)
const orders = (m: SiegeMatch) => own(m).map((u) => u.order)
const taken = (m: SiegeMatch, z: InnerZoneId) => zoneState(m.inner!, z).taken
/** Nobody stands in their way: the places empty themselves. */
const clear = (m: SiegeMatch) => {
  for (const u of m.inner!.units) if (u.side === 'defender') u.hp = 0
  for (const t of m.inner!.turrets) t.wait = 1e9
  m.inner!.relief = 0
}

describe('rules', () => {
  it('has the keys of the plans before the wall, and hears them first', () => {
    expect(DETOURS.map((d) => d.key)).toEqual(PLANS.map((p) => p.key))
    for (const x of EXTRAS) expect(DETOURS.some((d) => d.key === x.key)).toBe(false)
    // (features are mounted by name, and both listen on the window)
    const names = readdirSync('src/features').sort()
    expect(names.indexOf('siege-after-breach')).toBeLessThan(names.indexOf('siege-battle-plans'))
  })
  it('leaves time enough to hold both places that win a siege', () => {
    expect(STREETS.late).toBeGreaterThan(2 * (INNER.capture.zone + INNER.capture.citadel))
    expect(STREETS.late).toBeLessThan(INNER.limit / 2)
  })
})

describe('a detour', () => {
  for (const [id, zone] of [['guns', 'forge'], ['help', 'barracks']] as const) {
    it(`${id}: everybody takes the ${zone} first, then storms on`, () => {
      const { m, f, said } = inside()
      clear(m)
      expect(f.give(id)).toBeNull()
      expect(new Set(orders(m))).toEqual(new Set([zone]))
      run(m, f, 60, () => f.part === 'storm')
      expect(taken(m, zone)).toBe(true)
      expect(taken(m, 'plaza')).toBe(false)
      expect(new Set(orders(m))).toEqual(new Set(['auto']))
      const d = DETOURS.find((x) => x.id === id)!
      expect(said).toEqual([d.call, d.done])
      run(m, f, 120)
      expect(m.result?.winner).toBe('attacker')
    })
  }

  it('split: half to each side, and who is done helps the others', () => {
    const { m, f } = inside()
    clear(m)
    expect(f.give('split')).toBeNull()
    expect(orders(m).sort()).toEqual(['barracks', 'barracks', 'forge', 'forge'])
    zoneState(m.inner!, 'forge').taken = true
    run(m, f, 0.5)
    expect(new Set(orders(m))).toEqual(new Set(['barracks']))
    run(m, f, 60, () => f.part === 'storm')
    expect(taken(m, 'barracks')).toBe(true)
    expect(new Set(orders(m))).toEqual(new Set(['auto']))
  })

  it('takes a reserve that comes in along', () => {
    const { m, f } = inside()
    f.give('help')
    const s = m.inner!
    own(m)[0].hp = 0
    s.reserve = 4
    s.reserveWait = 0
    run(m, f, 1)
    expect(s.units.some((u) => /^reserve/.test(u.id))).toBe(true)
    expect(new Set(orders(m))).toEqual(new Set(['barracks']))
  })

  it('is given up when time runs short', () => {
    const { m, f, said } = inside()
    f.give('guns')
    m.inner!.time = INNER.limit - STREETS.late + 1
    run(m, f, 0.5)
    expect(f.part).toBe('storm')
    expect(new Set(orders(m))).toEqual(new Set(['auto']))
    expect(said.at(-1)).toBe(SAY.short)
  })
})

describe("the player's own word", () => {
  it('to everybody ends it', () => {
    const { m, f } = inside()
    f.give('guns')
    expect(m.command({ command: 'regroup' }).ok).toBe(true)
    expect(f.detour).toBeNull()
    expect(f.taken).toBe('regroup')
    run(m, f, 2)
    expect(new Set(orders(m))).toEqual(new Set(['gate-court']))
  })
  it('to one squad takes that one out for good', () => {
    const { m, f } = inside()
    f.give('split')
    const mine = own(m)[0]
    expect(m.command({ command: 'regroup', squads: [mine.id] }).ok).toBe(true)
    run(m, f, 2)
    expect(f.detour).toBe('split')
    expect(mine.order).toBe('gate-court')
  })
  it('by Focus Target or Retreat, which go to the squads themselves, ends it too', () => {
    const { m, f } = inside()
    f.give('guns')
    expect(giveExtra(m, 'focus', () => null)).toMatchObject({ goal: 'plaza' })
    run(m, f, 1)
    expect(f.detour).toBeNull()
    expect(new Set(orders(m))).toEqual(new Set(['plaza']))
  })
  it('and ours is one: the tactic picked at the War Gate lets go', () => {
    const { m, f } = inside()
    clear(m)
    const t = new SiegeTactic(m, 'hold')
    t.step(1)
    expect(new Set(orders(m))).toEqual(new Set(['gate-court']))
    // (it is laid over the siege's orders after us: as in the game, where it is chosen first, ours go through it)
    expect(f.give('guns')).toBeNull()
    expect(t.hands).toBe(true)
    run(m, { step: (dt) => (t.step(dt), f.step(dt)) }, 3)
    expect(new Set(orders(m))).toEqual(new Set(['forge']))
  })
  it('another of the three takes the place of the first', () => {
    const { m, f } = inside()
    f.give('guns')
    expect(f.give('guns')).toBe(SAY.same)
    expect(f.give('help')).toBeNull()
    expect(new Set(orders(m))).toEqual(new Set(['barracks']))
    run(m, f, 1)
    expect(f.detour).toBe('help')
  })
})

describe('when it cannot be given', () => {
  it('says why, and changes nothing', () => {
    const early = siege()
    expect(early.f.give('guns')).toBe(SAY.before)
    const { m, f, said } = inside()
    const s = m.inner!
    zoneState(s, 'forge').taken = true
    expect(f.give('guns')).toBe(SAY.ours.guns)
    expect(f.give('split')).toBe(SAY.ours.split)
    zoneState(s, 'forge').taken = false
    for (const t of s.turrets) t.hp = 0
    expect(f.give('guns')).toBe(SAY.noGuns)
    for (const u of own(m).slice(1)) orderUnit(s, u.id, 'citadel'), (u.soldiers = 0)
    expect(f.give('split')).toBe(SAY.one)
    s.time = INNER.limit - STREETS.late + 1
    expect(f.give('help')).toBe(SAY.late)
    expect(orders(m)).toEqual(['auto'])
    expect(said).toEqual([])
    expect(f.detour).toBeNull()
  })
})

describe('a whole siege', () => {
  it('goes from a plan before the wall to one behind it', () => {
    const { m, f } = siege(['a', 'b', 'c', 'd', 'e', 'h'])
    const p = new BattlePlans(m)
    const hero = (m.hero = { x: 0, z: FACE - 100, yaw: 0, up: true })
    expect(p.give('pincer')).toBeNull()
    const both = { step: (dt: number) => (p.step(dt), f.step(dt)) }
    for (let t = 0; t < 250 && m.stage !== 'inner' && !m.result; t += 0.5) {
      run(m, both, 0.5)
      // (somebody at the wall who strikes hard, so that this does not take as long as a siege)
      for (const x of m.heroTargets('attacker')) if (x.thing) m.strikeAt('attacker', x.id, 60, 4, hero.x, hero.z)
    }
    expect(m.stage).toBe('inner')
    expect(p.plan).toBeNull()
    expect(p.give('pincer')).toBe('Only before the walls.')
    expect(f.give('help')).toBeNull()
    run(m, both, 200)
    expect(m.result).toBeTruthy()
    both.step(DT)
    expect(f.detour).toBeNull()
  }, 30_000)

  it('without one of the three, it changes no siege', () => {
    const plain = inside()
    const with_ = inside()
    run(plain.m, { step() {} }, 30)
    run(with_.m, with_.f, 30)
    const print = (m: SiegeMatch) => m.inner!.units.map((u) => [u.id, u.x, u.z, u.hp, u.order])
    expect(print(with_.m)).toEqual(print(plain.m))
  })

  it('a tick of its own makes less than 500 bytes', () => {
    setFlagsFromString('--expose_gc')
    const gc = runInNewContext('gc') as () => void
    const { m, f } = inside()
    f.give('split')
    run(m, f, 2)
    const ticks = 400
    const all: number[] = []
    for (let k = 0; k < 9; k++) {
      gc()
      const was = process.memoryUsage().heapUsed
      for (let i = 0; i < ticks; i++) f.step(DT)
      all.push((process.memoryUsage().heapUsed - was) / ticks)
    }
    const mid = all.sort((a, b) => a - b)[4]
    console.log(`after the breach: ${mid.toFixed(0)} bytes a tick`)
    expect(mid).toBeLessThan(500)
  })
})
