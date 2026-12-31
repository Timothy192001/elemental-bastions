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
const update = Drawer.prototype.update
let off: ReturnType<NonNullable<typeof plugin.mount>>
afterEach(() => {
  off?.()
  vi.unstubAllGlobals()
  expect(Drawer.prototype['paint']).toBe(original)
  expect(Drawer.prototype.update).toBe(update)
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
    choices, orders, lanes, note: { textContent: '' }, selected: '', page: true, drawer: { hidden: false },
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

const wait = (button: ReturnType<typeof tile>) => button.getAttribute('data-ebqm-wait')

it('counts down shared Center and Hold on the selected squad without changing orders', () => {
  const { drawer, match, select, actions, lanes, orders } = setup()
  select('a1')
  drawer['give']('center')
  expect(wait(lanes[1])).toBe('4s')
  expect(wait(actions[1])).toBe('4s')
  expect(actions[1].getAttribute('aria-description')).toBe('Ready in 4s')
  expect(wait(actions[0])).toBeUndefined()
  drawer['give']('hold')
  expect(orders.find('a1')?.action).toBe('center')
  expect(drawer['note'].textContent).toBe('')
  const revision = orders.revision
  match.commander.clock += 3.1
  drawer.update()
  expect(wait(actions[1])).toBe('1s')
  expect(orders.revision).toBe(revision)
  match.commander.clock += 0.9
  drawer.update()
  expect(wait(actions[1])).toBeUndefined()
  expect(actions[1].getAttribute('aria-description')).toBeUndefined()
  drawer['give']('hold')
  expect(orders.find('a1')?.action).toBe('hold')
  expect(wait(lanes[1])).toBe('4s')
})

it('shows the longest wait on All, even after switching squads or losing a squad', () => {
  const { drawer, match, select, lanes } = setup()
  select('a1')
  drawer['give']('left')
  match.commander.clock += 3
  select('a2')
  expect(wait(lanes[0])).toBeUndefined()
  drawer['give']('left')
  select('')
  expect(wait(lanes[0])).toBe('8s')
  expect(wait(lanes[2])).toBeUndefined()
  select('a1')
  expect(wait(lanes[0])).toBe('5s')
  select('')
  match.bands.get('a2')!.q.members.length = 0
  match.step(1 / 30)
  drawer['orders'].step()
  drawer.update()
  expect(wait(lanes[0])).toBe('5s')
})

it('distinguishes a single Charge from Scatter and removes all timer hints on cleanup', () => {
  const { drawer, actions, select, lanes } = setup()
  select('a1')
  drawer['give']('gate')
  expect(wait(actions[0])).toBe('3s')
  select('')
  expect(wait(lanes[3])).toBe('3s')
  expect(wait(actions[0])).toBeUndefined()
  drawer['give']('charge')
  expect(wait(actions[0])).toBe('8s')
  select('a2')
  expect(wait(actions[0])).toBeUndefined()
  drawer['give']('rally')
  expect(wait(actions[2])).toBe('2s')
  select('')
  off?.()
  off = undefined
  for (const b of [...actions, ...lanes]) {
    expect(wait(b)).toBeUndefined()
    expect(b.getAttribute('aria-description')).toBeUndefined()
  }
})

it('avoids redundant writes, refreshes on reopen and preserves other refusals', () => {
  const { drawer, match, select, lanes } = setup()
  select('a1')
  drawer['give']('right')
  expect(wait(lanes[2])).toBe('8s')
  const writes = vi.spyOn(lanes[2], 'setAttribute')
  match.commander.clock += 0.5
  drawer.update()
  expect(writes).not.toHaveBeenCalled()
  drawer['page'] = false
  match.commander.clock += 2
  drawer.update()
  expect(writes).not.toHaveBeenCalled()
  drawer['page'] = true
  select('a1')
  expect(wait(lanes[2])).toBe('6s')
  match.hero!.up = false
  drawer['give']('rally')
  expect(drawer['note'].textContent).toBe('Your hero is down.')
})

it('avoids a phantom extra second but keeps the last fraction visible until ready', () => {
  const { drawer, match, select, lanes, actions } = setup()
  const start = 1.4
  match.commander.clock = start
  select('a1')
  drawer['give']('gate')
  expect(wait(lanes[3])).toBe('3s')
  expect(wait(actions[0])).toBe('3s')
  match.commander.clock = start + 3 - 1e-10
  drawer.update()
  expect(wait(lanes[3])).toBe('1s')
  match.commander.clock = start + 3
  drawer.update()
  expect(wait(lanes[3])).toBeUndefined()
})
