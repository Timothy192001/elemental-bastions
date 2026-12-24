// The trading screen (prefix ebmk-): one tab a merchant, and the player's pack with the last trades. It holds no money
// and no stock: everything is read from the host, traded by market.ts and handed back to the host.

import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { CURRENCIES, CURRENCY_NAMES, type Balances, type Currency } from '../../economy/wallet/index.ts'
import { BANNER_RATIO, bannerById, bannerPixels, bannersOf, type Banner } from './banners.ts'
import { MERCHANTS, MERCHANT_IDS, type MerchantId, type WareArt } from './goods.ts'
import type { MarketHost } from './host.ts'
import { coinIcon, merchantIcon, wareIcon } from './icons.ts'
import { executeMarketTrade, hangBanner, mostOf, newMarket, offersOf, packOf, quote, restock, restockIn, type MarketDesk, type MarketReceipt, type MarketState, type Offer, type TradeError, type TradeSide } from './market.ts'
import { addStyles } from './styles.ts'
import { MARKET_THEMES } from './theme.ts'

export interface MarketplaceUIProps {
  host: MarketHost
  faction: FactionId
  /** The city's seed: what is on the shelves goes by it. */
  seed: number
  parent?: HTMLElement
  onOpen?: (merchant: MerchantId) => void
  onClose?: () => void
  /** Another banner was hung over the gate. */
  onBanner?: (id: string | null) => void
  onTrade?: (receipt: MarketReceipt) => void
}

export interface MarketplaceUI {
  open(merchant?: MerchantId): void
  close(): void
  /** Once a frame, or as often as you like: the restock clock. */
  update(dt: number): void
  /** The purse changed behind the screen's back. */
  refresh(): void
  readonly isOpen: boolean
  readonly merchant: MerchantId | 'ledger'
  /** Takes the screen off the page for good. */
  destroy(): void
}

type Tab = MerchantId | 'ledger'
const TABS: readonly Tab[] = [...MERCHANT_IDS, 'ledger']

type Kid = Node | string
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.append(...kids)
  return e
}
function icon(tag: 'i' | 'span', cls: string, svg: string): HTMLElement {
  const e = h(tag, cls)
  e.innerHTML = svg
  e.setAttribute('aria-hidden', 'true')
  return e
}
const button = (cls: string, onClick: () => void, ...kids: Kid[]): HTMLButtonElement => {
  const b = h('button', cls, ...kids)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

const number = (n: number): string => Math.floor(n).toLocaleString('en-US')

export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const two = (n: number): string => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

/** "60 gold and 5 essence" */
export function amountText(a: Readonly<Balances>): string {
  const names = { gold: 'gold', essence: 'essence', shards: 'Shards' }
  return CURRENCIES.filter((c) => a[c] > 0).map((c) => `${number(a[c])} ${names[c]}`).join(' and ')
}

/** Why a trade did not happen, and what would help. */
export function errorText(e: TradeError): string {
  switch (e.reason) {
    case 'funds': return `You need ${amountText(e.missing)} more.`
    case 'no-room': return `Your stores have room for ${number(e.room)} more ${e.currency}. Spend some, or raise the Vault.`
    case 'sold-out': return e.left ? `Only ${e.left} left until the next restock.` : 'Sold out until the next restock.'
    case 'not-wanted': return e.left ? `The Trade Post takes ${e.left} more until the next restock.` : 'The Trade Post has enough of this until the next restock.'
    case 'not-in-pack': return e.left ? `You have ${e.left} in your pack.` : 'You have none in your pack.'
    case 'pack-full': return `Your pack holds ${e.left} more of these.`
    case 'price-changed': return 'The merchants restocked just now. Look at the new price and try again.'
    case 'already-yours': return 'This banner is already yours.'
    case 'other-faction': return 'Another faction’s banner. Its own weavers sell it.'
    case 'not-traded': return 'This merchant does not trade that here.'
    case 'bad-quantity': return 'That is not a quantity the merchants can count out.'
    case 'unknown': return 'The merchants do not have that.'
  }
}

/** What each kind of ware is drawn in; essence takes the faction's own. */
const TINT: Readonly<Partial<Record<WareArt, string>>> = {
  ration: '#d8b27a', bandage: '#e6dcc2', drill: '#c69a6b', contract: '#d9c48f', whetstone: '#a9b4b8', padding: '#b99a78',
  ingot: '#d79a5c', oil: '#c9a65a', timber: '#c39a66', hide: '#c08457', plan: '#a9c0cf',
}

export function createMarketplaceUI(props: MarketplaceUIProps): MarketplaceUI {
  addStyles()
  const { host, faction, seed } = props
  const now = (): number => host.now?.() ?? Date.now()
  const glow = `#${MARKET_THEMES[faction].glow.toString(16).padStart(6, '0')}`
  let open = false
  let tab: Tab = 'quartermaster'
  let picked = ''
  let side: TradeSide = 'buy'
  let qty = 1
  let shownRoll = -1
  let shownClock = ''
  let returnFocus: HTMLElement | null = null

  const root = h('div', 'ebmk-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Marketplace')
  root.style.setProperty('--c', `#${(faction === 'gale' ? 0x8fb0c4 : FACTION_COLORS[faction].main).toString(16).padStart(6, '0')}`)
  root.style.setProperty('--glow', glow)

  const heading = h('h2')
  const clock = h('span')
  const line = h('p', '', 'Restock in ', clock)
  const purse = h('dl', 'ebmk-purse')
  const amount = {} as Record<Currency, HTMLElement>
  for (const c of CURRENCIES) {
    const dt = icon('span', '', coinIcon(c))
    const name = h('dt')
    name.append(dt)
    name.title = CURRENCY_NAMES[c]
    name.setAttribute('aria-label', CURRENCY_NAMES[c])
    amount[c] = h('dd')
    purse.append(h('div', '', name, amount[c]))
  }
  const back = button('ebmk-back', () => close(), 'Leave')
  const head = h('div', 'ebmk-head', h('div', 'ebmk-title', heading, line), purse, back)

  const tabs = h('div', 'ebmk-tabs')
  tabs.setAttribute('role', 'tablist')
  tabs.setAttribute('aria-label', 'Merchants')
  const tabButtons = TABS.map((id) => {
    const b = button('', () => show(id), icon('i', '', merchantIcon(id)), id === 'ledger' ? 'Your pack' : MERCHANTS[id].name)
    b.setAttribute('role', 'tab')
    tabs.append(b)
    return b
  })

  const list = h('div', 'ebmk-list')
  const detail = h('div', 'ebmk-side')
  const main = h('div', 'ebmk-main', list, detail)
  main.setAttribute('role', 'tabpanel')
  const say = h('div', 'ebmk-say')
  say.setAttribute('role', 'status')
  root.append(head, tabs, main, say)
  ;(props.parent ?? document.body).append(root)

  function desk(): MarketDesk {
    const held = host.read()
    const at = now()
    // (a save from another faction's city, or none at all: this city's own shelves)
    const market = held.market && held.market.faction === faction && held.market.seed === seed >>> 0
      ? restock(held.market, at)
      : { ...newMarket(faction, seed, at), ...(held.market && { pack: held.market.pack, banners: held.market.banners, hung: held.market.hung, history: held.market.history }) }
    return { market, wallet: held.wallet, caps: held.caps, now: at }
  }

  function tell(text: string, bad = false): void {
    say.textContent = text
    say.dataset.tone = bad ? 'bad' : 'good'
  }

  const price = (n: number, c: Currency): Kid[] => [icon('span', 'ebmk-coin', coinIcon(c)), number(n)]
  const tint = (e: HTMLElement, art: WareArt): void => e.style.setProperty('--tint', TINT[art] ?? glow)

  function flag(b: Banner, width: number): HTMLCanvasElement {
    const { data, height } = bannerPixels(b, width, true)
    const c = h('canvas')
    c.width = width
    c.height = height
    c.style.aspectRatio = `1 / ${BANNER_RATIO}`
    c.getContext('2d')?.putImageData(new ImageData(data, width, height), 0, 0)
    c.setAttribute('role', 'img')
    c.setAttribute('aria-label', `${b.name} banner`)
    return c
  }

  // ---- the lists ----

  function wareCard(o: Offer, m: MarketState): HTMLButtonElement {
    const { ware } = o
    const inPack = 'pack' in ware.gives ? (m.pack[ware.gives.pack] ?? 0) : 0
    const left = o.buy !== null ? (o.stock ? `${o.stock} left` : 'Sold out') : `Buys ${o.wanted}`
    const b = button(`ebmk-ware${o.stock || o.wanted ? '' : ' out'}`, () => pick(ware.id),
      icon('i', '', wareIcon(ware.art)), h('b', '', ware.name), h('span', '', ...price(o.buy ?? o.sell ?? 0, 'gold'), h('em', '', inPack ? `${left}, ${inPack} in pack` : left)))
    tint(b, ware.art)
    b.dataset.item = ware.id
    return b
  }

  function bannerCard(b: Banner, m: MarketState): HTMLButtonElement {
    const mine = m.banners.includes(b.id)
    const card = button('ebmk-flag', () => pick(b.id), flag(b, 96), h('b', '', b.name), h('span', '', ...(mine ? [m.hung === b.id ? 'Hung' : 'Yours'] : price(b.shards, 'shards'))))
    card.dataset.item = b.id
    return card
  }

  function pick(id: string): void {
    if (picked !== id) {
      picked = id
      qty = 1
      side = 'buy'
    }
    render()
  }

  // ---- the side panel ----

  function wareSide(o: Offer, d: MarketDesk): Kid[] {
    const { ware } = o
    if (o.buy === null) side = 'sell'
    else if (o.sell === null) side = 'buy'
    const most = mostOf(d, ware.id, side)
    qty = Math.max(1, Math.min(qty, most))
    const q = quote(d.market, ware.id, side, qty)
    const art = icon('i', 'ebmk-art', wareIcon(ware.art))
    tint(art, ware.art)
    const kids: Kid[] = [art, h('h3', '', ware.name), h('p', '', ware.note)]
    if (o.buy !== null && o.sell !== null) {
      const way = (s: TradeSide, text: string): HTMLButtonElement => {
        const b = button('', () => { side = s; qty = 1; render() }, text)
        b.setAttribute('aria-pressed', String(side === s))
        b.dataset.keep = `way-${s}`
        return b
      }
      kids.push(h('div', 'ebmk-ways', way('buy', `Buy at ${number(o.buy)}`), way('sell', `Sell at ${number(o.sell)}`)))
    }
    const change = (to: number, text: string, label: string, off: boolean, cls = ''): HTMLButtonElement => {
      const b = button(cls, () => { qty = to; render() }, text)
      b.setAttribute('aria-label', label)
      b.dataset.keep = label
      b.disabled = off
      return b
    }
    const count = h('output', '', String(qty))
    count.setAttribute('aria-label', 'Quantity')
    kids.push(h('div', 'ebmk-step', change(qty - 1, '−', 'One less', qty <= 1), count, change(qty + 1, '+', 'One more', qty >= most), change(Math.max(1, most), 'Most', 'As many as possible', qty >= most, 'ebmk-most')))
    const total = q?.gold ?? 0
    const go = button('ebmk-do', () => trade({ item: ware.id, side, qty, expect: total }), side === 'buy' ? 'Buy for' : 'Sell for', ...price(total, 'gold'))
    go.dataset.keep = 'go'
    go.disabled = most < 1
    if (most < 1) {
      const r = executeMarketTrade(d, { item: ware.id, side })
      if (!r.ok) kids.push(h('p', 'ebmk-why', errorText(r.error)))
    }
    kids.push(go)
    return kids
  }

  function bannerSide(b: Banner, d: MarketDesk): Kid[] {
    const mine = d.market.banners.includes(b.id)
    const hung = d.market.hung === b.id
    const kids: Kid[] = [flag(b, 160), h('h3', '', b.name), h('p', '', `${b.note} Looks only.`)]
    const go = mine
      ? button('ebmk-do', () => hang(hung ? null : b.id), hung ? 'Take it down' : 'Hang over the gate')
      : button('ebmk-do', () => trade({ item: b.id, expect: b.shards }), 'Buy for', ...price(b.shards, 'shards'))
    go.dataset.keep = 'go'
    if (!mine && d.wallet.shards < b.shards) {
      go.disabled = true
      kids.push(h('p', 'ebmk-why', `You need ${b.shards - d.wallet.shards} more Shards. Matches you win pay them.`))
    }
    go.style.marginTop = 'auto'
    kids.push(go)
    return kids
  }

  function ledger(m: MarketState): { left: Kid[]; right: Kid[] } {
    const table = h('table', 'ebmk-ledger')
    const row = (cell: 'th' | 'td', ...text: string[]): HTMLTableRowElement => h('tr', '', ...text.map((t) => h(cell, '', t)))
    table.append(row('th', 'Trade', 'Merchant', 'Paid', 'Received'))
    for (const r of [...m.history].reverse()) {
      const thing = `${r.name}${r.qty > 1 ? ` × ${r.qty}` : ''}`
      table.append(row('td', `${r.side === 'buy' ? 'Bought' : 'Sold'} ${thing}`, MERCHANTS[r.merchant].name, amountText(r.paid) || `${r.qty} from your pack`, amountText(r.got) || (r.merchant === 'weaver' ? 'Banner' : `${r.qty} to your pack`)))
    }
    const items = packOf(m)
    const pack = h('ul', 'ebmk-pack', ...items.map((p) => {
      const i = icon('i', '', wareIcon(p.art))
      tint(i, p.art)
      return h('li', '', i, h('span', '', p.name), h('b', '', String(p.count)))
    }))
    return {
      left: [h('section', '', h('h3', '', 'Last trades'), m.history.length ? table : h('p', '', 'Nothing traded yet. Pick a merchant above to start.'))],
      right: [h('h3', '', 'Your pack'), items.length ? pack : h('p', '', 'Empty. Supplies, plans and materials you buy are kept here until you use them.')],
    }
  }

  // ---- drawing it ----

  function render(): void {
    const d = desk()
    shownRoll = d.market.roll
    const merchant = tab === 'ledger' ? null : tab
    heading.textContent = merchant ? MERCHANTS[merchant].name : 'Your pack'
    for (const c of CURRENCIES) amount[c].textContent = number(d.wallet[c])
    tick(d.now)
    TABS.forEach((id, i) => {
      tabButtons[i].setAttribute('aria-selected', String(id === tab))
      tabButtons[i].tabIndex = id === tab ? 0 : -1
    })
    const held = document.activeElement as HTMLElement | null
    const keep = held && root.contains(held) ? { item: held.dataset.item, keep: held.dataset.keep } : null
    const scroll = list.scrollTop

    if (merchant === null) {
      const l = ledger(d.market)
      list.replaceChildren(...l.left)
      detail.replaceChildren(...l.right)
    } else if (merchant === 'weaver') {
      const all = bannersOf(faction)
      const b = all.find((x) => x.id === picked) ?? all[0]
      picked = b.id
      list.replaceChildren(h('div', 'ebmk-banners', ...all.map((x) => bannerCard(x, d.market))))
      detail.replaceChildren(...bannerSide(b, d))
    } else {
      const offers = offersOf(d.market, merchant)
      const o = offers.find((x) => x.ware.id === picked) ?? offers[0]
      picked = o.ware.id
      list.replaceChildren(h('div', 'ebmk-wares', ...offers.map((x) => wareCard(x, d.market))))
      detail.replaceChildren(...wareSide(o, d))
    }
    for (const b of list.querySelectorAll<HTMLButtonElement>('[data-item]')) b.setAttribute('aria-pressed', String(b.dataset.item === picked))
    list.scrollTop = scroll
    // (the button that was pressed is a new one now, or cannot be pressed any more)
    if (keep?.item || keep?.keep) {
      const again = [...main.querySelectorAll<HTMLButtonElement>('button')].find((b) => !b.disabled && (keep.item ? b.dataset.item === keep.item : b.dataset.keep === keep.keep))
      ;(again ?? list.querySelector<HTMLButtonElement>('[aria-pressed=true]') ?? back).focus({ preventScroll: true })
    }
  }

  function tick(at: number): void {
    const text = clockText(restockIn(at))
    if (text !== shownClock) clock.textContent = shownClock = text
  }

  function show(id: Tab): void {
    if (id !== tab) {
      tab = id
      picked = ''
      qty = 1
      side = 'buy'
      list.scrollTop = 0
    }
    tell(id === 'ledger' ? '' : MERCHANTS[id].trade)
    render()
  }

  // ---- trading ----

  function trade(order: Parameters<typeof executeMarketTrade>[1]): void {
    const r = executeMarketTrade(desk(), order)
    if (!r.ok) {
      render()
      return tell(errorText(r.error), true)
    }
    if (!host.commit({ wallet: r.wallet, market: r.market }, r.receipt)) {
      render()
      return tell('Your save could not be written, so nothing was traded. Free some storage on this device and try again.', true)
    }
    const { receipt } = r
    qty = 1
    render()
    const thing = `${receipt.name}${receipt.qty > 1 ? ` × ${receipt.qty}` : ''}`
    tell(receipt.side === 'buy'
      ? `Bought ${thing} for ${amountText(receipt.paid)}.${bannerById(receipt.item) ? ' It hangs over the gate now.' : ''}`
      : `Sold ${thing} for ${amountText(receipt.got)}.`)
    if (bannerById(receipt.item)) props.onBanner?.(receipt.item)
    props.onTrade?.(receipt)
  }

  function hang(id: string | null): void {
    const d = desk()
    const market = hangBanner(d.market, id)
    if (market === d.market) return
    if (!host.commit({ wallet: d.wallet, market }, null)) return tell('Your save could not be written, so the banner stays as it was.', true)
    render()
    tell(id ? 'It hangs over the gate now.' : 'Taken down. The gate shows the plain cloth again.')
    props.onBanner?.(id)
  }

  // ---- open, close, keys ----

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    // (a key still down from opening the screen must not buy)
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) return e.preventDefault()
    if (e.key === 'Escape') {
      e.preventDefault()
      return close()
    }
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (step && tabs.contains(document.activeElement)) {
      e.preventDefault()
      show(TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length])
      return tabButtons[TABS.indexOf(tab)].focus()
    }
    if (e.key !== 'Tab') return
    const stops = [...root.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !b.disabled && b.tabIndex >= 0)
    const at = stops.indexOf(document.activeElement as HTMLButtonElement)
    e.preventDefault()
    stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
  }

  function close(): void {
    if (!open) return
    open = false
    window.removeEventListener('keydown', onKey, true)
    clearInterval(timer)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
    props.onClose?.()
  }

  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  let timer = 0
  const beat = (): void => {
    const at = now()
    tick(at)
    // the merchants restocked while the screen was open
    if (desk().market.roll !== shownRoll) {
      render()
      tell('The merchants have restocked.')
    }
  }

  let since = 0
  return {
    open(merchant) {
      if (!open) {
        open = true
        if (document.pointerLockElement) document.exitPointerLock()
        returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
        root.hidden = false
        window.addEventListener('keydown', onKey, true)
        // (the clock goes on when the game holds its frame loop)
        timer = window.setInterval(beat, 1000)
      }
      show(merchant ?? tab)
      tabButtons[TABS.indexOf(tab)].focus({ preventScroll: true })
      if (tab !== 'ledger') props.onOpen?.(tab)
    },
    close,
    update(dt) {
      since += dt
      if (!open || since < 0.25) return
      since = 0
      beat()
    },
    refresh() { if (open) render() },
    get isOpen() { return open },
    get merchant() { return tab },
    destroy() {
      close()
      root.remove()
    },
  }
}
