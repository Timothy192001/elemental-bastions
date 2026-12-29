import { afterEach, beforeEach, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { stepCommands } from '../src/bases/siege/commands/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import plugin from '../src/features/siege-march-succession/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => stop())

function siege(player: 'attacker' | 'defender' = 'attacker') {
  const company = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 2 as const, count: 6 }] })
  const m = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', player,
    attackers: [...'abcd'].map(company), defenders: ['g', 'h'].map(company),
    wallLevel: 2, turretLevel: 2, trophies: { attack: 700, defend: 700 },
    steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const tell = m['tell']
  followersOf(m)
  m.begin()
  m.step(0.05)
  const plan = (id: string) => m.commander.plans.get(id)!
  function lose(id: string, keep = 0) {
    const q = m.bands.get(id)!.q
    for (const s of q.members.slice(keep)) {
      for (let i = 0; i < 40 && s.alive; i++) m.strikeAt('defender', s.id, 1e4, 0, s.x, s.z + 1)
    }
    expect(q.members).toHaveLength(keep)
  }
  const lost = () => m.events.filter(e => e.from === 'commands' && e.e.type === 'lost').map(e => e.e.squad)
  return { m, plan, lose, lost, tell }
}

it('the surviving squads set off on the original route when the first squad falls during assembly', () => {
  const { m, plan, lose, lost } = siege()
  expect(m.command({ command: 'shield-march', lane: 'center' }).ok).toBe(true)
  const group = plan(m.scene.squads[0].id).group!
  const [first, ...rest] = group.members
  const ready = rest.map(p => p.readyAt['shield-march'])
  lose(first.order.squad)
  expect(lost()).toEqual([first.order.squad])
  expect(group.members).toEqual(rest)
  for (let i = 0; i < 500 && !group.marching; i++) m.step(0.05)
  expect(group.marching).toBe(true)
  expect(rest.map(p => p.readyAt['shield-march'])).toEqual(ready)
  for (const p of rest) {
    expect(p.group).toBe(group)
    expect(p.order).toMatchObject({ command: 'shield-march', task: 'march', target: { id: 'gate' } })
  }
})

it('hands off a moving column twice and lets the survivors strike together', () => {
  const { m, plan, lose, lost } = siege()
  expect(m.command({ command: 'shield-march', lane: 'left' }).ok).toBe(true)
  const group = plan(m.scene.squads[0].id).group!
  for (let i = 0; i < 500 && !group.marching; i++) m.step(0.05)
  expect(group.marching).toBe(true)
  const [first, second] = group.members
  lose(first.order.squad)
  lose(second.order.squad)
  expect(lost()).toEqual([first.order.squad, second.order.squad])
  // Feed each survivor its next waypoint to isolate arrival from combat.
  const squads = m.scene.squads.filter(s => !plan(s.id).lost)
  expect(squads).toHaveLength(2)
  for (let i = 0; i < 40 && !group.striking; i++) {
    for (const s of squads) {
      const o = plan(s.id).order
      s.x = o.x
      s.z = o.z
    }
    stepCommands(m.commander, { ...m.scene, squads }, 0.05)
  }
  expect(squads.map(s => plan(s.id).order.task)).toEqual(['attack', 'attack'])
})

it('keeps a wounded squad in place and preserves the current tick when its last soldier falls', () => {
  const { m, plan, lose, lost } = siege()
  expect(m.command({ command: 'regroup' }).ok).toBe(true)
  const group = plan(m.scene.squads[0].id).group!
  const id = group.members[1].order.squad
  const { clock, events } = m.commander
  events.push({ type: 'arrived', squad: group.members[0].order.squad, command: 'regroup' })
  const before = events.slice()
  lose(id, 1)
  expect(plan(id).group).toBe(group)
  expect(lost()).toEqual([])
  lose(id)
  expect(plan(id).group).toBeNull()
  expect(lost()).toEqual([id])
  expect(m.commander.events).toEqual(before)
  expect(m.commander.clock).toBe(clock)
})

it('leaves defense and a match after cleanup alone', () => {
  const defense = siege('defender')
  expect(defense.m['tell']).toBe(defense.tell)
  const { m, lose, lost } = siege()
  stop()
  lose(m.scene.squads[0].id)
  expect(lost()).toEqual([])
})
