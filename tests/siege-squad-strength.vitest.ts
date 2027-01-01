import { afterEach, expect, it, vi } from 'vitest'
import { Drawer } from '../src/features/siege-bf-lane-orders/drawer.ts'
import { OrdersPanel } from '../src/features/siege-minimap-orders/panel.ts'
import type { SquadMark } from '../src/features/siege-minimap-orders/rules.ts'
import plugin from '../src/features/siege-squad-strength/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const paint = Drawer.prototype['paint']
const squads = OrdersPanel.prototype.squads
let off: (() => void) | undefined
afterEach(() => {
  off?.()
  vi.unstubAllGlobals()
  expect(Drawer.prototype['paint']).toBe(paint)
  expect(OrdersPanel.prototype.squads).toBe(squads)
})

function tile() {
  const attrs = new Map<string, string>()
  return {
    dataset: {} as Record<string, string>, style: { setProperty() {} },
    firstElementChild: { textContent: '' }, lastElementChild: { textContent: '' },
    setAttribute: vi.fn((key: string, value: string) => attrs.set(key, value)),
    getAttribute: (key: string) => attrs.get(key),
    hasAttribute: (key: string) => attrs.has(key),
    removeAttribute: (key: string) => attrs.delete(key),
  }
}

function mark(id: string, men: number, doing: SquadMark['doing'] = 'moving'): SquadMark {
  return { id, men, of: 16, name: id, place: 'Gate', doing }
}

// Exercise the actual lane repaint and panel refresh on independent clocks.
function setup() {
  const classes = new Set(['eblo-on', 'eb-phone'])
  const classList = {
    contains: (name: string) => classes.has(name),
    toggle: (name: string, on: boolean) => on ? classes.add(name) : classes.delete(name),
  }
  const choices = [tile(), tile(), tile(), tile(), tile()]
  const root = { classList, querySelectorAll: () => choices }
  const parties = ['a1', 'a2', '', ''].map((id, i) => ({ id, number: i + 1, lane: 'left', action: 'left' }))
  const drawer: Drawer = Object.assign(Object.create(Drawer.prototype), {
    root, choices, orders: { parties, revision: 1 }, lanes: [], selected: 'a2',
  })
  const panel: OrdersPanel = Object.assign(Object.create(OrdersPanel.prototype), { drawer: root, rows: [], list: {} })
  vi.stubGlobal('document', {
    head: { append() {} }, createElement: () => ({ remove() {} }), body: { classList }, querySelectorAll: () => [root],
  })
  off = plugin.mount!({} as FeatureContext) as () => void
  const open = () => { classes.add('eblo-page'); drawer['paint']() }
  const ready = () => classes.has('ebqv-ready')
  return { classes, choices, parties, drawer, panel, open, ready }
}

it('shows the latest strengths on opening without changing selection or orders', () => {
  const { panel, open, choices, ready } = setup()
  panel.squads([mark('a2', 9, 'fighting'), mark('a1', 12)])
  expect(ready()).toBe(false)
  open()
  expect(ready()).toBe(true)
  const [all, first, second, empty] = choices
  expect(all.hasAttribute('data-ebqv-count')).toBe(false)
  expect(first.getAttribute('data-ebqv-count')).toBe('12/16')
  expect(second.getAttribute('aria-pressed')).toBe('true')
  expect(second.getAttribute('aria-label')).toBe('Squad 2, Left')
  expect(second.getAttribute('aria-description')).toBe('9 of 16, fighting, Gate')
  expect(empty.hasAttribute('data-ebqv-state')).toBe(false)
})

it('updates losses and retreat between repaints and skips unchanged writes', () => {
  const { panel, open, choices } = setup()
  open()
  panel.squads([mark('a1', 15), mark('a2', 9)])
  choices[1].setAttribute.mockClear()
  panel.squads([mark('a1', 15), mark('a2', 3, 'back')])
  expect(choices[1].setAttribute).not.toHaveBeenCalled()
  expect(choices[2].getAttribute('data-ebqv-count')).toBe('3/16')
  expect(choices[2].getAttribute('data-ebqv-state')).toBe('back')
})

it('keeps the strip for a missing reserve and never transfers a fallen squad’s strength', () => {
  const { panel, open, choices, parties, drawer, ready } = setup()
  open()
  panel.squads([mark('a1', 1), mark('a2', 7)])
  parties[0].id = 'a5'
  drawer['paint']()
  expect(ready()).toBe(false)
  expect(choices[1].hasAttribute('aria-description')).toBe(false)
  panel.squads([mark('a2', 7), mark('a5', 16, 'there')])
  expect(ready()).toBe(true)
  expect(choices[1].getAttribute('data-ebqv-count')).toBe('16/16')
  panel.squads([mark('a2', 7), mark('a5', 16), mark('a6', 9)])
  expect(ready()).toBe(false)
})

it('keeps the strip until the lane page also acknowledges a loss', () => {
  const { open, panel, ready, parties, drawer, choices } = setup()
  open()
  panel.squads([mark('a1', 2), mark('a2', 6)])
  panel.squads([mark('a2', 6)])
  expect(ready()).toBe(false)
  expect(choices[1].hasAttribute('data-ebqv-count')).toBe(false)
  parties[0].id = ''
  drawer['paint']()
  expect(ready()).toBe(true)
})

it.each(['eb-phone', 'eblo-on'])('leaves the strip alone without %s', name => {
  const { panel, open, classes, ready } = setup()
  classes.delete(name)
  open()
  panel.squads([mark('a1', 8), mark('a2', 12)])
  expect(ready()).toBe(false)
})

it('removes the layout and descriptions on cleanup', () => {
  const { open, panel, ready, choices } = setup()
  open()
  panel.squads([mark('a1', 7), mark('a2', 9)])
  off?.()
  off = undefined
  expect(ready()).toBe(false)
  expect(choices[1].hasAttribute('aria-description')).toBe(false)
  expect(choices[2].hasAttribute('data-ebqv-count')).toBe(false)
})
