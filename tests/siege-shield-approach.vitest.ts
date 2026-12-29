import { afterEach, beforeEach, expect, it } from 'vitest'
import { SIEGE } from '../src/bases/siege/core/siege-state.ts'
import { COMMAND_RULES } from '../src/bases/siege/commands/index.ts'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { PLAN } from '../src/features/siege-battle-plans/rules.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import { FieldArmy } from '../src/features/siege-field-army/siege.ts'
import plugin from '../src/features/siege-shield-approach/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = BattlePlans.prototype['formed']
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(BattlePlans.prototype['formed']).toBe(original)
})

function siege() {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  const watch = new Outwatch(m), field = new FieldArmy(m), plan = new BattlePlans(m)
  m.begin()
  m.step(0.05)
  expect(plan.give('column')).toBeNull()
  return { m, plan, watch, field }
}

it('keeps the original shield order past 45 s on the guarded road', () => {
  const { m, plan, watch, field } = siege()
  const request = m['last']
  for (let i = 0; i < (PLAN.column + 1) * 20; i++) {
    m.step(0.05)
    watch.step(0.05)
    plan.step(0.05)
    field.step(0.05)
    m.events.length = 0
  }
  expect(plan.part).toBe('gather')
  expect(m['last']).toBe(request)
  expect(m.scene.squads.some(s => m.bands.get(s.id)!.march.up)).toBe(true)
  expect(m.scene.squads.every(s => s.z < FACE - PLAN.storm)).toBe(true)
})

// Control the leading squad's position independently of steering and combat.
function column() {
  const { m, plan } = siege()
  const id = m.scene.squads[0].id
  const lead = m.bands.get(id)!
  m.commander.orders.get(id)!.task = 'march'
  lead.proxy.z = FACE - 70
  plan.step(PLAN.column - 1)
  lead.proxy.z += 3
  return { m, plan, lead, id }
}

it('storms the selected wall at the usual distance, even before the timeout', () => {
  for (const early of [true, false]) {
    const { m, plan, lead, id } = column()
    const target = m.commander.orders.get(id)!.target!.id
    if (!early) plan.step(1)
    expect(plan.part).toBe('gather')
    lead.proxy.z = FACE - PLAN.storm + 0.1
    plan.step(PLAN.look)
    expect(plan.part).toBe('strike')
    expect(m.commander.orders.get(id)).toMatchObject({ command: 'attack-wall', target: { id: target } })
  }
})

it('falls back after six seconds without new ground, including a push back and return', () => {
  const { plan, lead } = column()
  plan.step(1)
  expect(plan.part).toBe('gather')
  lead.proxy.z -= 4
  plan.step(2)
  lead.proxy.z += 4
  plan.step(COMMAND_RULES.strikeWait - 2 - PLAN.look)
  expect(plan.part).toBe('gather')
  plan.step(PLAN.look)
  expect(plan.part).toBe('strike')
})

it('does not spend the last assault window marching or wait on a broken shield', () => {
  const late = column()
  late.m.t = SIEGE.stage1Limit - PLAN.column
  late.plan.step(1)
  expect(late.plan.part).toBe('strike')
  const broken = column()
  broken.lead.broken = true
  broken.plan.step(1)
  expect(broken.plan.part).toBe('strike')
})

it('ignores the advance of a detached squad and preserves its own order', () => {
  const { m, plan, lead, id } = column()
  expect(m.command({ command: 'flank-right', squads: [id] }).ok).toBe(true)
  lead.proxy.z = FACE - 2
  plan.step(0.5)
  expect(plan.part).toBe('gather')
  plan.step(0.5)
  expect(plan.part).toBe('strike')
  expect(m.commander.orders.get(id)!.command).toBe('flank-right')
})

it('does not carry progress into a second column on the same road', () => {
  const { m, plan } = column()
  plan.step(1)
  expect(plan.part).toBe('gather')
  expect(m.command({ command: 'regroup' }).ok).toBe(true)
  expect(plan.plan).toBeNull()
  m.commander.clock += PLAN.column
  expect(plan.give('column')).toBeNull()
  for (const squad of m.scene.squads) m.commander.orders.get(squad.id)!.task = 'march'
  plan.step(PLAN.column)
  expect(plan.part).toBe('strike')
})

it('leaves Pincer and the original timer after cleanup alone', () => {
  const { plan } = column()
  plan.step(1)
  expect(plan.give('pincer')).toBeNull()
  plan.step(PLAN.form)
  expect(plan.part).toBe('strike')
  const next = column()
  stop()
  next.plan.step(1)
  expect(next.plan.part).toBe('strike')
})
