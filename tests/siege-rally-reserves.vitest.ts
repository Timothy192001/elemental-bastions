import { afterEach, beforeEach, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { MATCH, SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import rally from '../src/features/siege-rally-reserves/register.ts'
import reserves from '../src/features/siege-reserve-orders/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

let stop: () => void
let leave: () => void
beforeEach(() => {
  stop = rally.mount!({} as FeatureContext) as () => void
  leave = reserves.mount!({} as FeatureContext) as () => void
})
afterEach(() => { leave(); stop() })

function siege() {
  const company = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 2 as const, count: 6 }] })
  const m = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', player: 'attacker',
    attackers: [...'abcdef'].map(company), defenders: ['g', 'h'].map(company),
    wallLevel: 2, turretLevel: 2, trophies: { attack: 700, defend: 700 },
    steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  followersOf(m)
  const hero = { x: 0, z: m.ground.field.camp.maxZ + 12, yaw: 0, up: true }
  m.hero = hero
  m.begin()
  m.step(0.05)
  const ids = m.scene.squads.map(s => s.id)
  const order = (id: string) => m.commander.orders.get(id)!
  const check = () => {
    for (let i = 0; i < MATCH.idle * 20 + 2; i++) m.step(0.05)
  }
  function replace() {
    hero.up = false
    for (const s of [...m.bands.get(ids[3])!.q.members]) {
      for (let i = 0; i < 40 && s.alive; i++) m.strikeAt('defender', s.id, 1e4, 0, s.x, s.z + 1)
    }
    check()
    return m.scene.squads.find(s => !ids.includes(s.id))!.id
  }
  return { m, hero, ids, order, check, replace }
}

it('keeps the newcomer available through repeated checks and joins the escort on recovery', () => {
  const { m, hero, ids, order, check, replace } = siege()
  expect(m.command({ command: 'follow-hero' }).ok).toBe(true)
  const last = m['last']
  const id = replace()
  check()
  expect(order(id)).toMatchObject({ command: null, task: 'hold', target: null })
  expect(m['told'].has(id)).toBe(false)
  expect(m['last']).toBe(last)
  expect(order(ids[0]).task).toBe('follow')
  hero.up = true
  check()
  expect(order(id)).toMatchObject({ command: 'follow-hero', task: 'follow' })
  expect(m['last']).toBe(last)
})

it('keeps the latest detachment order visible while the army waits', () => {
  const { m, hero, ids, order, check, replace } = siege()
  expect(m.command({ command: 'follow-hero' }).ok).toBe(true)
  expect(m.command({ command: 'flank-left', squads: [ids[0]] }).ok).toBe(true)
  const last = m['last']
  const id = replace()
  expect(order(id).task).toBe('hold')
  expect(m['last']).toBe(last)
  hero.up = true
  check()
  expect(order(id).task).toBe('follow')
  expect(order(ids[0]).command).toBe('flank-left')
  expect(m['last']).toBe(last)
})

it('lets a new order during recovery take priority over Rally', () => {
  const { m, hero, order, check, replace } = siege()
  expect(m.command({ command: 'follow-hero' }).ok).toBe(true)
  const id = replace()
  expect(order(id).task).toBe('hold')
  expect(m.command({ command: 'attack-wall', target: 'gate' }).ok).toBe(true)
  hero.up = true
  check()
  expect(order(id)).toMatchObject({ command: 'attack-wall', target: { id: 'gate' } })
})

it('still reinforces a wall assault when only a detachment is escorting the hero', () => {
  const { m, ids, order, replace } = siege()
  expect(m.command({ command: 'attack-wall', target: 'weak-right' }).ok).toBe(true)
  expect(m.command({ command: 'follow-hero', squads: [ids[0]] }).ok).toBe(true)
  expect(order(replace())).toMatchObject({ command: 'attack-wall', target: { id: 'weak-right' } })
  expect(order(ids[0]).task).toBe('follow')
})
