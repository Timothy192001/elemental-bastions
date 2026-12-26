// The phone's HUD does not write to the page when nothing changed, and its drawers cover nothing that can still be pressed.
// The page's stylesheets have dozens of `:has()` rules, so writing `hidden` or a text again, even to what it was, works out
// the styles of the whole page: 4-6 ms a frame on a phone. Here every write is counted on a small stand-in page.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// ---- a page that keeps count ----

/** Every write to the page, and every question that has it laid out at once. */
const writes: string[] = []
const layouts: string[] = []
const observers = new Set<FakeObserver>()

interface Rec { type: string; target: El; attributeName: string | null; oldValue: string | null; addedNodes: El[]; removedNodes: El[] }

class FakeObserver {
  static calls = 0
  private queue: Rec[] = []
  private on: El | null = null
  private filter: string[] = []
  constructor(private readonly told: (r: Rec[]) => void) {}
  observe(on: El, o: { attributeFilter?: string[] }): void {
    this.on = on
    this.filter = o.attributeFilter ?? []
    observers.add(this)
  }
  disconnect(): void {
    this.queue = []
    observers.delete(this)
  }
  takeRecords(): Rec[] {
    return this.queue.splice(0)
  }
  note(r: Rec): void {
    if (this.on?.contains(r.target) && (r.type !== 'attributes' || this.filter.includes(r.attributeName!))) this.queue.push(r)
  }
  /** What a browser does once the script is through. */
  static deliver(): void {
    for (const o of [...observers]) {
      const q = o.takeRecords()
      if (q.length) o.told(q)
    }
  }
}
const note = (r: Partial<Rec> & { type: string; target: El }): void => {
  for (const o of observers) o.note({ attributeName: null, oldValue: null, addedNodes: [], removedNodes: [], ...r })
}

/** One compound selector: `tag.class[a=b]:not([hidden])`. */
function fits(e: El, sel: string): boolean {
  const nots = [...sel.matchAll(/:not\(([^)]*)\)/g)].map((m) => m[1])
  const s = sel.replace(/:not\([^)]*\)/g, '')
  const tag = /^[a-z][\w-]*/i.exec(s)?.[0]
  if (tag && e.tagName !== tag.toUpperCase()) return false
  for (const m of s.matchAll(/\.([\w-]+)/g)) if (!e.classList.contains(m[1])) return false
  for (const m of s.matchAll(/\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]/g)) if (m[2] === undefined ? !e.attrs.has(m[1]) : e.attrs.get(m[1]) !== m[2]) return false
  return nots.every((n) => !fits(e, n))
}
/** `a b`: b within a. */
function meets(e: El, sel: string): boolean {
  const parts = sel.trim().split(/\s+/)
  if (!fits(e, parts.pop()!)) return false
  for (let up = e.parentElement; parts.length && up; up = up.parentElement) if (fits(up, parts[parts.length - 1])) parts.pop()
  return !parts.length
}

class El {
  readonly nodeType: number = 1
  readonly tagName: string
  parentElement: El | null = null
  childNodes: El[] = []
  readonly attrs = new Map<string, string>()
  readonly heard = new Map<string, ((e: unknown) => void)[]>()
  scrollTop = 0
  words = ''
  constructor(tag: string) {
    this.tagName = tag.toUpperCase()
  }
  get children(): El[] {
    return this.childNodes.filter((c) => c.nodeType === 1)
  }
  setAttribute(k: string, v: string): void {
    writes.push(`${k}=${v} ${this.className}`)
    const oldValue = this.attrs.get(k) ?? null
    this.attrs.set(k, v)
    note({ type: 'attributes', target: this, attributeName: k, oldValue })
  }
  removeAttribute(k: string): void {
    writes.push(`-${k} ${this.className}`)
    const oldValue = this.attrs.get(k) ?? null
    this.attrs.delete(k)
    note({ type: 'attributes', target: this, attributeName: k, oldValue })
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null
  }
  hasAttribute(k: string): boolean {
    return this.attrs.has(k)
  }
  get className(): string {
    return this.attrs.get('class') ?? ''
  }
  set className(v: string) {
    this.setAttribute('class', v)
  }
  get id(): string {
    return this.attrs.get('id') ?? ''
  }
  set id(v: string) {
    this.setAttribute('id', v)
  }
  get hidden(): boolean {
    return this.attrs.has('hidden')
  }
  set hidden(on: boolean) {
    if (on) this.setAttribute('hidden', '')
    else this.removeAttribute('hidden')
  }
  get dataset(): Record<string, string | undefined> {
    return new Proxy({}, {
      get: (_, k) => this.attrs.get(`data-${String(k)}`),
      set: (_, k, v) => (this.setAttribute(`data-${String(k)}`, v), true),
    })
  }
  readonly classList = {
    contains: (c: string): boolean => this.className.split(/\s+/).includes(c),
    add: (...c: string[]): void => void (this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...c])].join(' ')),
    remove: (...c: string[]): void => void (this.className = this.className.split(/\s+/).filter((x) => x && !c.includes(x)).join(' ')),
    // counted even where a browser would see that there is nothing to do: the code should know that itself
    toggle: (c: string, on = !this.classList.contains(c)): boolean => {
      this.classList[on ? 'add' : 'remove'](c)
      return on
    },
  }
  get textContent(): string {
    return this.nodeType === 3 ? this.words : this.childNodes.map((c) => c.textContent).join('')
  }
  set textContent(v: string) {
    writes.push(`text=${v} ${this.className}`)
    const text = new Words(v)
    text.parentElement = this
    const removedNodes = this.childNodes
    this.childNodes = v ? [text] : []
    note({ type: 'childList', target: this, addedNodes: this.childNodes, removedNodes })
  }
  set innerHTML(html: string) {
    writes.push(`html ${this.className}`)
    this.childNodes = []
    let at: El = this
    for (const m of html.matchAll(/<\/([\w-]+)>|<([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g)) {
      if (m[1]) at = at.parentElement!
      else {
        const e = m[2] ? new El(m[2]) : new Words(m[5])
        for (const a of (m[3] ?? '').matchAll(/([\w-]+)(?:="([^"]*)")?/g)) e.attrs.set(a[1], a[2] ?? '')
        e.parentElement = at
        at.childNodes.push(e)
        if (m[2] && !m[4]) at = e
      }
    }
  }
  append(...list: El[]): void {
    for (const c of list) {
      c.parentElement = this
      this.childNodes.push(c)
      writes.push(`+${c.className}`)
      note({ type: 'childList', target: this, addedNodes: [c] })
    }
  }
  prepend(c: El): void {
    this.append(c)
    this.childNodes.unshift(this.childNodes.pop()!)
  }
  appendChild(c: El): El {
    this.append(c)
    return c
  }
  replaceChildren(...list: El[]): void {
    this.childNodes = []
    this.append(...list)
  }
  remove(): void {
    const up = this.parentElement
    if (!up) return
    up.childNodes = up.childNodes.filter((c) => c !== this)
    this.parentElement = null
    note({ type: 'childList', target: up, removedNodes: [this] })
  }
  get isConnected(): boolean {
    return page.contains(this)
  }
  contains(e: El | null): boolean {
    for (let up = e; up; up = up.parentElement) if (up === this) return true
    return false
  }
  matches(sel: string): boolean {
    return sel.split(',').some((s) => meets(this, s))
  }
  closest(sel: string): El | null {
    for (let up: El | null = this; up; up = up.parentElement) if (up.matches(sel)) return up
    return null
  }
  querySelectorAll(sel: string): El[] {
    return this.children.flatMap((c) => [...(c.matches(sel) ? [c] : []), ...c.querySelectorAll(sel)])
  }
  querySelector(sel: string): El | null {
    return this.querySelectorAll(sel)[0] ?? null
  }
  addEventListener(type: string, f: (e: unknown) => void): void {
    this.heard.set(type, [...(this.heard.get(type) ?? []), f])
  }
  removeEventListener(): void {}
  blur(): void {}
  getClientRects(): object[] {
    layouts.push(this.className)
    for (let up: El | null = this; up; up = up.parentElement) if (up.hidden) return []
    return [{}]
  }
  click(): void {
    const e = { target: this, detail: 0, stopPropagation() {}, preventDefault() {} }
    for (let up: El | null = this; up; up = up.parentElement) for (const f of up.heard.get('click') ?? []) f(e)
  }
}
class Words extends El {
  override readonly nodeType = 3
  constructor(v: string) {
    super('#text')
    this.words = v
  }
}

const page = new El('html')
const head = new El('head')
const body = new El('body')
page.append(head, body)
const heard = new Map<string, Set<(e: unknown) => void>>()
const hear = (type: string, f: (e: unknown) => void): void => void heard.set(type, (heard.get(type) ?? new Set()).add(f))
const unhear = (type: string, f: (e: unknown) => void): void => void heard.get(type)?.delete(f)
const fire = (type: string, e: unknown = {}): void => heard.get(type)?.forEach((f) => f(e))
let wide = 390
const win = {
  addEventListener: hear,
  removeEventListener: unhear,
}
vi.stubGlobal('document', {
  head, body, defaultView: win,
  createElement: (t: string) => new El(t),
  querySelector: (s: string) => page.querySelector(s),
  // (the hint's one long selector, by what it means)
  querySelectorAll: (s: string) => (s.startsWith(':is([role="dialog"]') ? page.querySelectorAll('[role=dialog],[aria-modal=true],.ebod-drawer').filter((e) => !e.classList.contains('ebct-root') && !e.hidden) : page.querySelectorAll(s)),
  getElementById: (id: string) => page.querySelector(`[id="${id}"]`),
  addEventListener: hear,
  removeEventListener: unhear,
})
vi.stubGlobal('window', win)
vi.stubGlobal('addEventListener', hear)
vi.stubGlobal('removeEventListener', unhear)
vi.stubGlobal('MutationObserver', FakeObserver)
vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }))
vi.stubGlobal('requestAnimationFrame', (f: () => void) => (f(), 0))
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
vi.stubGlobal('location', { search: '?qa=1' })
Object.defineProperty(globalThis, 'innerWidth', { configurable: true, get: () => (layouts.push('innerWidth'), wide) })

const { CityHudOrganizer } = await import('../src/features/city-hud-clean/organizer.ts')
const { STYLE_ID } = await import('../src/features/city-hud-clean/styles.ts')
const { OrdersDrawer } = await import('../src/features/orders-drawer/drawer.ts')
const { overRaid } = await import('../src/features/orders-drawer/fronts.ts')
const { TILES } = await import('../src/features/orders-drawer/rules.ts')
const { CSS: ORDERS_CSS } = await import('../src/features/orders-drawer/styles.ts')
const { Thumbs } = await import('../src/features/mobile-first-run-polish/thumbs.ts')
const { default: firstRun } = await import('../src/features/mobile-first-run-polish/register.ts')
const { default: guard } = await import('../src/features/performance-guard/register.ts')

afterAll(() => {
  vi.unstubAllGlobals()
  delete (globalThis as { innerWidth?: number }).innerWidth
})

const el = (cls: string, words = '', tag = 'button', attrs: Record<string, string> = {}): El => {
  const e = new El(tag)
  if (cls) e.className = cls
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  if (words) e.textContent = words
  return e
}
const calm = (): void => {
  FakeObserver.deliver()
  writes.length = layouts.length = 0
}

/** The walkable base's page, as far as the menu knows it. */
function base() {
  const root = el('ebct-root', '', 'div', { role: 'dialog' })
  const top = el('ebct-top', '', 'div')
  const views = el('ebct-views', '', 'div')
  const defend = el('', 'Defend', 'button', { 'data-do': 'defend', 'aria-pressed': 'false' })
  views.append(defend)
  top.append(el('', '‹ Leave', 'button', { 'data-do': 'leave' }), el('', 'Slatehold Yard', 'h2'), views, el('', 'Build', 'button', { 'data-do': 'build', 'aria-pressed': 'false' }))
  const quests = el('ebdq-pill')
  const count = el('', '0/4', 'em')
  quests.append(el('', 'Quests', 'b'), count)
  const prompt = el('ebwk-prompt', 'Enter')
  root.append(top, quests, prompt)
  body.append(root)
  return { root, top, defend, quests, count, prompt }
}

beforeEach(() => {
  body.childNodes = []
  head.childNodes = []
  body.className = 'eb-phone'
  wide = 390
  calm()
})

describe('nothing is written on a frame like the last', () => {
  it('the base menu: a sync writes nothing, and what others write again does not wake it', () => {
    const at = base()
    const org = new CityHudOrganizer(document)
    org.sync(true)
    calm()
    const look = vi.spyOn(org, 'refresh')
    for (let i = 0; i < 60; i++) {
      // (what the base's own code and its features do every frame)
      at.quests.hidden = false
      at.defend.setAttribute('aria-pressed', 'false')
      at.prompt.textContent = 'Enter'
      writes.length = 0
      FakeObserver.deliver()
      expect(writes).toEqual([])
    }
    expect(look).not.toHaveBeenCalled()
    org.sync(true)
    org.sync(true)
    expect(writes).toEqual([])

    // a real change is seen at once: another button, another view, the raid
    const emotes = el('ebem-open', '', 'button', { 'aria-label': 'Emotes' })
    at.root.append(emotes)
    FakeObserver.deliver()
    expect(emotes.getAttribute('data-ebhc-hidden')).toBe('1')
    at.root.classList.add('ebct-defend')
    FakeObserver.deliver()
    expect(at.root.classList.contains('ebhc-active')).toBe(false)
    expect(at.top.querySelector('.eb-hud-menu-btn')!.hidden).toBe(true)
    look.mockClear()
    FakeObserver.deliver()
    expect(look, 'its own writes do not wake it').not.toHaveBeenCalled()
    org.dispose()
  })

  it('the open base menu is drawn anew only when a tile changed, and stays where it was scrolled to', () => {
    const at = base()
    const org = new CityHudOrganizer(document)
    org.sync(true)
    org.setOpen(true)
    const list = at.root.querySelector('.ebhc-body')!
    const tile = (): El => list.querySelectorAll('.ebhc-tile').find((t) => t.textContent.includes('Quests'))!
    const was = tile()
    expect(was.querySelector('.ebhc-tile-text')!.textContent).toBe('Quests 0/4')
    calm()
    org.sync(true)
    at.count.textContent = '0/4'
    FakeObserver.deliver()
    expect(tile()).toBe(was)
    list.scrollTop = 120
    at.count.textContent = '1/4'
    FakeObserver.deliver()
    expect(tile().querySelector('.ebhc-tile-text')!.textContent).toBe('Quests 1/4')
    expect(list.scrollTop).toBe(120)
    org.dispose()
  })

  it('the Orders drawer, shut and open', () => {
    let standing: 'hold' | 'rally' = 'hold'
    const opened: boolean[] = []
    const drawer = new OrdersDrawer('ebod-raid', {
      tiles: TILES.raid, standing: () => standing, give: () => null, press() {}, opened: (on) => opened.push(on),
      chips: () => [{ id: 'brace', label: 'Brace gate', pressed: false }, { id: 'mend', label: 'Mend wall' }],
    })
    const root = drawer.root as unknown as El
    drawer.update(1)
    for (const open of [false, true]) {
      drawer.toggle(open)
      drawer.update(0.2)
      calm()
      for (let i = 0; i < 60; i++) drawer.update(1 / 60)
      expect(writes, open ? 'open' : 'shut').toEqual([])
    }
    standing = 'rally'
    drawer.update(0.2)
    expect(root.querySelector('.ebod-open small')!.textContent).toBe('Rally')
    expect(root.querySelector('[data-id=rally]')!.getAttribute('aria-pressed')).toBe('true')
    for (let i = 0; i < 10; i++) drawer.update(1)
    expect(drawer.isOpen, 'it shuts by itself').toBe(false)
    expect(opened).toEqual([true, false])
  })

  it('the raid: the page is not searched every frame, and it says when the drawer is open', () => {
    const { root } = base()
    const theirs = el('ebwd', '', 'div')
    root.append(theirs)
    const raid = { walls: { hud: { root: theirs }, order: null }, raid: { over: false }, order() {} }
    const laid = overRaid(raid as unknown as Parameters<typeof overRaid>[0])!
    laid.update(1)
    calm()
    const search = vi.spyOn(document, 'querySelector')
    for (let i = 0; i < 60; i++) laid.update(1 / 60)
    expect(writes).toEqual([])
    expect(search.mock.calls.length).toBeLessThan(10)
    search.mockRestore()
    laid.key('KeyQ')
    expect(root.classList.contains('ebod-out')).toBe(true)
    laid.key('KeyQ')
    expect(root.classList.contains('ebod-out')).toBe(false)
    raid.raid.over = true
    laid.update(1 / 60)
    expect((laid.drawer.root as unknown as El).hidden, 'over: away in the same frame').toBe(true)
    laid.key('KeyQ')
    laid.dispose()
    expect(root.className).not.toMatch(/ebod/)
  })

  it('the thumbs step aside once, and the page is not measured while a thumb walks', () => {
    const thumbs = new Thumbs(body as unknown as HTMLElement, 'fight', true)
    calm()
    for (let i = 0; i < 5; i++) thumbs.aside(false)
    thumbs.show(false)
    expect(writes).toEqual([])
    for (let i = 0; i < 5; i++) thumbs.aside(true)
    expect(writes).toHaveLength(1)
    thumbs.dispose()

    const hud = el('', '', 'div')
    body.append(hud)
    const drawer = el('ebod-drawer', '', 'div')
    drawer.hidden = true
    body.append(drawer)
    const at = { x: 0, z: 0 }
    const ctx = { mode: 'siege', phase: 'play', paused: false, hud, player: () => at, hook: () => null } as unknown as Parameters<NonNullable<typeof firstRun.update>>[0]
    const off = firstRun.mount(ctx)
    firstRun.onModeChange!(ctx, 'siege', 'menu')
    for (let i = 0; i < 6; i++) firstRun.update!(ctx, 0.2)
    const hint = hud.querySelector('.ebfr')!
    expect(hint.classList.contains('on')).toBe(true)
    calm()
    const move = (x: number): void => fire('touchmove', { touches: [{ clientX: x }] })
    for (let i = 0; i < 20; i++) {
      move(60)
      firstRun.update!(ctx, 0.2)
    }
    expect(writes).toEqual([])
    expect(layouts, 'neither the width nor a hidden drawer is measured').toEqual([])
    // the Orders drawer comes down over it: it steps aside, and comes back
    drawer.hidden = false
    firstRun.update!(ctx, 0.2)
    expect(hint.hidden).toBe(true)
    drawer.hidden = true
    firstRun.update!(ctx, 0.2)
    expect(hint.hidden).toBe(false)
    // turned on its side, the left thumb's half is a wider one
    wide = 844
    fire('resize')
    move(300)
    at.x = 2
    firstRun.update!(ctx, 0.2)
    expect(hint.classList.contains('on'), 'walked with the thumb: learned').toBe(false)
    if (typeof off === 'function') off()
  })

  it('the performance readout', () => {
    const bar = el('ebqa', '', 'div')
    body.append(bar)
    let step = 0
    const hooks: Record<string, () => object> = {
      perfInfo: () => ({ tier: 'medium', mode: 'auto', pixelRatio: 1, frames: { step, steps: 4, shadowEvery: 1, share: 1, capped: 0 } }),
      lookInfo: () => ({ shadows: { drawn: true } }),
    }
    const ctx = { mode: 'siege', hook: (n: string) => hooks[n]() } as unknown as Parameters<NonNullable<typeof guard.update>>[0]
    const off = guard.mount(ctx)
    guard.update!(ctx, 1)
    calm()
    for (let i = 0; i < 10; i++) guard.update!(ctx, 1)
    expect(writes).toEqual([])
    step = 1
    guard.update!(ctx, 1)
    expect(bar.classList.contains('ebpr-down')).toBe(true)
    expect(writes).toHaveLength(2)
    if (typeof off === 'function') off()
  })
})

// ---- the layout, as far as the rules say it (measured in the built game: 390x844 and 844x390) ----

/** The body of the first rule with this selector. */
const rule = (css: string, selector: string): string => {
  const found = css.split('}').map((r) => r.trim()).find((r) => r.startsWith(`${selector}{`))
  expect(found, selector).toBeTruthy()
  return found!.slice(selector.length + 1)
}

describe('the drawers on a phone', () => {
  const menuCss = (): string => {
    base()
    const org = new CityHudOrganizer(document)
    org.sync(true)
    const css = page.querySelector(`[id="${STYLE_ID}"]`)!.textContent.replace(/\s*([{};:,])\s*/g, '$1')
    org.dispose()
    return css
  }

  it('fit both ways up, with small buttons a finger can hit in no more than two rows', () => {
    const [, most, edge] = /width:min\((\d+)px,calc\(100vw - (\d+)px\)\)/.exec(rule(ORDERS_CSS, '.ebod-drawer'))!.map(Number)
    const least = Number(/minmax\((\d+)px,1fr\)/.exec(rule(ORDERS_CSS, 'body.eb-phone .ebod-raid .ebod-more'))![1])
    expect(Number(/min-height:(\d+)px/.exec(rule(ORDERS_CSS, '.ebod .ebod-chip'))![1])).toBeGreaterThanOrEqual(44)
    for (const w of [390, 844]) {
      const drawer = Math.min(most, w - edge)
      expect(drawer).toBeLessThanOrEqual(w)
      // (8 px and a line on each side, 6 px between two)
      const inRow = Math.floor((drawer - 18 + 6) / (least + 6))
      expect(Math.ceil(9 / inRow), `nine small buttons at ${w}`).toBeLessThanOrEqual(2)
    }
    const css = menuCss()
    for (const s of ['.eb-hud-menu-btn', '.ebhc-close', '.ebhc-tile']) expect(Number(/min-height:(\d+)px/.exec(rule(css, s))![1]), s).toBeGreaterThanOrEqual(44)
    expect(css).toContain('width:min(368px,90vw)')
    expect(css).toMatch(/@media \(max-height:480px\) and \(orientation:landscape\)\{\.ebhc-drawer\{width:min\(500px,66vw\)/)
  })

  it('what an open drawer covers cannot be pressed beside it', () => {
    const hides = [...ORDERS_CSS.matchAll(/([^{}]*\.ebod-out[^{}]*)\{visibility:hidden(?:!important)?\}/g)].map((m) => m[1]).join(' ')
    for (const s of ['.ebwd-throws', '.ebut-leap', '.ebcw-state', '.ebsx-row', '.ebus-gauge']) expect(hides, s).toContain(s)
  })

  it('no style of the fights waits on `:has()`, and nothing is blurred over a moving picture', () => {
    const inFights = ORDERS_CSS.split('\n').filter((l) => l.includes(':has(') && !l.includes('.ebst-root'))
    expect(inFights).toEqual([])
    const css = menuCss()
    expect(css).not.toContain(':has(')
    expect(css).toMatch(/@media \(pointer:coarse\)\{\.ebhc-backdrop\{backdrop-filter:none/)
  })

  it('no button is added to the page: one Menu in the base, one Orders in a fight', () => {
    const at = base()
    const before = at.root.querySelectorAll('button').length
    const org = new CityHudOrganizer(document)
    org.sync(true)
    expect(at.root.querySelectorAll('button').filter((b) => !b.closest('.ebhc-backdrop'))).toHaveLength(before + 1)
    org.dispose()
    const { root } = new OrdersDrawer('ebod-siege', { tiles: TILES.attack, standing: () => null, give: () => null, chips: () => [], press() {} })
    expect((root as unknown as El).children.filter((c) => c.tagName === 'BUTTON')).toHaveLength(1)
    expect((root as unknown as El).querySelector('.ebod-drawer')!.hidden).toBe(true)
  })
})
