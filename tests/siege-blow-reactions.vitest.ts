// Soldiers of a base siege who answer a blow (src/features/siege-blow-reactions): which way they lean and fall, that the one
// who was struck inside the walls is the one who falls, and that the siege reckons as it did.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import type { Figure } from '../src/bases/integration/stage3/types.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { makeSoldier, stepSoldier, strike, type Soldier } from '../src/bases/siege/squads/soldier.ts'
import { REACT, downTime, hitSide } from '../src/game/react.ts'
import { Bodies, liesToward, type Fall } from '../src/features/siege-blow-reactions/bodies.ts'
import { MEN, type Inside } from '../src/features/siege-blow-reactions/inside.ts'
import plugin from '../src/features/siege-blow-reactions/register.ts'
import { REACTS, awayFrom, hopAt, hopHigh, hopTime, kickFor, layAt, leanFor, turnFor, wrap } from '../src/features/siege-blow-reactions/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const DT = 1 / 60
/** a fall that stands upright for its first half and lies on its back at the end, as the recorded one does */
const FALL: Fall = { lies: Math.PI, tilt: Array.from({ length: 31 }, (_, i) => Math.max(0, (i - 14) / 16) * (Math.PI / 2)), fps: 20, long: 1.5 }
const figure = (s: Soldier): Figure => ({ key: s.id, side: 'defender', squad: 'a', role: 'vanguard', tier: 1, x: s.x, z: s.z, lift: 0, yaw: s.yaw, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: s })
const show = (b: Bodies, f: Figure, dt = DT): boolean => {
  const s = f.soldier
  if (s) Object.assign(f, { x: s.x, z: s.z, yaw: s.yaw, hitT: s.hitT, alive: s.alive, deadT: s.deadT })
  b.begin()
  return b.step(f, dt, FALL)
}

describe('the sums', () => {
  it('leans further for a harder blow, never past the most', () => {
    expect(leanFor(0)).toBeCloseTo(REACTS.lean.least)
    expect(leanFor(1)).toBeGreaterThan(leanFor(0.3))
    expect(leanFor(50)).toBe(REACTS.lean.most)
  })

  it('takes a spring just as far as it is asked to', () => {
    const { spring: w, damp: z } = REACTS.lean
    let x = 0, v = kickFor(0.3), most = 0
    for (let i = 0; i < 4000; i++) {
      v += (-w * w * x - 2 * z * w * v) / 4000
      x += v / 4000
      most = Math.max(most, x)
    }
    expect(most).toBeCloseTo(0.3, 2)
  })

  it('leaves the ground only for a hard blow, and comes back to it', () => {
    expect(hopHigh(2)).toBe(0)
    expect(hopHigh(13)).toBeGreaterThan(0.6)
    expect(hopHigh(99)).toBe(REACTS.hop.most)
    const high = hopHigh(13)
    expect(hopAt(high, hopTime(high) / 2)).toBeCloseTo(high)
    for (const t of [0, hopTime(high), 3]) expect(hopAt(high, t)).toBeCloseTo(0, 5)
  })

  it('lays a body back by the time it is down, and no further than the fall that plays has left to go', () => {
    const high = hopHigh(13)
    expect(layAt(high, 0, 0)).toBe(0)
    expect(layAt(high, hopTime(high), 0)).toBeCloseTo(REACTS.lay.most)
    expect(layAt(high, hopTime(high), Math.PI / 2)).toBe(0)
    expect(layAt(0, 1, 0)).toBe(0)
  })

  it('sends a body away from the side it was struck on', () => {
    for (const yaw of [0, 1, -2.5]) for (const from of [0.1, 1.5, 3, -1.5]) {
      const side = hitSide(yaw, Math.sin(yaw + from), Math.cos(yaw + from))
      expect(Math.abs(wrap(awayFrom(side, yaw) - (yaw + from + Math.PI)))).toBeLessThan(0.8)
    }
  })

  it('turns whoever is thrown so that they fall the way the blow went, and a light blow only part of it', () => {
    for (const lie of [0, Math.PI, 2]) for (let away = -3; away <= 3; away += 0.5) {
      expect(Math.abs(wrap(1 + turnFor(1, lie, away, 12, 0.5) + lie - away))).toBeLessThan(1e-9)
      expect(Math.abs(turnFor(1, lie, away, 0, 0.5))).toBeLessThanOrEqual(REACTS.turn.least)
    }
    expect(Math.abs(liesToward(0, -1.5))).toBeCloseTo(Math.PI)
    expect(liesToward(0, 1.5)).toBeCloseTo(0)
    expect(liesToward(0.01, 0.02)).toBe(Math.PI)
  })
})

describe('outside, from the soldier\'s own clocks', () => {
  it('leans away from a blow and stands straight again, without a jump', () => {
    const s = makeSoldier(7, 1, 0, 0, 0, 0.4, 100)
    const b = new Bodies()
    const f = figure(s)
    expect(show(b, f)).toBe(false)
    strike(s, { damage: 24, knock: 6, fromX: -3, fromZ: 0 })
    let most = 0, was = 0, jump = 0
    for (let i = 0; i < 90; i++) {
      const on = show(b, f)
      const now = on ? b.leanX : 0
      jump = Math.max(jump, Math.abs(now - was))
      most = Math.max(most, now)
      was = now
      if (on) expect(Math.abs(b.leanZ)).toBeLessThan(0.01)
      if (on) expect([b.x, b.z, b.lift, b.yaw]).toEqual([0, 0, 0, 0])
      stepSoldier(s, DT)
    }
    expect(most).toBeGreaterThan(0.09)
    // (a snap, but over several pictures)
    expect(jump).toBeLessThan(most * 0.5)
    expect(was).toBe(0)
    expect(b.size).toBe(0)
  })

  it('throws whoever a hard blow kills, turned to fall its way, and leaves them so', () => {
    const s = makeSoldier(8, 1, 0, 0, 0, 0.4, 20)
    const b = new Bodies()
    const f = figure(s)
    // (struck from behind while the body's own fall is backward)
    strike(s, { damage: 99, knock: 13, fromX: 0, fromZ: -3 })
    let top = 0, laid = 0, was = 0, jump = 0
    for (let i = 0; i < 120; i++) {
      expect(show(b, f)).toBe(true)
      laid = Math.max(laid, b.lay)
      jump = Math.max(jump, Math.abs(b.lay - was))
      was = b.lay
      top = Math.max(top, b.lift)
      stepSoldier(s, DT)
    }
    expect(top).toBeGreaterThan(0.5)
    expect(laid).toBeGreaterThan(0.4)
    expect(jump).toBeLessThan(0.15)
    expect(was).toBe(0)
    expect(b.lift).toBe(0)
    expect(Math.abs(wrap(b.yaw + Math.PI))).toBeLessThan(0.3)
  })

  it('turns whoever is floored back to where they faced as they get up', () => {
    const s = makeSoldier(9, 1, 0, 0, 0, 0.4, 1000)
    const b = new Bodies()
    const f = figure(s)
    strike(s, { damage: 5, knock: REACT.down.knock, fromX: 3, fromZ: 0 })
    let turned = 0, last = 0
    for (let t = 0; t < downTime() + 0.6; t += DT) {
      last = show(b, f) ? b.yaw : 0
      turned = Math.max(turned, Math.abs(last))
      stepSoldier(s, DT)
    }
    expect(turned).toBeGreaterThan(1)
    expect(Math.abs(last)).toBeLessThan(0.02)
  })

  it('nobody flies with Reduce Motion, nor off the wall', () => {
    for (const [calm, up] of [[true, 0], [false, 6]] as const) {
      const s = makeSoldier(10, 1, 0, 0, 0, 0.4, 20)
      const b = new Bodies()
      b.calm = calm
      const f = figure(s)
      f.lift = up
      strike(s, { damage: 99, knock: 14, fromX: 0, fromZ: 3 })
      for (let i = 0; i < 60; i++) {
        show(b, f)
        expect(b.lift).toBe(0)
        stepSoldier(s, DT)
      }
    }
  })

  it('leaves next to nothing behind in a picture with a hundred struck', () => {
    const b = new Bodies()
    const men = Array.from({ length: 100 }, (_, i) => figure(makeSoldier(i + 1, 1, i, 0, i, 0.4, 1e9)))
    const tick = (n: number): void => {
      for (let i = 0; i < n; i++) {
        b.begin()
        for (const f of men) {
          const s = f.soldier!
          if ((i + f.key) % 20 === 0) {
            s.hitsN++
            s.hitT = 0
          }
          b.step(f, DT, FALL)
        }
      }
    }
    tick(3000)
    const heaps: number[] = []
    for (let k = 0; k < 40; k++) {
      const from = process.memoryUsage().heapUsed
      tick(100)
      const grew = process.memoryUsage().heapUsed - from
      if (grew >= 0) heaps.push(grew / 100)
    }
    heaps.sort((p, q) => p - q)
    console.log(`siege-blow-reactions: ${heaps[heaps.length >> 1].toFixed(0)} bytes a picture, 100 soldiers`)
    expect(heaps[heaps.length >> 1]).toBeLessThan(1500)
  })
})

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 6 }] })
const siege = (): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f'].map(men),
  wallLevel: 1, turretLevel: 1, player: null, trophies: { attack: 1400, defend: 0 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
/** A siege that has come through the wall, with somebody of the garrison inside. */
function inside(): SiegeMatch {
  const m = siege()
  m.begin()
  for (let t = 0; t < 400 && !m.result; t += 0.05) {
    m.step(0.05)
    m.events.length = 0
    if (m.stage === 'inner' && [...(m as unknown as Inside).innerBodies.values()].some((g) => g.bodies.length > 3 && g.bodies[0].fig.side === 'defender')) break
  }
  expect(m.stage).toBe('inner')
  return m
}

describe('inside the walls, with the plugin', () => {
  let off: (() => void) | void
  const before = { draw: Stage3.prototype.draw, strikeAt: SiegeMatch.prototype.strikeAt, place: (SiegeMatch.prototype as unknown as Inside).place }
  beforeEach(() => { off = plugin.mount!({} as FeatureContext) })
  afterEach(() => off?.())

  it('the one who is struck answers; the one whose blow empties a place falls, and goes the way of the blow', () => {
    const m = inside()
    const own = m as unknown as Inside
    const at = own.inner!.units.findIndex((u) => own.innerBodies.get(u.id)?.bodies[0]?.fig.side === 'defender' && u.soldiers > 3)
    const unit = own.inner!.units[at]
    const row = own.innerBodies.get(unit.id)!.bodies
    const place = 2
    const man = row[place]
    const id = MEN.from + at * MEN.squad + place
    // (the ids are the match's own)
    const target = m.heroTargets('attacker').find((t) => t.id === id)!
    expect([target.x, target.z]).toEqual([man.x, man.z])

    ;(m.o as { player: string }).player = 'attacker'
    expect(m.strikeAt('attacker', id, 0.01, 2, man.x, man.z - 2)).toBe(true)
    expect(man.fig.hitT).toBe(0)
    expect(man.fig.alive).toBe(true)

    const count = unit.soldiers
    expect(m.strikeAt('attacker', id, unit.each, 13, man.x, man.z - 2)).toBe(true)
    expect(unit.soldiers).toBeLessThan(count)
    const { x, z } = man
    m.step(0.05)
    expect(man.fig.alive).toBe(false)
    expect(row.includes(man)).toBe(false)
    expect(row.length).toBe(unit.soldiers)
    for (let i = 0; i < 20; i++) m.step(0.05)
    const went = Math.hypot(man.fig.x - x, man.fig.z - z)
    expect(went).toBeGreaterThan(0.3)
    expect(went).toBeLessThan(4.5)
  })

  it('puts everything back', () => {
    off?.()
    off = undefined
    expect(Stage3.prototype.draw).toBe(before.draw)
    expect(SiegeMatch.prototype.strikeAt).toBe(before.strikeAt)
    expect((SiegeMatch.prototype as unknown as Inside).place).toBe(before.place)
  })
})

it('a siege nobody\'s hero fights in is the same, step for step', () => {
  const play = (): string => {
    const m = siege()
    m.begin()
    let sum = 0
    for (let t = 0; t < 150 && !m.result; t += 0.05) {
      m.step(0.05)
      m.events.length = 0
      for (const f of m.figures()) sum += f.x * 3 + f.z + f.yaw
    }
    return `${m.phase} ${m.result?.winner} ${sum}`
  }
  const without = play()
  const off = plugin.mount!({} as FeatureContext) as () => void
  try {
    expect(play()).toBe(without)
  } finally {
    off()
  }
})
