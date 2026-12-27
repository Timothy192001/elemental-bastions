// Clean HUD and orders: Retreat and Focus Target on real sieges, the tray's two pages and the base's menu on a small
// stand-in page, and what a frame leaves for the garbage collector. In the built game: src/features/clean-hud-orders/lab.
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as YUKA from 'yuka'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { EXTRAS, giveExtra, stands, tileNow, weakest, type Give, type Given } from '../src/features/clean-hud-orders/rules.ts'
import { CSS } from '../src/features/clean-hud-orders/styles.ts'

// ---- a siege ----

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 3 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
function siege(): SiegeMatch {
  const m = new SiegeMatch({
    seed: 3, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['e', 'f'].map(men), wallLevel: 1, turretLevel: 1,
    player: 'attacker', trophies: { attack: 0, defend: 0 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  m.begin()
  run(m, 0.1)
  return m
}
function run(m: SiegeMatch, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / 30) {
    m.step(1 / 30)
    m.events.length = 0
  }
}
const giver = (m: SiegeMatch): Give => (command) => {
  const r = m.command({ command })
  return r.ok ? null : r.reason
}
const given = (g: Given | string): Given => {
  expect(typeof g, String(g)).toBe('object')
  return g as Given
}
/** where the squads were told to end up, on average */
const ends = (m: SiegeMatch): number => {
  const z = [...m.commander.plans.values()].map((p) => p.end.z)
  return z.reduce((a, b) => a + b, 0) / z.length
}
const middle = (m: SiegeMatch): number => {
  const z = [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => b.q.members[0].z)
  return z.reduce((a, b) => a + b, 0) / z.length
}

describe('orders of an attack', () => {
  it('Retreat goes all the way back, further than Hold Line, and gives nothing up', () => {
    const m = siege()
    m.command({ command: 'attack-wall' })
    run(m, 14)
    const front = middle(m)
    const rally = m.commander.ground.rally
    m.command({ command: 'regroup' })
    const hold = ends(m)
    expect(giveExtra(m, 'retreat', giver(m)), 'the siege has it cool down with Hold Line').toBe('cooldown')
    expect(m.commander.ground.rally).toBe(rally)
    run(m, 4.2)
    const g = given(giveExtra(m, 'retreat', giver(m)))
    expect(ends(m)).toBeLessThan(hold - 5)
    expect(m.commander.ground.rally, 'Hold Line gathers where it did').toBe(rally)
    expect(m.result, 'nobody gives the siege up').toBeNull()
    run(m, 12)
    expect(middle(m)).toBeLessThan(front - 10)
    expect(m.stage).toBe('outer')
    expect(stands(m, g)).toBe(true)
    run(m, 4)
    m.command({ command: 'attack-wall' })
    expect(stands(m, g), 'until another order is given').toBe(false)
    expect(tileNow(m)).toBe('charge')
  })

  it('Focus Target: one turret for all, and the most worn wall once no turret stands', () => {
    const m = siege()
    const g = given(giveExtra(m, 'focus', giver(m)))
    const targets = new Set([...m.commander.orders.values()].map((o) => `${o.target?.kind}:${o.target?.id}`))
    expect(targets.size).toBe(1)
    expect([...targets][0]).toMatch(/^turret:/)
    expect(stands(m, g)).toBe(true)

    const part = m.walls.parts.find((p) => m.sectionShare(m.ground.field.lanes.right.goal) === p.hp / p.maxHp && p.id !== 'war-gate')!
    part.hp = part.maxHp * 0.3
    const worn = weakest(m)!
    expect(m.sectionShare(worn)).toBeCloseTo(0.3)
    for (const t of m.turrets.turrets) t.hp = 0
    given(giveExtra(m, 'focus', giver(m)))
    for (const o of m.commander.orders.values()) expect(o.target).toEqual({ kind: 'section', id: worn })
    expect(weakest({ ground: m.ground, sectionShare: () => 0 })).toBeNull()
  })

  it('inside the walls: back to the gate court, or the plaza and then the heart of the base', () => {
    // (as much of a breached siege as the rules look at)
    const unit = (id: string, side = 'attacker') => ({ id, side, soldiers: 4, order: 'auto' })
    const zone = (id: string, open = true) => ({ id, open })
    const inner = { result: null, units: [unit('a'), unit('b'), unit('x', 'defender')], zones: [zone('gate-court'), zone('plaza'), zone('barracks'), zone('forge'), zone('citadel', false)] }
    const m = { stage: 'inner', inner } as unknown as SiegeMatch
    const orders = (): string => inner.units.map((u) => u.order).join(' ')
    const none: Give = () => 'not asked'
    given(giveExtra(m, 'retreat', none))
    expect(orders()).toBe('gate-court gate-court auto')
    const g = given(giveExtra(m, 'focus', none))
    expect(orders()).toBe('plaza plaza auto')
    inner.zones[4].open = true
    expect(stands(m, g)).toBe(true)
    expect(orders(), 'on to the heart by itself').toBe('core core auto')
    for (const u of inner.units) u.order = 'auto'
    expect(stands(m, g)).toBe(false)
    inner.units.length = 0
    expect(giveExtra(m, 'focus', none)).toBe('No squad left to order.')
    expect(giveExtra({ stage: 'closed' } as SiegeMatch, 'focus', none)).toBe('Not now.')
  })
})

// ---- a page ----

const writes: string[] = []
/** `tag.class[a=b]`, compounds and descendants. */
const fits = (e: El, s: string): boolean => {
  const tag = /^[a-z]\w*/.exec(s)?.[0]
  if (tag && e.tag !== tag) return false
  for (const m of s.matchAll(/\.([\w-]+)/g)) if (!e.classList.contains(m[1])) return false
  for (const m of s.matchAll(/\[([\w-]+)(?:="?([^"\]]*)"?)?\]/g)) if (m[2] === undefined ? !e.attrs.has(m[1]) : e.attrs.get(m[1]) !== m[2]) return false
  return true
}
class El {
  parentElement: El | null = null
  kids: El[] = []
  own = ''
  readonly attrs = new Map<string, string>()
  readonly heard = new Map<string, ((e: unknown) => void)[]>()
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string): void {
    writes.push(`${k}=${v}`)
    this.attrs.set(k, v)
  }
  removeAttribute(k: string): void {
    this.attrs.delete(k)
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null
  }
  get className(): string {
    return this.attrs.get('class') ?? ''
  }
  set className(v: string) {
    this.setAttribute('class', v)
  }
  get hidden(): boolean {
    return this.attrs.has('hidden')
  }
  set hidden(on: boolean) {
    if (on) this.setAttribute('hidden', '')
    else this.removeAttribute('hidden')
  }
  readonly dataset = new Proxy({}, {
    get: (_, k) => this.attrs.get(`data-${String(k)}`),
    set: (_, k, v) => (this.setAttribute(`data-${String(k)}`, v), true),
  }) as Record<string, string>
  readonly classList = {
    contains: (c: string): boolean => this.className.split(' ').includes(c),
    add: (...c: string[]): void => void (this.className = [...new Set([...this.className.split(' '), ...c])].join(' ').trim()),
    remove: (...c: string[]): void => void (this.className = this.className.split(' ').filter((x) => !c.includes(x)).join(' ')),
    toggle: (c: string, on: boolean): void => this.classList[on ? 'add' : 'remove'](c),
  }
  get textContent(): string {
    return this.own + this.kids.map((k) => k.textContent).join('')
  }
  set textContent(v: string) {
    writes.push(`text=${v}`)
    this.kids = []
    this.own = v
  }
  set innerHTML(html: string) {
    writes.push('html')
    this.kids = []
    let at: El = this
    for (const m of html.matchAll(/<\/[\w-]+>|<([\w-]+)([^>]*?)(\/?)>|([^<]+)/g)) {
      if (m[4]) at.own += m[4]
      else if (!m[1]) at = at.parentElement!
      else {
        const e = new El(m[1])
        for (const a of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) e.attrs.set(a[1], a[2] ?? '')
        at.append(e)
        if (!m[3]) at = e
      }
    }
  }
  append(...list: El[]): void {
    for (const e of list) {
      e.parentElement = this
      this.kids.push(e)
    }
  }
  remove(): void {
    const up = this.parentElement
    if (up) up.kids = up.kids.filter((k) => k !== this)
    this.parentElement = null
  }
  contains(e: El | null): boolean {
    for (; e; e = e.parentElement) if (e === this) return true
    return false
  }
  get isConnected(): boolean {
    return page.contains(this)
  }
  checkVisibility(): boolean {
    for (let e: El | null = this; e; e = e.parentElement) if (e.hidden) return false
    return true
  }
  matches(sel: string): boolean {
    const parts = sel.match(/(?:"[^"]*"|[^ ])+/g) ?? []
    if (!fits(this, parts.pop()!)) return false
    for (let up = this.parentElement; up && parts.length; up = up.parentElement) if (fits(up, parts[parts.length - 1])) parts.pop()
    return !parts.length
  }
  closest(sel: string): El | null {
    for (let e: El | null = this; e; e = e.parentElement) if (sel.split(', ').some((s) => e!.matches(s))) return e
    return null
  }
  querySelectorAll(sel: string): El[] {
    return this.kids.flatMap((k) => [...(k.matches(sel) ? [k] : []), ...k.querySelectorAll(sel)])
  }
  querySelector(sel: string): El | null {
    return this.querySelectorAll(sel)[0] ?? null
  }
  addEventListener(type: string, f: (e: unknown) => void): void {
    this.heard.set(type, [...(this.heard.get(type) ?? []), f])
  }
  removeEventListener(type: string, f: (e: unknown) => void): void {
    this.heard.set(type, (this.heard.get(type) ?? []).filter((g) => g !== f))
  }
  fire(type: string, e: object = {}): void {
    const all = { target: this, detail: 0, button: 0, pointerId: 1, clientX: 0, clientY: 0, ...e }
    for (let up: El | null = this; up; up = up.parentElement) for (const f of up.heard.get(type) ?? []) f(all)
  }
  click(): void {
    this.fire('click')
  }
  tap(slide = 0): void {
    this.fire('pointerdown')
    this.fire('pointerup', { clientX: slide })
  }
  focus(): void {
    focused = this
  }
}
let focused: El | null = null
const page = new El('body')
const el = (cls: string, words = '', attrs: Record<string, string> = {}, ...kids: El[]): El => {
  const e = new El('button')
  if (cls) e.className = cls
  e.own = words
  for (const k in attrs) e.attrs.set(k, attrs[k])
  e.append(...kids)
  return e
}
const keys = new Set<(e: unknown) => void>()
vi.stubGlobal('HTMLElement', El)
vi.stubGlobal('document', {
  head: page, createElement: (t: string) => new El(t),
  querySelector: (s: string) => page.querySelector(s),
  querySelectorAll: (s: string) => (s.startsWith('[aria-modal') ? page.querySelectorAll('[aria-modal=true]').filter((e) => !e.hidden && !e.classList.contains('ebct-root')) : page.querySelectorAll(s)),
})
vi.stubGlobal('window', {
  addEventListener: (_: string, f: (e: unknown) => void) => keys.add(f), removeEventListener: (_: string, f: (e: unknown) => void) => keys.delete(f),
})
const { default: plugin } = await import('../src/features/clean-hud-orders/register.ts')
afterAll(() => void vi.unstubAllGlobals())

/** True: the feature kept the key to itself. */
const press = (code: string): boolean => {
  let mine = false
  for (const f of keys) f({ code, target: page, preventDefault() {}, stopImmediatePropagation: () => (mine = true) })
  return mine
}

/** The Orders button and its tray as `orders-drawer` lays them, with what other features put in. */
function drawer(cls: string) {
  const tile = (id: string, name: string): El => el('ebod-tile', '', { 'data-id': id, 'aria-pressed': 'false' }, Object.assign(new El('b'), { own: name }))
  const state = new El('small')
  const opener = el('ebod-open', '', { 'aria-expanded': 'false' }, state)
  const tiles = el('ebod-tiles', '', {}, tile('charge', 'Charge'), tile('hold', 'Hold Line'), tile('flank', 'Flank'), tile('rally', 'Rally'))
  const note = el('ebod-note')
  const tray = el('ebod-drawer', '', { hidden: '' }, tiles, el('ebod-more'), note)
  opener.addEventListener('click', () => {
    tray.hidden = !tray.hidden
    note.own = ''
  })
  const root = el(`ebod ${cls}`, '', {}, opener, tray)
  return { root, opener, state, tray, tiles, note, tile: (id: string): El => tiles.querySelector(`[data-id=${id}]`)!, ours: (id: string): El => tiles.querySelector(`[data-order=${id}]`)! }
}

/** The siege's own HUD with its order wheel. */
function hud(m: SiegeMatch, d: ReturnType<typeof drawer>): void {
  const wheel = el('ebsg-wheel', '', { hidden: '' })
  const order = el('ebsg-order')
  const mid = el('ebsg-mid')
  order.addEventListener('click', () => (wheel.hidden = !wheel.hidden))
  const spoke = (name: string, command: 'regroup' | 'focus-turrets'): El => {
    const b = el('', '', { 'aria-label': name })
    b.addEventListener('click', () => {
      const r = m.command({ command })
      if (r.ok) wheel.hidden = true
      else mid.own = 'Not ready yet.'
    })
    return b
  }
  wheel.append(el('ebsg-ring', '', {}, spoke('Regroup', 'regroup'), spoke('Focus Turrets', 'focus-turrets')), mid)
  page.append(el('ebsg-root', '', {}, d.root, order, wheel))
}

const game = { mode: 'menu', paused: false, match: null as SiegeMatch | null, hook: () => game.match }
const ctx = game as unknown as Parameters<NonNullable<typeof plugin.update>>[0]
const frame = (dt = 0.2): void => plugin.update!(ctx, dt)
let off: (() => void) | void
beforeEach(() => {
  off?.()
  page.kids = []
  Object.assign(game, { mode: 'menu', paused: false, match: null })
  off = plugin.mount!(ctx)
})

describe('the Orders tray', () => {
  it('an attack: Retreat and Focus Target, given with a tap or a key, and the tray shuts', () => {
    const m = siege()
    const d = drawer('ebod-siege')
    hud(m, d)
    Object.assign(game, { mode: 'siege', match: m })
    frame()
    expect(d.tiles.querySelectorAll('.ebho-order').map((b) => b.textContent)).toEqual(EXTRAS.map((x) => x.name + x.does))
    expect(press('Digit6'), 'shut: the number is a move of the hero').toBe(false)

    d.tile('charge').setAttribute('aria-pressed', 'true')
    d.state.own = 'Charge'
    d.opener.click()
    frame()
    d.ours('focus').tap(40)
    expect(d.tray.hidden, 'a finger that slides off is no tap').toBe(false)
    d.ours('focus').tap()
    expect(d.tray.hidden, 'an order given shuts the tray').toBe(true)
    expect(d.state.textContent).toBe('Focus Target')
    expect(d.ours('focus').getAttribute('aria-pressed')).toBe('true')
    expect(d.tile('charge').getAttribute('aria-pressed')).toBe('false')
    frame()
    writes.length = 0
    for (let i = 0; i < 30; i++) frame(1 / 60)
    expect(writes, 'nothing is written on a frame like the last').toEqual([])

    // refused: it stays open and says why
    d.opener.click()
    d.ours('focus').click()
    expect(d.tray.hidden).toBe(false)
    expect(d.note.textContent).toBe('Not ready yet.')
    expect(press('Digit5')).toBe(true)
    expect(d.tray.hidden).toBe(true)
    expect(d.state.textContent).toBe('Retreat')
    expect(d.ours('focus').getAttribute('aria-pressed')).toBe('false')

    // Charge again: to the tray it stood all the while, so it writes nothing itself, and we light it
    m.command({ command: 'attack-wall' })
    frame()
    expect(d.state.textContent).toBe('Charge')
    expect(d.tile('charge').getAttribute('aria-pressed')).toBe('true')
    expect(d.ours('retreat').getAttribute('aria-pressed')).toBe('false')

    d.opener.click()
    Object.assign(game, { paused: true })
    expect(press('Digit5')).toBe(false)
  })

  it('an order of the tray’s own that it knows of itself is left to it', () => {
    const m = siege()
    const d = drawer('ebod-siege')
    hud(m, d)
    Object.assign(game, { mode: 'siege', match: m })
    frame()
    d.tile('charge').setAttribute('aria-pressed', 'true')
    d.state.own = 'Charge'
    d.opener.click()
    d.ours('retreat').tap()
    expect(d.state.textContent).toBe('Retreat')
    // Flank: the tray writes that by itself, before we look
    m.command({ command: 'flank-left' })
    d.tile('flank').setAttribute('aria-pressed', 'true')
    d.state.own = 'Flank'
    frame()
    expect(d.state.textContent).toBe('Flank')
    expect(d.tile('charge').getAttribute('aria-pressed')).toBe('false')
    expect(d.ours('retreat').getAttribute('aria-pressed')).toBe('false')
  })

  it('the raid: everything but the orders is one tap away, and it opens with the orders again', () => {
    const d = drawer('ebod-raid')
    page.append(d.root)
    game.mode = 'city'
    frame()
    expect(d.tiles.querySelectorAll('.ebho-order')).toEqual([])
    const more = d.tiles.querySelector('.ebho-more')!
    d.opener.click()
    frame()
    more.tap()
    expect(d.root.classList.contains('ebho-2')).toBe(true)
    expect(more.textContent).toBe('Orders')
    expect(more.getAttribute('aria-expanded')).toBe('true')
    more.tap()
    expect(d.root.classList.contains('ebho-2')).toBe(false)
    // the horn's key is the horn's: only its page comes up for it
    expect(press('KeyR')).toBe(false)
    expect(d.root.classList.contains('ebho-2')).toBe(true)
    d.opener.click()
    frame(1 / 60)
    d.opener.click()
    frame(1 / 60)
    expect(d.root.classList.contains('ebho-2')).toBe(false)
    // the next raid has a tray of its own; without the feature all is as it was
    d.root.remove()
    const next = drawer('ebod-raid')
    page.append(next.root)
    frame()
    expect(next.tiles.querySelectorAll('.ebho-more')).toHaveLength(1)
    expect(d.root.className).toBe('ebod ebod-raid')
    ;(off as () => void)()
    off = undefined
    expect(next.root.className).toBe('ebod ebod-raid')
    expect(next.tiles.querySelector('.ebho-more')).toBeNull()
    expect(keys.size).toBe(0)
  })
})

describe('the base screen', () => {
  it('shows three buttons for six, and every one of them is still there', () => {
    const names = ['Grounds', 'Upgrades', 'Skills', 'Gear', 'Looks']
    const pressed: string[] = []
    const tabs = names.map((n, i) => el('', n, { role: 'tab', 'aria-selected': String(i === 0) }))
    const leave = el('ebst-leave', 'Main menu')
    for (const b of [...tabs, leave]) b.addEventListener('click', () => pressed.push(b.textContent))
    const main = el('ebst-main')
    const top = el('ebst-top', '', {}, el('ebst-tabs', '', {}, ...tabs), leave)
    page.append(el('ebst-root', '', { 'aria-modal': 'true' }, top, main))
    game.mode = 'base'
    plugin.onModeChange!(ctx, 'base', 'menu')
    frame()
    frame()
    const menu = top.querySelector('.ebho-menu')!
    const list = top.querySelector('.ebho-list')!
    expect(top.querySelectorAll('.ebho-menu')).toHaveLength(1)
    // out of sight by the style sheet: these and the way out
    expect(tabs.filter((t) => t.classList.contains('ebho-tab')).map((t) => t.textContent)).toEqual(['Skills', 'Gear', 'Looks'])
    expect(CSS).toContain('.ebst-root .ebho-top>.ebst-leave,.ebst-root .ebho-top .ebho-tab:not([aria-selected=true]){display:none}')
    expect(list.hidden).toBe(true)
    for (const [i, name] of ['Skills', 'Gear', 'Looks', 'Main menu'].entries()) {
      menu.tap()
      expect(list.hidden).toBe(false)
      expect(list.kids[i].textContent).toBe(name)
      list.kids[i].tap()
      expect(list.hidden).toBe(true)
    }
    expect(pressed).toEqual(['Skills', 'Gear', 'Looks', 'Main menu'])
    // Escape and a tap beside it put it away, and the base stays
    menu.tap()
    expect(press('Escape')).toBe(true)
    expect(list.hidden).toBe(true)
    expect(focused).toBe(menu)
    expect(press('Escape'), 'the next one is the base screen’s').toBe(false)
    menu.tap()
    page.querySelector('.ebst-root')!.fire('pointerdown', { target: main })
    expect(list.hidden).toBe(true)
    ;(off as () => void)()
    off = undefined
    expect(top.querySelector('.ebho-base')).toBeNull()
    expect(tabs.every((t) => !t.classList.contains('ebho-tab'))).toBe(true)
  })
})

describe('house rules', () => {
  it('a frame leaves next to nothing behind', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const m = siege()
    const d = drawer('ebod-siege')
    hud(m, d)
    Object.assign(game, { mode: 'siege', match: m })
    frame()
    d.opener.click()
    d.ours('focus').tap()
    d.opener.click()
    const measure = (): number => {
      gc()
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 6000; i++) frame(1 / 60)
      return (process.memoryUsage().heapUsed - from) / 6000
    }
    measure()
    // (the stand-in page's own searches are in it)
    const bytes = Math.min(measure(), measure(), measure())
    console.log(`a frame with the tray open and an order standing: ${bytes.toFixed(0)} bytes`)
    expect(bytes).toBeLessThan(6000)
  })

  it('buttons a thumb can hit, and names of our own', () => {
    for (const [, px] of CSS.matchAll(/min-height:(\d+)px/g)) expect(Number(px)).toBeGreaterThanOrEqual(44)
    const dir = new URL('../src/features/clean-hud-orders/', import.meta.url)
    for (const f of readdirSync(dir, { recursive: true }) as string[]) {
      if (/\.\w+$/.test(f)) expect(readFileSync(new URL(f, dir), 'utf8'), f).not.toMatch(/avatar|\bbend/i)
    }
  })
})
