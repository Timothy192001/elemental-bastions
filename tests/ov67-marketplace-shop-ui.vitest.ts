// The Marketplace in the base (src/features/ov67-marketplace-shop-ui): what essence costs, that nothing can be traded in a
// circle, one payment for a double tap, no button on the HUD, keys and walk held while it is open, and frames that make no
// garbage. The shop's own screen has its tests beside it; the two together are tried by the feature's lab/check.cjs.
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import {
  GOODS, commit, mostToSell, normalizeStock, readMarket, sellGoods, type Market, type MarketplaceHost,
} from '../src/bases/city-expansion/marketplace-shop/index.ts'
import { newBasesSave } from '../src/bases/factions/save/index.ts'
import { normalizeProfile } from '../src/bases/integration/stage2/profile.ts'
import { vaultOf } from '../src/bases/integration/stage2/rules.ts'
import { Rest, TWICE } from '../src/features/ov67-marketplace-shop-ui/counter.ts'
import { ESSENCE_PRICE, buyEssence, essenceRefusal, mostEssence } from '../src/features/ov67-marketplace-shop-ui/essence.ts'
import plugin from '../src/features/ov67-marketplace-shop-ui/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const shop = vi.hoisted(() => ({ made: [] as { host: { onClose?: () => void }; tab?: string; open: boolean; gone: boolean }[], faction: true }))
vi.mock('../src/bases/city-expansion/marketplace-shop/index.ts', async (real) => ({
  ...(await real<object>()),
  // (its screen needs a real page; this one only opens, listens for Escape and closes)
  createMarketplace(host: MarketplaceHost) {
    const me = { host, open: false, gone: false, tab: undefined as string | undefined }
    shop.made.push(me)
    const close = (): void => {
      if (!me.open) return
      me.open = false
      host.onClose?.()
    }
    return {
      open(tab: string) {
        if (!shop.faction) return false
        Object.assign(me, { open: true, tab })
        window.addEventListener('keydown', (e) => e.key === 'Escape' && close(), true)
        return true
      },
      close,
      get isOpen() { return me.open },
      destroy() { me.gone = true },
    }
  },
}))

const market = (gold: number, essence: number, stock: Record<string, number> = {}): Market => {
  const p = normalizeProfile(null, { ...newBasesSave('tide'), resources: { gold, essence } }, 1000)
  return { profile: { ...p, wallet: { ...p.wallet, gold, essence } }, stock: normalizeStock(stock) }
}
const purse = ({ profile: { wallet } }: Market) => [wallet.gold, wallet.essence]

describe('essence for gold', () => {
  it('is paid whole and goes into the vault', () => {
    const m = market(100, 7)
    const next = buyEssence(m, 5)
    expect(purse(next)).toEqual([100 - 5 * ESSENCE_PRICE, 12])
    expect(next.stock).toBe(m.stock)
    expect(next.profile.wallet.history.at(-1)?.reason).toBe('Market: 5 Elemental Essence')
    expect(purse(m), 'the old market is as it was').toEqual([100, 7])
  })

  it('is refused whole when gold or room runs out, or for no real number', () => {
    const cap = vaultOf(market(0, 0).profile).essence
    const refused: [Market, number, string][] = [
      [market(ESSENCE_PRICE * 5 - 1, 0), 5, 'gold'], [market(900, cap - 4), 5, 'vault'], [market(900, cap + 50), 1, 'vault'],
      ...[0, -3, 1.5, NaN, Infinity].map((n): [Market, number, string] => [market(900, 0), n, 'unknown']),
    ]
    for (const [m, n, why] of refused) {
      expect(essenceRefusal(m, n)).toBe(why)
      expect(buyEssence(m, n)).toBe(m)
    }
  })

  it('knows how much goes at once', () => {
    const cap = vaultOf(market(0, 0).profile).essence
    expect(mostEssence(market(ESSENCE_PRICE * 6 + 3, 0))).toBe(6)
    expect(mostEssence(market(900, cap - 2))).toBe(2)
    expect(mostEssence(market(900, cap + 9))).toBe(0)
  })

  it('never comes back as a profit, by itself or in goods', () => {
    const m = buyEssence(market(400, 0), 40)
    expect(purse(sellGoods(m, 'essence', 40))[0]).toBeLessThan(400)
    for (const g of GOODS) {
      const worth = g.price.gold + g.price.essence * ESSENCE_PRICE
      const full = market(0, 0, { [g.id]: 1 })
      expect(mostToSell(full, g.id)).toBe(1)
      const [gold, essence] = purse(sellGoods(full, g.id, 1))
      expect(gold + essence * ESSENCE_PRICE, g.id).toBeLessThan(worth)
    }
  })
})

describe('on the device', () => {
  const kept = new Map<string, string>()
  let room = true
  beforeEach(() => {
    kept.clear()
    room = true
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (!room) throw new Error('QuotaExceededError')
        kept.set(k, v)
      },
    })
    kept.set('elemental-bases-save-v1', JSON.stringify({ ...newBasesSave('tide'), resources: { gold: 200, essence: 10 } }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is in the purse that the rest of the base spends from', () => {
    const m = readMarket(1000)
    expect(commit(m, buyEssence(m, 5))).toBe(true)
    expect(purse(readMarket(1000))).toEqual([200 - 5 * ESSENCE_PRICE, 15])
  })

  it('is not paid for when nothing is kept', () => {
    const m = readMarket(1000)
    const was = [...kept]
    room = false
    expect(commit(m, buyEssence(m, 5))).toBe(false)
    expect([...kept]).toEqual(was)
  })
})

describe('a double tap', () => {
  it('pays once, and rests only the button that was pressed', () => {
    const r = new Rest()
    expect(r.press('buy:timber', 1000)).toBe(true)
    expect(r.press('buy:timber', 1000 + TWICE - 1)).toBe(false)
    expect(r.press('buy:stone', 1010)).toBe(true)
    expect(r.press('buy:timber', 1000 + TWICE)).toBe(true)
    expect(TWICE).toBeGreaterThanOrEqual(450)
  })
})

// ---- the plugin on a small page of its own: only what it asks of one ----

class El extends EventTarget {
  readonly tag: string
  className = ''
  textContent = ''
  innerHTML = ''
  focused = 0
  parent: El | null = null
  readonly kids: El[] = []
  readonly attrs = new Map<string, string>()
  constructor(tag = 'div', cls = '') {
    super()
    this.tag = tag
    this.className = cls
  }
  private is(one: string): boolean {
    const of = /^(\w*)((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/.exec(one)!
    return (!of[1] || of[1] === this.tag) && of[2].split('.').filter(Boolean).every((c) => this.className.split(' ').includes(c))
      && [...of[3].matchAll(/\[([\w-]+)="([^"]+)"\]/g)].every(([, k, v]) => this.attrs.get(k) === v)
  }
  /** Lists and one step down ('.a .b'). */
  private matches(sel: string): boolean {
    return sel.split(',').some((s) => {
      const parts = s.trim().split(' ')
      if (!this.is(parts.pop()!)) return false
      let up = this.parent
      while (parts.length) {
        const want = parts.pop()!
        while (up && !up.is(want)) up = up.parent
        if (!up) return false
        up = up.parent
      }
      return true
    })
  }
  querySelectorAll(sel: string): El[] {
    return this.kids.flatMap((k) => [...(k.matches(sel) ? [k] : []), ...k.querySelectorAll(sel)])
  }
  querySelector(sel: string): El | null {
    // (`innerHTML` is not read here: the row a door goes into is made when it is asked for)
    if (sel === '.ebst-row' && !this.kids.length) this.append(new El('div', 'ebst-row'))
    return this.querySelectorAll(sel)[0] ?? null
  }
  append(...kids: El[]) {
    for (const k of kids) this.kids.push(Object.assign(k, { parent: this }))
  }
  prepend(k: El) {
    this.kids.unshift(Object.assign(k, { parent: this }))
  }
  remove() {
    this.parent?.kids.splice(this.parent.kids.indexOf(this), 1)
    this.parent = null
  }
  getAttribute = (k: string): string | null => this.attrs.get(k) ?? null
  setAttribute = (k: string, v: string): void => void this.attrs.set(k, v)
  focus() {
    this.focused++
  }
  click() {
    this.dispatchEvent(new Event('click'))
  }
}

describe('its doors', () => {
  let page: El
  let head: El
  let win: EventTarget
  let city: El
  let panel: El
  let grid: El
  let held: unknown[]
  let ctx: { mode: string; hook: (name: string, on: unknown) => void }
  let unmount: () => void
  let redraw: (() => void)[]
  const step = (dt = 1): void => plugin.update!(ctx as unknown as FeatureContext, dt)
  const key = (name: string): void => void win.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: name }))

  beforeEach(() => {
    page = new El('body')
    head = new El('head')
    win = new EventTarget()
    redraw = []
    shop.made.length = 0
    shop.faction = true
    const doc = Object.assign(new EventTarget(), {
      head, createElement: (tag: string) => new El(tag),
      querySelector: (s: string) => page.querySelector(s), querySelectorAll: (s: string) => page.querySelectorAll(s),
      // (as in a page: one list, that always has what is there now)
      getElementsByClassName: (c: string) => Object.defineProperty({}, 0, { get: () => page.querySelector(`.${c}`) ?? undefined }),
    })
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', doc)
    vi.stubGlobal('Element', El)
    vi.stubGlobal('MutationObserver', class {
      private readonly call: () => void
      constructor(call: () => void) { this.call = call }
      observe() { redraw.push(this.call) }
      disconnect() {}
    })
    city = new El('div', 'ebct-root')
    panel = new El('section', 'ebct-builder')
    city.append(new El('canvas'), panel)
    const base = new El('div', 'ebst-root')
    const tab = Object.assign(new El('button'), { textContent: 'Upgrades' })
    tab.setAttribute('role', 'tab')
    tab.setAttribute('aria-selected', 'true')
    const main = new El('div', 'ebst-main')
    main.append((grid = new El('div', 'ebst-grid')))
    base.append(tab, main)
    page.append(city, base)
    held = []
    ctx = { mode: 'city', hook: (name, on) => void held.push([name, on]) }
    unmount = plugin.mount!(ctx as unknown as FeatureContext) as () => void
  })
  afterEach(() => {
    unmount()
    vi.unstubAllGlobals()
  })

  it('are in the Build panel and the Upgrades, one each, and nothing is put on the HUD', () => {
    for (let i = 0; i < 5; i++) step()
    redraw.forEach((again) => again())
    const doors = page.querySelectorAll('.ebow-door')
    expect(doors).toHaveLength(2)
    expect(panel.querySelectorAll('.ebow-door')).toHaveLength(1)
    expect(grid.querySelectorAll('.ebow-door')).toHaveLength(1)
    expect(city.kids.map((k) => k.tag), 'the city has no new child').toEqual(['canvas', 'section'])
    expect(page.kids).toHaveLength(2)
  })

  it('come back when the base screen has drawn itself anew', () => {
    step()
    grid.kids.length = 0
    redraw.forEach((again) => again())
    expect(grid.querySelectorAll('.ebow-door')).toHaveLength(1)
  })

  it('open it, hold the walk, and keep Escape from the city', () => {
    const left = vi.fn()
    win.addEventListener('keydown', left, true) // (the city, opened after the plugin was mounted)
    step()
    panel.querySelector('.ebow-door')!.click()
    panel.querySelector('.ebow-door')!.click()
    expect(shop.made).toMatchObject([{ open: true, tab: 'materials' }])
    expect(held).toEqual([['cityHold', true]])
    key('b')
    expect(shop.made[0].open).toBe(true)
    key('Escape')
    expect(left).not.toHaveBeenCalled()
    expect(shop.made[0]).toMatchObject({ open: false, gone: true })
    expect(held.at(-1)).toEqual(['cityHold', false])
    expect(city.querySelector('canvas')!.focused).toBe(1)
    key('Escape')
    expect(left).toHaveBeenCalledTimes(1)
    panel.querySelector('.ebow-door')!.click()
    expect(shop.made[1].open, 'and once more').toBe(true)
  })

  it('leave the walk alone from the base screen, and close when the mode changes', () => {
    ctx.mode = 'base'
    step()
    grid.querySelector('.ebow-door')!.click()
    expect(shop.made[0].open).toBe(true)
    plugin.onModeChange!(ctx as unknown as FeatureContext, 'menu')
    expect(shop.made[0]).toMatchObject({ open: false, gone: true })
    expect(held).toEqual([])
  })

  it('hold nothing when there is no faction yet', () => {
    shop.faction = false
    step()
    panel.querySelector('.ebow-door')!.click()
    expect(shop.made[0].gone).toBe(true)
    expect(held).toEqual([])
  })

  it('are all taken away again', () => {
    step()
    unmount()
    expect(page.querySelectorAll('.ebow-door')).toEqual([])
    expect(head.kids).toEqual([])
  })

  it('make next to no garbage in a frame: under 2,000 bytes a tick, the looks at the page with them', () => {
    // (a page's own lists cost nothing to read; the ones above are searched anew, so here they are plain)
    unmount()
    const lists: Record<string, El[]> = { 'ebct-builder': [panel], 'ebst-root': [page.querySelector('.ebst-root')!], 'ebms-root': [] }
    Object.assign(document, { getElementsByClassName: (c: string) => lists[c] })
    unmount = plugin.mount!(ctx as unknown as FeatureContext) as () => void
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const feature = ctx as unknown as FeatureContext
    const TICKS = 6000
    const run = (): void => {
      for (let i = 0; i < TICKS; i++) plugin.update!(feature, 1 / 60)
    }
    run()
    const seen: number[] = []
    for (let i = 0; i < 5; i++) {
      gc()
      const before = process.memoryUsage().heapUsed
      run()
      seen.push((process.memoryUsage().heapUsed - before) / TICKS)
    }
    const bytes = seen.sort((a, b) => a - b)[2]
    expect(bytes).toBeLessThan(2000)
    expect(bytes, 'no object at all: at most a number that was put away').toBeLessThan(64)
  })
})

describe('the plugin', () => {
  it('works in the base only', () => {
    expect(plugin.id).toBe('ov67-marketplace-shop-ui')
    expect(plugin.modes).toEqual(['city', 'base'])
  })

  it('uses original names only', () => {
    const dir = new URL('../src/features/ov67-marketplace-shop-ui/', import.meta.url)
    const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((n) => /\.\w+$/.test(n))
    expect(files).toContain('register.ts')
    for (const f of files) expect(BANNED.exec(readFileSync(new URL(f, dir), 'utf8'))?.[0], f).toBeUndefined()
  })
})
