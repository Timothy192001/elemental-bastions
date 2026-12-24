// The Marketplace's screen (prefix ebmk-): five shelves, one purse. It shows what `view` gives and hands every press to
// `act`; it holds no state of the player's. Every text on it comes from the game's own tables, never from a player.
import { FACTION_COLORS, FACTION_NAMES, type FactionId, type Resources } from '../../core/index.ts'
import { BUILDING_IDS, BUILDING_NAMES, type BuildingId } from '../../economy/upgrades/index.ts'
import { vaultOf } from '../../integration/stage2/rules.ts'
import { buildingText, costText, upgradeBlockText } from '../../integration/stage2/words.ts'
import { KIND_NAMES, isEquipped, isUnlocked, looksOf } from '../../progression/cosmetics/index.ts'
import { iconSvg } from './icons.ts'
import { ROOM, ESSENCE_GOLD, GOODS, goodOf, goodsFor, sellPrice, type Good, type MaterialId, type Shelf } from './shopCatalog.ts'
import { addStyles } from './styles.ts'
import { mostToBuy, mostToSell, quoteBuy, quoteSell, upgradeOffer, type BuyRefusal, type Market, type SaleId, type SellRefusal } from './trade.ts'

export type ShopTab = 'buildings' | 'ammo' | 'looks' | 'materials' | 'sell'

export const SHOP_TABS: Readonly<Record<ShopTab, string>> = {
  buildings: 'Buildings', ammo: 'Ammo', looks: 'Looks', materials: 'Materials', sell: 'Sell',
}
const TAB_IDS = Object.keys(SHOP_TABS) as ShopTab[]

export type ShopAct =
  | { do: 'upgrade'; id: BuildingId; useMaterials: boolean }
  | { do: 'buy' | 'sell'; id: string; n: number }
  | { do: 'buy-look' | 'wear' | 'take-off'; id: string }

export interface ShopView {
  faction: FactionId
  market: Market
  shards: number
}

export interface ShopModalProps {
  view(): ShopView
  /** Do it, and give back the line to say. */
  act(a: ShopAct): string
  onClose?: () => void
  /** Where the screen goes; the page's body by default. */
  parent?: HTMLElement
}

export interface ShopModal {
  open(tab?: ShopTab): void
  close(): void
  /** Something changed elsewhere: show it. */
  refresh(): void
  readonly isOpen: boolean
  readonly tab: ShopTab
  /** Takes the screen off the page for good. */
  destroy(): void
}

const num = (v: number): string => v.toLocaleString('en-US')
const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

const BUY_TEXT: Readonly<Record<BuyRefusal, string>> = {
  unknown: 'Not for sale', 'other-faction': 'For another faction', room: 'No room in the store', gold: 'Not enough gold', essence: 'Not enough essence',
}
const SELL_TEXT: Readonly<Record<SellRefusal, string>> = { unknown: 'Not taken', none: 'You have fewer', vault: 'No room in your vault' }

const MANY = [1, 5, 10, 'max'] as const
type Many = (typeof MANY)[number]

/** Loads that go into an upgrade: "2 iron, 1 timber". */
const loads = (m: Readonly<Partial<Record<MaterialId, number>>>): string => Object.entries(m).map(([id, n]) => `${n} ${id}`).join(', ')

interface Button {
  /** Its `data-key`: where the focus goes back to after a repaint. */
  key: string
  text: string
  label: string
  /** Why it cannot be pressed, or ''. */
  no?: string
}

// (aria-disabled, not `disabled`: that would throw the focus off the button the moment the gold runs out)
const button = (b: Button): string =>
  `<button type="button" class="ebmk-do" data-key="${b.key}" aria-label="${b.label}${b.no ? `: ${b.no}` : ''}"${b.no ? ' aria-disabled="true"' : ''}>${b.text}</button>`

function card(o: { mark: string; name: string; have?: string; note: string; price: string; small?: string; button?: Button; on?: boolean }): string {
  const small = o.button?.no ? `<small class="no">${o.button.no}</small>` : o.small ? `<small>${o.small}</small>` : ''
  return `<section class="ebmk-card${o.on ? ' on' : ''}">${o.mark}<div><h3>${o.name}</h3><p>${o.note}</p></div><span class="ebmk-have">${o.have ?? ''}</span>
    <div class="ebmk-pay"><span>${o.price}${small}</span>${o.button ? button(o.button) : ''}</div></section>`
}

export function createShopModal(props: ShopModalProps): ShopModal {
  addStyles(document)
  let isOpen = false
  let tab: ShopTab = 'buildings'
  let many: Many = 1
  let useMaterials = true
  let focusWas: HTMLElement | null = null

  const root = document.createElement('div')
  root.className = 'ebmk-root'
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Marketplace')
  root.innerHTML = `<div class="ebmk-top"><h2>Marketplace</h2><div class="ebmk-purse"></div><button type="button" data-key="close">Close</button></div>
    <div class="ebmk-tabs" role="tablist" aria-label="Shelves">${TAB_IDS.map((t) => `<button type="button" role="tab" id="ebmk-tab-${t}" aria-controls="ebmk-main" data-key="tab:${t}">${SHOP_TABS[t]}</button>`).join('')}</div>
    <div class="ebmk-main" id="ebmk-main" role="tabpanel"></div><div class="ebmk-say" role="status"></div>`
  const main = root.querySelector<HTMLElement>('.ebmk-main')!
  const purse = root.querySelector<HTMLElement>('.ebmk-purse')!
  const line = root.querySelector<HTMLElement>('.ebmk-say')!
  ;(props.parent ?? document.body).append(root)

  /** How many a press trades: the chosen number, or as many as go (at least 1, so the card can say why not). */
  const count = (most: number): number => (many === 'max' ? Math.max(1, most) : many)

  const bar = (text: string): string =>
    `<div class="ebmk-bar"><p>${text}</p><div class="ebmk-many" role="group" aria-label="How many at once">${MANY.map((n) =>
      `<button type="button" data-key="many:${n}" aria-pressed="${n === many}">${n === 'max' ? 'Max' : `×${n}`}</button>`).join('')}</div></div>`

  const grid = (cards: string[]): string => `<div class="ebmk-grid">${cards.join('')}</div>`

  function buildings({ market }: ShopView): string {
    return `<div class="ebmk-bar"><p>Materials from your store room can stand in for up to half of an upgrade's gold, at the full price you paid.</p>
      <div class="ebmk-many"><button type="button" data-key="materials" aria-pressed="${useMaterials}">Use materials: ${useMaterials ? 'on' : 'off'}</button></div></div>` +
      grid(BUILDING_IDS.map((id) => {
        const o = upgradeOffer(market, id, useMaterials)
        const level = market.profile.levels[id]
        const name = BUILDING_NAMES[id]
        const now = buildingText(id, level)
        return card({
          mark: iconSvg(id), name, have: `Level ${level}`,
          note: o.next === null ? `Now: ${now}.` : `Now: ${now}.<br>Next: ${buildingText(id, o.next)}.`,
          price: o.next === null ? 'As high as it goes' : costText(o.cost), small: o.saved ? `and ${loads(o.materials)}` : '',
          button: o.next === null ? undefined : { key: `upgrade:${id}`, text: `To level ${o.next}`, label: `${name} to level ${o.next}`, no: o.block ? upgradeBlockText(o.block) : '' },
        })
      }))
  }

  const goodCard = (g: Good, { market, faction }: ShopView): string => {
    const n = count(mostToBuy(market, g.id))
    const q = quoteBuy(market, faction, g.id, n)
    return card({
      mark: iconSvg(g.id), name: g.name, note: g.note, have: `${market.stock[g.id]} / ${ROOM[g.shelf]}`, price: costText(q.cost),
      small: n > 1 ? `${costText(g.price)} each` : '',
      button: { key: `buy:${g.id}`, text: `Buy ${n}`, label: `Buy ${n} ${g.name}`, no: q.refusal ? BUY_TEXT[q.refusal] : '' },
    })
  }
  const shelf = (which: Shelf, text: string) => (v: ShopView): string => bar(text) + grid(goodsFor(v.faction, which).map((g) => goodCard(g, v)))

  function looks({ market, faction, shards }: ShopView): string {
    const { cosmetics } = market.profile
    return '<div class="ebmk-bar"><p>For your hero. Looks cost Cosmetic Shards, never gold or essence, and change nothing in a fight.</p></div>' +
      grid(looksOf(faction).filter((l) => l.shards !== undefined || isUnlocked(cosmetics, l.id)).map((l) => {
        const on = isEquipped(cosmetics, l.id)
        const mine = isUnlocked(cosmetics, l.id)
        const price = l.shards ?? 0
        const short = price - shards
        return card({
          mark: `<i class="ebmk-dot" style="background:${hex(l.swatch)}"></i>`, name: l.name, note: `${KIND_NAMES[l.kind]}. ${l.note}`, on,
          price: on ? 'Worn' : mine ? 'Yours' : `${price} Shards`,
          button: mine
            ? { key: `look:${l.id}`, text: on ? 'Take off' : 'Put on', label: `${on ? 'Take off' : 'Put on'} ${l.name}` }
            : { key: `look:${l.id}`, text: 'Buy', label: `Buy ${l.name}`, no: short > 0 ? `${num(short)} Shards short` : '' },
        })
      }))
  }

  function sell({ market }: ShopView): string {
    const row = (id: SaleId, name: string, note: string, have: number, each: Readonly<Resources>): string => {
      const n = count(mostToSell(market, id))
      const q = quoteSell(market, id, n)
      return card({
        mark: iconSvg(id), name, note, have: `${num(have)} in store`, price: `+${costText(q.gain)}`, small: n > 1 ? `${costText(each)} each` : '',
        button: { key: `sell:${id}`, text: `Sell ${n}`, label: `Sell ${n} ${name}`, no: q.refusal ? SELL_TEXT[q.refusal] : '' },
      })
    }
    // (ammunition of a faction played before is still worth something)
    const goods = GOODS.filter((g) => market.stock[g.id] > 0)
    return bar('The merchants buy goods back at half price. A sale your vault has no room for is not made.') + grid([
      row('essence', 'Elemental Essence', 'Upgrades and the forge need it too.', market.profile.wallet.essence, { gold: ESSENCE_GOLD, essence: 0 }),
      ...goods.map((g) => row(g.id, g.name, g.note, market.stock[g.id], sellPrice(g))),
    ])
  }

  const SHELVES: Readonly<Record<ShopTab, (v: ShopView) => string>> = {
    buildings, looks, sell,
    ammo: shelf('ammo', 'Shots for your upper wall. They wait in the store room: the cannons do not draw on it yet.'),
    materials: shelf('materials', 'Building materials. Use them for upgrades on the Buildings shelf, or sell them again.'),
  }

  function paint(): void {
    const v = props.view()
    const { wallet } = v.market.profile
    const cap = vaultOf(v.market.profile)
    const held = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement.dataset.key : undefined
    root.style.setProperty('--c', hex(FACTION_COLORS[v.faction].accent))
    root.querySelector('h2')!.textContent = `${FACTION_NAMES[v.faction]} Marketplace`
    purse.innerHTML = `<span><b>${num(wallet.gold)}</b> / ${num(cap.gold)} gold</span><span><b>${num(wallet.essence)}</b> / ${num(cap.essence)} essence</span><span><b>${num(v.shards)}</b> Shards</span>`
    for (const t of TAB_IDS) {
      const b = root.querySelector<HTMLElement>(`#ebmk-tab-${t}`)!
      b.setAttribute('aria-selected', String(t === tab))
      b.tabIndex = t === tab ? 0 : -1
    }
    main.setAttribute('aria-labelledby', `ebmk-tab-${tab}`)
    const at = main.scrollTop
    main.innerHTML = SHELVES[tab](v)
    main.scrollTop = at
    // the last of a good was sold and its card is gone: the shelf's own tab takes the focus
    if (held) (root.querySelector<HTMLElement>(`[data-key="${held}"]`) ?? tabButton()).focus({ preventScroll: true })
  }

  const tabButton = (): HTMLElement => root.querySelector<HTMLElement>(`#ebmk-tab-${tab}`)!

  function show(next: ShopTab): void {
    tab = next
    line.textContent = ''
    paint()
    main.scrollTop = 0
    tabButton().focus({ preventScroll: true })
  }

  function act(a: ShopAct): void {
    line.textContent = props.act(a)
    paint()
  }

  function press(key: string): void {
    const cut = key.indexOf(':')
    const what = cut < 0 ? key : key.slice(0, cut)
    const id = key.slice(cut + 1)
    const v = props.view()
    switch (what) {
      case 'close': return close()
      case 'tab': return show(id as ShopTab)
      case 'many':
        many = MANY.find((n) => String(n) === id) ?? 1
        return paint()
      case 'materials':
        useMaterials = !useMaterials
        return paint()
      case 'upgrade': return act({ do: 'upgrade', id: id as BuildingId, useMaterials })
      case 'buy': return act({ do: 'buy', id, n: count(mostToBuy(v.market, id)) })
      case 'sell': return act({ do: 'sell', id, n: count(mostToSell(v.market, id)) })
      case 'look': {
        const { cosmetics } = v.market.profile
        act({ do: !isUnlocked(cosmetics, id) ? 'buy-look' : isEquipped(cosmetics, id) ? 'take-off' : 'wear', id })
      }
    }
  }

  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-key]')
    if (b && b.getAttribute('aria-disabled') !== 'true') press(b.dataset.key!)
  })
  // nothing done on this screen reaches the city or the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  // On window, before the game's own listeners; only there while open, so the walk gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    const on = document.activeElement as HTMLElement | null
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) close()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const stops = [...root.querySelectorAll<HTMLElement>('button')].filter((b) => b.tabIndex >= 0)
      const at = stops.indexOf(on!)
      stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    } else if (on?.getAttribute('role') === 'tab' && /^Arrow|^Home$|^End$/.test(e.key)) {
      e.preventDefault()
      const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? TAB_IDS.length - 1 : 1
      show(e.key === 'Home' ? TAB_IDS[0] : e.key === 'End' ? TAB_IDS[TAB_IDS.length - 1] : TAB_IDS[(TAB_IDS.indexOf(tab) + step) % TAB_IDS.length])
    } else if ((e.key === 'Enter' || e.key === ' ') && e.repeat) e.preventDefault() // a held key must not spend the whole purse
  }

  function open(next: ShopTab = tab): void {
    if (isOpen) return
    isOpen = true
    if (document.pointerLockElement) document.exitPointerLock()
    focusWas = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.hidden = false
    window.addEventListener('keydown', onKey, true)
    show(next)
  }

  function shut(): void {
    isOpen = false
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (focusWas?.isConnected) focusWas.focus({ preventScroll: true })
    focusWas = null
  }

  function close(): void {
    if (!isOpen) return
    shut()
    props.onClose?.()
  }

  return {
    open,
    close,
    refresh() {
      if (isOpen) paint()
    },
    get isOpen() { return isOpen },
    get tab() { return tab },
    destroy() {
      if (isOpen) shut()
      root.remove()
    },
  }
}

/** The good's name, or what else was sold. */
export const saleName = (id: string): string => (id === 'essence' ? 'Elemental Essence' : (goodOf(id)?.name ?? id))
