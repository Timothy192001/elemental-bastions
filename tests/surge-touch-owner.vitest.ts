import { afterEach, expect, it, vi } from 'vitest'
import { makeSurgeButton, stepSurgeButton } from '../src/game/surge.ts'
import { initSurgeTouch } from '../src/game/surge-input.ts'
import plugin from '../src/features/surge-touch-owner/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

afterEach(() => vi.unstubAllGlobals())

function controls() {
  // Node has no DOM capture phase. Dispatch to the capture listeners
  // before the real Surge button's handlers, as a browser would.
  const capture = new EventTarget(), target = new EventTarget()
  const classes = new Set<string>()
  const button = {
    set className(value: string) {
      classes.clear()
      for (const name of value.split(' ')) classes.add(name)
    },
    classList: { add: classes.add.bind(classes), remove: classes.delete.bind(classes), contains: classes.has.bind(classes) },
    setPointerCapture() {},
    setAttribute() {},
    addEventListener(type: string, fn: EventListener, options?: AddEventListenerOptions) {
      const phase = options?.capture ? capture : target
      phase.addEventListener(type, fn, options)
    },
  }
  let mounted = false
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    getElementById(id: string) {
      if (id === 'touch') return { appendChild() { mounted = true } }
      if (id === 'ebb-surge-btn') return mounted ? button : null
      return {}
    },
    createElement: () => button,
  }))
  const touch = initSurgeTouch()
  touch.look('full', 'Ultimate')
  const off = plugin.mount!({} as FeatureContext) as () => void
  const send = (type: string, pointerId: number) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId, pointerType: 'touch', isPrimary: false })
    const stop = vi.spyOn(event, 'stopImmediatePropagation')
    capture.dispatchEvent(event)
    if (!stop.mock.calls.length) target.dispatchEvent(event)
  }
  return { send, off, touch }
}

it.each(['pointerup', 'pointercancel', 'lostpointercapture'])('ignores a second finger’s %s during Awakening', end => {
  const { send, touch, off } = controls()
  const button = makeSurgeButton()
  const tick = () => stepSurgeButton(button, touch.held(), 0.125, {
    segs: 3, awakened: false, lastBreath: false, harmonist: false,
  })
  send('pointerdown', 7)
  expect(tick()).toBeNull()
  send('pointerdown', 8)
  expect(tick()).toBeNull()
  send(end, 8)
  expect(touch.held()).toBe(true)
  expect(tick()).toBeNull()
  expect(tick()).toBeNull()
  expect(tick()).toBe('awaken')
  send('pointerup', 7)
  expect(touch.held()).toBe(false)
  expect(tick()).toBeNull()
  off()
})

it('ends on the original lift and protects the next press from late capture loss', () => {
  const { send, touch, off } = controls()
  send('pointerdown', 2)
  send('pointerdown', 3)
  send('pointerup', 2)
  expect(touch.held()).toBe(false)
  send('pointerdown', 4)
  send('lostpointercapture', 2)
  send('pointerup', 3)
  expect(touch.held()).toBe(true)
  send('pointercancel', 4)
  expect(touch.held()).toBe(false)
  off()
})

it('forgets stale ownership when hidden and removes the filter on teardown', () => {
  const { send, touch, off } = controls()
  send('pointerdown', 1)
  touch.look('hidden', '')
  touch.look('lit', 'Surge')
  send('pointerdown', 2)
  expect(touch.held()).toBe(true)
  send('lostpointercapture', 2)
  expect(touch.held()).toBe(false)
  send('pointerdown', 3)
  off()
  send('pointerup', 4)
  expect(touch.held()).toBe(false)
})
