import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeHeavy, startHeavy, stepHeavy } from '../src/game/heavy.ts'
import { Input } from '../src/game/input.ts'
import plugin from '../src/features/combat-buffered-heavy-keys/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Input.prototype.sample
let input: Input, stop: () => void
let ctx: { mode: string; phase: string; paused: boolean }
let now: number, menu: boolean

function keyboard() {
  return new Input(new EventTarget() as HTMLCanvasElement, () => false, () => menu ? 'menu' : 'play')
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { getElementById: () => null, pointerLockElement: null }))
  now = 1000
  menu = false
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  ctx = { mode: 'duel', phase: 'play', paused: false }
  input = keyboard()
  stop = plugin.mount!(ctx as FeatureContext) as () => void
  input.sample()
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(Input.prototype.sample).toBe(original)
})

function key(type: string, code: string, options: KeyboardEventInit = {}) {
  window.dispatchEvent(Object.assign(new Event(type), { code, ...options }))
}
function tap(code = 'KeyL', options?: KeyboardEventInit) {
  key('keydown', code, options)
  key('keyup', code)
}
function sample() {
  input.sample()
  return input.heavy
}

it.each(['KeyL', 'KeyU'])('delivers one uncharged blow for %s, including during a sprint', code => {
  key('keydown', 'KeyW')
  key('keydown', 'ShiftLeft')
  for (const hz of [24, 30, 60, 120]) {
    const move = makeHeavy('earth')
    tap(code, { shiftKey: true })
    now += 1000 / hz
    let presses = 0, hits = 0
    for (let i = 0; i < 2 * hz; i++) {
      if (sample()) {
        presses++
        startHeavy(move, 'earth', 'neutral')
      }
      stepHeavy(move, input.heavy, 1 / hz)
      if (move.connected) hits++
    }
    expect([presses, hits, move.stage]).toEqual([1, 1, 0])
    expect([input.sprint, input.forward, input.attack]).toEqual([true, 1, false])
  }
})

it('never extends a hold or counts a second key as another press', () => {
  key('keydown', 'KeyU')
  expect(sample()).toBe(true)
  tap('KeyL')
  key('keyup', 'KeyU')
  expect(sample()).toBe(false)
  tap()
  tap('KeyU')
  expect(sample()).toBe(true)
  expect(sample()).toBe(false)
})

it('does not replay a tap after a missed frame, blur or visibility change', () => {
  tap()
  now += 101
  expect(sample()).toBe(false)
  tap()
  window.dispatchEvent(new Event('blur'))
  expect(sample()).toBe(false)
  tap()
  document.dispatchEvent(new Event('visibilitychange'))
  expect(sample()).toBe(false)
})

it('leaves shortcuts, repeats, overlays and noncombat controls alone', () => {
  for (const options of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { isComposing: true }]) {
    tap('KeyU', options)
    expect(sample()).toBe(false)
  }
  menu = true
  tap()
  menu = false
  expect(sample()).toBe(false)
  for (const mode of ['trial2', 'city', 'siege']) {
    ctx.mode = mode
    tap()
    expect(sample()).toBe(false)
  }
  ctx.mode = 'depth'
  tap()
  expect(sample()).toBe(true)
})

it('discards pending presses on pause, mode change, scripted input and replacement', () => {
  tap()
  ctx.paused = true
  expect(sample()).toBe(false)
  ctx.paused = false
  tap()
  ctx.mode = 'trial'
  expect(sample()).toBe(false)
  tap()
  input.script = { forward: 0, strafe: 0, attack: false }
  expect(sample()).toBe(false)
  input.script = null
  expect(sample()).toBe(false)
  tap()
  input = keyboard()
  expect(sample()).toBe(false)
})

it('removes the listener even if another feature wrapped sample', () => {
  const wrapped = Input.prototype.sample
  Input.prototype.sample = function () { wrapped.call(this) }
  try {
    tap()
    stop()
    expect(sample()).toBe(false)
    tap()
    expect(sample()).toBe(false)
  } finally {
    Input.prototype.sample = original
  }
})
