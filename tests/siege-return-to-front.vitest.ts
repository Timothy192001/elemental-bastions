// Back to the front (src/features/siege-return-to-front): where a hero who fell while attacking a base comes back to, in whole
// sieges of every faction, and what it must leave as it was: the camp, the fight inside the walls, a defender's own place.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { FACE, fixedCircles } from '../src/bases/integration/stage3/ground.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { FieldArmy } from '../src/features/siege-field-army/siege.ts'
import plugin from '../src/features/siege-return-to-front/register.ts'
import { RETURN, WORDS, nearestSquad, wayBack } from '../src/features/siege-return-to-front/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const DT = 1 / 20
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })

/** A siege as the game runs it, with the picture, the sound and the page left out. */
function stage(attacker: FactionId, defender: FactionId, seed = 7, player: 'attacker' | 'defender' = 'attacker') {
  const match = new SiegeMatch({
    seed, attacker, defender, attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['f', 'g', 'h'].map(men), wallLevel: 2, turretLevel: 2,
    player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  if (player === 'attacker') extend(match)
  const said: string[] = []
  const hero = { x: 0, z: 0, yaw: 0, hp: 100, maxHp: 100, alive: true, mv: { vx: 0, vz: 0, y: 0 } }
  const h = { hero: () => hero, placeHero: vi.fn(), announce: (t: string) => void said.push(t), shake() {}, audio: { element() {} } }
  const s = Object.assign(Object.create(Stage3.prototype) as Stage3, {
    match, side: player, h, fixed: fixedCircles(match.ground), followers: player === 'attacker' ? [new FieldArmy(match)] : [],
    sound: { step() {}, hear() {}, moment() {} }, world: { show() {} }, heat: 0, tipT: 0, cut: null,
  })
  Object.assign(hero, s.spawn)
  match.begin()
  const run = (seconds: number): void => { for (let t = 0; t < seconds && !match.result; t += DT) s.update(DT) }
  const squads = () => [...match.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => b.proxy)
  const foremost = () => squads().reduce((a, b) => (b.z > a.z ? b : a))
  /** What the game does: down for a while, then up again where the siege says. */
  const fall = (seconds = 4.2) => {
    hero.alive = false
    run(seconds)
    const at = s.spawn
    Object.assign(hero, at, { alive: true })
    s.update(DT)
    return at
  }
  return { s, match, hero, h, said, run, squads, foremost, fall }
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

describe('in whole sieges', () => {
  it.each(FACTION_IDS)('comes back near the squads, on safe and open ground: against %s', (defender) => {
    const attacker = FACTION_IDS[(FACTION_IDS.indexOf(defender) + 1) % 4]
    const g = stage(attacker, defender, 7 + FACTION_IDS.indexOf(defender))
    const camp = g.s.spawn
    g.match.command({ command: 'attack-wall' })
    const saved: number[] = []
    for (let i = 0; i < 6; i++) {
      g.run(10)
      if (g.match.phase !== 'stage1_outer_siege') break
      const lead = g.foremost()
      const fell = { x: lead.x, z: lead.z + 2 }
      Object.assign(g.hero, fell)
      g.hero.alive = false
      g.run(4.2)
      if (g.match.phase !== 'stage1_outer_siege') break
      const at = g.s.spawn
      if (at.z !== camp.z) {
        expect(at.z).toBeLessThanOrEqual(fell.z)
        for (const t of g.match.heroTargets('attacker')) if (!t.thing) expect(Math.hypot(t.x - at.x, t.z - at.z)).toBeGreaterThanOrEqual(RETURN.foes)
        for (const t of g.match.turrets.turrets) if (t.hp > 0) expect(Math.hypot(t.x - at.x, t.z - at.z)).toBeGreaterThanOrEqual(t.range + RETURN.reach - 1e-9)
        for (const t of g.match.traps.traps) expect(Math.hypot(t.x - at.x, t.z - at.z)).toBeGreaterThan(RETURN.reach)
        for (const c of g.s.circles()) expect(Math.hypot(c.x - at.x, c.z - at.z)).toBeGreaterThanOrEqual(c.r + RETURN.room - 1e-9)
      }
      saved.push(Math.round(at.z - camp.z))
      Object.assign(g.hero, at, { alive: true })
      g.s.update(DT)
    }
    console.log(`${defender}: metres nearer than the camp at each fall:`, saved.join(' '))
    expect(Math.max(...saved)).toBeGreaterThan(45)
  }, 30_000)

  it('says what happened, cuts the camera and names the road', () => {
    const g = stage('flame', 'stone')
    g.match.command({ command: 'attack-wall' })
    g.run(25)
    const lead = g.foremost()
    Object.assign(g.hero, { x: lead.x, z: lead.z })
    g.said.length = 0
    const at = g.fall()
    expect(g.said[0]).toBe(WORDS.fell)
    expect(g.said.at(-1)).toMatch(/^Back behind your squad on the (High Road|Gate Road|Low Gully)\.$/)
    expect(g.h.placeHero).toHaveBeenCalledExactlyOnceWith(at.x, at.z, at.yaw)
    g.run(1)
    expect(g.said.filter((t) => t.startsWith('Back'))).toHaveLength(1)
  })
})

describe('what stays as it was', () => {
  it('an army that has not marched: the camp', () => {
    const g = stage('tide', 'flame')
    const camp = g.s.spawn
    Object.assign(g.hero, { x: 0, z: FACE - 20 })
    g.run(0.1)
    expect(g.fall()).toEqual(camp)
    expect(g.said.at(-1)).toBe(WORDS.camp)
  })

  it('nobody of the squads left: the camp', () => {
    const g = stage('tide', 'flame')
    const camp = g.s.spawn
    for (const b of g.match.bands.values()) if (b.q.side === 'attack') b.q.members.length = 0
    g.match.hero = { x: 0, z: -80, yaw: 0, up: false }
    expect(g.s.spawn).toEqual(camp)
  })

  it('inside the walls, and before the siege begins', () => {
    const g = stage('gale', 'tide')
    const camp = g.s.spawn
    expect(g.s.spawn).toEqual(camp)
    g.match.phase = 'stage2_inner_citadel'
    g.match.hero = { x: 0, z: 10, yaw: 0, up: false }
    const inside = g.s.spawn
    stop()
    expect(g.s.spawn).toEqual(inside)
  })

  it('a defender comes back behind their gate', () => {
    const g = stage('gale', 'tide', 7, 'defender')
    const home = g.s.spawn
    g.run(5)
    expect(g.fall()).toEqual(home)
    expect(g.said.at(-1)).toBe(WORDS.gate)
  })
})

describe('the way back', () => {
  const line = [{ x: 0, z: -150 }, { x: 0, z: -40 }]
  const far = [{ x: 90, z: -150 }, { x: 90, z: -40 }]
  const roads = { center: { line }, left: { line: far }, right: { line: far.map((p) => ({ ...p, x: -90 })) } }
  const camp = { x: 0, z: -150 }
  const back = (fell: { x: number; z: number }, squad: { x: number; z: number } | null, foes = [] as { x: number; z: number }[], turrets = [] as { x: number; z: number; range: number }[], solids = [] as { x: number; z: number; r: number }[]) =>
    wayBack(fell, squad, roads, foes, turrets, solids, camp)

  it('is never further on than where the hero fell', () => {
    expect(back({ x: 0, z: -100 }, { x: 0, z: -60 })!.z).toBeLessThanOrEqual(-100)
    expect(back({ x: 0, z: -45 }, { x: 0, z: -60 })!.z).toBeCloseTo(-60 - RETURN.behind)
  })
  it('keeps away from foes, turrets and traps, and goes round what is solid', () => {
    expect(back({ x: 0, z: -60 }, { x: 0, z: -60 }, [{ x: 0, z: -66 }])!.z).toBeLessThanOrEqual(-66 - 14)
    expect(back({ x: 0, z: -60 }, { x: 0, z: -60 }, [], [{ x: 0, z: -44, range: 30 }])!.z).toBeLessThanOrEqual(-44 - 30 - RETURN.reach)
    const p = back({ x: 0, z: -60 }, { x: 0, z: -60 }, [], [], [{ x: 0, z: -67, r: 1 }])!
    expect(Math.hypot(p.x, p.z + 67)).toBeGreaterThan(1.9)
  })
  it('is the camp when it would be next to it, or nowhere is safe', () => {
    expect(back({ x: 0, z: -60 }, null)).toBeNull()
    expect(back({ x: 0, z: -60 }, { x: 0, z: -142 })).toBeNull()
    expect(back({ x: 0, z: -60 }, { x: 0, z: -60 }, [], [{ x: 0, z: -100, range: 80 }])).toBeNull()
  })
  it('goes with the squad next to where they fell', () => {
    const near = { x: 88, z: -70 }
    expect(nearestSquad({ x: 80, z: -60 }, [{ x: 0, z: -60 }, near])).toBe(near)
    expect(back({ x: 80, z: -60 }, near)!.road).toBe('left')
  })
})
