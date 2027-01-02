import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HoldCharge } from '../src/game/hold-charge.ts'
import plugin from '../src/features/charge-handoff/register.ts'
import { Fingers } from '../src/features/mobile-combat-touch-polish/fingers.ts'
import { FIGHT } from '../src/features/mobile-combat-touch-polish/touches.ts'
import type { FeatureContext } from '../src/features/types.ts'

class Button extends EventTarget {
  constructor(readonly id: string, readonly combat = true) { super() }
  matches(selector: string) { return this.combat && selector === FIGHT.charge }
}

let dispose: () => void
beforeEach(() => {
  vi.stubGlobal('Element', Button)
  dispose = plugin.mount!({} as FeatureContext) as () => void
})
afterEach(() => {
  dispose()
  vi.unstubAllGlobals()
})

function fight() {
  const fingers = new Fingers<Button>()
  const charge = new HoldCharge<string>()
  const thrown: string[] = []
  // Like the HUD, each button remembers its move until the first end
  // event. A lost touch cancels the charge without specifying a move.
  function button(id: string) {
    const b = new Button(id)
    let held = false
    b.addEventListener('pointerdown', () => {
      held = true
      charge.down(id)
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      b.addEventListener(type, () => {
        if (!held) return
        held = false
        if (type !== 'pointerup') charge.cancel()
        else if (charge.up(id)) thrown.push(id)
      })
    }
    return b
  }
  function press(on: Button, pointer: number) {
    if (!fingers.land({ on, pointer, kind: 'charge' }, 1)) return false
    on.dispatchEvent(new Event('pointerdown'))
    return true
  }
  function end(pointer: number, type: string) {
    fingers.liftPointer(pointer, 2)?.on.dispatchEvent(new Event(type))
  }
  return { fingers, charge, thrown, press, end, a: button('slab-shot'), b: button('splitstone') }
}

it.each(['lostpointercapture', 'pointercancel', 'pointerup'])('keeps the second move through %s on the first', type => {
  const { fingers, charge, thrown, press, end, a, b } = fight()
  press(a, 1)
  press(b, 2)
  charge.step(0.5, 'yes')
  const before = charge.level
  expect(fingers.holding('charge')).toBe(b)
  expect(press(a, 3)).toBe(false)
  end(1, type)
  charge.step(0.1, 'yes')
  expect(charge.level).toBeGreaterThan(before)
  end(2, 'pointerup')
  expect(thrown).toEqual([b.id])
  expect(fingers.held).toHaveLength(0)
})

it('still cancels the current move and never revives the earlier one', () => {
  const { fingers, charge, thrown, press, end, a, b } = fight()
  press(a, 1)
  press(b, 2)
  end(2, 'pointercancel')
  expect(fingers.holding('charge')).toBeNull()
  expect(charge.id).toBeNull()
  end(1, 'pointerup')
  expect(thrown).toEqual([])
})

it('ignores duplicate fingers and independent controls', () => {
  const { fingers, charge, press, a, b } = fight()
  press(a, 1)
  charge.step(0.5, 'yes')
  expect(press(a, 2)).toBe(false)
  fingers.land({ on: b, pointer: 3, kind: 'guard' }, 1)
  expect(charge.level).toBeGreaterThan(0)
  expect(fingers.holding('guard')).toBe(b)
})

it('leaves city throws and unmounted controls alone', () => {
  const { fingers, press, a, b } = fight()
  const wall = new Button('wall', false)
  press(wall, 1)
  press(new Button('other', false), 2)
  expect(fingers.holding('charge')).toBe(wall)
  fingers.clear()
  dispose()
  press(a, 3)
  press(b, 4)
  expect(fingers.holding('charge')).toBe(a)
})
