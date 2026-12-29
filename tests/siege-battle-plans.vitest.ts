// Battle plans of an attack (src/features/siege-battle-plans): who goes where, that both parties strike at one moment, that
// the player's own word always wins, and what a tick leaves for the garbage collector. The tray itself is checked in the
// built game: src/features/siege-battle-plans/lab/check.cjs.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { PLAN, PLANS, lureRoad, mainRoad, partyOf } from '../src/features/siege-battle-plans/rules.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import { FieldArmy } from '../src/features/siege-field-army/siege.ts'

const DT = 1 / 20
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 2 as const, count: 6 }] })
function siege(o: Partial<SiegeMatch['o']> = {}, begin = true): { m: SiegeMatch; p: BattlePlans } {
  const m = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['f', 'g'].map(men),
    wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
  })
  const p = new BattlePlans(m)
  if (begin) {
    m.begin()
    m.step(DT)
  }
  return { m, p }
}
function run(m: SiegeMatch, p: BattlePlans, seconds: number, until: () => boolean = () => false): number {
  let t = 0
  for (; t < seconds && !m.result && !until(); t += DT) {
    m.step(DT)
    p.step(DT)
    m.events.length = 0
  }
  return t
}
const own = (m: SiegeMatch) => [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length)
const orders = (m: SiegeMatch) => own(m).map((b) => m.commander.orders.get(b.id)!)
const target = (m: SiegeMatch, id: string) => m.commander.orders.get(id)?.target?.id

describe('rules', () => {
  it('has three plans with keys the tray does not use', () => {
    expect(PLANS.map((p) => p.key)).toEqual(['Digit7', 'Digit8', 'Digit9'])
  })
  it('puts the main blow where the wall is most worn, else on the side road nearer the hero', () => {
    const x = { left: 34, center: 0, right: -34 }
    expect(mainRoad({ left: 1, center: 1, right: 1 }, -10, x)).toBe('right')
    expect(mainRoad({ left: 1, center: 1, right: 1 }, 10, x)).toBe('left')
    expect(mainRoad({ left: 1, center: 0.4, right: 1 }, 10, x)).toBe('center')
    expect(mainRoad({ left: 0, center: 1, right: 0 }, 10, x)).toBe('center')
    expect(mainRoad({ left: 0, center: 0, right: 0 }, 10, x)).toBeNull()
  })
  it('never lures down the road of the main blow', () => {
    for (const r of ['left', 'center', 'right'] as const) expect(lureRoad(r)).not.toBe(r)
  })
  it('shares any number of squads out over both parties', () => {
    for (let n = 2; n <= 6; n++) {
      const of = (id: 'pincer' | 'feint') => Array.from({ length: n }, (_, i) => partyOf(id, i, n))
      expect(new Set(of('pincer')).size).toBe(2)
      expect(of('feint').filter((p) => p === 1)).toHaveLength(1)
    }
  })
})

describe('a pincer', () => {
  it('forms up on both side roads and strikes both ends of the wall in the same moment', () => {
    const { m, p } = siege()
    expect(p.give('pincer')).toBeNull()
    expect(p.part).toBe('gather')
    expect(orders(m).every((o) => o.command === 'regroup')).toBe(true)
    const t = run(m, p, PLAN.form + 1, () => p.part === 'strike')
    expect(t).toBeGreaterThan(3)
    expect(t).toBeLessThan(PLAN.form + 0.5)
    // (one of them was given just now, the other in the same look)
    expect(orders(m).map((o) => o.command).sort()).toEqual(['flank-left', 'flank-left', 'flank-right', 'flank-right'])
    run(m, p, 60, () => orders(m).some((o) => o.task === 'attack') || m.stage !== 'outer')
    const aims = new Set(own(m).map((b) => target(m, b.id)))
    expect(aims).toEqual(new Set(['weak-left', 'weak-right']))
  })
})

describe('a feint', () => {
  it('sends one squad behind shields down the gate road, and the others only once it is under the guns', () => {
    const { m, p } = siege()
    m.hero = { x: 20, z: FACE - 100, yaw: 0, up: true }
    expect(p.give('feint')).toBeNull()
    const lure = own(m).filter((b) => m.commander.orders.get(b.id)!.command === 'shield-march')
    expect(lure).toHaveLength(1)
    expect(target(m, lure[0].id)).toBe('gate')
    run(m, p, PLAN.form + 1, () => p.part === 'strike')
    expect(p.part).toBe('strike')
    for (const b of own(m)) if (b !== lure[0]) {
      expect(target(m, b.id)).toBe('weak-left')
      expect(b.proxy.z).toBeLessThan(lure[0].proxy.z)
    }
  })
})

describe('a shield march', () => {
  it('goes as one down one road and ends in a storm', () => {
    const { m, p } = siege()
    expect(p.give('column')).toBeNull()
    expect(orders(m).every((o) => o.command === 'shield-march')).toBe(true)
    run(m, p, PLAN.column + 1, () => p.part === 'strike')
    expect(p.part).toBe('strike')
    expect(orders(m).every((o) => o.command === 'attack-wall')).toBe(true)
    expect(new Set(orders(m).map((o) => o.target?.id)).size).toBe(1)
  })
})

describe('what it leaves alone', () => {
  it('gives the roads their gathering places back', () => {
    const { m, p } = siege()
    const { rally } = m.commander.ground
    p.give('pincer')
    expect(m.commander.ground.rally).toBe(rally)
  })
  it('ends with the player\'s own order to everybody', () => {
    const { m, p } = siege()
    p.give('pincer')
    run(m, p, 2)
    expect(m.command({ command: 'attack-wall' }).ok).toBe(true)
    expect(p.plan).toBeNull()
    expect(p.taken).toBe(true)
    run(m, p, 8)
    expect(orders(m).every((o) => o.command === 'attack-wall')).toBe(true)
  })
  it('lets a squad go for good that the player sends elsewhere', () => {
    const { m, p } = siege()
    p.give('pincer')
    const mine = own(m)[0].id
    expect(m.command({ command: 'focus-turrets', squads: [mine] }).ok).toBe(true)
    expect(p.plan).toBe('pincer')
    run(m, p, PLAN.form + 1, () => p.part === 'strike')
    run(m, p, 1)
    expect(m.commander.orders.get(mine)!.command).toBe('focus-turrets')
  })
  it('an order that is refused ends no plan', () => {
    const { m, p } = siege()
    p.give('pincer')
    expect(m.command({ command: 'follow-hero' }).ok).toBe(false)
    expect(p.plan).toBe('pincer')
  })
})

describe('when it cannot be given', () => {
  it('says why before the start, with one squad, and while the order cools down', () => {
    const early = siege({}, false)
    expect(early.p.give('pincer')).toBe('Not now.')
    const { m, p } = siege()
    expect(m.command({ command: 'shield-march' }).ok).toBe(true)
    expect(p.give('column')).toMatch(/^Ready in \d+ s\.$/)
    expect(p.plan).toBeNull()
    // the march that stands goes on, and another plan can be had
    expect(orders(m).every((o) => o.command === 'shield-march')).toBe(true)
    expect(p.give('pincer')).toBeNull()
    expect(p.give('pincer')).toBe('Under way already.')
    for (const b of own(m).slice(1)) b.q.members.length = 0
    expect(p.give('feint')).toBe('It takes two squads.')
  })
})

describe('whole sieges', () => {
  it('takes in the squads that come up, and lets go inside the walls', () => {
    const { m, p } = siege({ attackers: ['a', 'b', 'c', 'd', 'h', 'i'].map(men), wallLevel: 1, turretLevel: 1 })
    const first = new Set(own(m).map((b) => b.id))
    const f = new FieldArmy(m)
    p.give('pincer')
    let joined = false
    let fell = false
    for (let t = 0; t < 245 && !m.result && m.stage === 'outer'; t += DT) {
      m.step(DT)
      f.step(DT)
      p.step(DT)
      m.events.length = 0
      if (!p.plan || p.part !== 'strike') continue
      if (!fell) {
        // one squad falls to a man: the reserve sends another
        fell = true
        for (const b of [...own(m)[0].q.members]) for (let i = 0; i < 40 && b.alive; i++) m.strikeAt('defender', b.id, 1e4, 0, b.x, b.z + 1)
      }
      const late = own(m).filter((b) => !first.has(b.id))
      if (late.length) joined ||= late.every((b) => /^flank/.test(m.commander.orders.get(b.id)?.command ?? ''))
    }
    expect(joined).toBe(true)
    p.step(DT)
    expect(p.plan).toBeNull()
    run(m, p, 10, () => m.stage === 'inner')
    expect(m.stage).toBe('inner')
    expect(p.give('pincer')).toBe('Only before the walls.')
  }, 30_000)

  it('a tick of its own makes less than 1,000 bytes', () => {
    setFlagsFromString('--expose_gc')
    const gc = runInNewContext('gc') as () => void
    const { m, p } = siege()
    p.give('pincer')
    run(m, p, 12)
    const ticks = 400
    const all: number[] = []
    for (let k = 0; k < 9; k++) {
      gc()
      const was = process.memoryUsage().heapUsed
      for (let i = 0; i < ticks; i++) p.step(DT / 100)
      all.push((process.memoryUsage().heapUsed - was) / ticks)
    }
    const mid = all.sort((a, b) => a - b)[4]
    console.log(`battle plans: ${mid.toFixed(0)} bytes a tick`)
    expect(mid).toBeLessThan(1000)
  })
})
