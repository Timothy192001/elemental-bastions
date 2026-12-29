import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Input } from '../src/game/input.ts'
import { makeSurgeButton, stepSurgeButton } from '../src/game/surge.ts'
import plugin from '../src/features/quick-surge-key/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Input.prototype.sample
let input: Input, stop: () => void
let ctx: { phase: string; mode: string; paused: boolean }
let now: number, menu: boolean

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { getElementById: () => null, pointerLockElement: null }))
  now = 1000
  menu = false
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  ctx = { phase: 'play', mode: 'duel', paused: false }
  input = new Input(new EventTarget() as HTMLCanvasElement, () => false, () => menu ? 'menu' : 'play')
  // Model the combat layout's B binding through the sample callback.
  // The bare Input used here starts with the classic controls.
  input.surgeTouch = () => input['keys'].has('KeyB')
  stop = plugin.mount!(ctx as FeatureContext) as () => void
  input.sample()
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(Input.prototype.sample).toBe(original)
})

function key(type: string, code = 'KeyB', options?: KeyboardEventInit) {
  window.dispatchEvent(Object.assign(new Event(type), { code, ...options }))
}
function tap(options?: KeyboardEventInit) {
  key('keydown', 'KeyB', options)
  key('keyup')
}
function sample() {
  input.sample()
  return input.surge
}

it.each([24, 30, 60, 120])('delivers one tap to combat at %i Hz and keeps the sprint input', hz => {
  key('keydown', 'KeyW')
  key('keydown', 'ShiftLeft')
  for (const segs of [0, 1, 2, 3]) {
    const button = makeSurgeButton()
    const state = { segs, awakened: false, lastBreath: false, harmonist: false }
    tap({ shiftKey: true })
    now += 1000 / hz
    const actions = Array.from({ length: 4 }, () => stepSurgeButton(button, sample(), 1 / hz, state))
    expect(actions).toEqual([null, segs === 3 ? 'ultimate' : segs ? 'strike' : null, null, null])
    expect(input['keys'].has('KeyB')).toBe(false)
    expect([input.sprint, input.forward]).toEqual([true, 1])
  }
})

it('keeps a real hold, fires Awakening once and releases without an extra attack', () => {
  const button = makeSurgeButton()
  const state = { segs: 3, awakened: false, lastBreath: false, harmonist: false }
  const tick = () => stepSurgeButton(button, sample(), 1 / 60, state)
  key('keydown')
  expect(Array.from({ length: 40 }, tick).filter(Boolean)).toEqual(['awaken'])
  key('keyup')
  expect(tick()).toBeNull()
  expect(input.surge).toBe(false)
})

it('lets the classic layout keep B for switching targets', () => {
  input.surgeTouch = null
  tap()
  expect(sample()).toBe(false)
  expect(input.switchDir).toBe(1)
})

it('discards stale, interrupted and superseded taps', () => {
  tap()
  now += 101
  expect(sample()).toBe(false)
  tap()
  window.dispatchEvent(new Event('blur'))
  expect(sample()).toBe(false)
  tap()
  document.dispatchEvent(new Event('visibilitychange'))
  expect(sample()).toBe(false)
  tap()
  key('keydown', 'Digit1')
  expect(sample()).toBe(false)
  tap()
  window.dispatchEvent(new Event('pointerdown'))
  expect(sample()).toBe(false)
})

it('ignores shortcuts, repeats, menus and taps carried into a different mode or script', () => {
  for (const options of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { repeat: true }, { isComposing: true }]) {
    tap(options)
    expect(sample()).toBe(false)
  }
  menu = true
  tap()
  menu = false
  expect(sample()).toBe(false)
  tap()
  ctx.mode = 'trial'
  expect(sample()).toBe(false)
  tap()
  ctx.paused = true
  expect(sample()).toBe(false)
  ctx.paused = false
  tap()
  input.script = { forward: 0, strafe: 0, attack: false }
  expect(sample()).toBe(false)
  input.script = null
  expect(sample()).toBe(false)
  ctx.mode = 'siege'
  tap()
  expect(sample()).toBe(false)
})
