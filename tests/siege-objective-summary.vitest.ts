import { afterEach, expect, it, vi } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../src/bases/layout/index.ts'
import { callReserve, createInner, orderUnit, zoneState } from '../src/bases/siege/inner/index.ts'
import { OrdersPanel } from '../src/features/siege-minimap-orders/panel.ts'
import { SiegeReader, type SquadMark } from '../src/features/siege-minimap-orders/rules.ts'
import plugin from '../src/features/siege-objective-summary/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

let stop: (() => void) | undefined
afterEach(() => {
  stop?.()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function breach(player: 'attacker' | 'defender' = 'attacker', count = 4) {
  const m = new SiegeMatch({
    seed: 7, player, attacker: 'stone', defender: 'flame', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 700, defend: 700 },
  })
  const s = m.inner = createInner({
    layout: starterBaseLayout('flame', 3), attacker: 'stone', reserve: 12,
    survivors: Array.from({ length: count }, (_, i) => ({ id: 's' + i, soldiers: 3 })),
  })
  m.phase = 'stage2_inner_citadel'
  const reader = new SiegeReader(m)
  vi.stubGlobal('document', { createElement: () => ({ remove() {} }), head: { append() {} } })
  const panel = Object.create(OrdersPanel.prototype) as OrdersPanel
  let shown: readonly SquadMark[] = []
  const draw = vi.spyOn(OrdersPanel.prototype, 'squads').mockImplementation(rows => { shown = rows })
  const ctx = { mode: 'siege', hook: () => m }
  stop = plugin.mount!(ctx as unknown as FeatureContext) as () => void
  function render(marks = reader.read().squads) {
    panel.squads(marks)
    return shown
  }
  return { m, s, ctx, draw, reader, render }
}

it('groups the advance, tracks split orders and keeps fighting ahead of marching and holding', () => {
  const { s, render, m } = breach()
  expect(render()).toMatchObject([{ name: 'Plaza', place: '4 squads', men: 12, of: 12 }])
  orderUnit(s, 's0', 'forge')
  s.units[1].doing = 'march'
  s.units[2].doing = 'fight'
  s.units[2].soldiers = 1
  expect(render()).toMatchObject([
    { name: 'Plaza', place: '3 squads', men: 7, of: 9, doing: 'fighting' },
    { name: 'Forge', place: 'Squad 1', men: 3, of: 3 },
  ])
  s.units[2].soldiers = 0
  zoneState(s, 'plaza').taken = true
  expect(render()).toMatchObject([{ name: 'Forge' }, { name: 'Citadel', men: 6, of: 6, doing: 'moving' }])
  m.command({ command: 'regroup' })
  expect(render()).toMatchObject([{ name: 'Gate', place: '3 squads', men: 9 }])
})

it('counts live reserves past the sixth squad, keeps Core separate, and leaves the source intact', () => {
  const { s, render, reader } = breach('attacker', 6)
  s.reserveWait = 0
  expect(callReserve(s)).toBe(true)
  orderUnit(s, 's1', 'core')
  orderUnit(s, 's2', 'citadel')
  orderUnit(s, 's3', 'barracks')
  const marks = reader.read().squads
  expect(marks).toHaveLength(7)
  const rows = render(marks)
  expect(rows.map(r => r.name)).toEqual(['Plaza', 'Barracks', 'Citadel', 'Core'])
  expect(rows.reduce((n, r) => n + r.men, 0)).toBe(22)
  expect(marks).toEqual(reader.read().squads)
})

it('moves the guard total to the Citadel when its post falls', () => {
  const { s, render } = breach('defender')
  const post = zoneState(s, 'plaza')
  const before = render()
  const total = before.filter(r => r.id === 'plaza' || r.id === 'citadel').reduce((n, r) => n + r.men, 0)
  post.taken = true
  expect(render().some(r => r.id === 'plaza')).toBe(false)
  expect(render().find(r => r.id === 'citadel')?.men).toBe(total)
})

it('passes through other views and restores the panel on unmount', () => {
  const { render, ctx, m, draw, reader } = breach()
  const marks = reader.read().squads
  render()
  expect(render([])).toEqual([])
  expect(render(marks.slice(1))).toHaveLength(3)
  m.phase = 'stage1_outer_siege'
  expect(render(marks)).toBe(marks)
  m.phase = 'stage2_inner_citadel'
  ctx.mode = 'city'
  expect(render(marks)).toBe(marks)
  stop?.()
  stop = undefined
  expect(OrdersPanel.prototype.squads).toBe(draw)
})
