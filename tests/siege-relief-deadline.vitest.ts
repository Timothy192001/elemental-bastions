import { afterEach, beforeEach, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { INNER, stepInner, strike, zoneState } from '../src/bases/siege/inner/index.ts'
import { SAY, STREETS } from '../src/features/siege-after-breach/rules.ts'
import { StreetFight } from '../src/features/siege-after-breach/siege.ts'
import objectives from '../src/features/siege-detour-objectives/register.ts'
import deadline from '../src/features/siege-relief-deadline/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const cleanups: (() => void)[] = []
beforeEach(() => {
  for (const plugin of [objectives, deadline]) cleanups.push(plugin.mount!({} as FeatureContext) as () => void)
})
afterEach(() => { while (cleanups.length) cleanups.pop()!() })

function breach() {
  const m = new SiegeMatch({
    player: 'attacker', attacker: 'flame', defender: 'stone', seed: 7,
    wallLevel: 2, turretLevel: 2, attackers: [], defenders: [], trophies: { attack: 700, defend: 700 },
  })
  const plan = new StreetFight(m)
  const said: string[] = []
  plan.say = text => said.push(text)
  m.begin()
  m.step(INNER.tick)
  m['enter']()
  const s = m.inner!
  const team = s.units.filter(u => u.side === 'attacker')
  const ground = zoneState(s, 'barracks')
  s.relief = INNER.relief.wave
  s.reliefWait = INNER.capture.zone
  return { m, s, team, ground, plan, said }
}

it('keeps Quiet Guns intact when capture would tie the last wave', () => {
  const { team, plan, said } = breach()
  expect(plan.give('guns')).toBeNull()
  expect(plan.give('help')).toMatch(/too late/i)
  expect(plan.detour).toBe('guns')
  expect(team.every(u => u.order === 'forge')).toBe(true)
  expect(said).toHaveLength(1)
})

it('releases only the committed squads as soon as a stalled capture falls behind', () => {
  const { m, s, team, plan, said } = breach()
  s.reliefWait += STREETS.look
  expect(plan.give('help')).toBeNull()
  expect(m.command({ command: 'regroup', squads: [team[0].id] }).ok).toBe(true)
  stepInner(s, STREETS.look)
  plan.step(STREETS.look)
  expect(plan.part).toBe('storm')
  expect(team[0].order).toBe('gate-court')
  expect(team.slice(1).every(u => u.order === 'auto')).toBe(true)
  expect(s.relief).toBe(INNER.relief.wave)
  plan.step(STREETS.look)
  expect(said).toHaveLength(2)
})

it.each([0, 0.5, 0.875])('saves the last wave with one tick to spare from progress %s', progress => {
  const { s, team, ground, plan } = breach()
  ground.progress = progress
  s.reliefWait = (1 - progress) * INNER.capture.zone
  expect(plan.give('help')).toMatch(/too late/i)
  s.reliefWait += INNER.tick
  expect(plan.give('help')).toBeNull()
  for (const u of s.units) if (u !== team[0]) strike(s, { kind: 'unit', id: u.id }, u.hp)
  s.turretFire = false
  team[0].x = ground.x
  team[0].z = ground.z
  while (s.reliefWait > INNER.tick && !ground.taken && !s.result) {
    stepInner(s, INNER.tick)
    plan.step(INNER.tick)
  }
  expect(ground.taken).toBe(true)
  expect(s.reliefWait).toBe(INNER.tick)
  stepInner(s, STREETS.look)
  plan.step(STREETS.look)
  expect(s.relief).toBe(INNER.relief.wave)
  expect(plan.part).toBe('storm')
})

it('keeps trying when the imminent wave is not the last', () => {
  const { s, plan } = breach()
  s.relief++
  s.reliefWait = INNER.tick
  expect(plan.give('help')).toBeNull()
  stepInner(s, STREETS.look)
  plan.step(STREETS.look)
  expect(s.relief).toBe(1)
  expect(plan.part).toBe('detour')
})

it('counts the hero and only timely reserves alongside a lone survivor', () => {
  const { s, team, plan } = breach()
  for (const u of team) strike(s, { kind: 'unit', id: u.id }, u.hp - (u === team[0] ? 1 : 0))
  s.reserve = 1
  s.reliefWait += INNER.tick
  s.reserveWait = 2 * INNER.tick
  expect(plan.give('help')).toMatch(/too late/i)
  s.reserveWait = INNER.tick
  expect(plan.give('help')).toBeNull()
})

it('leaves Split Up, prior refusals and cleanup intact', () => {
  const { s, plan, ground } = breach()
  expect(plan.give('split')).toBeNull()
  plan.step(STREETS.look)
  expect(plan.part).toBe('detour')
  s.time = INNER.limit - STREETS.late + 1
  expect(plan.give('help')).toBe(SAY.late)
  s.time = 0
  ground.taken = true
  expect(plan.give('help')).toBe(SAY.ours.help)
  ground.taken = false
  s.relief = 0
  expect(plan.give('help')).toMatch(/already out/)
  s.relief = 1
  cleanups.pop()!()
  expect(plan.give('help')).toBeNull()
})

it('matches the battle clock when one tick remains on both countdowns', () => {
  const { s, team, ground, plan } = breach()
  s.reliefWait = INNER.tick
  ground.progress = 1 - INNER.tick / INNER.capture.zone
  team[0].x = ground.x
  team[0].z = ground.z
  expect(plan.give('help')).toMatch(/too late/i)
  stepInner(s, INNER.tick)
  expect(s.relief).toBe(0)
  expect(s.units.some(u => u.id.startsWith('relief-'))).toBe(true)
})

it('keeps a new army order when the old deadline passes', () => {
  const { m, s, team, plan, said } = breach()
  s.reliefWait += STREETS.look
  expect(plan.give('help')).toBeNull()
  expect(m.command({ command: 'regroup' }).ok).toBe(true)
  stepInner(s, STREETS.look)
  plan.step(STREETS.look)
  expect(team.every(u => u.order === 'gate-court')).toBe(true)
  expect(said).toHaveLength(1)
})
