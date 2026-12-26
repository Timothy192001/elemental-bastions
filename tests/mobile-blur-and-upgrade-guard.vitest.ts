// Two faults of a phone: a window that loses the focus while a thumb is on the glass (the duel's controls are let go with a
// touchcancel of our own, and the hint for the first match read a list it did not have), and a double tap that paid for two
// upgrades. The real listeners and the real base screen on a small stand-in for the page. The sound mixer's part of the same
// change is a check in the built game: src/features/city-sound-mixer/lab/check.cjs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// ---- a small page -------------------------------------------------------------------------------------------------------

type Heard = (e: any) => void // eslint-disable-line @typescript-eslint/no-explicit-any
interface Sent { type: string; target: Node_; touches?: unknown; [more: string]: unknown }

/** Listeners as a browser has them: the window's own first (capture), then the target and all round it. */
class Listens {
  private readonly on: { type: string; fn: Heard; capture: boolean }[] = []
  addEventListener(type: string, fn: Heard, o?: boolean | { capture?: boolean }): void {
    this.on.push({ type, fn, capture: typeof o === 'object' ? !!o.capture : !!o })
  }
  removeEventListener(type: string, fn: Heard): void {
    const i = this.on.findIndex((l) => l.type === type && l.fn === fn)
    if (i >= 0) this.on.splice(i, 1)
  }
  count(type: string): number {
    return this.on.filter((l) => l.type === type).length
  }
  hear(e: { type: string }, capture?: boolean): void {
    for (const l of [...this.on]) if (l.type === e.type && (capture === undefined || l.capture === capture)) l.fn(e)
  }
}

class Node_ extends Listens {
  readonly tagName: string
  readonly attrs = new Map<string, string>()
  readonly dataset: Record<string, string> = {}
  readonly style: Record<string, unknown> = { setProperty() {} }
  parent: Node_ | null = null
  kids: (Node_ | string)[] = []
  className = ''
  id = ''
  type = ''
  hidden = false
  disabled = false
  tabIndex = 0
  scrollTop = 0
  isConnected = true
  constructor(tag = 'div') {
    super()
    this.tagName = tag.toUpperCase()
  }
  readonly classList = {
    add: (c: string) => void (this.className = [...new Set([...this.className.split(' ').filter(Boolean), c])].join(' ')),
    remove: (c: string) => void (this.className = this.className.split(' ').filter((x) => x !== c).join(' ')),
    contains: (c: string) => this.className.split(' ').includes(c),
    toggle: (c: string, on: boolean) => (on ? this.classList.add(c) : this.classList.remove(c)),
  }
  setAttribute(k: string, v: string): void { this.attrs.set(k, v) }
  getAttribute(k: string): string | null { return this.attrs.get(k) ?? null }
  removeAttribute(k: string): void { this.attrs.delete(k) }
  toggleAttribute(k: string, on: boolean): void { if (on) this.attrs.set(k, ''); else this.attrs.delete(k) }
  get childNodes(): (Node_ | string)[] { return [...this.kids] }
  get textContent(): string { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join('') }
  set textContent(v: string) { this.kids = v ? [v] : [] }
  get innerHTML(): string { return this.kids.map((k) => (typeof k === 'string' ? k : `<${k.tagName} ${k.className} ${JSON.stringify(k.dataset)} ${k.disabled}>${k.innerHTML}`)).join('') }
  set innerHTML(_: string) { this.kids = [] }
  append(...all: (Node_ | string)[]): void {
    for (const k of all) {
      if (k instanceof Node_) {
        k.remove()
        k.parent = this
      }
      this.kids.push(k)
    }
  }
  prepend(...all: (Node_ | string)[]): void {
    const { kids } = this
    this.kids = []
    this.append(...all)
    this.kids.push(...kids)
  }
  replaceChildren(...all: (Node_ | string)[]): void {
    this.kids = []
    this.append(...all)
  }
  remove(): void {
    if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this)
    this.parent = null
  }
  all(): Node_[] { return this.kids.flatMap((k) => (k instanceof Node_ ? [k, ...k.all()] : [])) }
  matches(sel: string): boolean {
    if (sel === '[data-act]') return 'act' in this.dataset
    return sel.split(',').some((s) => {
      const last = s.trim().split(/\s+/).pop()!
      return last[0] === '#' ? this.id === last.slice(1) : last[0] === '.' ? this.classList.contains(last.slice(1)) : this.tagName === last.toUpperCase()
    })
  }
  closest(sel: string): Node_ | null { return this.matches(sel) ? this : (this.parent?.closest(sel) ?? null) }
  querySelector(sel: string): Node_ | null { return this.all().find((e) => e.matches(sel)) ?? null }
  querySelectorAll(): Node_[] { return [] }
  contains(e: unknown): boolean { return e === this || this.all().includes(e as Node_) }
  focus(): void {}
  setPointerCapture(): void {}
  getClientRects(): unknown[] { return [] }
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 60, bottom: 60, width: 60, height: 60 } }
  /** As the browser: what a listener throws is told to the window and stops nobody. */
  dispatchEvent(e: { type: string }): boolean {
    const sent = { type: e.type } as Sent
    for (const k in e) sent[k] = (e as Sent)[k]
    for (const k of ['touches', 'targetTouches', 'changedTouches', 'pointerId']) if (k in e) sent[k] = (e as Sent)[k]
    send(this, sent)
    return true
  }
}

const win = new Listens()
const body = new Node_('body')
const doc = Object.assign(new Listens(), {
  body, head: new Node_('head'), documentElement: new Node_('html'), activeElement: null, pointerLockElement: null, hidden: false,
  createElement: (tag: string) => new Node_(tag),
  createElementNS: (_: string, tag: string) => new Node_(tag),
  getElementById: (id: string) => body.all().find((e) => e.id === id) ?? null,
  querySelector: (s: string) => body.querySelector(s),
  querySelectorAll: () => [],
})
/** What listeners have thrown. */
let thrown: string[] = []

function send(target: Node_, e: Partial<Sent>): void {
  let stop = false
  const sent = { cancelable: true, timeStamp: clock, preventDefault() {}, stopPropagation: () => (stop = true), stopImmediatePropagation: () => (stop = true), ...e, target }
  const safely = (on: Listens, capture?: boolean): void => {
    if (stop) return
    try {
      on.hear(sent as unknown as { type: string }, capture)
    } catch (err) {
      thrown.push((err as Error).message)
    }
  }
  safely(win, true)
  for (let el: Node_ | null = target; el; el = el.parent) safely(el)
  safely(win, false)
}
/** An event of the window's or the document's own. */
const tell = (on: Listens, type: string): void => {
  try {
    on.hear({ type })
  } catch (err) {
    thrown.push((err as Error).message)
  }
}

let clock = 1000
const disk = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) })
vi.stubGlobal('document', doc)
vi.stubGlobal('window', win)
vi.stubGlobal('addEventListener', win.addEventListener.bind(win))
vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win))
vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
vi.stubGlobal('requestAnimationFrame', () => 0)
vi.stubGlobal('Element', Node_)
vi.stubGlobal('HTMLElement', Node_)
vi.stubGlobal('HTMLButtonElement', Node_)
vi.stubGlobal('CSS', { escape: (s: string) => s })
vi.stubGlobal('innerWidth', 844)
vi.stubGlobal('innerHeight', 390)

const { default: firstRun } = await import('../src/features/mobile-first-run-polish/register.ts')
const { HINT } = await import('../src/features/mobile-first-run-polish/rules.ts')
const { default: steady } = await import('../src/features/mobile-combat-touch-polish/register.ts')
const { createBaseScreen } = await import('../src/bases/integration/stage2/screen.ts')
const { loadProfile } = await import('../src/bases/integration/stage2/profile.ts')
const { upgrade } = await import('../src/bases/integration/stage2/rules.ts')
const { getUpgradeCost } = await import('../src/bases/economy/upgrades/index.ts')

type Ctx = Parameters<NonNullable<typeof firstRun.update>>[0]

beforeEach(() => {
  body.kids = []
  disk.clear()
  thrown = []
  clock = 1000
  doc.hidden = false
})

// ---- the window loses the focus in a duel --------------------------------------------------------------------------------

describe('a duel on a phone whose window loses the focus', () => {
  const place = { x: 0, z: 0 }
  const ctx = { mode: 'duel', phase: 'play', paused: false, hud: new Node_(), player: () => place, hook: () => null } as unknown as Ctx
  let stick: Node_
  let punch: Node_
  let off: (() => void)[]
  const glass = new Map<number, { identifier: number; target: Node_; clientX: number; clientY: number }>()

  const down = (id: number, target: Node_, x: number): void => {
    const t = { identifier: id, target, clientX: x, clientY: 300 }
    glass.set(id, t)
    clock += 400
    send(target, { type: 'touchstart', touches: [...glass.values()], targetTouches: [t], changedTouches: [t] })
  }
  /** Looks of the hint while the hero goes `step` metres between two of them. */
  const looks = (n: number, step: number): void => {
    for (let i = 0; i < n; i++) {
      place.x += step
      firstRun.update!(ctx, HINT.look)
    }
  }
  const learned = (): boolean => JSON.parse(disk.get(HINT.key) ?? '{"fight":0}').fight === HINT.showings

  beforeEach(() => {
    glass.clear()
    place.x = 0
    stick = Object.assign(new Node_(), { id: 'stick' })
    punch = Object.assign(new Node_('button'), { id: 'btn-attack' })
    const touch = Object.assign(new Node_(), { id: 'touch' })
    touch.append(stick, punch)
    body.append(touch)
    off = [firstRun, steady].map((f) => f.mount!(ctx) as () => void)
    for (const f of [firstRun, steady]) f.onModeChange!(ctx, 'duel')
  })
  afterEach(() => {
    for (const f of off) f()
  })

  for (const [name, away] of [
    ['blur', () => tell(win, 'blur')],
    ['visibilitychange', () => {
      doc.hidden = true
      tell(doc, 'visibilitychange')
    }],
  ] as const) {
    it(`${name}: every control is let go of, and nothing throws`, () => {
      const heard: string[] = []
      for (const [n, el] of [['stick', stick], ['punch', punch]] as const) el.addEventListener('touchcancel', (e) => heard.push(`${n} ${e.changedTouches[0].identifier} ${e.touches.length} ${e.targetTouches.length}`))
      down(1, stick, 90)
      down(2, punch, 780)
      expect(punch.classList.contains('ebtp-down')).toBe(true)
      away()
      expect(thrown).toEqual([])
      expect(heard, 'told once each, with the lists a browser sends').toEqual(['stick 1 0 0', 'punch 2 0 0'])
      expect(punch.classList.contains('ebtp-down')).toBe(false)
      away()
      expect(heard.length, 'nothing is held any more').toBe(2)
    })

    it(`${name}: the hint no longer takes the hero's steps for the thumb's`, () => {
      looks(4, 0)
      // (a finger beside every control: nobody else lets go of it)
      down(1, body, 90)
      away()
      looks(6, 0.6)
      expect(learned()).toBe(false)
      down(2, body, 90)
      looks(6, 0.6)
      expect(learned(), 'a thumb that is there counts again').toBe(true)
    })
  }

  it('a touchcancel without any list is nobody on the glass', () => {
    looks(4, 0)
    down(1, body, 90)
    send(stick, { type: 'touchcancel' })
    expect(thrown).toEqual([])
    looks(6, 0.6)
    expect(learned()).toBe(false)
  })

  it('a touchcancel of the browser\'s own lets go of that finger only', () => {
    let cancels = 0
    stick.addEventListener('touchcancel', () => cancels++)
    down(1, stick, 90)
    down(2, punch, 780)
    const gone = glass.get(2)!
    glass.delete(2)
    send(punch, { type: 'touchcancel', touches: [...glass.values()], targetTouches: [], changedTouches: [gone] })
    expect(thrown).toEqual([])
    expect([cancels, punch.classList.contains('ebtp-down')]).toEqual([0, false])
    tell(win, 'blur')
    expect(cancels).toBe(1)
  })

  it('one lost finger is told of with the others still on the glass', () => {
    const left: number[] = []
    punch.addEventListener('touchcancel', (e) => left.push(...[...e.touches].map((t: { identifier: number }) => t.identifier)))
    down(1, stick, 90)
    down(2, punch, 780)
    glass.delete(2)
    send(stick, { type: 'touchmove', touches: [...glass.values()], targetTouches: [...glass.values()], changedTouches: [...glass.values()] })
    expect(thrown).toEqual([])
    expect(left).toEqual([1])
  })

  it('leaves no listener behind', () => {
    for (const f of off) f()
    off = []
    for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'blur', 'resize', 'pagehide']) expect(win.count(t), t).toBe(0)
    expect(doc.count('visibilitychange')).toBe(0)
  })
})

// ---- a double tap on Upgrade ---------------------------------------------------------------------------------------------

describe('a double tap on Upgrade', () => {
  let p = loadProfile(0)
  let asked = 0
  let base: ReturnType<typeof createBaseScreen>
  const find = (act: string): Node_ => body.all().find((e) => e.dataset.act === act)!
  /** A finger on the button that is there now, `ms` after the last tap. */
  const tap = (act: string, ms: number): void => {
    clock += ms
    const b = find(act)
    if (!b.disabled) send(b, { type: 'click' })
  }

  beforeEach(() => {
    p = loadProfile(0)
    p = { ...p, wallet: { ...p.wallet, gold: 90000, essence: 90000 }, levels: { ...p.levels, 'citadel-vault': 5 } }
    asked = 0
    base = createBaseScreen({
      view: () => ({ profile: p, faction: 'stone', shards: 0 }),
      act(a) {
        asked++
        if (a.do === 'upgrade') p = upgrade(p, a.id)
        base.refresh('Upgraded.')
      },
      onClose() {},
      covered: () => false,
      reduceMotion: () => true,
    })
    base.open('upgrades')
  })
  afterEach(() => base.destroy())

  it('pays once, though the button has been drawn anew in between', () => {
    const { gold, essence } = p.wallet
    const level = p.levels['outer-walls']
    const cost = getUpgradeCost('outer-walls', level + 1)!
    const first = find('upgrade:outer-walls')
    tap('upgrade:outer-walls', 0)
    expect(find('upgrade:outer-walls')).not.toBe(first)
    for (const ms of [40, 160, 240]) tap('upgrade:outer-walls', ms) // (40, 200 and 440 ms after it)
    expect(p.levels['outer-walls']).toBe(level + 1)
    expect([gold - p.wallet.gold, essence - p.wallet.essence]).toEqual([cost.gold, cost.essence])
    expect(asked).toBe(1)
  })

  it('a second upgrade that is meant works after 0.45 s', () => {
    const level = p.levels['outer-walls']
    tap('upgrade:outer-walls', 0)
    tap('upgrade:outer-walls', 451)
    tap('upgrade:outer-walls', 451)
    expect(p.levels['outer-walls']).toBe(level + 3)
  })

  it('each button rests for itself', () => {
    const { 'outer-walls': walls, 'elemental-turrets': turrets } = p.levels
    tap('upgrade:outer-walls', 0)
    tap('upgrade:elemental-turrets', 100)
    tap('upgrade:outer-walls', 100)
    expect([p.levels['outer-walls'], p.levels['elemental-turrets']]).toEqual([walls + 1, turrets + 1])
  })

  it('a press that paid nothing makes no button wait', () => {
    base.open('grounds')
    tap('enter:army', 0)
    tap('enter:army', 100)
    expect(asked).toBe(2)
  })
})
