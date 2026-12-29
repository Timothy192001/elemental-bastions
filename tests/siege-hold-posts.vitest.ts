import { afterEach, beforeEach, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../src/bases/layout/index.ts'
import { INNER, cellAt, createInner, stepInner, zoneState, type InnerZoneId } from '../src/bases/siege/inner/index.ts'
import { stands } from '../src/features/clean-hud-orders/rules.ts'
import { Tray } from '../src/features/clean-hud-orders/tray.ts'
import { OrdersDrawer } from '../src/features/orders-drawer/drawer.ts'
import { attackCommand, TILES, type TileId } from '../src/features/orders-drawer/rules.ts'
import plugin from '../src/features/siege-hold-posts/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const give = OrdersDrawer.prototype.give
const extra = Tray.prototype.give
let match: SiegeMatch
let stop: () => void
beforeEach(() => {
  stop = plugin.mount!({ mode: 'siege', hook: () => match } as unknown as FeatureContext) as () => void
})
afterEach(() => {
  stop()
  expect(OrdersDrawer.prototype.give).toBe(give)
  expect(Tray.prototype.give).toBe(extra)
})

function breach(defender: 'flame' | 'stone' | 'gale' | 'tide' = 'stone') {
  const m = match = new SiegeMatch({
    player: 'attacker', attacker: defender === 'stone' ? 'flame' : 'stone', defender, seed: 7,
    wallLevel: 3, turretLevel: 3, attackers: [], defenders: [], trophies: { attack: 700, defend: 700 },
  })
  m.phase = 'stage2_inner_citadel'
  const s = m.inner = createInner({
    layout: starterBaseLayout(defender, 3), attacker: m.o.attacker, turretFire: false, relief: 0,
    survivors: ['a', 'b', 'c'].map(id => ({ id, soldiers: 6 })),
  })
  const army = s.units.filter(u => u.side === 'attacker')
  const place = (i: number, id: InnerZoneId) => {
    const { x, z } = zoneState(s, id)
    Object.assign(army[i], { x, z })
  }
  // Run both real order handlers with just the page and wheel stubbed.
  const root = {}
  const drawer = Object.assign(Object.create(OrdersDrawer.prototype), {
    root, open: true, toggle(on: boolean) { this.open = on },
    port: {
      tiles: TILES.attack,
      give(id: TileId) {
        const r = m.command({ command: attackCommand(id, m) })
        return r.ok ? null : r.reason
      },
    },
  }) as OrdersDrawer
  const tray = Object.assign(Object.create(Tray.prototype), {
    root, match: m, drawer: { hidden: true }, show() {},
  }) as Tray
  return { s, m, army, drawer, tray, place, orders: () => army.map(u => u.order) }
}

it.each(['flame', 'gale', 'stone', 'tide'] as const)('secures occupied posts on the %s layout and still retreats to the gate', faction => {
  const { s, place, orders, drawer, tray } = breach(faction)
  for (const u of s.units) if (u.side === 'defender') u.hp = u.soldiers = 0
  place(0, 'forge')
  place(1, 'plaza')
  place(2, 'barracks')
  drawer.give('hold')
  expect(orders()).toEqual(['forge', 'plaza', 'barracks'])
  stepInner(s, INNER.capture.zone + 1)
  for (const id of ['forge', 'plaza', 'barracks'] as const) expect(zoneState(s, id).taken).toBe(true)
  expect(orders()).toEqual(['forge', 'plaza', 'barracks'])
  tray.give('retreat')
  expect(orders()).toEqual(['gate-court', 'gate-court', 'gate-court'])
})

it('uses street cost between posts and ignores unsecured or unreachable destinations', () => {
  const { s, army, drawer, orders } = breach()
  const u = army[0]
  u.x = 0
  u.z = 14
  const cell = cellAt(s.nav, u.x, u.z)
  expect(s.nav.cost[cell]).toBeGreaterThan(0)
  zoneState(s, 'plaza').taken = true
  zoneState(s, 'forge').taken = true
  s.fields['gate-court'][cell] = 32
  s.fields.plaza[cell] = 24
  s.fields.forge[cell] = 20
  s.fields.barracks[cell] = 2
  drawer.give('hold')
  expect(orders()[0]).toBe('forge')
  s.fields.forge[cell] = Infinity
  drawer.give('hold')
  expect(orders()[0]).toBe('plaza')
  s.fields.plaza[cell] = Infinity
  drawer.give('hold')
  expect(orders()[0]).toBe('gate-court')
})

it('keeps the Citadel locked and leaves fallen squads and defenders alone', () => {
  const { s, army, place, orders, drawer } = breach()
  place(0, 'citadel')
  place(1, 'plaza')
  army[1].soldiers = 0
  expect(drawer.digit(2)).toBe(true)
  expect(orders()).toEqual(['gate-court', 'auto', 'gate-court'])
  zoneState(s, 'citadel').open = true
  drawer.give('hold')
  expect(orders()[0]).toBe('citadel')
  expect(s.units.filter(u => u.side === 'defender').every(u => u.order === 'auto')).toBe(true)
})

it('ends Focus Target so taking the Plaza cannot pull a holding squad on to the core', () => {
  const { s, m, drawer, tray, place, orders } = breach()
  place(0, 'plaza')
  tray.give('focus')
  const focus = tray['given']!
  expect(stands(m, focus)).toBe(true)
  drawer.give('hold')
  zoneState(s, 'citadel').open = true
  expect(stands(m, focus)).toBe(false)
  expect(orders()[0]).toBe('plaza')
  drawer.give('charge')
  expect(orders()).toEqual(['auto', 'auto', 'auto'])
})

it('leaves explicit squad Regroup and the original action after teardown intact', () => {
  const { m, place, orders, drawer } = breach()
  place(0, 'plaza')
  place(1, 'forge')
  expect(m.command({ command: 'regroup', squads: ['a'] }).ok).toBe(true)
  expect(orders()).toEqual(['gate-court', 'auto', 'auto'])
  stop()
  drawer.give('hold')
  expect(orders()).toEqual(['gate-court', 'gate-court', 'gate-court'])
})

it('leaves a standing Focus Target alone when Hold Line is refused', () => {
  const { m, drawer, tray, orders } = breach()
  tray.give('focus')
  const focus = tray['given']!
  drawer['port'].give = () => 'Not now.'
  drawer['say'] = () => {}
  drawer.give('hold')
  expect(drawer.isOpen).toBe(true)
  expect(stands(m, focus)).toBe(true)
  expect(orders()).toEqual(['plaza', 'plaza', 'plaza'])
})
