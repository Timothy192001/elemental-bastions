// From the base to a fight and home again, where it used to pay twice, wait for nothing or lie over itself: the report on
// coming home, the notes beside it, the stall's and the barracks' pay buttons, a full device, and the way to the city. The
// real features on a small stand-in for the page that also counts what is written to it. In the built game: the features'
// lab/check.cjs, held upright (390x844) and sideways (844x390).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// ---- a small page -------------------------------------------------------------------------------------------------------

type Heard = (e: unknown) => void
/** Everything written to the page since it was last set to nothing. */
let writes = 0

class Listens {
  readonly calls = new Map<string, Heard[]>()
  addEventListener(type: string, fn: Heard): void {
    this.calls.set(type, [...(this.calls.get(type) ?? []), fn])
  }
  removeEventListener(type: string, fn: Heard): void {
    this.calls.set(type, (this.calls.get(type) ?? []).filter((f) => f !== fn))
  }
  tell(type: string): void {
    for (const fn of this.calls.get(type) ?? []) fn({ type, target: this, stopPropagation() {}, preventDefault() {} })
  }
}

type Rect = { x: number; y: number; w: number; h: number }

class El extends Listens {
  readonly tagName: string
  readonly attrs = new Map<string, string>()
  readonly dataset: Record<string, string> = {}
  readonly style: Record<string, unknown>
  parent: El | null = null
  kids: (El | string)[] = []
  box: Rect = { x: 0, y: 0, w: 100, h: 20 }
  type = ''
  disabled = false
  tabIndex = 0
  scrollTop = 0

  constructor(tag = 'div', cls = '', attrs: Record<string, string> = {}) {
    super()
    this.tagName = tag.toUpperCase()
    if (cls) this.attrs.set('class', cls)
    for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v)
    this.style = new Proxy({ setProperty: () => void writes++ } as Record<string, unknown>, { set: (o, k, v) => (writes++, (o[k as string] = v), true) })
  }

  get className(): string { return this.attrs.get('class') ?? '' }
  set className(v: string) { this.setAttribute('class', v) }
  get id(): string { return this.attrs.get('id') ?? '' }
  set id(v: string) { this.setAttribute('id', v) }
  get hidden(): boolean { return this.attrs.has('hidden') }
  set hidden(v: boolean) { this.toggleAttribute('hidden', v) }
  setAttribute(k: string, v: string): void {
    writes++
    this.attrs.set(k, String(v))
  }
  removeAttribute(k: string): void {
    writes++
    this.attrs.delete(k)
  }
  toggleAttribute(k: string, on: boolean): void {
    if (on) this.setAttribute(k, '')
    else this.removeAttribute(k)
  }
  getAttribute(k: string): string | null { return this.attrs.get(k) ?? null }
  readonly classList = {
    contains: (c: string) => this.className.split(' ').includes(c),
    add: (c: string) => void (this.className = [...new Set([...this.className.split(' ').filter(Boolean), c])].join(' ')),
    remove: (c: string) => void (this.className = this.className.split(' ').filter((x) => x && x !== c).join(' ')),
    toggle: (c: string, on: boolean) => (on ? this.classList.add(c) : this.classList.remove(c)),
  }

  get textContent(): string { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join('') }
  set textContent(v: string) {
    writes++
    this.kids = v ? [v] : []
  }
  set innerHTML(v: string) {
    writes++
    this.kids = [...v.matchAll(/<(\w+) class="([^"]+)"/g)].map(([, tag, cls]) => new El(tag, cls))
    for (const k of this.kids as El[]) k.parent = this
  }
  append(...all: (El | string)[]): void {
    writes++
    for (const k of all) {
      if (k instanceof El) {
        k.remove()
        k.parent = this
      }
      this.kids.push(k)
    }
  }
  prepend(...all: (El | string)[]): void {
    const { kids } = this
    this.kids = []
    this.append(...all)
    this.kids.push(...kids)
  }
  replaceChildren(...all: (El | string)[]): void {
    this.kids = []
    this.append(...all)
  }
  private beside(e: El, out: number): void {
    writes++
    e.remove()
    e.parent = this.parent
    this.parent!.kids.splice(this.parent!.kids.indexOf(this) + 1 - out, out, e)
  }
  after(e: El): void { this.beside(e, 0) }
  replaceWith(e: El): void { this.beside(e, 1) }
  remove(): void {
    if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this)
    this.parent = null
  }

  private one(s: string): boolean {
    const not = /:not\((.+?)\)$/.exec(s)
    if (not) return this.one(s.slice(0, not.index) || '*') && !this.one(not[1])
    return [...s.matchAll(/\*|[\w-]+|\.[\w-]+|\[[^\]]+\]/g)].every(([p]) => {
      if (p === '*') return true
      if (p[0] === '.') return this.classList.contains(p.slice(1))
      if (p[0] !== '[') return this.tagName === p.toUpperCase()
      const [k, v] = p.slice(1, -1).split('=')
      return v === undefined ? this.attrs.has(k) : this.attrs.get(k) === v.replace(/"/g, '')
    })
  }
  matches(sel: string): boolean {
    const is = /^:is\((.+?)\):not\((.+)\)$/.exec(sel)
    if (is) return this.matches(is[1]) && !this.matches(is[2])
    return sel.split(',').some((s) => {
      const steps = s.trim().split(/\s+/)
      if (!this.one(steps.pop()!)) return false
      let up = this.parent
      for (let step = steps.pop(); step; step = steps.pop()) {
        while (up && !up.one(step)) up = up.parent
        if (!up) return false
        up = up.parent
      }
      return true
    })
  }
  all(): El[] { return this.kids.flatMap((k) => (k instanceof El ? [k, ...k.all()] : [])) }
  querySelectorAll(sel: string): El[] { return this.all().filter((e) => e.matches(sel)) }
  querySelector(sel: string): El | null { return this.querySelectorAll(sel)[0] ?? null }
  contains(e: unknown): boolean { return e === this || this.all().includes(e as El) }
  focus(): void {}
  get offsetWidth(): number { return this.box.w }
  get offsetHeight(): number { return this.box.h }
  getClientRects(): unknown[] {
    for (let e: El | null = this; e; e = e.parent) if (e.hidden) return []
    return [this.box]
  }
  getBoundingClientRect() {
    const { x, y, w, h } = this.box
    return { x, y, width: w, height: h, left: x, top: y, right: x + w, bottom: y + h }
  }
}

const head = new El('head')
const body = new El('body')
const doc = {
  head, body, activeElement: null, hidden: false,
  createElement: (tag: string) => new El(tag),
  createElementNS: (_: string, tag: string) => new El(tag),
  getElementById: (id: string) => body.all().find((e) => e.id === id) ?? null,
  getElementsByClassName: (c: string) => ({ get length() { return body.querySelectorAll(`.${c}`).length } }),
  querySelector: (s: string) => body.querySelector(s),
  querySelectorAll: (s: string) => body.querySelectorAll(s),
  addEventListener() {}, removeEventListener() {},
}
const disk = new Map<string, string>()
/** The device takes no more. */
let full = false
vi.stubGlobal('localStorage', {
  getItem: (k: string) => disk.get(k) ?? null,
  setItem(k: string, v: string) {
    if (full) throw new Error('QuotaExceededError')
    disk.set(k, v)
  },
  removeItem: (k: string) => void disk.delete(k),
})
vi.stubGlobal('document', doc)
vi.stubGlobal('window', Object.assign(new Listens(), { devicePixelRatio: 1 }))
vi.stubGlobal('Element', El)
vi.stubGlobal('HTMLElement', El)
vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }))
const screen = (w: number, h: number): void => {
  vi.stubGlobal('innerWidth', w)
  vi.stubGlobal('innerHeight', h)
}
screen(390, 844)

const { default: loop } = await import('../src/features/one-player-loop-rewards/register.ts')
const { BaseParts } = await import('../src/features/one-player-loop-rewards/page.ts')
const { REPORT_KEY, heroMark, keepReport, loadReport } = await import('../src/features/one-player-loop-rewards/save.ts')
const { wingCost } = await import('../src/features/one-player-loop-rewards/rules.ts')
const { Note, NOTE } = await import('../src/features/campaign-progression-flow/page.ts')
const { CampaignRanks } = await import('../src/features/campaign-progression-flow/live.ts')
const { FLOW, startCampaignFlow } = await import('../src/features/campaign-flow/live.ts')
const { HOME_AFTER } = await import('../src/features/campaign-flow/banner.ts')
const { default: firstRun } = await import('../src/features/mobile-first-run-polish/register.ts')
const { Tracker } = await import('../src/features/daily-login-quests/hud.ts')
const { Sheet } = await import('../src/features/marketplace-stalls/sheet.ts')
const { Book } = await import('../src/features/marketplace-stalls/book.ts')
const { Dealer } = await import('../src/features/marketplace-stalls/trade.ts')
const { SUPPLIES, dailyStock } = await import('../src/features/marketplace-stalls/stock.ts')
const { chooseFaction } = await import('../src/bases/factions/save/index.ts')
const { stage2 } = await import('../src/bases/integration/stage2/index.ts')
const { city } = await import('../src/bases/integration/city-details/index.ts')
const { siegeFight } = await import('../src/bases/integration/stage2/fights.ts')
const { gateStance, siegeOf } = await import('../src/bases/integration/stage3/index.ts')
const { loadProfile, saveProfile } = await import('../src/bases/integration/stage2/profile.ts')
const { freshProfile } = await import('../src/bases/integration/stage4/keep.ts')
const { MISSIONS } = await import('../src/bases/city-expansion/single-player-campaign/index.ts')

type Any = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
type Ctx = Parameters<NonNullable<typeof loop.update>>[0]

const DT = 1 / 60
const GAINED = { gold: 1240, essence: 90, stone: 18, army: 0, cap: 1, level: 0 }
const profile = () => loadProfile(Date.now())
const report = (): El | null => body.querySelector('.ebhr-card')

const at = { mode: 'city', phase: 'menu', raid: null as Any | null, hooks: {} as Record<string, (...a: unknown[]) => unknown> }
const ctx = {
  scene: {}, camera: {}, renderer: {}, hud: new El(), paused: false,
  get mode() { return at.mode },
  get phase() { return at.phase },
  player: () => null,
  hook: (name: string, ...a: unknown[]) => (name === 'cityRaid' ? at.raid : (at.hooks[name]?.(...a) ?? null)),
} as unknown as Ctx

let cityPage: El
let off: (() => void) | undefined
const frames = (seconds: number): void => {
  for (let i = Math.round(seconds / DT); i > 0; i--) loop.update!(ctx, DT)
}

beforeEach(() => {
  body.kids = []
  disk.clear()
  full = false
  Object.assign(at, { mode: 'city', phase: 'menu', raid: null, hooks: {} })
  screen(390, 844)
  chooseFaction('stone')
  const p = profile()
  saveProfile({ ...p, stone: 5000, mastery: { ...p.mastery, level: 4, xp: 30 } })
  cityPage = new El('div', 'ebct-root', { 'aria-modal': 'true' })
  cityPage.append(new El('div', 'ebct-top'))
  body.append(cityPage)
  vi.spyOn(city, 'info').mockReturnValue({ ready: true } as unknown as ReturnType<typeof city.info>)
  off = loop.mount!(ctx) as () => void
})

afterEach(() => {
  off?.()
  keepReport(null)
  vi.restoreAllMocks()
})

// ---- the report on coming home ------------------------------------------------------------------------------------------

describe('the report on coming home', () => {
  const won = (): void => keepReport({ faction: 'stone', title: 'Attack won', gained: { ...GAINED } })

  it('comes once, says what came in, and goes by itself', () => {
    won()
    frames(0.5)
    expect(report()!.textContent).toContain('+1,240 gold \u00b7 +90 essence \u00b7 +18 stone \u00b7 +1 army cap')
    expect(loadReport(), 'told, so it is not told again after a reload').toBeNull()
    frames(10)
    expect(report()).toBeNull()
    frames(5)
    expect(report()).toBeNull()
  })

  it('keeps each number on one line with what it counts', () => {
    won()
    frames(0.5)
    const pieces = report()!.querySelector('strong')!.querySelectorAll('i').map((e) => e.textContent)
    expect(pieces).toEqual(['+1,240 gold \u00b7', '+90 essence \u00b7', '+18 stone \u00b7', '+1 army cap'])
    expect(head.querySelectorAll('style').some((s) => /\.ebhr-card i\{[^}]*white-space:nowrap/.test(s.textContent))).toBe(true)
  })

  it('waits behind an open dialog, and through a reload meanwhile', () => {
    const sheet = new El('div', 'ebdq-sheet', { 'aria-modal': 'true' })
    cityPage.append(sheet)
    won()
    frames(20)
    expect(report()).toBeNull()
    expect(disk.has(REPORT_KEY), 'still on the device').toBe(true)
    sheet.remove()
    frames(0.5)
    expect(report()).not.toBeNull()
  })

  it('steps aside for a dialog opened over it, and comes back with the time it had left', () => {
    won()
    frames(4)
    const sheet = new El('div', 'ebdm-layer', { 'aria-modal': 'true' })
    cityPage.append(sheet)
    frames(0.5)
    expect(report()!.hidden).toBe(true)
    frames(30)
    expect(report(), 'its time stands still').not.toBeNull()
    sheet.remove()
    frames(0.5)
    expect(report()!.hidden).toBe(false)
    frames(2)
    expect(report()).not.toBeNull()
    frames(4)
    expect(report()).toBeNull()
  })

  it('is not kept back by the city itself, or by a dialog that is shut', () => {
    body.append(new El('div', 'ebag-root', { 'aria-modal': 'true', hidden: '' }))
    won()
    frames(0.5)
    expect(report()!.hidden).toBe(false)
  })

  it('a new game under the same faction is not told what the last one won', () => {
    won()
    freshProfile(profile().cosmetics)
    chooseFaction('stone')
    frames(1)
    expect(report()).toBeNull()
    expect(loadReport(), 'and nothing waits any more').toBeNull()
  })

  it('nor is the last game\u2019s report added to the new one\u2019s first', () => {
    won()
    freshProfile(profile().cosmetics)
    won()
    expect(loadReport()!.gained.gold).toBe(GAINED.gold)
    won()
    expect(loadReport()!.gained.gold, 'two fights of one hero are one report').toBe(2 * GAINED.gold)
  })

  it('one that an older version of the game left is still told', () => {
    disk.set(REPORT_KEY, JSON.stringify({ version: 1, faction: 'stone', title: 'City held', gained: GAINED }))
    frames(0.5)
    expect(report()!.textContent).toContain('City held')
    const p = profile()
    expect(heroMark({ mastery: { ...p.mastery, level: 5, xp: 0 } })).toBeGreaterThan(heroMark({ mastery: { ...p.mastery, level: 4, xp: 9999 } }))
  })

  it('writes nothing to the page while it only stands there', () => {
    won()
    frames(0.5)
    writes = 0
    frames(7)
    expect(report()).not.toBeNull()
    expect(writes).toBe(0)
  })
})

// ---- one thing at a time ------------------------------------------------------------------------------------------------

describe('what else is told on coming home', () => {
  it('a campaign victory is told after the report, not beside it', () => {
    const ranks = new CampaignRanks()
    const note = body.querySelector('.ebcg-note')!
    ranks.won({ kind: 'duel' } as unknown as Parameters<InstanceType<typeof CampaignRanks>['won']>[0])
    const veil = new El('div', 'ebct-veil')
    cityPage.append(veil)
    const both = (seconds: number): void => {
      for (let i = Math.round(seconds / DT); i > 0; i--) {
        loop.update!(ctx, DT)
        ranks.update(ctx, DT)
        expect(!!report() && note.classList.contains('on'), 'never both').toBe(false)
      }
    }
    keepReport({ faction: 'stone', title: 'Attack won', gained: { ...GAINED } })
    both(5)
    expect(note.classList.contains('on'), 'not over a city that is still being drawn').toBe(false)
    veil.remove()
    both(9)
    expect(report()).not.toBeNull()
    both(3)
    expect(report()).toBeNull()
    expect(note.classList.contains('on'), 'it was kept, and comes now').toBe(true)
    ranks.dispose()
  })

  it('the new player\u2019s guide does not lie over an open sheet, and is there again after it', () => {
    const guide = new El('div', 'ebgd-root')
    cityPage.append(guide)
    const away = firstRun.mount!(ctx) as () => void
    firstRun.onModeChange!(ctx, 'city')
    const run = (seconds: number): void => {
      for (let i = Math.round(seconds / DT); i > 0; i--) firstRun.update!(ctx, DT)
    }
    run(1)
    expect(guide.style.visibility ?? '').toBe('')
    const sheet = new El('div', 'ebdq-sheet', { 'aria-modal': 'true' })
    cityPage.append(sheet)
    run(0.5)
    expect(guide.style.visibility).toBe('hidden')
    writes = 0
    run(5)
    expect(writes, 'written once').toBe(0)
    sheet.remove()
    run(0.5)
    expect(guide.style.visibility).toBe('')
    cityPage.append(sheet)
    run(0.5)
    away()
    expect(guide.style.visibility, 'nor is it left hidden').toBe('')
  })

  it.each([[390, 844], [844, 390]])('the quests\u2019 word keeps clear of report and note at %ix%i', (w, h) => {
    screen(w, h)
    const root = new El()
    body.append(root)
    const card = new El('div', 'ebhr-card')
    card.box = { x: w / 2 - 170, y: 90, w: 340, h: 70 }
    const word = new El('p', 'ebcg-note on')
    word.box = { x: w / 2 - 138, y: 166, w: 276, h: 50 }
    body.append(card, word)
    const tracker = new Tracker(root as unknown as HTMLElement, () => {})
    const mine = root.querySelector('.ebdq-note')!
    mine.box = { x: 0, y: 0, w: 240, h: 44 }
    tracker.tell('Quest done', '+20 Coins')
    tracker.update(0.25, true)
    expect(mine.classList.contains('on')).toBe(true)
    const y = Number(/,(\d+)px/.exec(String(mine.style.transform))![1])
    expect(y).toBeGreaterThanOrEqual(166 + 50)
    expect(y + 44).toBeLessThan(h)
  })
})

// ---- paying -------------------------------------------------------------------------------------------------------------

describe('a finger that taps twice pays once', () => {
  it('barracks wings', () => {
    const base = new El('div', 'ebst-root')
    const tab = new El('button', '', { role: 'tab', 'aria-selected': 'true' })
    tab.textContent = 'Upgrades'
    const main = new El('div', 'ebst-main')
    main.append(new El('div', 'ebst-grid'))
    base.append(new El('div', 'ebph-essence'), tab, main)
    body.append(base)
    const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000)
    const parts = new BaseParts(profile)
    parts.look()
    const build = (): void => base.querySelector('.ebhr-wings button')!.tell('click')
    const cost = wingCost(profile())!
    build()
    clock.mockReturnValue(10_180)
    build()
    expect([profile().housing.wings, profile().stone]).toEqual([1, 5000 - cost])
    clock.mockReturnValue(11_000)
    build()
    expect(profile().housing.wings, 'a press that is meant still builds').toBe(2)
    parts.dispose()
  })

  const day = '2026-01-10'
  const store = (): Pick<Storage, 'getItem' | 'setItem'> => localStorage
  const deal = () => {
    const has = { coins: 5000, delivered: 0 }
    const dealer = new Dealer({
      coins: () => has.coins, setCoins: (n) => void (has.coins = n), owns: () => false, wears: () => false, buyLook: () => false, wear: () => false,
      deliver: () => (has.delivered++, null),
    }, new Book(store()), () => day, () => new Date(2026, 0, 10, 12))
    const offer = dealer.view('stone').offers.find((o) => o.state === 'buy' && o.left > 1 && SUPPLIES.some((s) => s.id === o.ware.id)) ?? dealer.view('stone').offers.find((o) => o.left > 1)!
    return { has, dealer, offer }
  }

  it('the Daily Stall', () => {
    const { has, dealer, offer } = deal()
    const root = new El()
    const sheet = new Sheet(root as unknown as HTMLElement, '#fff', {
      view: () => dealer.view('stone'), buy: (o) => dealer.buy('stone', o.ware.id, o.cost), wear: (id) => dealer.wear(id), use() {}, look() {}, close() {},
    })
    const ware = (id: string): El => root.querySelector(`[data-ware="${id}"]`) ?? root.querySelectorAll('.ebdm-ware').find((e) => e.dataset.ware === id)!
    const left = (): number => dealer.view('stone').offers.find((o) => o.ware.id === offer.ware.id)!.left
    ware(offer.ware.id).tell('click')
    const pay = root.querySelector('.ebdm-main')!
    pay.tell('click')
    sheet.update(0.15)
    pay.tell('click')
    expect([has.coins, left()]).toEqual([5000 - offer.cost, offer.left - 1])
    sheet.update(0.4)
    pay.tell('click')
    expect([has.coins, left()], 'a press that is meant still buys').toEqual([5000 - 2 * offer.cost, offer.left - 2])
    expect(dailyStock('stone', day)).toHaveLength(6)
  })

  it('a device with no room left forgets neither what was bought nor what is in the pouch', () => {
    new Book(store()).write({ v: 1, day, bought: {}, pouch: { 'gold-rain': 2 } })
    const book = new Book(store())
    full = true
    book.write({ v: 1, day, bought: { 'gold-pouch': 1 }, pouch: { 'gold-rain': 5 } })
    expect([book.read(day).bought, book.read(day).pouch]).toEqual([{ 'gold-pouch': 1 }, { 'gold-rain': 5 }])
    full = false
    book.read(day)
    expect(new Book(store()).read(day).pouch, 'and it is stored as soon as there is room').toEqual({ 'gold-rain': 5 })
    new Book(store()).write({ v: 1, day, bought: {}, pouch: { 'gold-rain': 4 } })
    expect(book.read(day).pouch, 'after that another tab is heard again').toEqual({ 'gold-rain': 4 })
  })
})

describe('the raid on the walls', () => {
  it('pays once however long its end stands there, and is on the device at once', () => {
    const before = profile()
    const raid = { raid: { over: true, phase: 'held', wave: 5 }, city: { walls: { parts: [{ kind: 'gate', hp: 80, maxHp: 100 }] } } }
    at.raid = raid
    frames(0.1)
    const paid = profile()
    expect(paid.stone).toBeGreaterThan(before.stone)
    expect(paid.wallet.gold).toBeGreaterThan(before.wallet.gold)
    frames(20)
    expect(profile().stone).toBe(paid.stone)
    expect(profile().wallet.gold).toBe(paid.wallet.gold)
    expect(report(), 'its own end card is up').toBeNull()
    at.raid = null
    frames(0.5)
    expect(report()!.textContent).toContain('City held')
  })
})

// ---- the way home and the frame -------------------------------------------------------------------------------------------

describe('the way home from a campaign siege', () => {
  /** A siege of the first bastion that has just been won, with its summary up. */
  const wonSiege = (openCity: () => boolean) => {
    const m = MISSIONS[0]
    const own = MISSIONS.find((x) => x.faction !== m.faction)!.faction
    const { options } = siegeOf(siegeFight(stage2.load(), own, 'attacker', m.preset), { walls: 1, turrets: 1 }, gateStance())
    const siege: Any = { o: { ...options, attacker: own, defender: m.faction, player: 'attacker' }, result: null, step() {}, sectionShare: () => 1, scene: { squads: [] } }
    let now: Any | null = siege
    Object.assign(at, { mode: 'siege', phase: 'play' })
    at.hooks = {
      siegeMatch: () => now, openCity,
      pauseAction: () => {
        now = null
        Object.assign(at, { mode: 'menu', phase: 'menu' })
      },
    }
    const flow = startCampaignFlow(ctx)
    const run = (seconds: number): void => {
      for (let i = Math.round(seconds / DT); i > 0; i--) flow.update(DT)
    }
    run(1)
    siege.result = { winner: 'attacker', reason: 'citadel-captured', stage1Time: 50, stage2Time: 40, destroyed: 1, survivors: { attacker: 20 }, deployed: { attacker: 30 } }
    at.phase = 'ended'
    run(FLOW.settle + 0.1)
    expect(flow.info().banner).toBe(true)
    return { flow, run }
  }

  it('a city that will not open is asked for twice a second, not sixty times, and then the base\u2019s screen comes', () => {
    const openCity = vi.fn(() => false)
    const base = vi.spyOn(stage2, 'open').mockReturnValue(true)
    const { flow, run } = wonSiege(openCity)
    run(HOME_AFTER + FLOW.city + 1)
    expect(openCity.mock.calls.length).toBeGreaterThanOrEqual(FLOW.city)
    expect(openCity.mock.calls.length).toBeLessThanOrEqual(FLOW.city / FLOW.ask + 1)
    expect(base.mock.calls).toEqual([['base']])
    expect(flow.info().banner).toBe(false)
    flow.dispose()
  })

  it('one that opens is asked for once, and one that was busy a moment opens after it', () => {
    let busy = 0
    const openCity = vi.fn(() => {
      if (busy-- > 0) return false
      at.mode = 'city'
      return true
    })
    const base = vi.spyOn(stage2, 'open').mockReturnValue(true)
    for (const n of [0, 2]) {
      busy = n
      openCity.mockClear()
      const { flow, run } = wonSiege(openCity)
      run(HOME_AFTER + 2)
      expect(at.mode).toBe('city')
      expect(openCity).toHaveBeenCalledTimes(n + 1)
      flow.dispose()
    }
    expect(base).not.toHaveBeenCalled()
  })
})

describe('a frame of a fight', () => {
  it('costs a waiting note nothing: no list made, nothing written', () => {
    const note = new Note()
    const el = body.querySelector('.ebcg-note')!
    note.tell({ title: 'Campaign rank 2', text: '', rank: true })
    note.tell({ title: 'Campaign victory', text: '' })
    note.update(DT, false)
    writes = 0
    const made = [vi.spyOn(Array.prototype, 'filter'), vi.spyOn(Array.prototype, 'splice')]
    for (let i = 0; i < 600; i++) note.update(DT, false)
    const calls = made.map((m) => m.mock.calls.length)
    made.forEach((m) => m.mockRestore())
    expect([...calls, writes]).toEqual([0, 0, 0])
    for (let t = 0; t < NOTE.settle + 1; t += DT) note.update(DT, true)
    expect(el.querySelector('b')!.textContent, 'the rank was kept for the next quiet moment').toBe('Campaign rank 2')
    writes = 0
    for (let t = 0; t < 2; t += DT) note.update(DT, true)
    expect(writes, 'a note that stays where it is is not placed anew').toBe(0)
    note.dispose()
  })
})
