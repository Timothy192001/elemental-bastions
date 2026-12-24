// As much of a page as the stations' own code touches, for the tests in node: elements, classes, listeners with capture
// order, focus, timers that the test runs itself. Every listener is counted, so that a forgotten one shows.
type Fn = (e: any) => void
interface Heard { type: string; fn: Fn; capture: boolean }

export class FakeTarget {
  heard: Heard[] = []
  addEventListener(type: string, fn: Fn, o?: any): void {
    this.heard.push({ type, fn, capture: o === true || !!o?.capture })
  }
  removeEventListener(type: string, fn: Fn, o?: any): void {
    const capture = o === true || !!o?.capture
    const i = this.heard.findIndex((h) => h.type === type && h.fn === fn && h.capture === capture)
    if (i >= 0) this.heard.splice(i, 1)
  }
  /** Tells this target's own listeners; false once one of them stopped the event for all. */
  tell(e: any): boolean {
    for (const h of [...this.heard]) {
      if (h.type !== e.type) continue
      h.fn(e)
      if (e.ended) return false
    }
    return true
  }
}

export class FakeElement extends FakeTarget {
  tag: string
  parent: FakeElement | null = null
  children: any[] = []
  dataset: Record<string, string> = {}
  attrs: Record<string, string> = {}
  hidden = false
  id = ''
  type = ''
  value = ''
  checked = false
  focused = 0
  private classes = new Set<string>()
  private words = ''
  style = { props: {} as Record<string, string>, setProperty(k: string, v: string) { this.props[k] = v } }
  classList = {
    add: (c: string) => void this.classes.add(c),
    remove: (c: string) => void this.classes.delete(c),
    contains: (c: string) => this.classes.has(c),
  }
  constructor(tag: string) {
    super()
    this.tag = tag
  }
  get className(): string { return [...this.classes].join(' ') }
  set className(v: string) { this.classes = new Set(v.split(' ').filter(Boolean)) }
  get textContent(): string { return this.words + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') }
  set textContent(v: string) { this.children = []; this.words = v }
  get isConnected(): boolean { return this === page.body || this === page.head || !!this.parent?.isConnected }
  append(...c: any[]): void {
    for (const e of c) {
      if (e instanceof FakeElement) { e.remove(); e.parent = this }
      this.children.push(e)
    }
  }
  replaceChildren(...c: any[]): void {
    for (const e of [...this.children]) if (e instanceof FakeElement) e.remove()
    this.children = []
    this.append(...c)
  }
  remove(): void {
    if (!this.parent) return
    this.parent.children = this.parent.children.filter((c) => c !== this)
    this.parent = null
  }
  setAttribute(k: string, v: string): void { this.attrs[k] = v }
  getAttribute(k: string): string | null { return this.attrs[k] ?? null }
  focus(): void { this.focused++; page.document.activeElement = this }
  click(): void { this.tell({ type: 'click', target: this }) }
  dispatchEvent(e: any): boolean { return this.tell(e) }
  all(): FakeElement[] { return this.children.filter((c) => c instanceof FakeElement).flatMap((c) => [c, ...c.all()]) }
  /** `.a`, `tag`, `[data-x="y"]`, and one of them inside another. */
  querySelectorAll(q: string): FakeElement[] {
    const [first, ...rest] = q.split(' ')
    const got = this.all().filter((e) => e.is(first))
    return rest.length ? got.flatMap((e) => e.querySelectorAll(rest.join(' '))) : got
  }
  querySelector(q: string): FakeElement | null { return this.querySelectorAll(q)[0] ?? null }
  private is(q: string): boolean {
    if (q[0] === '.') return this.classes.has(q.slice(1))
    const data = /^\[data-([a-z-]+)="(.*)"\]$/.exec(q)
    return data ? this.dataset[data[1]] === data[2] : this.tag === q
  }
}

export interface FakePage {
  window: FakeTarget & Record<string, any>
  document: FakeTarget & Record<string, any>
  body: FakeElement
  head: FakeElement
  timers: Map<number, () => void>
}
export let page: FakePage

/** A fresh page in the globals. */
export function openPage(): FakePage {
  const timers = new Map<number, () => void>()
  let n = 0
  const set = (fn: () => void): number => { timers.set(++n, fn); return n }
  const clear = (i: number): void => void timers.delete(i)
  const window: any = new FakeTarget()
  const document: any = new FakeTarget()
  Object.assign(window, { setTimeout: set, clearTimeout: clear, setInterval: set, clearInterval: clear })
  const body = new FakeElement('body')
  const head = new FakeElement('head')
  Object.assign(document, {
    body, head, activeElement: null,
    createElement: (t: string) => new FakeElement(t),
    getElementById: (id: string) => [...body.all(), ...head.all()].find((e) => e.id === id) ?? null,
    querySelector: (q: string) => body.querySelector(q),
    querySelectorAll: (q: string) => body.querySelectorAll(q),
  })
  page = { window, document, body, head, timers }
  Object.assign(globalThis, { window, document })
  return page
}

/** A key as the browser tells it: the window's listeners in their order, then the document's. */
export function press(key: string, code = key): { taken: boolean } {
  const e: any = { type: 'keydown', key, code, ended: false, taken: false, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false,
    preventDefault() { e.taken = true }, stopPropagation() {}, stopImmediatePropagation() { e.ended = true } }
  if (page.window.tell(e)) page.document.tell(e)
  return e
}

/** Lets promises and microtasks run out. */
export const settled = (): Promise<void> => new Promise((go) => setTimeout(go, 0))
