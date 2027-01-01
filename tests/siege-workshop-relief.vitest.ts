import { afterEach, beforeEach, expect, it } from 'vitest'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { INNER, callReserve, orderUnit, stepInner, strike, zoneState, type InnerUnit } from '../src/bases/siege/inner/index.ts'
import flank from '../src/features/siege-inner-flank/register.ts'
import relief from '../src/features/siege-workshop-relief/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const cleanup: (() => void)[] = []
beforeEach(() => {
  for (const plugin of [flank, relief]) cleanup.push(plugin.mount!({} as FeatureContext) as () => void)
})
afterEach(() => { while (cleanup.length) cleanup.pop()!() })

function breach(defender: 'flame' | 'tide' | 'gale' | 'stone' = 'flame') {
  const m = new SiegeMatch({
    player: 'attacker', attacker: defender === 'stone' ? 'flame' : 'stone', defender, seed: 7,
    wallLevel: 3, turretLevel: 3, attackers: [], defenders: [], trophies: { attack: 700, defend: 700 },
  })
  const followers = followersOf(m)
  m.begin()
  m.step(1 / 30)
  m['enter']()
  const s = m.inner!
  const attackers = () => s.units.filter(u => u.side === 'attacker' && u.soldiers)
  const kill = (u: InnerUnit) => strike(s, { kind: 'unit', id: u.id }, u.hp)
  const tick = () => { for (const plan of followers) plan.step(INNER.tick) }
  const run = (seconds: number) => {
    for (let i = 0; i < seconds / INNER.tick; i++) {
      stepInner(s, INNER.tick)
      tick()
    }
  }
  expect(m.command({ command: 'scatter' }).ok).toBe(true)
  const wing = attackers().find(u => u.order === 'forge')!
  expect(wing).toBeDefined()
  return { m, s, wing, kill, attackers, tick, run }
}

it('replaces a lost Workshop flank with the next wave and keeps the main advance intact', () => {
  const { s, wing, kill, attackers, run } = breach()
  kill(wing)
  run(INNER.reserve.first)
  expect(s.called).toBe(4)
  expect(attackers().map(u => u.order)).toEqual(['auto', 'auto', 'auto', 'forge'])
})

it.each(['flame', 'tide', 'stone', 'gale'] as const)('takes the Workshop on %s and rejoins the main attack', faction => {
  const { s, wing, kill, attackers, run } = breach(faction)
  kill(wing)
  run(INNER.reserve.first)
  const crew = attackers().find(u => u.order === 'forge')!
  const zone = zoneState(s, 'forge')
  for (let i = 0; i < 90 && !zone.taken && !s.result; i++) run(1)
  expect(zone.taken).toBe(true)
  expect(crew.order).toBe('auto')
})

it('leaves the second wave on the main route if the replacement also falls', () => {
  const { s, wing, kill, attackers, run } = breach()
  kill(wing)
  run(INNER.reserve.first)
  kill(attackers().find(u => u.order === 'forge')!)
  run(INNER.reserve.every)
  expect(s.called).toBe(6)
  expect(attackers().every(u => u.order === 'auto')).toBe(true)
})

it('never diverts a reserve already marching on the Plaza', () => {
  const { s, wing, kill, attackers, run } = breach()
  kill(attackers().find(u => u !== wing)!)
  run(INNER.reserve.first)
  const earlier = attackers().at(-1)!
  expect(earlier.order).toBe('auto')
  kill(wing)
  run(INNER.reserve.every)
  expect(s.called).toBe(6)
  expect(earlier.order).toBe('auto')
  expect(attackers().at(-1)!.order).toBe('forge')
})

it.each(['taken', 'guns down', 'late', 'no route', 'outnumbered', 'charge', 'retreat', 'focus', 'explicit', 'unmount'])(
  'leaves the reserve alone on %s', reason => {
    const { m, s, wing, kill, attackers, tick } = breach()
    kill(wing)
    if (reason === 'taken') zoneState(s, 'forge').taken = true
    if (reason === 'guns down') for (const gun of s.turrets) gun.hp = 0
    if (reason === 'late') s.time = INNER.limit - 1
    if (reason === 'no route') s.fields.forge.fill(Infinity)
    if (reason === 'outnumbered') for (const u of attackers()) kill(u)
    if (reason === 'charge') expect(m.command({ command: 'attack-wall' }).ok).toBe(true)
    if (reason === 'retreat' || reason === 'focus') {
      for (const u of attackers()) orderUnit(s, u.id, reason === 'retreat' ? 'gate-court' : 'plaza')
    }
    if (reason === 'unmount') cleanup.pop()!()
    s.reserveWait = 0
    expect(callReserve(s)).toBe(true)
    const fresh = attackers().at(-1)!
    if (reason === 'explicit') expect(m.command({ command: 'attack-wall', squads: [fresh.id] }).ok).toBe(true)
    tick()
    expect(fresh.order).toBe('auto')
  },
)

it('honours a later Rally to the same Workshop after the guns go quiet', () => {
  const { m, s, wing, kill, attackers, tick, run } = breach()
  kill(wing)
  run(INNER.reserve.first)
  const crew = attackers().find(u => u.order === 'forge')!
  const zone = zoneState(s, 'forge')
  m.hero = { up: true, x: -zone.x, z: -zone.z, yaw: 0 }
  expect(m.command({ command: 'follow-hero', squads: [crew.id] }).ok).toBe(true)
  s.turretFire = false
  tick()
  expect(crew.order).toBe('forge')
})

it('recalls the replacement when the last main squad falls', () => {
  const { wing, kill, attackers, tick, run } = breach()
  kill(wing)
  run(INNER.reserve.first)
  const crew = attackers().find(u => u.order === 'forge')!
  for (const u of attackers()) if (u !== crew) kill(u)
  tick()
  expect(crew.order).toBe('auto')
})

it('allows an uncontested capture to finish after losses until it is challenged', () => {
  const { s, wing, kill, attackers, tick, run } = breach()
  kill(wing)
  run(INNER.reserve.first)
  const crew = attackers().find(u => u.order === 'forge')!
  const zone = zoneState(s, 'forge')
  crew.x = zone.x
  crew.z = zone.z
  zone.progress = 0.9
  const [last, ...others] = attackers().filter(u => u !== crew)
  for (const u of others) kill(u)
  strike(s, { kind: 'unit', id: last.id }, last.hp - 1)
  tick()
  expect(crew.order).toBe('forge')
  zone.contested = true
  tick()
  expect(crew.order).toBe('auto')
})

it.each(['guns', 'unmount'])('releases an assigned reserve on %s', reason => {
  const { s, wing, kill, attackers, tick, run } = breach()
  kill(wing)
  run(INNER.reserve.first)
  const crew = attackers().find(u => u.order === 'forge')!
  if (reason === 'guns') s.turretFire = false
  else cleanup.pop()!()
  tick()
  expect(crew.order).toBe('auto')
})
