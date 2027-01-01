import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BUTTON } from '../src/game/gamepad.ts'
import { Input, type PadMode } from '../src/game/input.ts'
import plugin from '../src/features/menu-dpad-release/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

let mode: PadMode
let input: Input
let dispose: () => void
beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    getElementById: () => null, querySelectorAll: () => [],
  }))
  mode = 'menu'
  input = new Input(new EventTarget() as HTMLCanvasElement, () => false, () => mode)
  dispose = plugin.mount!({} as FeatureContext) as () => void
})
afterEach(() => {
  dispose()
  vi.unstubAllGlobals()
})

function sample(...keys: number[]) {
  const buttons = Array(17).fill(false)
  for (const key of keys) buttons[key] = true
  input.padScript = { axes: [0, -1, 0, 0], buttons }
  input.sample()
  return input['padPrev']
}

it.each([BUTTON.left, BUTTON.down])('waits for release of menu direction %i before accepting a new press', key => {
  expect(sample(key)[key]).toBe(true)
  mode = 'play'
  for (let frame = 0; frame < 60; frame++) expect(sample(key)[key]).toBe(false)
  expect(input.sprint).toBe(true)
  expect(input.forward).toBe(1)
  expect(input.padScript!.buttons[key]).toBe(true)
  sample()
  expect(sample(key)[key]).toBe(true)
})

it('tracks a diagonal independently and accepts a new direction on the first play frame', () => {
  sample(BUTTON.left, BUTTON.down)
  mode = 'play'
  expect(sample(BUTTON.left)[BUTTON.left]).toBe(false)
  const next = sample(BUTTON.left, BUTTON.down)
  expect(next[BUTTON.left]).toBe(false)
  expect(next[BUTTON.down]).toBe(true)
  mode = 'menu'
  sample(BUTTON.down)
  mode = 'play'
  expect(sample(BUTTON.left)[BUTTON.left]).toBe(true)
})

it('keeps navigation working across another menu and honors a release there', () => {
  sample(BUTTON.left)
  mode = 'play'
  expect(sample(BUTTON.left)[BUTTON.left]).toBe(false)
  mode = 'menu'
  expect(sample(BUTTON.left)[BUTTON.left]).toBe(true)
  sample()
  mode = 'play'
  expect(sample(BUTTON.left)[BUTTON.left]).toBe(true)
  expect(input.padWheel.pressed).toBe(true)
})

it('preserves other combat inputs even with menu directions held', () => {
  sample(BUTTON.left, BUTTON.down)
  mode = 'play'
  input.heavyTouch = () => true
  input.surgeTouch = () => true
  sample(BUTTON.left, BUTTON.down, BUTTON.a, BUTTON.x)
  expect(input.jumpEdge && input.attack && input.heavy && input.surge).toBe(true)
  expect(input.padWheel.hold).toBe(false)
})

it('forgets a disconnected pad even when another pad takes its place immediately', () => {
  sample(BUTTON.down)
  mode = 'play'
  input['padIndex']++
  expect(sample(BUTTON.down)[BUTTON.down]).toBe(true)
  mode = 'menu'
  sample(BUTTON.down)
  input.padScript = null
  input.sample()
  mode = 'play'
  expect(sample(BUTTON.down)[BUTTON.down]).toBe(true)
})

it('lets the native reader handle all buttons after cleanup', () => {
  sample(BUTTON.down)
  dispose()
  mode = 'play'
  expect(sample(BUTTON.down)[BUTTON.down]).toBe(true)
})

it('filters read-only controller data without changing the device or losing rumble', () => {
  const playEffect = vi.fn().mockResolvedValue(undefined)
  const buttons = Object.freeze(Array.from({ length: 17 }, (_, i) => Object.freeze({
    pressed: i === BUTTON.down, value: i === BUTTON.down ? 1 : 0,
  })))
  const pad = Object.freeze({
    index: 0, id: 'test', mapping: 'standard', connected: true,
    axes: [0, 0, 0, 0], buttons, vibrationActuator: { playEffect },
  })
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  input.sample()
  mode = 'play'
  input.sample()
  expect(input['padPrev'][BUTTON.down]).toBe(false)
  expect(buttons[BUTTON.down].pressed).toBe(true)
  input.rumble(60, 0.5)
  expect(playEffect).toHaveBeenCalledOnce()
})
