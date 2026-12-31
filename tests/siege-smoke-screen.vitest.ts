// The smoke screen of an attack (src/features/siege-smoke-screen): over which road it goes, whom it hides from whom, what it
// leaves alone, when it is refused, and what a tick leaves for the garbage collector. The tray and the smoke are looked at in
// the built game: src/features/siege-smoke-screen/lab/check.cjs.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { setPlumes } from '../src/game/plumes.ts'
import type { Plumes } from '../src/game/plume-visuals.ts'
import { Bank, besides } from '../src/features/siege-smoke-screen/bank.ts'
import { BANK, SCREEN, VEIL, acrossAt, beginsAt, nameOf, smokeRoad, within, wordOf } from '../src/features/siege-smoke-screen/rules.ts'
import { SmokeScreen } from '../src/features/siege-smoke-screen/siege.ts'

const DT = 1 / 20
const men = (role: 'vanguard' | 'ranged') => (id: string) => ({ id, troops: [{ role, tier: 2 as const, count: 6 }] })
function siege(o: Partial<SiegeMatch['o']> = {}, begin = true, screen = true): { m: SiegeMatch; s: SmokeScreen } {
  const m = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd'].map(men('vanguard')), defenders: ['f', 'g'].map(men('vanguard')),
    wallLevel: 6, turretLevel: 6, player: 'attacker', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
  })
  const s = screen ? new SmokeScreen(m) : (null as unknown as SmokeScreen)
  if (begin) {
    m.begin()
    m.step(DT)
  }
  return { m, s }
}
type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
const own = (m: SiegeMatch): Band[] => [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length)
/** Puts a whole squad down on a road, so far from the wall. */
function put(m: SiegeMatch, b: Band, road: 'left' | 'center' | 'right', off: number): void {
  const z = FACE - off
  const x = acrossAt(m.ground.field.lanes[road].line, z)
  b.q.members.forEach((s, i) => Object.assign(s, { x: x + (i % 3) - 1, z: z - (i > 2 ? 1 : 0) }))
  Object.assign(b.proxy, { x, z, vx: 0, vz: 0 })
}
interface Inside { shoot(dt: number): void; blows(dt: number): void; wound(...a: unknown[]): boolean; hitLeader(...a: unknown[]): void }
const inside = (m: SiegeMatch): Inside => m as unknown as Inside
function laid(): { m: SiegeMatch; s: SmokeScreen; all: Band[] } {
  const { m, s } = siege()
  const all = own(m)
  all.forEach((b, i) => put(m, b, i ? 'left' : 'right', i ? 16 : 14))
  expect(s.give()).toBeNull()
  s.step(SCREEN.rise + 0.01)
  return { m, s, all }
}

afterEach(() => setPlumes(null))

describe('rules', () => {
  const line = [{ x: 10, z: -100 }, { x: 20, z: -50 }]
  it('follows a road, and goes straight on past its ends', () => {
    expect(acrossAt(line, -75)).toBe(15)
    expect(acrossAt(line, -200)).toBe(10)
    expect(acrossAt(line, 0)).toBe(20)
  })
  it('at the wall it goes up to its face and no further, and is no wider than the road', () => {
    const from = beginsAt(-55, -50)
    expect(from).toBe(-49 - SCREEN.deep)
    expect(within(line, from, 0, 20, -52)).toBe(true)
    expect(within(line, from, 0, 20 + SCREEN.half + 0.1, -52)).toBe(false)
    expect(within(line, from, 0, 14, from - 1)).toBe(false)
    expect(within(line, from, 0, 20, -48)).toBe(false)
  })
  it('further out it is round the squad, most of it ahead', () => {
    const from = beginsAt(-95, -50)
    expect(from).toBe(-95 - SCREEN.behind)
    expect(from + SCREEN.deep).toBeGreaterThan(-95 + 2 * SCREEN.behind)
  })
  it('goes where most soldiers are, to the foremost on a tie, and nowhere for nobody', () => {
    expect(smokeRoad({ left: 6, center: 0, right: 12 }, 'left')).toBe('right')
    expect(smokeRoad({ left: 6, center: 0, right: 6 }, 'right')).toBe('right')
    expect(smokeRoad({ left: 0, center: 0, right: 0 }, 'left')).toBeNull()
  })
  it('says what is going on in a few words', () => {
    expect([nameOf('ready', 0), wordOf('ready', null)]).toEqual(['Smoke', 'Nobody can aim'])
    expect([nameOf('on', 11.2), wordOf('on', 'left')]).toEqual(['12 s', 'Left road'])
    expect([nameOf('wait', 3.1), wordOf('wait', null)]).toEqual(['4 s', 'Again in'])
  })
  it('cannot be up without a break', () => {
    expect(SCREEN.again).toBeGreaterThan(1.8 * (SCREEN.rise + SCREEN.life))
  })
})

describe('the order', () => {
  it('lies round the foremost squad, also when that stands beside the road', () => {
    const { m, s } = siege()
    const b = own(m)[0]
    put(m, b, 'center', 40)
    b.proxy.x -= 6
    expect(s.give()).toBeNull()
    s.step(SCREEN.rise)
    expect(s.beside).toBeCloseTo(-6)
    expect(s.covers(b.proxy.x - SCREEN.half + 0.5, b.proxy.z)).toBe(true)
    expect(s.covers(b.proxy.x + SCREEN.half + 0.5, b.proxy.z)).toBe(false)
  })
  it('goes over the road with most soldiers near the wall, and has to wait before the next', () => {
    const { m, s } = laid()
    expect(s.road).toBe('left')
    expect(s.from).toBe(FACE + 1 - SCREEN.deep)
    expect(s.state).toBe('on')
    expect(s.give()).toBe('The smoke is up.')
    s.step(SCREEN.life)
    expect(s.road).toBeNull()
    expect(s.give()).toMatch(/^Ready in \d+ s\.$/)
    s.step(SCREEN.again)
    own(m).forEach((b) => put(m, b, 'center', 12))
    expect(s.give()).toBeNull()
    expect(s.road).toBe('center')
    expect(s.laid).toBe(2)
  })
  it('is refused, with a word why, before the start and while nobody is near', () => {
    expect(siege({}, false).s.give()).toBe('Not now.')
    const { m, s } = siege()
    expect(s.give()).toBe('Too far from their lines.')
    expect(s.state).toBe('ready')
    for (const b of own(m)) b.q.members.length = 0
    expect(s.give()).toBe('No squad left to order.')
    expect(s.laid).toBe(0)
  })
})

describe('in the smoke', () => {
  it('takes a moment to thicken', () => {
    const { m, s } = siege()
    own(m).forEach((b) => put(m, b, 'left', 14))
    s.give()
    s.step(SCREEN.rise / 2)
    expect(s.covers(own(m)[0].proxy.x, own(m)[0].proxy.z)).toBe(false)
  })
  it('the turrets shoot at the squad outside, never at those inside', () => {
    const { m, all } = laid()
    const aims = new Set<string | null>()
    for (let i = 0; i < 200; i++) {
      inside(m).shoot(DT)
      for (const t of m.turrets.turrets) if (t.target) aims.add(t.target)
    }
    expect([...aims]).toEqual([all[0].id])
  })
  it('without it the turrets do shoot at them (so the one above says something)', () => {
    const { m } = siege({}, true, false)
    const all = own(m)
    all.forEach((b, i) => put(m, b, i ? 'left' : 'right', i ? 16 : 14))
    const aims = new Set<string>()
    for (let i = 0; i < 200; i++) {
      inside(m).shoot(DT)
      for (const t of m.turrets.turrets) if (t.target) aims.add(t.target)
    }
    expect([...aims].some((id) => id !== all[0].id)).toBe(true)
  })
  it('whoever burns shows through until the fire is out', () => {
    const { m, all } = laid()
    const st = { burnDps: 0, burnLeft: 2, slow: 0, chillLeft: 0, vx: 0, vz: 0, dx: 0, dz: 0 }
    m.turrets.status.set(all[1].id, st)
    all[0].q.members.length = 0
    all[0].proxy.hp = 0
    let burning = false
    let after = false
    for (let i = 0; i < 120; i++) {
      const alight = (m.turrets.status.get(all[1].id)?.burnLeft ?? 0) > 0
      inside(m).shoot(DT)
      const aimed = m.turrets.turrets.some((t) => t.target === all[1].id)
      if (alight) burning ||= aimed
      else after ||= aimed
    }
    expect(burning).toBe(true)
    expect(after).toBe(false)
  })
  it('the hero is no target either, and is one again outside', () => {
    const { m, s } = laid()
    for (const b of own(m)) b.q.members.length = 0
    const line = m.ground.field.lanes.left.line
    const z = FACE - 14
    const aimed = (): boolean => {
      let any = false
      for (let i = 0; i < 100; i++) {
        inside(m).shoot(DT)
        any ||= m.turrets.turrets.some((t) => t.target === 'leader')
      }
      return any
    }
    m.hero = { x: acrossAt(line, z), z, yaw: 0, up: true }
    expect(aimed()).toBe(false)
    expect(m.leader('attacker')).toBe(m.hero)
    m.hero = { ...m.hero, x: m.hero.x - SCREEN.half - 4 }
    expect(s.covers(m.hero.x, m.hero.z)).toBe(false)
    expect(aimed()).toBe(true)
  })
})

describe('what soldiers throw', () => {
  /** What becomes of a blow in the middle of the soldiers' own turn. */
  function strike(m: SiegeMatch, b: Band, off: number, inTurn = true): number {
    const s = b.q.members[0]
    const hp = s.hp
    const go = (): void => void inside(m).wound(b, s, 10, 0, s.x, s.z + off, 'stone')
    if (!inTurn) go()
    else {
      const of = (m as unknown as { of: (side: string) => Iterable<Band> }).of
      let once = true
      ;(m as unknown as { of: (side: string) => Iterable<Band> }).of = (side) => {
        if (once) {
          once = false
          go()
        }
        return of.call(m, side)
      }
      const cool = [...m.bands.values()].flatMap((x) => [...x.bodies.values()])
      for (const k of cool) k.cool = 99
      inside(m).blows(1e-6)
      ;(m as unknown as { of: typeof of }).of = of
    }
    return hp - s.hp
  }
  it('misses from afar, and lands at arm\'s length', () => {
    const { m, s, all } = laid()
    expect(strike(m, all[1], 10)).toBe(0)
    expect(s.missed).toBe(1)
    expect(strike(m, all[1], 1.5)).toBeGreaterThan(0)
  })
  it('lands on the other road as ever', () => {
    const { m, all } = laid()
    expect(strike(m, all[0], 10)).toBeGreaterThan(0)
  })
  it('the hero\'s own moves, traps and turrets do not miss for it', () => {
    const { m, all } = laid()
    expect(strike(m, all[1], 10, false)).toBeGreaterThan(0)
  })
})

describe('what it leaves alone', () => {
  it('a siege in which it is never laid goes as it would without it, blow for blow', () => {
    const play = (screen: boolean): string => {
      const { m, s } = siege({}, true, screen)
      m.command({ command: 'attack-wall' })
      for (let t = 0; t < 45; t += DT) {
        m.step(DT)
        s?.step(DT)
        m.events.length = 0
      }
      return JSON.stringify([...m.bands.values()].map((b) => [b.id, b.q.members.map((k) => [k.x, k.z, k.hp])]).concat(m.turrets.turrets.map((t) => [t.id, t.hp]) as never))
    }
    expect(play(true)).toBe(play(false))
  })
  it('is over as the wall falls', () => {
    const { m, s } = laid()
    Object.defineProperty(m, 'stage', { value: 'inner' })
    s.step(DT)
    expect(s.road).toBeNull()
    expect(s.give()).toBe('Only before the walls.')
  })
})

describe('the bank', () => {
  function pool(): { cards: { x: number; z: number; life: number; hex: number }[]; p: Plumes } {
    const cards: { x: number; z: number; life: number; hex: number }[] = []
    const smoke = (x: number, _y: number, z: number, _vx: number, _vy: number, _vz: number, life: number, _s: number, _f: number, hex: number): void => void cards.push({ x, z, life, hex })
    return { cards, p: { smoke } as unknown as Plumes }
  }
  it('keeps its number of cards, over the road, in the attackers\' own colours', () => {
    for (const tier of ['low', 'medium', 'high'] as const) {
      const { s } = laid()
      const { cards, p } = pool()
      setPlumes(p)
      const bank = new Bank()
      s.t = 0
      let most = 0
      const live: number[] = []
      for (let t = 0; t < SCREEN.rise + SCREEN.life; t += 1 / 60) {
        s.t = t
        const n = cards.length
        bank.update(1 / 60, s, tier, () => 0, { x: 0, y: 3, z: -200 })
        for (let i = n; i < cards.length; i++) live.push(t + cards[i].life)
        most = Math.max(most, live.filter((end) => end > t).length)
      }
      expect(most).toBeGreaterThan(BANK.live[tier] * 0.7)
      expect(most).toBeLessThan(BANK.live[tier] * 1.35)
      const line = s.match.ground.field.lanes.left.line
      for (const c of cards) {
        expect(Math.abs(c.x - acrossAt(line, c.z))).toBeLessThan(SCREEN.half)
        expect(c.z).toBeLessThan(FACE)
        expect(VEIL.flame.tones).toContain(c.hex)
      }
    }
  })
  it('leaves the hero to be seen', () => {
    const { m, s } = laid()
    const { cards, p } = pool()
    setPlumes(p)
    const z = FACE - 14
    m.hero = { x: acrossAt(m.ground.field.lanes.left.line, z), z, yaw: 0, up: true }
    const eye = { x: m.hero.x, y: 3, z: z - 5 }
    const bank = new Bank()
    for (let i = 0; i < 600; i++) bank.update(1 / 60, s, 'high', () => 0, eye)
    expect(cards.length).toBeGreaterThan(40)
    for (const c of cards) expect(besides(c.x, c.z, m.hero.x, m.hero.z, eye.x, eye.z)).toBeGreaterThanOrEqual(BANK.clear ** 2)
  })
  it('draws nothing without a pool, and nothing when there is no smoke', () => {
    const { s } = siege()
    const bank = new Bank()
    bank.update(1, s, 'high', () => 0, { x: 0, y: 0, z: 0 })
    expect(bank.made).toBe(0)
  })
})

describe('memory', () => {
  it('a tick with the smoke up makes less than 1,000 bytes, bank and all', () => {
    setFlagsFromString('--expose_gc')
    const gc = runInNewContext('gc') as () => void
    const { s } = laid()
    setPlumes({ smoke() {} } as unknown as Plumes)
    const bank = new Bank()
    const eye = { x: 0, y: 3, z: -120 }
    const ground = (): number => 0
    const all: number[] = []
    for (let i = 0; i < 4000; i++) bank.update(1 / 60, s, 'high', ground, eye)
    for (let k = 0; k < 9; k++) {
      gc()
      const was = process.memoryUsage().heapUsed
      for (let i = 0; i < 400; i++) {
        s.step(1e-6)
        bank.update(1 / 60, s, 'high', ground, eye)
      }
      all.push((process.memoryUsage().heapUsed - was) / 400)
    }
    const mid = all.sort((a, b) => a - b)[4]
    console.log(`smoke screen: ${mid.toFixed(0)} bytes a tick`)
    expect(mid).toBeLessThan(1000)
  })
})
