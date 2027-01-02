import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import plugin from '../src/features/confirm-flight/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { BUTTON } from '../src/game/gamepad.ts'
import { Input, type PadMode } from '../src/game/input.ts'
import { FLIGHT, leaveGround, makeMoveState, stepMove } from '../src/game/move.ts'

let mode: PadMode
let input: Input
let dispose: () => void
const resume = vi.fn(() => { mode = 'play' })

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    getElementById: () => null, querySelectorAll: () => [],
    activeElement: {
      click: resume, focus() {}, scrollIntoView() {},
      classList: { add() {}, remove() {} },
    },
  }))
  resume.mockClear()
  mode = 'play'
  input = new Input(new EventTarget() as HTMLCanvasElement, () => false, () => mode)
  input['focusables'] = () => [document.activeElement as HTMLElement]
  dispose = plugin.mount!({} as FeatureContext) as () => void
})
afterEach(() => {
  dispose()
  vi.unstubAllGlobals()
})

function sample(...keys: number[]) {
  input.padScript = { axes: [0, mode === 'play' ? -1 : 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => keys.includes(i)) }
  input.sample()
}

it.each(['menu', 'wheel'])('holding the %s confirmation during a fall cannot start flight', source => {
  const fighter = makeMoveState()
  leaveGround(fighter, 12)
  if (source === 'menu') {
    mode = 'menu'
    sample(BUTTON.a)
    expect(resume).toHaveBeenCalledOnce()
    expect(mode).toBe('play')
  } else {
    input.wheelOpen = true
    sample(BUTTON.a)
    expect(input.padWheel.confirm).toBe(true)
    input.wheelOpen = false
  }
  const tick = () => stepMove(fighter, {
    wantX: 0, wantZ: 0, faceX: 0, faceZ: 1, dodge: false,
    jump: input.jumpEdge, jumpHeld: input.jumpHeld, flight: FLIGHT.fire,
  }, 1 / 60)
  for (let i = 0; i < 20; i++) {
    sample(BUTTON.a)
    tick()
  }
  expect(fighter.flying).toBe(false)
  expect(fighter.jumpHoldT).toBe(0)
  sample()
  sample(BUTTON.a)
  expect(input.jumpEdge).toBe(true)
  for (let i = 0; i < 24; i++) {
    tick()
    input.clearEdges()
    sample(BUTTON.a)
  }
  expect(fighter.flying).toBe(true)
})

it('keeps steering, sprint, attack and keyboard Jump independent without repeating confirmation', () => {
  mode = 'menu'
  sample(BUTTON.a)
  sample(BUTTON.a, BUTTON.x)
  expect(input.jumpHeld).toBe(false)
  expect(input.forward).toBe(1)
  expect(input.sprint && input.attack).toBe(true)
  input['keys'].add('Space')
  sample(BUTTON.a)
  expect(input.jumpHeld).toBe(true)
  input['keys'].delete('Space')
  mode = 'menu'
  sample(BUTTON.a)
  expect(resume).toHaveBeenCalledOnce()
  sample()
  sample(BUTTON.a)
  expect(resume).toHaveBeenCalledTimes(2)
})

it('leaves a flight hold that started in play intact through a menu', () => {
  sample(BUTTON.a)
  mode = 'menu'
  sample(BUTTON.a)
  mode = 'play'
  sample(BUTTON.a)
  expect(input.jumpHeld).toBe(true)
})

it.each(['replacement', 'disconnect', 'cleanup'])('forgets a confirmation on %s', reset => {
  mode = 'menu'
  sample(BUTTON.a)
  sample(BUTTON.a)
  expect(input.jumpHeld).toBe(false)
  if (reset === 'replacement') input['padIndex']++
  if (reset === 'disconnect') {
    input.padScript = null
    input.sample()
  }
  if (reset === 'cleanup') dispose()
  sample(BUTTON.a)
  expect(input.jumpHeld).toBe(true)
})
