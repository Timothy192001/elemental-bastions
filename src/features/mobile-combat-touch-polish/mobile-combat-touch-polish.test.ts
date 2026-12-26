// The fingers' rules, and the listeners on a page made of a few plain objects.
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/mobile-combat-touch-polish/mobile-combat-touch-polish.test.ts
import assert from 'node:assert/strict'
import { GUARD } from '../../game/guard.ts'
import { HOLD, HoldCharge } from '../../game/hold-charge.ts'
import { Fingers, ORDER, isTap } from './fingers.ts'
import plugin, { controlsIn } from './register.ts'
import { RING, ringRadius } from './ring.ts'
import { BASE, DOWN, FIGHT, Touches } from './touches.ts'

let n = 0
const test = (name: string, fn: () => void): void => {
  fn()
  n++
  console.log(`ok ${name}`)
}

// ---- the rules -------------------------------------------------------------------------------------------------------
const stick = { id: 'stick' }
const slab = { id: 'slab' }
const dodge = { id: 'dodge' }
const block = { id: 'block' }
const punch = { id: 'punch' }

test('each finger keeps its own control', () => {
  const f = new Fingers<object>()
  assert.ok(f.land({ on: stick, kind: 'pad', touch: 1 }, 0))
  assert.ok(f.land({ on: slab, kind: 'charge', pointer: 12 }, 1))
  f.link(slab, 2)
  assert.ok(f.land({ on: dodge, kind: 'dodge', pointer: 13 }, 1.1))
  assert.equal(f.liftPointer(13, 1.2)?.on, dodge)
  assert.equal(f.holding('charge'), slab)
  assert.equal(f.by(stick)?.touch, 1)
  assert.equal(f.liftPointer(99, 1.3), null)
  assert.equal(f.liftTouch(2, 1.3), null, 'a pointer control lifts with its pointer')
  assert.equal(f.liftPointer(12, 1.4)?.touch, 2)
  assert.equal(f.held.length, 1)
})

test('a second finger on a move is no second press; two thumbs on Punch are', () => {
  const f = new Fingers<object>()
  assert.ok(f.land({ on: slab, kind: 'charge', pointer: 1 }, 0))
  assert.ok(!f.land({ on: slab, kind: 'charge', pointer: 2 }, 0.5))
  assert.ok(f.land({ on: punch, kind: 'hold', touch: 3 }, 0.5))
  assert.ok(f.land({ on: punch, kind: 'hold', touch: 4 }, 0.55))
  f.lost((id) => id === 4)
  assert.equal(f.liftTouch(4, 0.6)?.on, punch, 'one lost, the other still lifts')
})

test('a shaken thumb is one press, a quick second tap is two', () => {
  const f = new Fingers<object>()
  const tap = (on: object, kind: 'charge' | 'dodge' | 'guard' | 'order', at: number, held = 0.06): boolean => {
    const yes = f.land({ on, kind, pointer: 1 }, at)
    if (yes) f.liftPointer(1, at + held)
    return yes
  }
  assert.ok(tap(slab, 'charge', 0))
  assert.ok(!tap(slab, 'charge', 0.08))
  assert.ok(tap(slab, 'charge', 0.13))
  assert.ok(tap(dodge, 'dodge', 1))
  assert.ok(!tap(dodge, 'dodge', 1.15))
  assert.ok(tap(dodge, 'dodge', 1.3))
  assert.ok(tap(block, 'guard', 2) && tap(block, 'guard', 2.07), 'Block answers every tap')
  assert.ok(tap(punch, 'order', 3) && !tap(punch, 'order', 3.2) && tap(punch, 'order', 3.3))
})

test('after a lost finger the next press counts at once', () => {
  const f = new Fingers<object>()
  f.land({ on: dodge, kind: 'dodge', pointer: 1, touch: 1 }, 0)
  assert.equal(f.lost(() => false).length, 1)
  assert.ok(f.land({ on: dodge, kind: 'dodge', pointer: 2 }, 0.05))
  assert.equal(f.alone().length, 1)
  f.land({ on: block, kind: 'guard', pointer: 3, finger: false }, 1)
  assert.equal(f.alone().length, 0, 'the mouse is no finger')
})

test('a rolling thumb still taps, a drag does not', () => {
  assert.ok(isTap({ x: 100, y: 100 }, 100 + ORDER.roll, 100, false))
  assert.ok(!isTap({ x: 100, y: 100 }, 101 + ORDER.roll, 100, false))
  assert.ok(isTap({ x: 100, y: 100 }, 160, 100, true))
})

test('the ring is wider than the button and stays on the page', () => {
  assert.equal(ringRadius(400, 200, 68, 62, 844, 390), 34 + RING.past)
  assert.equal(ringRadius(804, 200, 66, 62, 844, 390), 40 - RING.edge)
  for (const [W, H] of [[844, 390], [390, 844]]) for (const x of [38, 112, 188, 288]) assert.ok(ringRadius(W - x, H - 40, 68, 62, W, H) <= 40)
})

// ---- the listeners ---------------------------------------------------------------------------------------------------
type Any = any // eslint-disable-line

class FakeMouse extends Event {
  detail: number
  constructor(type: string, o: { detail?: number } = {}) {
    super(type, o as Any)
    this.detail = o.detail ?? 0
  }
}
;(globalThis as Any).MouseEvent = FakeMouse

class El extends EventTarget {
  classes = new Set<string>()
  classList = { add: (c: string) => void this.classes.add(c), remove: (c: string) => void this.classes.delete(c) }
  isConnected = true
  disabled = false
  captured: number[] = []
  q: string
  box = { left: 0, top: 0, right: 60, bottom: 50 }
  up: El | null
  constructor(q: string, up: El | null = null) {
    super()
    this.q = q
    this.up = up
  }
  closest(q: string): El | null {
    return q === this.q ? this : (this.up?.closest(q) ?? null)
  }
  contains(o: El | null): boolean {
    for (let e = o; e; e = e.up) if (e === this) return true
    return false
  }
  setPointerCapture(id: number): void {
    this.captured.push(id)
  }
  getBoundingClientRect(): object {
    return this.box
  }
}

/** A window whose capture listeners hear an event before its target and the elements round it do. */
class Win {
  on = new Map<string, Set<(e: Any) => void>>()
  addEventListener(t: string, fn: Any): void {
    this.on.set(t, (this.on.get(t) ?? new Set()).add(fn))
  }
  removeEventListener(t: string, fn: Any): void {
    this.on.get(t)?.delete(fn)
  }
  get size(): number {
    return [...this.on.values()].reduce((a, s) => a + s.size, 0)
  }
  /** Returns whether the browser's own answer (a click) was held back. */
  send(type: string, target: El, more: object): boolean {
    let stop = false
    let held = false
    const e = { type, target, cancelable: true, preventDefault: () => (held = true), stopImmediatePropagation: () => (stop = true), ...more }
    for (const fn of [...(this.on.get(type) ?? [])]) if (!stop) fn(e)
    for (let el: El | null = target; el && !stop; el = el.up) el.dispatchEvent(new Event(type))
    return held
  }
}

let now = 0
function page(controls = FIGHT) {
  const win = new Win()
  let ordered = 0
  const touches = new Touches(win as Any, () => ordered++)
  touches.watch(controls)
  const heard: string[] = []
  const el = (q: string, name: string, events: string[]): El => {
    const e = new El(q)
    for (const t of events) e.addEventListener(t, () => heard.push(`${name} ${t}`))
    return e
  }
  const P = ['pointerdown', 'pointerup', 'pointercancel']
  const T = ['touchstart', 'touchend', 'touchcancel']
  const glass = new Map<number, El>()
  const list = (): Any => [...glass].map(([identifier, target]) => ({ identifier, target }))
  return {
    win, touches, heard, glass,
    orders: () => ordered,
    move: el(FIGHT.charge!, 'move', P), dodge: el(FIGHT.dodge!, 'dodge', P), block: el(FIGHT.guard!, 'block', P),
    stick: el(FIGHT.pad!, 'stick', T), punch: el(FIGHT.hold!, 'punch', T), order: el(BASE.order!, 'order', ['click']), look: new El('nothing'),
    down(id: number, target: El, x = 30, y = 25, at = (now += 1000)): void {
      const first = glass.size === 0
      win.send('pointerdown', target, { pointerId: 100 + id, pointerType: 'touch', isPrimary: first, button: 0, clientX: x, clientY: y, timeStamp: at })
      glass.set(id, target)
      win.send('touchstart', target, { touches: list(), changedTouches: [{ identifier: id, target, clientX: x, clientY: y }], targetTouches: [], timeStamp: at })
    },
    up(id: number, target = glass.get(id)!, o: { x?: number; y?: number; cancel?: boolean; at?: number } = {}): boolean {
      const at = o.at ?? (now += 100)
      win.send(o.cancel ? 'pointercancel' : 'pointerup', target, { pointerId: 100 + id, pointerType: 'touch', timeStamp: at })
      win.send('lostpointercapture', target, { pointerId: 100 + id, timeStamp: at })
      const began = glass.get(id)!
      glass.delete(id)
      return win.send(o.cancel ? 'touchcancel' : 'touchend', began, { touches: list(), targetTouches: list().filter((t: Any) => t.target === began), changedTouches: [{ identifier: id, target: began, clientX: o.x ?? 30, clientY: o.y ?? 25 }], timeStamp: at })
    },
    frames(k: number): void {
      for (let i = 0; i < k; i++) touches.frame()
    },
  }
}

test('stick, a charging move and Dodge under three fingers do not disturb each other', () => {
  const p = page()
  p.down(1, p.stick)
  p.down(2, p.move)
  p.down(3, p.dodge)
  p.frames(3)
  p.up(3)
  assert.equal(p.touches.fingers.holding('charge'), p.move)
  p.up(1)
  p.up(2)
  assert.deepEqual(p.heard, ['stick touchstart', 'move pointerdown', 'dodge pointerdown', 'dodge pointerup', 'stick touchend', 'move pointerup'])
  assert.equal(p.touches.fingers.held.length, 0)
  assert.deepEqual(p.move.captured, [102], 'the touch belongs to the button, not to the drawing in it')
})

test('a second finger on a charging move neither restarts nor throws it', () => {
  const p = page()
  p.down(1, p.move)
  p.down(2, p.move)
  p.up(2)
  assert.deepEqual(p.heard, ['move pointerdown'])
  p.up(1)
  assert.deepEqual(p.heard, ['move pointerdown', 'move pointerup'])
})

test('hold and let go: one throw with its charge; a cancelled touch throws nothing', () => {
  for (const cancel of [false, true]) {
    const p = page()
    const hold = new HoldCharge<string>()
    let thrown: number | null = null
    p.move.addEventListener('pointerdown', () => hold.down('slab'))
    p.move.addEventListener('pointerup', () => (thrown = hold.up('slab')?.charge ?? null))
    p.move.addEventListener('pointercancel', () => hold.cancel())
    p.down(1, p.stick)
    p.down(2, p.move)
    for (let t = 0; t < HOLD.tap + HOLD.full / 2; t += 1 / 60) hold.step(1 / 60, 'yes')
    p.down(3, p.move) // (the palm)
    p.up(3)
    assert.ok(hold.charging)
    p.up(2, p.move, { cancel })
    assert.equal(hold.id, null)
    if (cancel) assert.equal(thrown, null)
    else assert.ok(thrown! > 0.45 && thrown! < 0.6, `${thrown}`)
  }
})

test('a button drawn anew under the finger is let go of all the same', () => {
  const p = page()
  p.down(1, p.move)
  p.up(1, p.look)
  assert.deepEqual(p.heard, ['move pointerdown', 'move pointercancel'])
})

test('a finger nobody told us about: gone with the next touch event, or the next first finger', () => {
  const p = page()
  p.down(1, p.stick)
  p.down(2, p.block)
  p.frames(5)
  p.glass.delete(2)
  p.win.send('touchmove', p.stick, { touches: [{ identifier: 1 }], changedTouches: [] })
  assert.deepEqual(p.heard.slice(-1), ['block pointercancel'])
  p.glass.delete(1)
  p.down(3, p.move)
  assert.deepEqual(p.heard.slice(-2), ['stick touchcancel', 'move pointerdown'])
})

test('a tap on Block shorter than a frame guards for as long as it can parry', () => {
  for (const hz of [30, 60, 120]) {
    const p = page()
    p.down(1, p.block)
    p.up(1)
    let t = 0
    for (; p.heard.length < 2 && t < 1; t += 1 / hz) p.touches.frame(1 / hz)
    assert.deepEqual(p.heard, ['block pointerdown', 'block pointercancel'])
    assert.ok(t >= GUARD.parryWindow - 1e-9 && t < GUARD.parryWindow + 1.5 / hz, `${hz} Hz: up for ${t.toFixed(3)} s`)
  }
  const p = page()
  p.down(2, p.block)
  p.frames(12)
  p.up(2)
  assert.deepEqual(p.heard, ['block pointerdown', 'block pointerup'], 'a longer one lets go on the spot')
})

test('a tap on Block while a blow holds the world is kept until the game looks', () => {
  const p = page()
  p.down(1, p.block)
  p.up(1)
  for (let i = 0; i < 30; i++) p.touches.frame(1 / 60, true)
  assert.deepEqual(p.heard, ['block pointerdown'])
  p.frames(2)
  assert.deepEqual(p.heard, ['block pointerdown'], 'and has its whole window then')
  p.frames(10)
  assert.deepEqual(p.heard, ['block pointerdown', 'block pointercancel'])
})

test('what is pressed after a tap on Block is not done behind its guard', () => {
  for (const next of ['dodge', 'move', 'punch'] as const) {
    const p = page()
    p.down(1, p.block)
    p.up(1)
    p.frames(1)
    p.down(2, p[next])
    assert.ok(p.heard.includes('block pointercancel'), next)
  }
  const p = page()
  p.down(1, p.block)
  p.up(1)
  p.down(2, p.stick)
  assert.ok(!p.heard.includes('block pointercancel'), 'but one may walk')
})

test('Block tapped twice is two presses to the game, each with its own window', () => {
  const p = page()
  const edges: string[] = []
  let was = false
  let down = false
  p.block.addEventListener('pointerdown', () => (down = true))
  for (const t of ['pointerup', 'pointercancel']) p.block.addEventListener(t, () => (down = false))
  const look = (k: number): void => {
    for (let i = 0; i < k; i++) {
      p.touches.frame()
      if (down !== was) edges.push(down ? 'down' : 'up')
      was = down
    }
  }
  p.down(1, p.block)
  p.up(1)
  look(4)
  p.down(2, p.block)
  look(4)
  assert.deepEqual(edges, ['down', 'up', 'down'], 'seen up in between, or it is no new press')
  p.up(2)
  look(20)
  assert.deepEqual(edges, ['down', 'up', 'down', 'up'])
  assert.equal(p.touches.fingers.held.length, 0)
})

test('a tap on Dodge with a shaking thumb dodges once', () => {
  const p = page()
  p.down(1, p.dodge, 30, 25, 5000)
  p.up(1, p.dodge, { at: 5060 })
  p.down(2, p.dodge, 30, 25, 5090)
  p.up(2, p.dodge, { at: 5120 })
  assert.deepEqual(p.heard, ['dodge pointerdown', 'dodge pointerup'])
})

test('one of two thumbs leaves Punch: it is still held', () => {
  const p = page()
  p.down(1, p.punch)
  p.down(2, p.punch)
  p.up(1)
  assert.ok(p.punch.classes.has(DOWN))
  assert.ok(!p.heard.includes('punch touchend'))
  p.up(2)
  assert.equal(p.heard.slice(-1)[0], 'punch touchend')
  assert.ok(!p.punch.classes.has(DOWN))
})

test('another screen lets go of everything, and no listener is left', () => {
  const p = page()
  p.down(1, p.stick)
  p.down(2, p.move)
  p.down(3, p.block)
  p.up(3)
  p.touches.watch(null)
  assert.deepEqual([...p.heard.slice(-3)].sort(), ['block pointercancel', 'move pointercancel', 'stick touchcancel'])
  assert.equal(p.win.size, 0)
  p.up(2)
  assert.equal(p.touches.fingers.held.length, 0)
})

test('an order is given once, by any finger, and never by a cancelled or dragged one', () => {
  const p = page(BASE)
  p.down(1, p.look)
  p.down(2, p.order)
  assert.ok(p.order.classes.has(DOWN))
  assert.deepEqual(p.heard, [])
  assert.ok(p.up(2, p.order, { x: 48 }), 'the browser makes no click of its own')
  assert.deepEqual(p.heard, ['order click'])
  assert.equal(p.orders(), 1)
  assert.ok(!p.order.classes.has(DOWN))
  p.down(3, p.order)
  p.up(3, p.order, { x: 200 })
  p.down(4, p.order)
  p.up(4, p.order, { cancel: true })
  p.order.disabled = true
  p.down(5, p.order)
  p.up(5)
  assert.equal(p.orders(), 1)
})

test('only fights and the base are watched, and nothing of the walk there', () => {
  assert.equal(controlsIn('duel'), FIGHT)
  assert.equal(controlsIn('siege'), FIGHT)
  assert.equal(controlsIn('city'), BASE)
  for (const m of ['menu', 'visit', 'base', 'conquest']) assert.equal(controlsIn(m), null)
  assert.deepEqual(Object.keys(BASE).sort(), ['charge', 'order'])
  assert.equal(plugin.id, 'mobile-combat-touch-polish')
})

console.log(`${n} tests passed`)
