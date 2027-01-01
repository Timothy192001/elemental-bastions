import { afterEach, expect, it, vi } from 'vitest'
import plugin from '../src/features/heavy-swipe-owner/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { initHeavyTouch } from '../src/game/heavy-input.ts'
import { makeHeavy, startHeavy, stepHeavy } from '../src/game/heavy.ts'
import { GESTURE } from '../src/game/touch-gesture.ts'

class Button extends EventTarget {
  offsetWidth = 0
  contains(node: unknown) { return node === this }
}

let stop: () => void
afterEach(() => {
  stop()
  vi.unstubAllGlobals()
})

function phone(mode = 'duel') {
  const win = new EventTarget()
  const punch = new Button(), heavy = new Button(), stick = new Button()
  const doc = Object.assign(new EventTarget(), {
    body: { classList: { contains: (name: string) => name === 'eb-simple' && !heavy.offsetWidth } },
    getElementById: (id: string) => id === 'btn-attack' ? punch : id === 'ebb-heavy' || id === 'ebb-heavy-css' ? heavy : null,
  })
  vi.stubGlobal('Element', Button)
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', win)
  const ctx = { mode, phase: 'play', paused: false } as FeatureContext
  const touch = initHeavyTouch()
  stop = plugin.mount!(ctx) as () => void

  // Simulate capture at the window before the game's own button listener.
  const down = (id: number, target = punch, isPrimary = false) => {
    const event = Object.assign(new Event('pointerdown', { cancelable: true }), { pointerId: id, clientY: 100, pointerType: 'touch', isPrimary })
    Object.defineProperty(event, 'target', { value: target })
    if (!win.dispatchEvent(event)) return false
    return target.dispatchEvent(event)
  }
  const move = (id: number, rise: number) => win.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: id, clientY: 100 - rise }))
  const lift = (id: number, type = 'pointerup') => win.dispatchEvent(Object.assign(new Event(type), { pointerId: id }))
  const lost = (id: number) => punch.dispatchEvent(Object.assign(new Event('lostpointercapture'), { pointerId: id }))
  return { win, doc, ctx, touch, down, move, lift, lost, stick, heavy }
}

it.each(['duel', 'trial', 'depth'])('keeps a %s Heavy charging until the swiping finger lifts', mode => {
  const { touch, down, move, lift, lost, stick } = phone(mode)
  down(1, stick)
  down(2)
  move(2, GESTURE.swipe)
  expect(touch.held()).toBe(true)
  const hit = makeHeavy('earth')
  startHeavy(hit, 'earth', 'neutral')
  stepHeavy(hit, touch.held(), 0.2)
  expect(down(3)).toBe(false)
  move(2, 0)
  lift(3)
  lost(3)
  expect(down(4, stick)).toBe(true)
  for (let i = 0; i < 52; i++) stepHeavy(hit, touch.held(), 1 / 60)
  expect(hit.phase).toBe('charge')
  expect(hit.stage).toBe(2)
  lift(2)
  lost(2)
  stepHeavy(hit, touch.held(), 1 / 60)
  expect(hit.released).toBe(true)
  expect(touch.held()).toBe(false)
})

it('allows overlapping light punches and leaves a dedicated Heavy button alone', () => {
  const { touch, down, move, heavy } = phone()
  down(1)
  move(1, GESTURE.swipe - 1)
  expect(down(2)).toBe(true)
  expect(touch.held()).toBe(false)
  heavy.offsetWidth = 74
  down(3)
  move(3, 40)
  expect(down(4)).toBe(true)
  expect(touch.held()).toBe(false)
})

it.each(['lost', 'cancel', 'blur', 'hidden', 'mode', 'unmount'])('clears the swipe on %s and allows the next press', reason => {
  const { down, move, lift, lost, touch, win, doc, ctx } = phone()
  down(1)
  move(1, 40)
  if (reason === 'lost') lost(1)
  if (reason === 'cancel') lift(1, 'pointercancel')
  if (reason === 'blur') win.dispatchEvent(new Event('blur'))
  if (reason === 'hidden') doc.dispatchEvent(new Event('visibilitychange'))
  if (reason === 'mode') plugin.onModeChange!(ctx, 'menu')
  if (reason === 'unmount') stop()
  expect(touch.held()).toBe(false)
  expect(down(2)).toBe(true)
  move(2, 40)
  expect(down(3)).toBe(reason === 'unmount')
})

it('accepts a new primary touch if every release event was lost', () => {
  const { down, move, touch } = phone()
  down(1)
  move(1, 40)
  expect(down(2, undefined, true)).toBe(true)
  expect(touch.held()).toBe(false)
})

it('does not claim Punch in modes without Heavy', () => {
  const { down, move } = phone('trial2')
  down(1)
  move(1, 40)
  expect(down(2)).toBe(true)
})
