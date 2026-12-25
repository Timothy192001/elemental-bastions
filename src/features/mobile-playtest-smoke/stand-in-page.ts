// A page small enough to live in plain node, for one question: what does a plugin put on it, and does it take all of that
// away again? It counts listeners (window, document, any element), timers
// and the elements that are left. It lays nothing out and draws nothing: how things look is `lab/playtest.cjs`'s to say.

type Listener = unknown

/** Listeners still on, over the whole page, by event name. The same function added twice for one event counts once. */
export class Tally {
  private readonly on = new Map<object, Map<string, Set<Listener>>>()

  add(target: object, type: string, fn: Listener, capture: boolean): void {
    if (!fn) return
    const key = `${type}${capture ? '!' : ''}`
    let of = this.on.get(target)
    if (!of) this.on.set(target, (of = new Map()))
    let set = of.get(key)
    if (!set) of.set(key, (set = new Set()))
    set.add(fn)
  }

  remove(target: object, type: string, fn: Listener, capture: boolean): void {
    this.on.get(target)?.get(`${type}${capture ? '!' : ''}`)?.delete(fn)
  }

  /** `['keydown!', 'resize']`: what is still listened for on the targets `keep` lets through. */
  left(keep: (target: object) => boolean): string[] {
    const out: string[] = []
    for (const [target, of] of this.on) if (keep(target)) for (const [type, set] of of) for (let i = 0; i < set.size; i++) out.push(type)
    return out.sort()
  }
}

type Options = boolean | { capture?: boolean; once?: boolean; signal?: AbortSignal } | undefined
const captures = (o: Options): boolean => (typeof o === 'object' ? !!o.capture : !!o)

class Target {
  readonly tally: Tally
  constructor(tally: Tally) {
    this.tally = tally
  }
  addEventListener(type: string, fn: Listener, o?: Options): void {
    this.tally.add(this, type, fn, captures(o))
    if (typeof o === 'object') o.signal?.addEventListener('abort', () => this.tally.remove(this, type, fn, captures(o)))
  }
  removeEventListener(type: string, fn: Listener, o?: Options): void {
    this.tally.remove(this, type, fn, captures(o))
  }
  dispatchEvent(): boolean {
    return true
  }
}

/** Anything asked of it is there and does nothing: a canvas's context. */
function hollow(): unknown {
  const self: unknown = new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'data' ? new Uint8ClampedArray(4 * 512 * 512) : k === 'width' ? 8 : self),
    apply: () => self,
    set: () => true,
  })
  return self
}

export class StandInElement extends Target {
  readonly tagName: string
  readonly children: StandInElement[] = []
  readonly dataset: Record<string, string> = {}
  readonly attributes = new Map<string, string>()
  readonly style: Record<string, unknown>
  parentElement: StandInElement | null = null
  id = ''
  className = ''
  textContent = ''
  hidden = false
  disabled = false
  title = ''
  width = 300
  height = 150
  private readonly found = new Map<string, StandInElement>()

  constructor(tally: Tally, tag: string) {
    super(tally)
    this.tagName = tag.toUpperCase()
    const held: Record<string, unknown> = {}
    this.style = new Proxy(held, { get: (t, k: string) => (k in t ? t[k] : /Property$/.test(k) ? () => '' : '') })
  }

  get classList() {
    const names = () => this.className.split(/\s+/).filter(Boolean)
    const put = (n: string[]) => void (this.className = [...new Set(n)].join(' '))
    return {
      add: (...n: string[]) => put([...names(), ...n]),
      remove: (...n: string[]) => put(names().filter((x) => !n.includes(x))),
      contains: (n: string) => names().includes(n),
      toggle: (n: string, on = !names().includes(n)) => (put(on ? [...names(), n] : names().filter((x) => x !== n)), on),
    }
  }
  get childNodes() { return this.children }
  get firstChild() { return this.children[0] ?? null }
  get firstElementChild() { return this.children[0] ?? null }
  get lastElementChild() { return this.children[this.children.length - 1] ?? null }
  get childElementCount() { return this.children.length }
  get parentNode() { return this.parentElement }
  get nextElementSibling() { return null }
  get isConnected(): boolean { return this.tagName === 'HTML' || !!this.parentElement?.isConnected }
  get offsetWidth() { return 0 }
  get offsetHeight() { return 0 }
  get clientWidth() { return 0 }
  get clientHeight() { return 0 }
  set innerHTML(_: string) { this.replaceChildren() }
  get innerHTML() { return '' }

  private at(i: number, nodes: unknown[]): void {
    for (const n of nodes) if (n instanceof StandInElement) {
      n.remove()
      this.children.splice(Math.min(i++, this.children.length), 0, n)
      n.parentElement = this
    }
  }
  append(...n: unknown[]): void { this.at(this.children.length, n) }
  prepend(...n: unknown[]): void { this.at(0, n) }
  appendChild<T>(n: T): T { this.append(n); return n }
  insertBefore<T>(n: T, before: unknown): T { this.at(before ? this.children.indexOf(before as StandInElement) : this.children.length, [n]); return n }
  removeChild<T>(n: T): T { (n as unknown as StandInElement).remove(); return n }
  replaceChildren(...n: unknown[]): void { for (const c of [...this.children]) c.remove(); this.append(...n) }
  before(...n: unknown[]): void { this.parentElement?.at(this.parentElement.children.indexOf(this), n) }
  after(...n: unknown[]): void { this.parentElement?.at(this.parentElement.children.indexOf(this) + 1, n) }
  replaceWith(...n: unknown[]): void { this.before(...n); this.remove() }
  insertAdjacentElement(_where: string, n: unknown): void { this.append(n) }
  insertAdjacentHTML(): void {}
  remove(): void {
    const p = this.parentElement
    if (p) p.children.splice(p.children.indexOf(this), 1)
    this.parentElement = null
  }
  setAttribute(k: string, v: string): void { this.attributes.set(k, String(v)); if (k === 'id') this.id = v; if (k === 'class') this.className = v }
  getAttribute(k: string): string | null { return this.attributes.get(k) ?? null }
  hasAttribute(k: string): boolean { return this.attributes.has(k) }
  removeAttribute(k: string): void { this.attributes.delete(k) }
  toggleAttribute(k: string, on = !this.attributes.has(k)): boolean { if (on) this.attributes.set(k, ''); else this.attributes.delete(k); return on }
  contains(n: unknown): boolean { return n === this || this.children.some((c) => c.contains(n)) }
  closest(): null { return null }
  matches(): boolean { return false }
  /** Text put in with `innerHTML` is not read: a piece asked for by a selector is made there and then, loose. */
  querySelector(sel: string): StandInElement {
    let e = this.found.get(sel)
    if (!e) this.found.set(sel, (e = new StandInElement(this.tally, 'div')))
    return e
  }
  querySelectorAll(): StandInElement[] { return [] }
  getElementsByTagName(): StandInElement[] { return [] }
  getElementsByClassName(): StandInElement[] { return [] }
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } }
  getContext(): unknown { return hollow() }
  toDataURL(): string { return '' }
  focus(): void {}
  blur(): void {}
  click(): void {}
  animate() { return { cancel() {}, finish() {}, finished: Promise.resolve(), onfinish: null } }
}

export interface StandInPage {
  readonly tally: Tally
  readonly body: StandInElement
  readonly head: StandInElement
  readonly hud: StandInElement
  /** Everything on the page now, as short names (`button.ebxx-go`, `div.ebxx > button`). */
  elements(): string[]
  /** The buttons among them that nothing hides (`hidden` on one of them or on what holds it). */
  buttons(): string[]
  /** What is still listened for on what outlives a plugin: the window, the document and every element on the page. */
  listeners(): string[]
  timers(): number
  /** Gives node its own globals back. */
  close(): void
}

/** The page's globals, until `close`. */
export function openPage(): StandInPage {
  const tally = new Tally()
  const make = (tag: string) => new StandInElement(tally, tag)
  const html = make('html')
  const head = make('head')
  const body = make('body')
  const hud = make('div')
  hud.id = 'hud'
  html.append(head, body)
  body.append(hud)
  body.dataset.state = 'menu'
  const win = new Target(tally)
  const doc = new Target(tally)
  const all = (e: StandInElement = html): StandInElement[] => [e, ...e.children.flatMap((c) => all(c))]
  const name = (e: StandInElement) => `${e.tagName.toLowerCase()}${e.id && `#${e.id}`}${e.className && `.${e.className.trim().replace(/\s+/g, '.')}`}`
  const full = (e: StandInElement) => (!e.id && !e.className && e.parentElement ? `${name(e.parentElement)} > ` : '') + name(e)
  const hidden = (e: StandInElement): boolean => e.hidden || (!!e.parentElement && hidden(e.parentElement))
  const byId = (id: string) => all().find((e) => e.id === id) ?? null
  Object.assign(doc, {
    documentElement: html, head, body, hidden: false, visibilityState: 'visible', activeElement: null, pointerLockElement: null,
    createElement: make, createElementNS: (_: string, t: string) => make(t), createTextNode: (t: string) => Object.assign(make('#text'), { textContent: t }),
    createDocumentFragment: () => make('#fragment'), getElementById: byId,
    querySelector: (s: string) => (s === 'body' ? body : s === 'head' ? head : /^#[\w-]+$/.test(s) ? byId(s.slice(1)) : null), querySelectorAll: () => [],
    getElementsByClassName: (c: string) => all().filter((e) => e.classList.contains(c)),
  })
  const kept = new Map<string, string>()
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, String(v)), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear(), key: () => null, length: 0 }
  const running = new Set<unknown>()
  const { setInterval: every, clearInterval: stop } = globalThis
  const globals: Record<string, unknown> = {
    window: globalThis, document: doc, localStorage: store, sessionStorage: store, location: { search: '', href: 'http://localhost/', pathname: '/', hash: '' },
    innerWidth: 844, innerHeight: 390, devicePixelRatio: 2, matchMedia: () => Object.assign(new Target(tally), { matches: true }),
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), dispatchEvent: () => true,
    requestAnimationFrame: () => 0, cancelAnimationFrame: () => {}, getComputedStyle: () => ({ getPropertyValue: () => '' }),
    HTMLElement: StandInElement, HTMLButtonElement: StandInElement, HTMLCanvasElement: StandInElement, HTMLInputElement: StandInElement, Element: StandInElement, Node: StandInElement,
    MutationObserver: class { observe() {} disconnect() {} takeRecords() { return [] } }, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    WebGL2RenderingContext: class {},
    setInterval: (...a: Parameters<typeof every>) => { const id = every(...a); running.add(id); return id },
    clearInterval: (id: Parameters<typeof stop>[0]) => { running.delete(id); stop(id) },
  }
  const were = new Map<string, PropertyDescriptor | undefined>()
  for (const [k, value] of Object.entries(globals)) {
    were.set(k, Object.getOwnPropertyDescriptor(globalThis, k))
    Object.defineProperty(globalThis, k, { value, configurable: true, writable: true })
  }
  return {
    tally, body, head, hud,
    elements: () => all().map(full).sort(),
    buttons: () => all().filter((e) => e.tagName === 'BUTTON' && !hidden(e)).map(full).sort(),
    listeners: () => tally.left((t) => !(t instanceof StandInElement) || t.isConnected),
    timers: () => running.size,
    close() {
      for (const id of running) stop(id as Parameters<typeof stop>[0])
      for (const [k, d] of were) if (d) Object.defineProperty(globalThis, k, d); else delete (globalThis as unknown as Record<string, unknown>)[k]
    },
  }
}
