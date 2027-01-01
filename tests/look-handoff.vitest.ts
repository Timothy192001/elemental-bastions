import { afterEach, expect, it, vi } from 'vitest'
import plugin from '../src/features/look-handoff/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { Input } from '../src/game/input.ts'
import { touchLookGain } from '../src/game/camera.ts'

let stop: () => void
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function phone() {
  const win = new EventTarget(), pad = new EventTarget()
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    getElementById: (id: string) => id === 'lookpad' ? pad : null,
  }))
  const ctx = { phase: 'play', paused: false, mode: 'duel' }
  // Node's EventTarget runs in registration order. Install capture first.
  stop = plugin.mount!(ctx as FeatureContext) as () => void
  const input = new Input(new EventTarget() as HTMLCanvasElement)
  const a = { identifier: 1, clientX: 250, clientY: 80 }
  const b = { identifier: 2, clientX: 460, clientY: 210 }
  const stick = { identifier: 3, clientX: 30, clientY: 110 }
  function send(type: string, changed: typeof a[], left: typeof a[]) {
    pad.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), {
      changedTouches: changed, targetTouches: left, touches: [stick, ...left],
    }))
  }
  send('touchstart', [a], [a])
  return { win, ctx, input, send, a, b }
}

it('keeps pending motion and measures the next drag from the surviving finger', () => {
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100)
  const { input, send, a, b } = phone()
  input.invertY = true
  input.lookSensitivity = 1.5
  send('touchstart', [b], [a, b])
  b.clientX += 40
  a.clientY += 5
  clock.mockReturnValue(116)
  send('touchmove', [a, b], [a, b])
  clock.mockReturnValue(150)
  send('touchend', [a], [b])
  expect(input.lookTouching).toBe(true)
  expect(input.takeLook()).toEqual({ dx: 0, dy: -5 * touchLookGain(5, 16) * 1.5, wheel: 0 })
  clock.mockReturnValue(170)
  b.clientX -= 4
  b.clientY += 3
  send('touchmove', [b], [b])
  const gain = touchLookGain(5, 20) * 1.5
  const look = input.takeLook()
  expect(look.dx).toBeCloseTo(-4 * gain)
  expect(look.dy).toBeCloseTo(-3 * gain)
  send('touchend', [b], [])
  expect(input.lookTouching).toBe(false)
  expect(input.tapAt).toBeNull()
  expect(input.switchDir).toBe(0)
})

it('allows repeated swaps without a false target change and restores single-finger gestures', () => {
  const { input, send, a, b } = phone()
  send('touchstart', [b], [a, b])
  send('touchend', [a], [b])
  send('touchstart', [a], [b, a])
  send('touchend', [b], [a])
  expect(input.lookTouching).toBe(true)
  send('touchend', [a], [])
  expect(input.tapAt).toBeNull()
  expect(input.switchDir).toBe(0)
  send('touchstart', [b], [b])
  send('touchend', [b], [])
  expect(input.tapAt).toEqual({ x: b.clientX, y: b.clientY })
  send('touchstart', [a], [a])
  a.clientX += 80
  send('touchmove', [a], [a])
  send('touchend', [a], [])
  expect(input.switchDir).toBe(1)
})

it('keeps the original drag when the second finger lifts first', () => {
  const { input, send, a, b } = phone()
  send('touchstart', [b], [a, b])
  send('touchend', [b], [a])
  a.clientX += 15
  send('touchmove', [a], [a])
  expect(input.takeLook().dx).toBeGreaterThan(0)
  send('touchend', [a], [])
  expect(input.lookTouching).toBe(false)
})

it.each(['cancel', 'blur', 'pause', 'ending', 'cleanup', 'both'])('stops tracking on %s', reason => {
  const { input, send, a, b, win, ctx } = phone()
  send('touchstart', [b], [a, b])
  if (reason === 'blur') win.dispatchEvent(new Event('blur'))
  if (reason === 'pause') ctx.paused = true
  if (reason === 'ending') ctx.phase = 'ending'
  if (reason === 'cleanup') stop()
  if (reason === 'both') send('touchend', [a, b], [])
  else send(reason === 'cancel' ? 'touchcancel' : 'touchend', [a], [b])
  expect(input.lookTouching).toBe(false)
})

it('does not read the horizontal gap between thumbs as a target flick', () => {
  const { input, send, a, b } = phone()
  b.clientY = a.clientY
  send('touchstart', [b], [a, b])
  send('touchend', [a], [b])
  send('touchend', [b], [])
  expect(input.switchDir).toBe(0)
  expect(input.tapAt).toBeNull()
  expect(input.takeLook()).toEqual({ dx: 0, dy: 0, wheel: 0 })
})
