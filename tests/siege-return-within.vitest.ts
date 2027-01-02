// Back with your guards (src/features/siege-return-within): where a hero who fell defending their base gets up once the enemy is
// inside, in whole sieges of every faction, and what it must leave as it was: the wall's fight, whoever attacks, a hero on their feet.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { FACE, fixedCircles } from '../src/bases/integration/stage3/ground.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { isOpen, type InnerNav } from '../src/bases/siege/inner/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import plugin from '../src/features/siege-return-within/register.ts'
import { WITHIN, WORDS, placeWithin } from '../src/features/siege-return-within/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const DT = 1 / 20
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
const PLAZA = { x: 0, z: 14 }
const spot = ({ x, z }: { x: number; z: number }) => ({ x, z })

/** A siege as the game runs it, with the picture, the sound and the page left out. */
function stage(attacker: FactionId, defender: FactionId, seed = 7, player: 'attacker' | 'defender' = 'defender') {
  const match = new SiegeMatch({
    seed, attacker, defender, attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g', 'h'].map(men), wallLevel: 1, turretLevel: 1,
    player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const said: string[] = []
  const hero = { x: 0, z: 0, yaw: 0, hp: 100, maxHp: 100, alive: true, mv: { vx: 0, vz: 0, y: 0 } }
  const h = { hero: () => hero, placeHero: vi.fn(), announce: (t: string) => void said.push(t), shake() {}, audio: { element() {} } }
  const s = Object.assign(Object.create(Stage3.prototype) as Stage3, {
    match, side: player, h, fixed: fixedCircles(match.ground), followers: [],
    sound: { step() {}, hear() {}, moment() {} }, world: { show() {} }, heat: 0, tipT: 0, cut: null,
  })
  Object.assign(hero, s.spawn)
  match.begin()
  const until = (phase: string, most = 400): boolean => {
    for (let t = 0; t < most && !match.result && match.phase !== phase; t += DT) s.update(DT)
    return match.phase === phase
  }
  const run = (seconds: number): void => { for (let t = 0; t < seconds && !match.result; t += DT) s.update(DT) }
  /** What the game does: down for a while, then up again where the siege says. */
  const fall = (seconds = 4.2) => {
    hero.alive = false
    run(seconds)
    const at = s.spawn
    Object.assign(hero, at, { alive: true })
    s.update(DT)
    return at
  }
  return { s, match, hero, h, said, run, until, fall }
}

let stop: () => void
const was = Object.getOwnPropertyDescriptors(Stage3.prototype)
beforeEach(() => {
  vi.stubGlobal('document', { body: { classList: { contains: () => true } } })
  stop = plugin.mount!({} as FeatureContext) as () => void
})
afterEach(() => {
  stop()
  vi.unstubAllGlobals()
  expect(Object.getOwnPropertyDescriptors(Stage3.prototype)).toEqual(was)
})

describe('with the enemy inside', () => {
  it.each(FACTION_IDS)('gets up beside their guards, on safe and open ground: the base of %s', (defender) => {
    const g = stage(FACTION_IDS[(FACTION_IDS.indexOf(defender) + 1) % 4], defender, 7 + FACTION_IDS.indexOf(defender))
    expect(g.until('stage2_inner_citadel')).toBe(true)
    let falls = 0
    let beside = 0
    for (let i = 0; i < 8; i++) {
      g.run(4)
      if (g.match.result) break
      Object.assign(g.hero, { x: 3, z: 8 })
      g.hero.alive = false
      g.run(4.2)
      if (g.match.result) break
      g.said.length = 0
      const at = g.s.spawn
      const foes = g.match.heroTargets('defender').filter((t) => !t.thing).map((t) => Math.hypot(t.x - at.x, t.z - at.z))
      falls++
      expect(isOpen(g.match.inner!.nav, -at.x, -at.z)).toBe(true)
      for (const c of g.s.circles()) expect(Math.hypot(c.x - at.x, c.z - at.z)).toBeGreaterThanOrEqual(c.r + WITHIN.room - 1e-9)
      Object.assign(g.hero, at, { alive: true })
      g.s.update(DT)
      const words = g.said.find((t) => t.startsWith('Back'))
      if (words !== WORDS.quiet) {
        beside++
        expect(words).toMatch(/^Back with your guards at the (Gate Court|Spawn Plaza|Training Ground|Workshop|Inner Citadel)\.$/)
        expect(Math.min(...foes)).toBeGreaterThanOrEqual(WITHIN.foes)
        expect(Math.min(...g.match.inner!.units.filter((u) => u.side === 'defender' && u.soldiers).map((u) => Math.hypot(u.x + at.x, u.z + at.z)))).toBeLessThanOrEqual(WITHIN.far + 1)
      } else expect(Math.min(...foes)).toBeGreaterThanOrEqual(WITHIN.least)
    }
    expect(falls).toBeGreaterThan(1)
    expect(beside).toBeGreaterThan(0)
  }, 30_000)

  it('looks at the nearest enemy, cuts the camera once and says it once', () => {
    const g = stage('flame', 'stone')
    expect(g.until('stage2_inner_citadel')).toBe(true)
    g.run(6)
    g.h.placeHero.mockClear()
    g.said.length = 0
    g.hero.alive = false
    g.run(4.2)
    const at = g.s.spawn
    const foe = g.match.heroTargets('defender').filter((t) => !t.thing).reduce((a, b) => (Math.hypot(b.x - at.x, b.z - at.z) < Math.hypot(a.x - at.x, a.z - at.z) ? b : a), { x: 1e3, z: 1e3 })
    const d = Math.hypot(foe.x - at.x, foe.z - at.z)
    expect((Math.sin(at.yaw) * (foe.x - at.x) + Math.cos(at.yaw) * (foe.z - at.z)) / d).toBeGreaterThan(0.999)
    Object.assign(g.hero, at, { alive: true })
    g.run(1)
    expect(g.h.placeHero).toHaveBeenCalledExactlyOnceWith(at.x, at.z, at.yaw)
    expect(g.said.filter((t) => t.startsWith('Back'))).toHaveLength(1)
  }, 20_000)

  it('the wall has just come down: the Plaza, as the captain says, and not the breach', () => {
    const g = stage('gale', 'tide')
    expect(g.until('breach_transition')).toBe(true)
    g.hero.alive = false
    g.run(0.5)
    expect(g.match.phase).toBe('breach_transition')
    expect(g.s.spawn).toMatchObject(PLAZA)
  }, 20_000)
})

describe('the place itself', () => {
  // open ground, 40 m by 40 m, with a wall across at x = 20 but for a gap at its foot; the Citadel at z = 0
  const nav: InnerNav = { minX: 0, minZ: 0, cols: 40, rows: 40, cost: new Float32Array(1600).map((_, i) => (i % 40 === 20 && i > 160 ? 0 : 1)) }
  const home = new Float32Array(1600).map((_, i) => Math.floor(i / 40))
  const yard = { nav, home, foes: [{ x: 10, z: 36 }], squads: [{ x: 10, z: 26 }], solids: [] }

  it('has the squad between it and the enemy', () => {
    const at = placeWithin({ x: 10, z: 34 }, yard)!
    expect(at.squad).toBe(0)
    expect(at.z).toBeLessThan(26)
    expect(Math.hypot(at.x - 10, at.z - 26)).toBeLessThan(5)
  })
  it('is the squad nearest to where they fell', () => {
    const y = { ...yard, foes: [{ x: 10, z: 39 }], squads: [{ x: 5, z: 6 }, { x: 10, z: 24 }] }
    expect(placeWithin({ x: 10, z: 30 }, y)!.squad).toBe(1)
    expect(placeWithin({ x: 5, z: 4 }, y)!.squad).toBe(0)
  })
  it('is never behind a wall from the squad, nor in something solid', () => {
    const y = { ...yard, squads: [{ x: 18, z: 26 }], foes: [{ x: 14, z: 38 }] }
    expect(placeWithin({ x: 38, z: 26 }, y)!.x).toBeLessThan(20)
    const at = placeWithin({ x: 10, z: 34 }, yard)!
    const next = placeWithin({ x: 10, z: 34 }, { ...yard, solids: [{ ...at, r: 2 }] })!
    expect(Math.hypot(next.x - at.x, next.z - at.z)).toBeGreaterThanOrEqual(2 + WITHIN.room)
  })
  it('is the quietest there is with no guards left, and nothing at all in a crowd', () => {
    const at = placeWithin({ x: 10, z: 34 }, { ...yard, squads: [] })!
    expect(at.squad).toBeNull()
    expect(Math.hypot(at.x - 10, at.z - 36)).toBeGreaterThan(WITHIN.foes)
    const crowd = Array.from({ length: 100 }, (_, i) => ({ x: (i % 10) * 4 + 2, z: Math.floor(i / 10) * 4 + 2 }))
    expect(placeWithin({ x: 10, z: 34 }, { ...yard, foes: crowd })).toBeNull()
  })
})

describe('what stays as it was', () => {
  const own = (g: ReturnType<typeof stage>) => (was.spawn.get as () => Stage3['spawn']).call(g.s)

  it('the wall still stands: behind the gate', () => {
    const g = stage('tide', 'flame')
    g.run(5)
    const at = g.fall()
    expect(spot(at)).toEqual({ x: 0, z: FACE + 9 })
    expect(g.said.filter((t) => t.startsWith('Back'))).toEqual([])
  })
  it('a hero on their feet, and whoever attacks', () => {
    const g = stage('flame', 'stone')
    expect(g.until('stage2_inner_citadel')).toBe(true)
    expect(g.s.spawn).toEqual(own(g))
    const a = stage('flame', 'stone', 7, 'attacker')
    a.run(1)
    // (a blow no wall stands)
    for (const t of [...a.match.heroTargets('attacker')]) if (t.tall === 7) a.match.strikeAt('attacker', t.id, 1e6, 0, t.x, t.z - 2)
    expect(a.until('stage2_inner_citadel')).toBe(true)
    a.hero.alive = false
    a.run(1)
    expect(a.s.spawn).toEqual(own(a))
    g.hero.alive = false
    g.run(4)
    expect(g.s.spawn).not.toEqual(own(g))
  }, 30_000)
})
