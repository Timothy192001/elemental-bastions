import { afterEach, expect, it, vi } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Drawer } from '../src/features/siege-bf-lane-orders/drawer.ts'
import { Orders, sides } from '../src/features/siege-bf-lane-orders/orders.ts'
import plugin from '../src/features/siege-squad-maneuvers/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

function tile() {
  const attrs = new Map<string, string>()
  return {
    dataset: {} as Record<string, string>, style: { setProperty() {} },
    firstElementChild: { textContent: '' }, lastElementChild: { textContent: '' },
    setAttribute(key: string, value: string) { attrs.set(key, value) },
    getAttribute(key: string) { return attrs.get(key) },
    removeAttribute(key: string) { attrs.delete(key) },
  }
}

const original = Drawer.prototype['paint']
let off: ReturnType<NonNullable<typeof plugin.mount>>
afterEach(() => {
  off?.()
  vi.unstubAllGlobals()
  expect(Drawer.prototype['paint']).toBe(original)
})

// Exercise real commands and the drawer's revision check with just the tile DOM stubbed.
function setup() {
  const match = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  match.hero = { up: true, x: 0, z: match.ground.field.camp.maxZ + 6, yaw: 0 }
  match.begin()
  match.step(1 / 30)
  const orders = new Orders(match)
  const choices = Array.from({ length: 5 }, tile)
  const lanes = sides.map(lane => Object.assign(tile(), { dataset: { lane } }))
  const actions = ['charge', 'hold', 'rally'].map(maneuver => Object.assign(tile(), { dataset: { maneuver } }))
  const drawer: Drawer = Object.assign(Object.create(Drawer.prototype), {
    choices, orders, lanes, selected: '', page: true, drawer: { hidden: false },
    root: { classList: { contains: () => false } }, grid: { querySelectorAll: () => actions },
  })
  vi.stubGlobal('document', { head: { append() {} }, createElement: () => ({ remove() {} }) })
  off = plugin.mount!({} as FeatureContext)
  function select(id: string) {
    drawer['selected'] = id
    drawer['paint']()
  }
  const pressed = () => actions.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.maneuver)
  return { match, orders, drawer, choices, lanes, actions, select, pressed }
}

it('distinguishes holding a road from advancing on it and keeps the lane selected', () => {
  const { orders, drawer, choices, select, lanes, pressed } = setup()
  expect(orders.give('right', 'a1')).toBeNull()
  select('a1')
  const sq = choices[1]
  expect(sq.lastElementChild.textContent).toBe('Right')
  expect(orders.give('hold', 'a1')).toBeNull()
  drawer.update()
  expect(sq.lastElementChild.textContent).toBe('Hold\nRight')
  expect(sq.getAttribute('aria-label')).toBe('Squad 1, Hold, Right')
  expect(lanes[2].getAttribute('aria-pressed')).toBe('true')
  expect(pressed()).toEqual(['hold'])
  expect(orders.give('right', 'a1')).toMatch(/Ready/)
  drawer['paint']()
  expect(pressed()).toEqual(['hold'])
  expect(orders.give('charge', 'a1')).toBeNull()
  drawer.update()
  expect(sq.lastElementChild.textContent).toBe('Charge\nRight')
  expect(pressed()).toEqual(['charge'])
})

it('shows only a shared maneuver on All and clears superseded orders', () => {
  const { orders, match, drawer, choices, select, pressed } = setup()
  expect(orders.give('rally')).toBeNull()
  select('')
  expect(pressed()).toEqual(['rally'])
  expect(choices[1].lastElementChild.textContent).toBe('Rally')
  expect(orders.give('charge', 'a2')).toBeNull()
  drawer.update()
  expect(choices[2].lastElementChild.textContent).toBe('Charge\nGate')
  expect(pressed()).toEqual([])
  select('a2')
  expect(pressed()).toEqual(['charge'])
  expect(match.command({ command: 'flank-left', squads: ['a2'] }).ok).toBe(true)
  orders.step()
  drawer.update()
  expect(choices[2].lastElementChild.textContent).toBe('Free')
  expect(pressed()).toEqual([])
})

it('ignores vacant slots and restores the original drawer on cleanup', () => {
  const { orders, match, drawer, choices, actions, select, pressed } = setup()
  match.bands.get('a4')!.q.members.length = 0
  expect(orders.give('rally')).toBeNull()
  select('')
  expect(pressed()).toEqual(['rally'])
  expect(orders.give('left')).toBeNull()
  expect(orders.give('hold', 'a1')).toBeNull()
  select('a1')
  expect(choices[4].disabled).toBe(true)
  expect(choices[4].lastElementChild.textContent).toBe('')
  expect(pressed()).toEqual(['hold'])
  expect(choices[1].getAttribute('data-ebqm-paired')).toBe('')
  off?.()
  off = undefined
  expect(choices[1].getAttribute('data-ebqm-paired')).toBeUndefined()
  expect(choices[1].lastElementChild.textContent).toBe('Left')
  expect(actions[1].getAttribute('aria-pressed')).toBeUndefined()
  drawer['paint']()
  expect(choices[1].getAttribute('aria-label')).toBe('Squad 1, Left')
})
