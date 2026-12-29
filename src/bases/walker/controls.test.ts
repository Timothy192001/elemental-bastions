// The hands of a base walker on a page made of plain event targets: a thumb on the left moves the hero, one on the right
// turns the camera, whatever a phone's browser does with the pointers meanwhile; keys and mouse as ever.
import assert from 'node:assert/strict'

class FakeElement extends EventTarget {
  style: Record<string, string> & { setProperty(k: string, v: string): void } = Object.defineProperty({}, 'setProperty', {
    value(this: Record<string, string>, k: string, v: string) { this[k] = v },
  }) as never
  captured: number[] = []
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: 844, height: 390 }
  }
  setPointerCapture(id: number): void {
    this.captured.push(id)
  }
  parentNode: FakeElement | null = null
  /** set on a button: what `closest('button')` finds */
  isButton = false
  closest(): FakeElement | null {
    return this.isButton ? this : null
  }
  canvases: FakeElement[] = []
  querySelectorAll(): FakeElement[] {
    return this.canvases
  }
  children: FakeElement[] = []
  className = ''
  textContent = ''
  setAttribute(): void {}
  append(...more: FakeElement[]): void {
    this.children.push(...more)
    for (const c of more) c.parentNode = this
  }
  remove(): void {
    const { parentNode: p } = this
    if (p) p.children = p.children.filter((c) => c !== this)
    this.parentNode = null
  }
}
class FakeCanvas extends FakeElement {}
const page = globalThis as unknown as Record<string, unknown>
const win = new EventTarget()
page.window = win
page.document = { pointerLockElement: null, exitPointerLock() {}, createElement: () => new FakeElement(), head: new FakeElement() }
page.Element = page.HTMLElement = FakeElement
page.HTMLCanvasElement = FakeCanvas

const { BaseWalker, HANDS, WalkerControls } = await import('./index.ts')

interface Spot { id: number; x: number; y: number; on?: FakeElement }

function hands() {
  const el = new FakeElement()
  // the field as the Base has it: a canvas right under the root, and most presses land on that
  const canvas = new FakeCanvas()
  canvas.parentNode = el
  el.canvases = [canvas]
  const controls = new WalkerControls(el as unknown as HTMLElement, { ring: true })
  const ring = el.children[0]
  const walker = new BaseWalker({ colliders: [], points: [], spawn: { x: 0, z: 0, yaw: 0 }, onInteract: () => {} })
  const pointer = (type: string, id: number, x: number, y: number, pointerType = 'touch', isPrimary = true): void => {
    el.dispatchEvent(Object.assign(new Event(type), { pointerId: id, pointerType, clientX: x, clientY: y, isPrimary }))
  }
  /** True if the page kept the drag from the browser. */
  const glass = new Set<number>()
  const touch = (type: string, ...at: Spot[]): boolean => {
    const changedTouches = at.map((t) => ({ identifier: t.id, clientX: t.x, clientY: t.y, target: t.on ?? canvas }))
    for (const t of at) type === 'touchend' || type === 'touchcancel' ? glass.delete(t.id) : glass.add(t.id)
    const touches = [...glass].map((identifier) => ({ identifier }))
    return !el.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { changedTouches, touches }))
  }
  /** A pointer event that came down on something in the field and bubbles up to it. */
  const from = (target: FakeElement, type: string, id: number, x: number, y: number): void => {
    const e = Object.assign(new Event(type), { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true })
    Object.defineProperty(e, 'target', { value: target })
    el.dispatchEvent(e)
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
  return { el, canvas, ring, glass, controls, walker, pointer, touch, from, play, went }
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

// ---- whichever of touch and pointer comes first, and whatever becomes of the pointer, one thumb is one walk ----
for (const first of ['touch', 'pointer'] as const) {
  for (const cancel of ['never', 'at once', 'in the drag'] as const) {
    const say = `${first} first, pointer cancelled ${cancel}`
    const h = hands()
    // (an iPhone's touch ids are large, and may be negative)
    const id = -1849203
    const start = [() => h.touch('touchstart', { id, x: 150, y: 300 }), () => h.pointer('pointerdown', 5, 150, 300)]
    if (first === 'pointer') start.reverse()
    for (const f of start) f()
    const gone = (): void => {
      h.pointer('pointercancel', 5, 150, 298)
      h.pointer('lostpointercapture', 5, 0, 0)
    }
    if (cancel === 'at once') gone()
    for (let up = 10; up <= 60; up += 10) {
      if (cancel === 'never') h.pointer('pointermove', 5, 150, 300 - up)
      assert.ok(h.touch('touchmove', { id, x: 150, y: 300 - up }), `${say}: the drag is kept from the browser`)
      if (cancel === 'in the drag' && up === 30) gone()
    }
    const { yaw } = h.walker.orbit
    assert.ok(h.went() > 2, `${say}: the hero walks`)
    assert.ok(h.walker.state.z > 2 && Math.abs(h.walker.state.x) < 0.01, `${say}: ahead`)
    assert.equal(h.walker.orbit.yaw, yaw, `${say}: and the view stays where it is`)
    if (cancel === 'never') h.pointer('pointerup', 5, 150, 240)
    h.touch('touchend', { id, x: 150, y: 240 })
    h.play(1)
    assert.ok(h.went() < 0.01, `${say}: it stands when the thumb lifts`)
    // and the next thumb is a walking one again
    h.touch('touchstart', { id: 7, x: 120, y: 280 })
    h.pointer('pointerdown', 6, 120, 280)
    h.touch('touchmove', { id: 7, x: 120, y: 220 })
    assert.ok(h.went() > 2, `${say}: the next thumb walks`)
  }
}

// ---- a look by touch first counts once too, and both thumbs at once keep apart ----
{
  const h = hands()
  h.touch('touchstart', { id: 1, x: 150, y: 300 }, { id: 2, x: 650, y: 200 })
  h.pointer('pointerdown', 11, 150, 300)
  h.pointer('pointerdown', 12, 650, 200, 'touch', false)
  h.pointer('pointermove', 11, 150, 240)
  h.pointer('pointermove', 12, 700, 210)
  h.touch('touchmove', { id: 1, x: 150, y: 240 }, { id: 2, x: 700, y: 210 })
  const got = h.controls.read(1 / 60)
  assert.deepEqual([got.lookX, got.lookY], [50, 10], 'the look counts once')
  assert.ok(got.moveY > 0.9, 'and the other thumb walks')
}

// ---- the canvas losing its own hold of a finger, as the field takes it over, is no release ----
{
  const h = hands()
  h.pointer('pointerdown', 5, 150, 300)
  h.from(h.canvas, 'lostpointercapture', 5, 150, 300)
  h.pointer('pointermove', 5, 150, 240)
  assert.ok(h.went() > 2, 'the thumb still walks')
}

// ---- a thumb that came down before the gates opened, or stayed down behind a panel, walks once we are on ----
{
  const h = hands()
  h.controls.enable(false)
  h.touch('touchstart', { id: 1, x: 150, y: 300 })
  h.pointer('pointerdown', 5, 150, 300)
  h.touch('touchmove', { id: 1, x: 150, y: 250 })
  assert.ok(h.went() < 1e-6, 'not while it is off')
  h.controls.enable(true)
  h.touch('touchmove', { id: 1, x: 150, y: 240 })
  assert.ok(h.went() > 2, 'without lifting it first')
  h.touch('touchend', { id: 1, x: 150, y: 240 })
  h.play(1)
  assert.ok(h.went() < 0.01)
}

// ---- a touch whose end never came is forgotten with the next one, whichever event leads ----
for (const first of ['touch', 'pointer'] as const) {
  const h = hands()
  h.pointer('pointerdown', 5, 150, 300)
  h.touch('touchstart', { id: 1, x: 150, y: 300 })
  h.pointer('pointercancel', 5, 150, 300)
  h.glass.delete(1)
  const start = [() => h.touch('touchstart', { id: 2, x: 200, y: 250 }), () => h.pointer('pointerdown', 6, 200, 250)]
  if (first === 'pointer') start.reverse()
  for (const f of start) f()
  h.touch('touchmove', { id: 2, x: 200, y: 190 })
  assert.ok(h.went() > 2, `${first} first: the new thumb walks`)
}

// ---- a second thumb on the left does not start to run when the first lifts and somebody touches the right ----
{
  const h = hands()
  h.touch('touchstart', { id: 1, x: 150, y: 300 })
  h.touch('touchstart', { id: 2, x: 250, y: 200 })
  h.touch('touchmove', { id: 2, x: 250, y: 100 })
  h.touch('touchend', { id: 1, x: 150, y: 300 })
  h.touch('touchstart', { id: 3, x: 700, y: 200 })
  assert.ok(h.went() < 1e-6)
}

// ---- buttons keep their presses, and a panel that keeps its pointer to itself keeps its touch as well ----
{
  const h = hands()
  const button = new FakeElement()
  button.isButton = true
  h.touch('touchstart', { id: 1, x: 150, y: 300, on: button })
  h.from(button, 'pointerdown', 5, 150, 300)
  assert.ok(!h.touch('touchmove', { id: 1, x: 150, y: 240, on: button }), 'a button: not held back, so it is still a click')
  assert.deepEqual(h.el.captured, [])
  h.touch('touchend', { id: 1, x: 150, y: 240 })
  const panel = new FakeElement()
  h.touch('touchstart', { id: 2, x: 150, y: 300, on: panel })
  assert.ok(!h.touch('touchmove', { id: 2, x: 150, y: 240, on: panel }), 'a panel may still scroll')
  assert.ok(h.went() < 1e-6, 'and nobody walks')
  h.touch('touchend', { id: 2, x: 150, y: 240 })
  // a bit of text over the field that lets its press through is field
  h.touch('touchstart', { id: 3, x: 150, y: 300, on: panel })
  h.from(panel, 'pointerdown', 6, 150, 300)
  h.pointer('pointercancel', 6, 150, 300)
  assert.ok(h.touch('touchmove', { id: 3, x: 150, y: 240, on: panel }))
  assert.ok(h.went() > 2)
}

// ---- the ring is there while a thumb walks, and only then; the field takes no gesture of the browser's ----
{
  const h = hands()
  const shown = (): boolean => h.ring.style.opacity === '1'
  const knob = (): string => h.ring.children[0].style.transform
  assert.ok(!shown(), 'nothing on the page to begin with')
  h.touch('touchstart', { id: 1, x: 150, y: 300 })
  assert.ok(shown(), 'there as the thumb comes down')
  assert.equal(h.ring.style.transform, 'translate(150px, 300px)')
  h.touch('touchmove', { id: 1, x: 150, y: 270 })
  assert.equal(knob(), 'translate(0.0px, -17.0px)', 'half a push')
  h.touch('touchmove', { id: 1, x: 150, y: 100 })
  assert.equal(knob(), 'translate(0.0px, -34.0px)', 'never past its rim')
  h.touch('touchend', { id: 1, x: 150, y: 100 })
  assert.ok(!shown(), 'gone as it lifts')
  h.touch('touchstart', { id: 2, x: 700, y: 200 })
  assert.ok(!shown(), 'a look has none')
  h.touch('touchend', { id: 2, x: 700, y: 200 })
  h.touch('touchstart', { id: 3, x: 150, y: 300 })
  h.controls.enable(false)
  assert.ok(!shown(), 'nor has a screen that opens')
  for (const { style } of [h.el, h.canvas]) assert.deepEqual([style.touchAction, style.userSelect], ['none', 'none'])
  h.controls.dispose()
  assert.equal(h.el.children.length, 0, 'and it leaves with the controls')
}

// ---- keyboard and mouse ----
{
  const h = hands()
  const key = (type: string, code: string): void => void win.dispatchEvent(Object.assign(new Event(type), { code }))
  key('keydown', 'KeyW')
  const strolled = h.went()
  assert.ok(strolled > 1.2 && strolled < 1.7, `W alone is a relaxed walk: ${strolled} m in a second`)
  key('keydown', 'ShiftLeft')
  h.play(1.2)
  const ran = h.went()
  assert.ok(Math.abs(ran - 7.2072) < 0.001, `with Shift held it sprints: ${ran} m in a second`)
  key('keyup', 'ShiftLeft')
  h.play(1.2)
  assert.ok(h.went() < 1.7, 'and walks again as Shift is let go')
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

// ---- thumb and controller: a full push walks, only the rim sprints ----
{
  const h = hands()
  h.touch('touchstart', { id: 1, x: 150, y: 300 })
  h.touch('touchmove', { id: 1, x: 150, y: 300 - 0.94 * HANDS.stick })
  h.play(0.5)
  const strolled = h.went()
  assert.ok(strolled > 1.5 && strolled < 1.7, `a thumb pushed all but to the rim: ${strolled} m in a second`)
  h.touch('touchmove', { id: 1, x: 150, y: 300 - HANDS.stick })
  h.play(1.2)
  assert.ok(h.went() > 5, 'at the rim it sprints')
  h.touch('touchend', { id: 1, x: 150, y: 240 })
  h.play(1)
  const pad = { connected: true, mapping: 'standard', axes: [0, -0.95, 0, 0], buttons: [] as unknown[] }
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } })
  try {
    h.play(0.5)
    const pushed = h.went()
    assert.ok(pushed > 1.5 && pushed < 1.7, `a controller's stick all but at the rim: ${pushed} m in a second`)
    pad.axes[1] = -1
    h.play(1.2)
    assert.ok(h.went() > 5, 'and at the rim')
  } finally {
    if (was) Object.defineProperty(globalThis, 'navigator', was)
  }
}

console.log('ok')
