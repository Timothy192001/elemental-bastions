// The shop on the main menu: the looks of the element shown, one tapped to see it on the fighter, and one button that buys
// it, puts it on or takes it off. Videos and packs appear only in a build that has them (adapters.ts).

import type { ElementId } from '../game/elements.ts'
import { getStore } from './adapters.ts'
import { CATALOG, FAMILY, PRODUCTS, SLOTS, type ShopItem } from './catalog.ts'
import { PAY, VIDEO, isWorn, missing } from './economy.ts'
import { buy, getShop, onShop, purchase, restorePurchases, unwear, videosNow, watchVideo, wear } from './store.ts'

const CSS = `
.ebshop{display:flex;flex-direction:column;min-height:0;height:100%;border:1px solid color-mix(in srgb,var(--c) 55%,transparent);border-radius:14px;background:rgba(18,15,12,.9);overflow:hidden}
.ebshop-head{display:flex;align-items:center;gap:10px;padding:8px 8px 6px 14px}
.ebshop-head h2{flex:1;margin:0;font-size:20px;color:var(--c)}
.ebshop-list{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:0 10px 8px}
.ebshop-list h3{margin:8px 4px 4px;color:#cbbd9f;font:700 11px/1.2 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase}
.ebshop button{min-height:44px;border:1px solid rgba(243,230,200,.22);border-radius:10px;background:rgba(255,244,220,.05);color:#f3e6c8;font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
.ebshop button:hover,.ebshop button:focus-visible{border-color:var(--c)}
.ebshop .ebshop-item{display:grid;grid-template-columns:26px minmax(0,1fr) auto;align-items:center;gap:10px;width:100%;margin:0 0 5px;padding:6px 10px;text-align:left}
.ebshop-item i{width:26px;height:26px;border-radius:7px;background:var(--s);box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
.ebshop-item b{display:block}.ebshop-item small{color:#b7aa8e;font-weight:400;font-size:12px}
.ebshop-item em{font-style:normal;font-size:13px;color:#e2c879;white-space:nowrap}
.ebshop-item[aria-pressed="true"]{border-color:var(--c);background:color-mix(in srgb,var(--c) 22%,transparent)}
.ebshop-foot{display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px 10px;border-top:1px solid rgba(243,230,200,.14)}
.ebshop-foot p{flex-basis:100%;margin:0 4px;color:#cbbd9f;font-size:12px;line-height:1.35}
.ebshop-foot button{flex:1;padding:6px 10px}
.ebshop .ebshop-main{border-color:var(--c);background:color-mix(in srgb,var(--c) 32%,transparent);color:#fff}
.ebshop button:disabled{opacity:.6;cursor:default;border-style:dashed}
@media (max-height:500px){.ebshop-head{padding-top:4px;padding-bottom:2px}.ebshop-head h2{font-size:17px}.ebshop-item small{display:none}.ebshop-list h3{margin-top:4px}.ebshop-foot{padding:6px 8px}}
`

export interface ShopPanel {
  root: HTMLElement
  /** another element's looks */
  show(el: ElementId): void
  close(): void
}

const word = (i: ShopItem): string => (i.money === 'coins' ? 'Coins' : i.price === 1 ? 'Shard' : 'Shards')

/** `tried`: an item is looked at (null: nothing but what is worn). */
export function openShopPanel(parent: HTMLElement, first: ElementId, tried: (i: ShopItem | null) => void, onClose: () => void): ShopPanel {
  if (!document.getElementById('ebshop-css')) {
    const style = document.createElement('style')
    style.id = 'ebshop-css'
    style.textContent = CSS
    document.head.append(style)
  }
  let el = first
  let at: ShopItem | null = null
  let note = ''
  let busy = false
  let prices = new Map<string, string>()
  const root = document.createElement('section')
  root.className = 'ebshop'
  root.setAttribute('aria-labelledby', 'ebshop-title')
  root.innerHTML = `<header class="ebshop-head"><h2 id="ebshop-title"></h2><button type="button" data-do="close" aria-label="Close the shop" style="min-width:64px">Back</button></header><div class="ebshop-list"></div><footer class="ebshop-foot"><p role="status"></p><button type="button" class="ebshop-main" data-do="main"></button><button type="button" data-do="video"></button></footer>`
  const q = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!
  const list = q('.ebshop-list')

  function row(key: string, swatch: number, name: string, small: string, right: string, pressed: boolean): HTMLButtonElement {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'ebshop-item'
    b.dataset.key = key
    b.style.setProperty('--s', `#${swatch.toString(16).padStart(6, '0')}`)
    b.setAttribute('aria-pressed', String(pressed))
    b.innerHTML = '<i></i><span><b></b><small></small></span><em></em>'
    b.querySelector('b')!.textContent = name
    b.querySelector('small')!.textContent = small
    b.querySelector('em')!.textContent = right
    return b
  }
  const title = (text: string): HTMLElement => Object.assign(document.createElement('h3'), { textContent: text })

  function paint(): void {
    const s = getShop()
    const focus = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined
    const top = list.scrollTop
    q('h2').textContent = `${FAMILY[el]} looks`
    list.replaceChildren(
      ...SLOTS.flatMap((slot) => [
        title(slot.name),
        ...CATALOG.filter((i) => i.el === el && i.slot === slot.id).map((i) => row(i.id, i.swatch, i.name, i.note, isWorn(s, i) ? 'Worn' : s.owned.includes(i.id) ? 'Owned' : `${i.price} ${word(i)}`, at === i)),
      ]),
    )
    const packs = PRODUCTS.filter((p) => prices.has(p.id) && (p.pass || p.items.some((id) => CATALOG.find((i) => i.id === id)?.el === el)))
    if (packs.length) {
      list.append(title('Packs · looks only'))
      for (const p of packs) {
        const have = p.pass ? s.pass : p.items.every((id) => s.owned.includes(id))
        const b = row(`product:${p.id}`, 0xe2b84a, p.name, p.note, have ? 'Owned' : prices.get(p.id)!, false)
        b.disabled = have || busy
        list.append(b)
      }
      const b = row('restore', 0x6a6458, 'Restore purchases', 'Bought on another device', '', false)
      b.disabled = busy
      list.append(b)
    }
    list.scrollTop = top
    if (focus) list.querySelector<HTMLElement>(`[data-key="${focus}"]`)?.focus({ preventScroll: true })

    const main = q<HTMLButtonElement>('[data-do="main"]')
    main.hidden = !at
    let hint = `Bounties and new ranks pay Coins, a win pays ${PAY.winShards === 1 ? 'a Shard' : `${PAY.winShards} Shards`}. Looks only: nothing here makes you stronger.`
    if (at) {
      const lack = missing(s, at)
      const have = s.owned.includes(at.id)
      main.disabled = !have && lack > 0
      main.textContent = isWorn(s, at) ? 'Take off' : have ? 'Wear' : lack > 0 ? `${lack} more ${at.money === 'coins' ? 'Coins' : lack === 1 ? 'Shard' : 'Shards'} to go` : `Buy for ${at.price} ${word(at)}`
      hint = at.slot === 'armor' ? `${at.name}: seen on Battlegear and Samurai Armor (Character designer).` : at.slot === 'stance' ? `${at.name}: what your fighter does after a win.` : `${at.name}: ${at.note}`
    }
    q('p').textContent = note || hint
    const video = q<HTMLButtonElement>('[data-do="video"]')
    const left = videosNow()
    video.hidden = !left && !busy
    video.disabled = busy
    video.textContent = `Watch a video: +${VIDEO.coins} Coins (${left} left today)`
  }

  /** Something that takes a while and must not be tapped twice. */
  async function slowly(what: () => Promise<string>): Promise<void> {
    if (busy) return
    busy = true
    paint()
    const said = await what()
    busy = false
    note = said
    if (root.isConnected) paint()
  }

  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b) return
    note = ''
    const key = b.dataset.key ?? ''
    if (b.dataset.do === 'close') close()
    else if (b.dataset.do === 'video') void slowly(async () => ((await watchVideo()) === 'watched' ? `+${VIDEO.coins} Coins. Thank you for watching.` : 'No Coins this time: the video did not play to its end.'))
    else if (b.dataset.do === 'main' && at) {
      const i = at
      if (isWorn(getShop(), i)) {
        unwear(i.el, i.slot)
        at = null
      } else if (getShop().owned.includes(i.id)) wear(i.id)
      else if (buy(i.id)) note = `${i.name} is yours, and on.`
      tried(at)
      paint()
    } else if (key === 'restore') void slowly(async () => ((await restorePurchases()) ? 'Your purchases are back.' : 'Nothing new to restore.'))
    else if (key.startsWith('product:')) void slowly(async () => ((await purchase(key.slice(8))) ? 'Thank you! It is yours.' : 'Nothing was bought.'))
    else {
      const i = CATALOG.find((x) => x.id === key) ?? null
      at = at === i ? null : i
      tried(at)
      paint()
    }
  })

  const off = onShop(paint)
  function close(): void {
    off()
    root.remove()
    onClose()
  }
  parent.append(root)
  paint()
  void getStore().products().then((all) => {
    prices = new Map(all.map((p) => [p.id, p.price]))
    if (root.isConnected && prices.size) paint()
  }, () => {})
  return {
    root,
    show(next) {
      if (next === el) return
      el = next
      at = null
      note = ''
      list.scrollTop = 0
      paint()
    },
    close,
  }
}
