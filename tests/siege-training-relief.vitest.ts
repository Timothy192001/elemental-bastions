import { afterEach, beforeEach, expect, it } from 'vitest'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { INNER, callReserve, orderUnit, stepInner, strike, zoneState, type InnerUnit } from '../src/bases/siege/inner/index.ts'
import flank from '../src/features/siege-inner-flank/register.ts'
import workshop from '../src/features/siege-workshop-relief/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const cleanup: (() => void)[] = []
beforeEach(() => {
  for (const plugin of [flank, workshop]) cleanup.push(plugin.mount!({} as FeatureContext) as () => void)
})
afterEach(() => { while (cleanup.length) cleanup.pop()!() })

function breach(defender: 'flame' | 'tide' | 'stone' | 'gale' = 'flame') {
  const m = new SiegeMatch({
    player: 'attacker', attacker: defender === 'stone' ? 'flame' : 'stone', defender, seed: 7,
    wallLevel: 3, turretLevel: 3, attackers: [], defenders: [], trophies: { attack: 700, defend: 700 },
  })
  const plans = followersOf(m)
  m.begin()
  m.step(1 / 30)
  m['enter']()
  const s = m.inner!
  const ground = zoneState(s, 'barracks')
  for (const gun of s.turrets) gun.hp = 0
  const army = () => s.units.filter(u => u.side === 'attacker' && u.soldiers)
  const kill = (u: InnerUnit) => strike(s, { kind: 'unit', id: u.id }, u.hp)
  const tick = () => { for (const plan of plans) plan.step(INNER.tick) }
  const run = (seconds: number) => {
    for (let i = 0; i < seconds / INNER.tick && !s.result; i++) {
      stepInner(s, INNER.tick)
      tick()
    }
  }
  expect(m.command({ command: 'scatter' }).ok).toBe(true)
  const wing = army().find(u => u.order === 'barracks')!
  expect(wing).toBeDefined()
  return { m, s, ground, wing, army, kill, tick, run }
}

it.each(['flame', 'tide', 'stone'] as const)('sends only the new wave on %s and recalls it after capture', faction => {
  const { s, wing, ground, army, kill, run } = breach(faction)
  kill(wing)
  run(INNER.reserve.first)
  const crew = army().at(-1)!
  expect(crew.order).toBe('barracks')
  expect(army().slice(0, -1).every(u => u.order === 'auto')).toBe(true)
  run(INNER.relief.every * 2 - INNER.reserve.first)
  expect(ground.taken).toBe(true)
  expect(s.relief).toBeGreaterThan(0)
  expect(crew.order).toBe('auto')
})

it('recalls a stalled replacement before the final wave leaves', () => {
  const { s, wing, ground, army, kill, run } = breach('gale')
  kill(wing)
  // Keep the main column at the gate while the new squad fights the guards.
  for (const u of army()) u.speed = 0
  run(INNER.reserve.first)
  const crew = army().at(-1)!
  expect(crew.order).toBe('barracks')
  run(INNER.relief.every * 2 - INNER.reserve.first - INNER.tick)
  expect(ground.taken).toBe(false)
  expect(s.relief).toBe(INNER.relief.wave)
  expect(crew.soldiers).toBeGreaterThan(0)
  expect(crew.order).toBe('auto')
})

it('leaves an earlier wave on its route and sends at most one replacement', () => {
  const { s, wing, army, kill, tick, run } = breach()
  kill(army().find(u => u !== wing)!)
  run(INNER.reserve.first)
  const earlier = army().at(-1)!
  kill(wing)
  s.reserveWait = 0
  s.reserve = INNER.reserve.wave * 2
  expect(callReserve(s)).toBe(true)
  tick()
  expect(earlier.order).toBe('auto')
  const fresh = army().at(-1)!
  expect(fresh.order).toBe('barracks')
  kill(fresh)
  run(INNER.reserve.every)
  expect(s.reserve).toBe(0)
  expect(army().every(u => u.order === 'auto')).toBe(true)
})

it.each(['late', 'spent', 'taken', 'blocked', 'alone', 'charge', 'retreat', 'direct', 'unmount'])(
  'skips the replacement when %s', reason => {
    const { m, s, wing, ground, army, kill, tick } = breach()
    kill(wing)
    if (reason === 'late') {
      s.relief = 1
      s.reliefWait = INNER.capture.zone + 1
    }
    if (reason === 'spent') s.relief = 0
    if (reason === 'taken') ground.taken = true
    if (reason === 'blocked') s.fields.barracks.fill(Infinity)
    if (reason === 'alone') for (const u of army()) kill(u)
    if (reason === 'charge') expect(m.command({ command: 'attack-wall' }).ok).toBe(true)
    if (reason === 'retreat') for (const u of army()) orderUnit(s, u.id, 'gate-court')
    if (reason === 'unmount') while (cleanup.length) cleanup.pop()!()
    s.reserveWait = 0
    expect(callReserve(s)).toBe(true)
    const fresh = army().at(-1)!
    if (reason === 'direct') expect(m.command({ command: 'attack-wall', squads: [fresh.id] }).ok).toBe(true)
    tick()
    expect(fresh.order).toBe('auto')
  },
)

it.each([0, 1])('accounts for capture decay on the street route with %i ticks to spare', spare => {
  const { s, wing, ground, army, kill, tick } = breach()
  kill(wing)
  s.reserveWait = 0
  expect(callReserve(s)).toBe(true)
  const fresh = army().at(-1)!
  // Half the progress drains on the road. The entry tick starts capture.
  const empty = INNER.capture.drain / 2
  ground.progress = 0.75
  s.fields.barracks.fill((empty + INNER.tick) * fresh.speed)
  s.relief = 1
  s.reliefWait = empty + INNER.capture.zone * 0.75 + spare * INNER.tick
  tick()
  expect(fresh.order).toBe(spare ? 'barracks' : 'auto')
})

it.each([false, true])('rechecks the deadline unless the player takes command (Rally %s)', rally => {
  const { m, s, wing, ground, army, kill, tick, run } = breach()
  kill(wing)
  run(INNER.reserve.first)
  const fresh = army().at(-1)!
  expect(fresh.order).toBe('barracks')
  if (rally) {
    m.hero = { up: true, x: -ground.x, z: -ground.z, yaw: 0 }
    expect(m.command({ command: 'follow-hero', squads: [fresh.id] }).ok).toBe(true)
  }
  s.relief = 1
  s.reliefWait = INNER.capture.zone
  tick()
  expect(fresh.order).toBe(rally ? 'barracks' : 'auto')
})
