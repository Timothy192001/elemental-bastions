// The hands of a base walker on a page made of plain event targets: a thumb on the left moves the hero, one on the right
// turns the camera, whatever a phone's browser does with the pointers meanwhile; keys and mouse as ever.
import assert from 'node:assert/strict'

class FakeElement extends EventTarget {
  style: Record<string, string> = {}
  captured: number[] = []
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: 844, height: 390 }
  }
  setPointerCapture(id: number): void {
    this.captured.push(id)
  }
  closest(): null {
    return null
  }
}
const page = globalThis as unknown as Record<string, unknown>
const win = new EventTarget()
page.window = win
page.document = { pointerLockElement: null, exitPointerLock() {} }
page.Element = page.HTMLElement = FakeElement

const { BaseWalker, WalkerControls } = await import('./index.ts')

interface Spot { id: number; x: number; y: number }

function hands() {
  const el = new FakeElement()
  const controls = new WalkerControls(el as unknown as HTMLElement)
  const walker = new BaseWalker({ colliders: [], points: [], spawn: { x: 0, z: 0, yaw: 0 }, onInteract: () => {} })
  const pointer = (type: string, id: number, x: number, y: number, pointerType = 'touch', isPrimary = true): void => {
    el.dispatchEvent(Object.assign(new Event(type), { pointerId: id, pointerType, clientX: x, clientY: y, isPrimary }))
  }
  /** True if the page kept the drag from the browser. */
  const touch = (type: string, ...at: Spot[]): boolean => {
    const changedTouches = at.map((t) => ({ identifier: t.id, clientX: t.x, clientY: t.y }))
    return !el.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { changedTouches }))
  }
  const play = (seconds: number): void => {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) walker.update(1 / 60, controls.read(1 / 60))
  }
  /** Lets `seconds` pass and says how far the hero came. */
  const went = (seconds = 1): number => {
    const { x, z } = walker.state
    play(seconds)
    return Math.hypot(walker.state.x - x, walker.state.z - z)
  }
  return { el, controls, walker, pointer, touch, play, went }
}

// ---- a left thumb walks: walk, jog, run by how far it is pushed ----
{
  const speeds: number[] = []
  for (const px of [25, 45, 62]) {
    const h = hands()
    h.pointer('pointerdown', 5, 150, 300)
    assert.deepEqual(h.el.captured, [5], 'the thumb is captured')
    h.pointer('pointermove', 5, 150, 300 - px)
    assert.ok(h.went() > 0.4, `a ${px} px drag moves the hero`)
    assert.ok(h.walker.state.z > 0.4 && Math.abs(h.walker.state.x) < 0.01, 'up the screen is ahead')
    speeds.push(h.walker.state.speed)
    h.pointer('pointerup', 5, 150, 300 - px)
    h.play(1)
    assert.ok(h.went() < 0.01, 'and it stands when the thumb is up')
  }
  assert.ok(speeds[0] + 0.5 < speeds[1] && speeds[1] + 0.5 < speeds[2], `walk, jog and run: ${speeds}`)
}

// ---- a right thumb looks, also while the left one walks ----
{
  const h = hands()
  const { yaw, pitch } = h.walker.orbit
  h.pointer('pointerdown', 6, 650, 200)
  h.pointer('pointermove', 6, 730, 240)
  assert.ok(h.went(0.5) < 1e-6, 'a look does not walk')
  assert.ok(Math.abs(h.walker.orbit.yaw - yaw) > 0.1, 'yaw')
  assert.ok(Math.abs(h.walker.orbit.pitch - pitch) > 0.02, 'pitch')

  const seen = h.walker.orbit.yaw
  h.pointer('pointerdown', 7, 150, 300, 'touch', false)
  h.pointer('pointermove', 7, 150, 240, 'touch', false)
  h.pointer('pointermove', 6, 650, 240)
  assert.ok(h.went() > 2, 'both thumbs: it walks')
  assert.ok(Math.abs(h.walker.orbit.yaw - seen) > 0.1, 'and looks')
}

// ---- the browser takes the drag for a gesture of its own: the pointers are cancelled, the fingers are still there ----
{
  const h = hands()
  h.pointer('pointerdown', 5, 150, 300)
  h.touch('touchstart', { id: 0, x: 150, y: 300 })
  h.pointer('pointerdown', 6, 650, 200, 'touch', false)
  h.touch('touchstart', { id: 1, x: 650, y: 200 })
  h.pointer('pointercancel', 5, 150, 296)
  h.pointer('lostpointercapture', 5, 0, 0)
  h.pointer('pointercancel', 6, 650, 200)
  const { yaw, pitch } = h.walker.orbit
  assert.ok(h.touch('touchmove', { id: 0, x: 150, y: 240 }, { id: 1, x: 720, y: 240 }), 'the drag is kept from the browser')
  assert.ok(h.went() > 2, 'the left thumb still walks')
  assert.ok(Math.abs(h.walker.orbit.yaw - yaw) > 0.1 && Math.abs(h.walker.orbit.pitch - pitch) > 0.02, 'the right one still looks')
  h.touch('touchend', { id: 0, x: 150, y: 240 })
  h.play(1)
  assert.ok(h.went() < 0.01, 'it stands when the touch ends')
}

// ---- told by pointer and touch alike, a look counts once ----
{
  const one = hands()
  one.pointer('pointerdown', 6, 650, 200)
  one.pointer('pointermove', 6, 700, 200)
  const both = hands()
  both.pointer('pointerdown', 6, 650, 200)
  both.touch('touchstart', { id: 3, x: 650, y: 200 })
  both.pointer('pointermove', 6, 700, 200)
  both.touch('touchmove', { id: 3, x: 700, y: 200 })
  assert.equal(both.controls.read(1 / 60).lookX, one.controls.read(1 / 60).lookX)
}

// ---- a release that never came does not make the next thumb a look ----
{
  const h = hands()
  h.pointer('pointerdown', 5, 150, 300)
  h.touch('touchstart', { id: 0, x: 150, y: 300 })
  h.pointer('pointerdown', 9, 160, 290)
  h.pointer('pointermove', 9, 160, 230)
  assert.ok(h.went() > 2, 'the new thumb walks')
}

// ---- a touch of somebody else's (on a panel) is left alone, and nothing is read while a screen is open ----
{
  const h = hands()
  assert.ok(!h.touch('touchmove', { id: 4, x: 150, y: 100 }), 'not ours: the browser may scroll it')
  h.controls.enable(false)
  h.pointer('pointerdown', 5, 150, 300)
  h.pointer('pointermove', 5, 150, 240)
  assert.ok(h.went() < 1e-6)
  h.controls.enable(true)
  h.pointer('pointerdown', 6, 150, 300)
  h.pointer('pointermove', 6, 150, 240)
  assert.ok(h.went() > 2, 'and it walks again after it')
}

// ---- keyboard and mouse ----
{
  const h = hands()
  const key = (type: string, code: string): void => void win.dispatchEvent(Object.assign(new Event(type), { code }))
  key('keydown', 'KeyW')
  assert.ok(h.went() > 2, 'W walks')
  key('keyup', 'KeyW')
  h.play(1)
  const { yaw } = h.walker.orbit
  h.pointer('pointerdown', 1, 150, 200, 'mouse')
  h.pointer('pointermove', 1, 250, 200, 'mouse')
  assert.ok(h.went() < 0.01, 'a mouse drag on the left does not walk')
  assert.ok(Math.abs(h.walker.orbit.yaw - yaw) > 0.1, 'it looks')
  h.pointer('lostpointercapture', 1, 0, 0, 'mouse')
  const seen = h.walker.orbit.yaw
  h.pointer('pointermove', 1, 400, 200, 'mouse')
  h.play(0.2)
  assert.equal(h.walker.orbit.yaw, seen, 'and no longer once it is let go')
}

console.log('ok')
