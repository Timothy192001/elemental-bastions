// The one-on-one HUD on a phone (Duel, Dojo, Practice), upright and sideways: no button lies on another or on the stamina,
// the fighters' part of the picture stays clear, no button is added, and a frame that changes nothing writes nothing.
// The boxes come from the same numbers as the CSS. In the built game, with real boxes:
// src/features/duel-footwork-camera/lab/hud-check.cjs
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PhoneHud } from '../src/features/duel-footwork-camera/phone-hud.ts'
import { DODGE, FREE, REACH, isUpright, phoneBoxes, phoneCss, type Box, type Phone } from '../src/features/duel-footwork-camera/phone-layout.ts'
import { Badge } from '../src/features/elemental-combo-chains/badge.ts'
import { ChargeBar } from '../src/features/hold-charge/bar.ts'

// ---- the page, as far as these need it: every write is counted -------------------------------------------------------

let writes = 0
class El {
  id = ''
  hidden = false
  parentElement: El | null = null
  readonly kids: El[] = []
  readonly names = new Set<string>()
  readonly found = new Map<string, El | null>()
  readonly dataset = new Proxy<Record<string, string>>({}, { set: (o, k, v) => (writes++, Reflect.set(o, k, v)) })
  readonly style = new Proxy<Record<string, unknown>>({ setProperty: () => void writes++ }, { set: (o, k, v) => (writes++, Reflect.set(o, k, v)) })
  readonly classList = {
    add: (n: string) => (writes++, void this.names.add(n)),
    remove: (...n: string[]) => (writes++, n.forEach((x) => this.names.delete(x))),
    contains: (n: string) => this.names.has(n),
    toggle: (n: string, on = !this.names.has(n)) => (writes++, on ? this.names.add(n) : this.names.delete(n), on),
  }
  readonly tag: string
  private words = ''
  constructor(tag: string) {
    this.tag = tag
  }
  get textContent(): string {
    return this.words
  }
  set textContent(v: string) {
    writes++
    this.words = v
  }
  set innerHTML(_: string) {
    writes++
  }
  set className(v: string) {
    writes++
    v.split(' ').forEach((n) => this.names.add(n))
  }
  setAttribute(): void {
    writes++
  }
  append(...kids: El[]): void {
    for (const k of kids) this.insertBefore(k, null)
  }
  appendChild(k: El): El {
    return this.insertBefore(k, null)
  }
  insertBefore(k: El, before: El | null): El {
    writes++
    k.remove()
    this.kids.splice(before ? this.kids.indexOf(before) : this.kids.length, 0, k)
    k.parentElement = this
    return k
  }
  remove(): void {
    const from = this.parentElement?.kids
    from?.splice(from.indexOf(this), 1)
    this.parentElement = null
  }
  querySelector(q: string): El | null {
    if (!this.found.has(q)) this.found.set(q, new El(q))
    return this.found.get(q)!
  }
  animate(): void {}
}

let body: El
let made: string[]
let byId: Map<string, El>
let asked = 0
beforeEach(() => {
  body = new El('body')
  made = []
  byId = new Map()
  writes = asked = 0
  vi.stubGlobal('document', {
    body,
    head: new El('head'),
    createElement: (tag: string) => (made.push(tag), new El(tag)),
    getElementById: (id: string) => (asked++, byId.get(id) ?? null),
  })
})
afterEach(() => vi.unstubAllGlobals())

const dom = (e: El): HTMLElement => e as unknown as HTMLElement
const count = (go: () => void): number => {
  const before = writes
  go()
  return writes - before
}

// ---- the layout ------------------------------------------------------------------------------------------------------

interface Rect { x: number; y: number; w: number; h: number }
interface Pad {
  PHONE_PAD: Record<string, Rect>
  phoneScale(w: number, h: number, hud?: number): number
}
/** The game's own ring of buttons, found by what it exports. */
async function pad(): Promise<Pad> {
  const files = import.meta.glob<Partial<Pad>>('../src/game/*-input.ts')
  for (const load of Object.values(files)) {
    const m = await load()
    if (m.PHONE_PAD && m.phoneScale) return m as Pad
  }
  throw new Error('no phone pad in src/game')
}

const notch = (w: number, h: number, long = 47): Phone => ({ w, h, inset: w < h ? { top: long, right: 0, bottom: 34, left: 0 } : { top: 0, right: long, bottom: 21, left: long } })
const bare = (w: number, h: number): Phone => ({ w, h, inset: { top: 0, right: 0, bottom: 0, left: 0 } })
const PHONES: [string, Phone][] = [
  ['390x844', notch(390, 844)],
  ['844x390', notch(844, 390)],
  ['390x844 without a notch', bare(390, 844)],
  ['844x390 without a notch', bare(844, 390)],
  ['360x780', bare(360, 780)],
  ['375x667', bare(375, 667)],
  ['430x932', notch(430, 932, 59)],
  ['667x375', bare(667, 375)],
  ['932x430', notch(932, 430, 59)],
  ['750x340, the browser with its bars', bare(750, 340)],
]

/** Everything to touch, and what it must stay clear of. */
async function boxesOf(p: Phone): Promise<{ moves: Record<string, Box>; free: Box; rest: ReturnType<typeof phoneBoxes>; u: number }> {
  const { PHONE_PAD, phoneScale } = await pad()
  const { inset } = p
  const u = phoneScale(p.w - inset.left - inset.right, p.h - inset.top - inset.bottom)
  const box = (r: Rect): Box => ({
    x: p.w - Math.max(4, inset.right) - (r.x + r.w / 2) * u,
    y: p.h - Math.max(4, inset.bottom) - (r.y + r.h / 2) * u,
    w: r.w * u,
    h: r.h * u,
  })
  const moves = Object.fromEntries(Object.entries({ ...PHONE_PAD, dodge: DODGE }).filter(([name]) => name !== 'free').map(([name, r]) => [name, box(r)]))
  return { moves, free: box(FREE), rest: phoneBoxes(p, u), u }
}
const meet = (a: Box, b: Box): boolean => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01

describe('the buttons of Practice and Duel on a phone', () => {
  it.each(PHONES)('%s: nothing lies on anything else', async (_name, p) => {
    const { moves, rest } = await boxesOf(p)
    expect(Object.keys(moves)).toHaveLength(10)
    const all = Object.entries({ ...moves, ...rest })
    const bad: string[] = []
    all.forEach(([a, x], i) => all.slice(i + 1).forEach(([b, y]) => void (meet(x, y) && bad.push(`${a} / ${b}`))))
    expect(bad).toEqual([])
  })

  it.each(PHONES)('%s: held, Break Free lies on nothing that is still there', async (_name, p) => {
    const { moves, free, rest } = await boxesOf(p)
    for (const [name, b] of Object.entries({ punch: moves.punch, jump: moves.jump, surge: rest.surge, line: rest.line, column: rest.column })) expect(meet(free, b), name).toBe(false)
  })

  it.each(PHONES)('%s: everything is on the screen, clear of the notch, and big enough for a thumb', async (_name, p) => {
    const { moves, free, rest } = await boxesOf(p)
    for (const [name, b] of Object.entries({ ...moves, free, ...rest })) {
      expect(b.x, name).toBeGreaterThanOrEqual(p.inset.left - 0.01)
      expect(b.x + b.w, name).toBeLessThanOrEqual(p.w - p.inset.right + 0.01)
      expect(b.y, name).toBeGreaterThanOrEqual(p.inset.top)
      expect(b.y + b.h, name).toBeLessThanOrEqual(p.h - p.inset.bottom + 0.01)
      if (name !== 'line' && name !== 'column') expect(Math.min(b.w, b.h), name).toBeGreaterThanOrEqual(44)
    }
    // (stamina can still be read)
    expect(rest.column.w).toBeGreaterThanOrEqual(110)
  })

  it.each(PHONES)('%s: the fighters have the middle to themselves', async (_name, p) => {
    const { moves, free, rest } = await boxesOf(p)
    // upright they stand on the middle line, over the ring; sideways left of it, down to the hero's feet
    const field = isUpright(p) ? { x: p.w * 0.43, y: p.h * 0.28, w: p.w * 0.14, h: p.h * 0.33 } : { x: p.w * 0.36, y: p.h * 0.28, w: p.w * 0.13, h: p.h * 0.5 }
    if (p.h < 700 && isUpright(p)) field.h = p.h * 0.28 // (a short phone: the ring reaches higher)
    for (const [name, b] of Object.entries({ ...moves, free, ...rest })) expect(meet(field, b), name).toBe(false)
  })

  it('still knows how far the ring reaches', async () => {
    const { PHONE_PAD } = await pad()
    const { m0, m1, m2, m4 } = PHONE_PAD
    expect(REACH).toEqual({ third: m2.x + m2.w / 2, second: m1.y + m1.h / 2, fifth: m4.y + m4.h / 2, all: m1.x + m1.w / 2 })
    expect(m0.x + m0.w / 2).toBeLessThan(256)
  })

  it('is written for one-on-one matches on a phone only, and makes no button', () => {
    const css = phoneCss().replace(/\/\*[^]*?\*\//g, '')
    const rules = css.split('}').map((r) => r.replace(/@media[^{]*\{/, '').split('{')[0].trim()).filter(Boolean)
    expect(rules.length).toBeGreaterThan(30)
    for (const r of rules) expect(r).toMatch(/^body\.eb-duel\.eb-phone\.ebe-ontouch/)
    expect(css.split('{').length).toBe(css.split('}').length)
    for (const v of [`--x:${DODGE.x}!`, `--w:${DODGE.w}!`, `--w:${FREE.w}!`]) expect(css).toContain(v)
    // (what the full gauge says is one word)
    expect(css).toMatch(/\.ebus-name\{display:none\}/)

    const hud = new PhoneHud()
    new ChargeBar()
    new Badge(dom(new El('div')), false)
    hud.update(1)
    expect(made).not.toContain('button')
  })

  it('uses the names of this game', () => {
    const old = new RegExp(['ava' + 'tar', 'be' + 'nd(er)?'].join('|'), 'i')
    expect(phoneCss()).not.toMatch(old)
  })
})

// ---- the page is written only when something changes -----------------------------------------------------------------

describe('a frame in which nothing changes writes nothing', () => {
  it('the Dojo mark', () => {
    const hud = new PhoneHud()
    expect(count(() => { for (let i = 0; i < 600; i++) hud.update(1 / 60) })).toBe(0)
    expect(asked).toBeLessThan(25) // (looked for now and then, not every frame)
    const dojo = new El('div')
    byId.set('ebj-dojo', dojo)
    expect(count(() => { for (let i = 0; i < 600; i++) hud.update(1 / 60) })).toBe(1)
    expect(body.names.has('ebfh-dojo')).toBe(true)
    dojo.hidden = true
    expect(count(() => { for (let i = 0; i < 60; i++) hud.update(1 / 60) })).toBe(1)
    expect(count(() => hud.leave())).toBe(0)
  })

  type View = Parameters<ChargeBar['update']>[1]
  const view = (on: boolean, level: number): View => ({ on, level, el: 'stone' }) as View

  it('the charge bar', () => {
    const bar = new ChargeBar()
    const host = new El('div')
    let looked = 0
    const hostOf = (): HTMLElement => (looked++, dom(host))
    expect(count(() => { for (let i = 0; i < 300; i++) bar.update(1 / 60, view(false, 0), hostOf, false) })).toBe(0)
    expect(looked).toBe(0)
    bar.update(1 / 60, view(true, 0.5), hostOf, false)
    expect(dom(host.kids[0])).toBe(bar.root)
    expect(count(() => { for (let i = 0; i < 300; i++) bar.update(1 / 60, view(true, 0.5), hostOf, false) })).toBe(0)
    // held at full, however long
    bar.update(1 / 60, view(true, 1), hostOf, false)
    expect(count(() => { for (let i = 0; i < 300; i++) bar.update(1 / 60, view(true, 1), hostOf, false) })).toBe(0)
    expect(looked).toBe(1)
    bar.hide()
    expect(count(() => bar.hide())).toBe(0)
  })

  it('on a phone the charge bar is a line of the stamina\'s own column', () => {
    body.names.add('ebe-ontouch')
    const host = new El('div')
    const column = host.querySelector('#ebe-hud:not([hidden]) .ebe-base')!
    const row = column.querySelector(':scope > .ebe-row')!
    column.append(row)
    const bar = new ChargeBar()
    bar.update(1 / 60, view(true, 0.2), () => dom(host), false)
    expect(column.kids.map(dom)).toEqual([bar.root, dom(row)])
    // in the city there is no such column
    bar.hide()
    const city = new El('div')
    city.found.set('#ebe-hud:not([hidden]) .ebe-base', null)
    bar.update(1 / 60, view(true, 0.2), () => dom(city), false)
    expect(city.kids.map(dom)).toEqual([bar.root])
  })

  it('the chain', () => {
    const badge = new Badge(dom(new El('div')), false)
    badge.link(2, 'Rising', 0xffaa00, true)
    expect(count(() => { for (let i = 0; i < 60; i++) badge.link(2, 'Rising', 0xffaa00, true) })).toBe(0)
    // the next link: its number and its mark
    expect(count(() => badge.link(3, 'Rising', 0xffaa00, true))).toBeLessThanOrEqual(3)
    badge.hide()
    expect(count(() => badge.hide())).toBe(0)
  })
})
