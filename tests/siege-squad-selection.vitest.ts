import { afterEach, expect, it, vi } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { onTap } from '../src/features/clean-hud-orders/tap.ts'
import { Drawer } from '../src/features/siege-bf-lane-orders/drawer.ts'
import { Orders, sides } from '../src/features/siege-bf-lane-orders/orders.ts'
import plugin from '../src/features/siege-squad-selection/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const paint = Drawer.prototype['paint']
const dispose = Drawer.prototype.dispose
let off: ReturnType<NonNullable<typeof plugin.mount>>
afterEach(() => {
  off?.()
  vi.unstubAllGlobals()
  expect(Drawer.prototype['paint']).toBe(paint)
  expect(Drawer.prototype.dispose).toBe(dispose)
})

class Tile extends EventTarget {
  dataset: Record<string, string> = {}
  disabled = false
  firstElementChild = { textContent: '' }
  lastElementChild = { textContent: '' }
  style = { setProperty() {} }
  setAttribute() {}
  closest() { return this }
}

function setup() {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  m.begin()
  m.step(1 / 30)
  const orders = new Orders(m)
  const choices = Array.from({ length: 5 }, () => new Tile())
  const lanes = sides.map(lane => Object.assign(new Tile(), { dataset: { lane } }))
  const hold = Object.assign(new Tile(), { dataset: { maneuver: 'hold' } })
  const note = { textContent: '' }
  const grid = Object.assign(new EventTarget(), { querySelectorAll: () => [...lanes, hold] })
  const drawer: Drawer = Object.assign(Object.create(Drawer.prototype), {
    choices, orders, lanes, note, selected: '', page: true, drawer: { hidden: false },
    root: { classList: { contains: () => false } }, grid,
  })
  vi.stubGlobal('PointerEvent', class extends Event {
    constructor(type: string, init: PointerEventInit) { super(type, init); Object.assign(this, { pointerId: init.pointerId }) }
  })
  off = plugin.mount!({} as FeatureContext)
  for (const b of choices) onTap(b as unknown as HTMLElement, () => {
    drawer['selected'] = b.dataset.squad
    drawer['paint']()
  })
  onTap(hold as unknown as HTMLElement, () => drawer['give']('hold'))
  drawer['paint']()

  // Dispatch the grid capture phase before the real tap handler on the tile.
  function press(tile: Tile, pointerId = 1) {
    function send(type: string) {
      const e = Object.assign(new Event(type), { pointerId, button: 0, clientX: 3, clientY: 7 })
      Object.defineProperty(e, 'target', { value: tile })
      const stop = vi.spyOn(e, 'stopPropagation')
      grid.dispatchEvent(e)
      if (!stop.mock.calls.length) tile.dispatchEvent(e)
    }
    send('pointerdown')
    return () => send('pointerup')
  }
  function loseFirst(reserve = false) {
    m.bands.get('a1')!.q.members.length = 0
    // The reserve joins at the end of a tick and appears in the next scene.
    if (!reserve) m.waiting.length = 0
    m.step(0.1)
    orders.step()
    drawer.update()
  }
  return { choices, drawer, orders, note, lanes, hold, press, loseFirst }
}

it.each([false, true])('never turns a held selector into All or a reserve (reserve %s)', reserve => {
  const { choices, drawer, press, loseFirst } = setup()
  press(choices[2])()
  const release = press(choices[1])
  loseFirst(reserve)
  expect(choices[1].dataset.squad).toBe(reserve ? 'a5' : '')
  release()
  expect(drawer['selected']).toBe('a2')
  press(choices[1])()
  expect(drawer['selected']).toBe(reserve ? 'a5' : 'a2')
  press(choices[0])()
  expect(drawer['selected']).toBe('')
})

it('requires a fresh choice after a loss and only restores controls it disabled', () => {
  const { choices, drawer, note, lanes, hold, press, loseFirst } = setup()
  lanes[0].disabled = true
  press(choices[1])()
  loseFirst(true)
  expect(drawer['selected']).toBe('a1')
  expect(note.textContent).toContain('Choose a squad')
  expect([...lanes, hold].every(b => b.disabled)).toBe(true)
  press(choices[1])()
  expect(drawer['selected']).toBe('a5')
  expect(note.textContent).toBe('')
  expect(lanes[0].disabled).toBe(true)
  expect(lanes[1].disabled || hold.disabled).toBe(false)
})

it('cancels a pending order when another finger selects All, then accepts a new tap', () => {
  const { choices, orders, hold, press } = setup()
  const issue = vi.spyOn(orders, 'give')
  press(choices[1])()
  const release = press(hold)
  press(choices[0], 2)()
  release()
  expect(issue).not.toHaveBeenCalled()
  press(hold)()
  expect(issue).toHaveBeenCalledExactlyOnceWith('hold', '')
})

it('keeps a valid order through an unrelated loss and releases the drawer on unmount', () => {
  const { choices, orders, note, hold, press, loseFirst } = setup()
  press(choices[2])()
  const release = press(hold)
  loseFirst()
  release()
  expect(orders.find('a2')?.action).toBe('hold')
  expect(orders.find('a3')?.action).toBeNull()
  note.textContent = 'Another message'
  off?.()
  off = undefined
  expect(note.textContent).toBe('Another message')
})

it('restores disabled orders and clears its own message on unmount', () => {
  const { choices, note, hold, press, loseFirst } = setup()
  press(choices[1])()
  loseFirst()
  expect(hold.disabled).toBe(true)
  off?.()
  off = undefined
  expect(hold.disabled).toBe(false)
  expect(note.textContent).toBe('')
})
