// The War Gate for the hero who defends it (src/features/siege-open-gate): open when it is drawn open, shut when it is drawn shut,
// not through a lowered portcullis, for nobody else, and whoever fights in the gateway is fought back.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FACE, fixedCircles } from '../src/bases/integration/stage3/ground.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { low } from '../src/features/ov83-gatehouse-portcullis/rules.ts'
import { Portcullis } from '../src/features/ov83-gatehouse-portcullis/siege.ts'
import plugin, { settle } from '../src/features/siege-open-gate/register.ts'
import { OPEN, atThreshold, inGateway, mayPass } from '../src/features/siege-open-gate/rules.ts'

type Side = 'attacker' | 'defender'
const DT = 1 / 30
const BODY = 0.45
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 5 }] })

interface Run { m: SiegeMatch; s: Stage3; world: { doors: number }; hero: NonNullable<SiegeMatch['hero']>; p: Portcullis | null }

/** A siege as the game runs it, without its picture. */
function siege(side: Side = 'defender'): Run {
  const m = new SiegeMatch({
    seed: 7, attacker: 'tide', defender: 'gale', attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['f', 'g', 'h'].map(men),
    wallLevel: 3, turretLevel: 1, player: side, stance: 'lockdown', trophies: { attack: 700, defend: 700 },
  })
  m.begin()
  const world = { doors: 1 }
  const s = Object.create(Stage3.prototype) as Stage3
  Object.assign(s, { side, match: m, world, fixed: fixedCircles(m.ground) })
  m.hero = { x: 0, z: side === 'defender' ? FACE + 9 : FACE - 9, yaw: 0, up: true }
  return { m, s, world, hero: m.hero, p: null } as Run
}

/** Walks the hero along z at a sprint, held up by whatever the siege says is solid; the farthest place reached. */
function walk({ s, hero, p }: Run, to: number, seconds = 4): number {
  let key = NaN
  let solid: ReturnType<Stage3['circles']> = []
  for (let t = 0; t < seconds && Math.abs(hero.z - to) > 0.1; t += DT) {
    if (p && p.iron.phase === 'down') p.step(1e-6)
    if (s.solidsKey !== key) {
      key = s.solidsKey
      solid = s.circles()
    }
    hero.z += Math.sign(to - hero.z) * 6 * DT
    for (let k = 0; k < 4; k++) for (const c of solid) {
      const dx = hero.x - c.x
      const dz = hero.z - c.z
      const d = Math.hypot(dx, dz)
      if (d >= c.r + BODY || d < 1e-6) continue
      hero.x += (dx / d) * (c.r + BODY - d)
      hero.z += (dz / d) * (c.r + BODY - d)
    }
  }
  return hero.z
}
/** Until the squads are on the wall and the gate counts as shut. */
function seal(m: SiegeMatch): void {
  for (let t = 0; t < 20 && m.stances.phase !== 'sealed'; t += DT) m.step(DT)
  expect(m.stances.gate).toBe('sealed')
}
/** The iron, lowered at once and kept there; it looks at the hero in every tick, as in the game. */
function drop(r: Run): Portcullis {
  const p = (r.p = new Portcullis(r.m))
  p.step(1e-6)
  Object.assign(p.iron, { phase: 'down', down: 1 })
  p.step(1e-6)
  expect(low(p.iron)).toBe(true)
  return p
}

let undo: (() => void) | null = null
beforeEach(() => void (undo = settle()))
afterEach(() => void undo?.())

describe('the way out', () => {
  it('was shut by nothing one could see, and is open now', () => {
    undo!()
    const old = siege()
    seal(old.m)
    expect(walk(old, FACE - 12)).toBeGreaterThan(FACE + 3)
    undo = settle()
    const now = siege()
    seal(now.m)
    expect(walk(now, FACE - 12)).toBeLessThan(FACE - 11)
    expect(walk(now, FACE + 9)).toBeGreaterThan(FACE + 8)
  })

  it('is shut while the doors are drawn shut', () => {
    const r = siege()
    seal(r.m)
    r.world.doors = OPEN.doors - 0.05
    expect(walk(r, FACE - 12)).toBeGreaterThan(FACE + 3)
    r.world.doors = OPEN.doors
    expect(walk(r, FACE - 12)).toBeLessThan(FACE - 11)
  })

  it('goes by what the siege draws: its world has these doors, and they clear a head', () => {
    // (as in `SiegeWorld.update`: 5.5 m of boards from -0.2 m, drawn up to a fifth)
    const foot = (k: number): number => -0.2 * (1 - k * 0.8) + k * 0.8 * (7 - 1.7)
    expect(foot(OPEN.doors)).toBeGreaterThan(2.3)
  })

  it('stays shut for whoever attacks', () => {
    const r = siege('attacker')
    seal(r.m)
    expect(r.s.solidsKey % 2).toBe(0)
    expect(walk(r, FACE + 9)).toBeLessThan(FACE)
  })

  it('is told to the game whenever it changes', () => {
    const r = siege()
    seal(r.m)
    const open = r.s.solidsKey
    r.world.doors = 0
    expect(r.s.solidsKey).not.toBe(open)
    r.world.doors = 1
    r.hero.up = false
    expect(r.s.solidsKey).not.toBe(open)
  })
})

describe('the portcullis', () => {
  it('holds the hero back when it is down', () => {
    const r = siege()
    seal(r.m)
    drop(r)
    expect(walk(r, FACE - 12)).toBeGreaterThan(FACE + 3)
  })

  it('walls nobody in who stood under it: back into the yard, not out', () => {
    for (const z of [1.5, 3]) {
      const r = siege()
      seal(r.m)
      r.hero.z = FACE + z
      drop(r)
      expect(walk(r, FACE - 12, 1)).toBeGreaterThan(FACE)
      expect(walk(r, FACE + 9)).toBeGreaterThan(FACE + 8)
      // (and from there it is as shut as for anybody)
      expect(walk(r, FACE - 12)).toBeGreaterThan(FACE + 3)
    }
  })

  it('no longer counts once it is broken', () => {
    const r = siege()
    seal(r.m)
    drop(r).iron.phase = 'broken'
    r.p!.step(1e-6)
    expect(walk(r, FACE - 12)).toBeLessThan(FACE - 11)
  })
})

describe('a fight in the gateway', () => {
  /** Health the hero loses in six seconds, with one squad before the gate. */
  const hurt = (z: number): number => {
    const { m, hero } = siege()
    seal(m)
    let taken = 0
    m.onHero = (damage) => void (taken += damage)
    hero.z = FACE + z
    for (let t = 0; t < 6; t += DT) {
      let i = 0
      for (const b of m.bands.values()) if (b.q.side === 'attack') for (const s of b.q.members) if (i < 5) Object.assign(s, { x: -1 + i++ * 0.5, z: FACE - 0.6 })
      ;(m as unknown as { blows(dt: number): void }).blows(DT)
      expect(hero.z).toBe(FACE + z)
    }
    return taken
  }
  it('is answered on the sill, and not in the yard', () => {
    expect(hurt(0.6)).toBeGreaterThan(0)
    expect(hurt(6)).toBe(0)
    undo!()
    expect(hurt(0.6)).toBe(0)
    undo = settle()
  })
})

it('asks about places as it says', () => {
  expect(inGateway({ x: 0, z: FACE + 1 }) && inGateway({ x: 0, z: FACE - 0.3 })).toBe(true)
  expect(inGateway({ x: 0, z: FACE + 3.9 }) || inGateway({ x: 6, z: FACE + 1 })).toBe(false)
  expect(atThreshold({ x: 0, z: FACE + 1 })).toBe(true)
  expect(atThreshold({ x: 0, z: FACE - 0.1 }) || atThreshold({ x: 0, z: FACE + 3 })).toBe(false)
  expect(mayPass(1, false, false) && mayPass(1, true, true)).toBe(true)
  expect(mayPass(1, true, false) || mayPass(0.2, false, false)).toBe(false)
})

it('hands everything back', () => {
  undo!()
  const of = () => [Object.getOwnPropertyDescriptor(Stage3.prototype, 'solidsKey')!.get, Stage3.prototype.circles, Portcullis.prototype.step, ...['blows', 'stepChampions'].map((k) => (SiegeMatch.prototype as unknown as Record<string, unknown>)[k])]
  const was = of()
  expect(was.every((f) => typeof f === 'function')).toBe(true)
  const off = (plugin.mount as () => () => void)()
  expect(of().every((f, i) => f !== was[i])).toBe(true)
  off()
  expect(of()).toEqual(was)
  undo = null
})

it('asks without making garbage', () => {
  const r = siege()
  seal(r.m)
  let n = 0
  for (let i = 0; i < 2e4; i++) n += r.s.solidsKey % 2
  const gc = (globalThis as { gc?: () => void }).gc
  gc?.()
  const from = process.memoryUsage().heapUsed
  for (let i = 0; i < 2e4; i++) n += r.s.solidsKey % 2
  expect(n).toBe(4e4)
  expect((process.memoryUsage().heapUsed - from) / 2e4).toBeLessThan(200)
})
