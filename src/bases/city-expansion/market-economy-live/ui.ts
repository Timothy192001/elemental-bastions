// The caravan's trading screen (`ebcv-` CSS): the day's bulk deals on the left, gold weighed out for essence on the right.
// It decides nothing: prices and purchases come from its host. Touch, mouse and keyboard; Escape or Close leaves.
import { FACTION_NAMES, type FactionId } from '../../core/index.ts'
import type { DealOffer, CaravanError, CaravanResult, ExchangeQuote } from './trade.ts'
import { GOODS, type CargoKind, type GoodId } from './goods.ts'
import { EXCHANGE } from './prices.ts'
import { CARAVAN_THEMES } from './theme.ts'

export interface CaravanView {
  readonly house: string
  readonly visitor: FactionId
  /** Seconds until the caravan leaves; null: it has gone. */
  readonly leaves: number | null
  readonly now: number
  readonly gold: number
  readonly essence: number
  readonly offers: readonly DealOffer[]
  /** Gold for one essence now, and over the last day, oldest first. */
  readonly rate: number
  readonly rates: readonly number[]
  readonly trend: (good: GoodId) => 'up' | 'down' | 'steady'
}
export interface CaravanUIHost {
  view(): CaravanView
  quote(essence: number): ExchangeQuote | null
  buy(dealId: string, expect: number): CaravanResult
  exchange(essence: number, expect: number): CaravanResult
  closed?(): void
}

const CSS = `
.ebcv-root{position:fixed;inset:0;z-index:40;display:grid;place-items:center;background:rgba(12,9,6,.62);font:500 14px/1.35 system-ui,sans-serif;color:#f1e6cf;padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));touch-action:manipulation}
.ebcv-root[hidden]{display:none}
.ebcv-root *{box-sizing:border-box}
.ebcv-panel{position:relative;width:min(980px,100%);max-height:100%;display:flex;flex-direction:column;background:linear-gradient(#2c241b,#1f1913);border:1px solid #5d4a31;border-top:3px solid var(--ebcv-trim);border-radius:10px;box-shadow:0 18px 60px rgba(0,0,0,.6);overflow:hidden}
.ebcv-head{display:flex;align-items:center;gap:14px;padding:10px 14px;border-bottom:1px solid #4a3b28}
.ebcv-title{flex:1;min-width:0}
.ebcv-title h2{margin:0;font:700 19px/1.15 Georgia,serif;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ebcv-title p{margin:2px 0 0;color:#c4b290;font-size:12.5px}
.ebcv-purse{display:flex;gap:12px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.ebcv-purse span{display:inline-flex;align-items:center;gap:6px}
.ebcv-dot{width:13px;height:13px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffe9a8,#d79a2c 55%,#8a5b12)}
.ebcv-dot.e{border-radius:3px 3px 6px 6px;background:linear-gradient(#fff8,transparent 40%),var(--ebcv-glow)}
.ebcv-root button{font:700 14px/1 system-ui,sans-serif;color:inherit;min-height:44px;min-width:44px;border-radius:8px;border:1px solid #6b5639;background:#3a2e20;cursor:pointer;padding:0 12px}
.ebcv-root button:focus-visible,.ebcv-root input:focus-visible{outline:2px solid #ffd98a;outline-offset:2px}
.ebcv-root button.go{background:linear-gradient(#c99440,#a06f26);border-color:#dfb05f;color:#1d1408}
.ebcv-root button:disabled{background:#2a231a;border-color:#43372a;color:#9a8b70;cursor:default}
.ebcv-body{display:grid;grid-template-columns:1fr 288px;min-height:0;flex:1}
.ebcv-deals{overflow:auto;padding:10px 12px;display:grid;gap:8px;align-content:start;overscroll-behavior:contain}
.ebcv-deal{display:grid;grid-template-columns:44px 1fr auto;gap:4px 12px;align-items:center;padding:9px 10px;border:1px solid #493a28;border-radius:8px;background:#2a2219}
.ebcv-deal.flash{border-color:var(--ebcv-trim);background:linear-gradient(90deg,color-mix(in srgb,var(--ebcv-cloth) 32%,#2a2219),#2a2219 65%)}
.ebcv-deal.shut{opacity:.62}
.ebcv-deal svg{width:44px;height:44px}
.ebcv-deal h3{margin:0;font-size:15px;line-height:1.2}
.ebcv-deal h3 small{font-weight:600;font-size:12px;color:#d9c59c;margin-left:6px}
.ebcv-deal p{margin:2px 0 0;font-size:12.5px;color:#c4b290}
.ebcv-buy{display:grid;justify-items:end;gap:4px}
.ebcv-buy button{min-width:112px;font-variant-numeric:tabular-nums}
.ebcv-was{font-size:12px;color:#c4b290;white-space:nowrap}
.ebcv-was s{opacity:.8}.ebcv-was b{color:#a9d98a}
.ebcv-up{color:#f0a184}.ebcv-down{color:#a9d98a}
.ebcv-side{border-left:1px solid #4a3b28;padding:12px;overflow:auto;display:flex;flex-direction:column;gap:9px}
.ebcv-side h3{margin:0;font:700 16px/1.2 Georgia,serif}
.ebcv-side p{margin:0;font-size:12.5px;color:#c4b290}
.ebcv-rate{font-variant-numeric:tabular-nums}
.ebcv-chart{width:100%;height:40px;display:block}
.ebcv-amount{display:flex;align-items:center;gap:8px}
.ebcv-amount input{flex:1;min-width:0;height:44px;accent-color:#d29b45}
.ebcv-sum{display:flex;justify-content:space-between;font-weight:700;font-variant-numeric:tabular-nums}
.ebcv-say{min-height:20px;padding:7px 14px;border-top:1px solid #4a3b28;font-size:13.5px;color:#e7d5ae}
.ebcv-say.no{color:#f3b09a}.ebcv-say.yes{color:#c6eaa6;font-weight:700}
.ebcv-say.yes{animation:ebcv-pop .5s cubic-bezier(.2,1.5,.4,1)}
@keyframes ebcv-pop{from{transform:translateY(8px);opacity:0}to{transform:none;opacity:1}}
.ebcv-chip{position:absolute;pointer-events:none;font-weight:800;font-size:17px;color:#ffe2a0;text-shadow:0 2px 6px #000;animation:ebcv-rise 1.3s ease-out forwards}
@keyframes ebcv-rise{0%{transform:translate(-50%,0) scale(.7);opacity:0}18%{transform:translate(-50%,-12px) scale(1.12);opacity:1}70%{opacity:1}100%{transform:translate(-50%,-56px);opacity:0}}
.ebcv-calm .ebcv-say.yes,.ebcv-calm .ebcv-chip{animation-duration:.01s}
.ebcv-calm .ebcv-chip{display:none}
@media (max-width:640px){.ebcv-body{grid-template-columns:1fr;overflow:auto}.ebcv-deals,.ebcv-side{overflow:visible}.ebcv-side{border-left:0;border-top:1px solid #4a3b28}.ebcv-head{flex-wrap:wrap;gap:6px 12px}.ebcv-title{flex-basis:60%}.ebcv-purse{order:3}}
@media (max-height:460px){.ebcv-head{padding:5px 12px}.ebcv-title h2{font-size:16px}.ebcv-body{grid-template-columns:1fr 262px}.ebcv-side{padding:8px 12px;gap:5px}.ebcv-deals{padding:7px 10px;gap:6px}.ebcv-deal{padding:6px 9px}.ebcv-chart{height:28px}.ebcv-say{padding:4px 12px}}
@media (max-width:640px) and (max-height:460px){.ebcv-body{grid-template-columns:1fr}}
`

/** Small drawings of the loads, on a 44 px square. */
const ICONS: Readonly<Record<CargoKind, string>> = {
  crate: '<path d="M6 14 22 8l16 6v18l-16 7-16-7z" fill="#8a6c4b"/><path d="M6 14l16 6 16-6M22 20v19M6 20l16 6 16-6M6 26l16 6 16-6" stroke="#4d3823" stroke-width="1.6" fill="none"/>',
  sack: '<path d="M16 13c-9 6-12 26-3 27h18c9-1 6-21-3-27z" fill="#b39c70"/><path d="M15 6c3 3 11 3 14 0l-2 7H17z" fill="#c9b48a"/><path d="M15 13h14" stroke="#6f5a38" stroke-width="3"/><path d="M13 27h18" stroke="#6f5a38" stroke-width="1.4" opacity=".6"/>',
  barrel: '<path d="M13 6h18c5 10 5 22 0 32H13C8 28 8 16 13 6z" fill="#8a6c4b"/><path d="M11.500 12h21M10 19h24M10 26h24M11.500 33h21" stroke="#4e4b46" stroke-width="2.400"/>',
  jar: '<path d="M17 8h10v4c9 4 11 16 4 27H13C6 28 8 16 17 12z" fill="#a06a48"/><path d="M15 8h14" stroke="#c9b48a" stroke-width="4"/><path d="M10 23c7 3 17 3 24 0" stroke="#e0cda2" stroke-width="1.600" fill="none"/>',
  chest: '<path d="M6 20c0-12 32-12 32 0v18H6z" fill="#8a6c4b"/><path d="M6 21h32M13 12v26M31 12v26" stroke="#c08f45" stroke-width="2.600"/><rect x="19" y="18" width="6" height="8" rx="1" fill="#4e4b46"/>',
  ingots: '<path d="M4 37l3-9h13l3 9zM21 37l3-9h13l3 9z" fill="#8d9193"/><path d="M12.500 26l3-9h13l3 9z" fill="#b4b8ba"/><path d="M7 28h13M24 28h13M15.500 17h13" stroke="#dfe3e4" stroke-width="1.600"/>',
  bale: '<rect x="5" y="12" width="34" height="25" rx="6" fill="#b9ad8b"/><path d="M5 20h34M5 29h34" stroke="#747a5c" stroke-width="3"/><path d="M15 12v25M29 12v25" stroke="#6f5a38" stroke-width="2.200"/>',
  flasks: '<path d="M5 26h34v12H5z" fill="#8a6c4b"/><path d="M10 14c-5 5-4 13 0 13h4c4 0 5-8 0-13V8h-4zM21 14c-5 5-4 13 0 13h4c4 0 5-8 0-13V8h-4zM31 14c-5 5-4 13 0 13h3c4 0 5-8 0-13V8h-3z" fill="var(--ebcv-glow)"/><path d="M9.500 7h5M20.500 7h5M30.500 7h5" stroke="#c9b48a" stroke-width="3"/>',
}

/** 75 -> "1:15", 3700 -> "1 h 01 min". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  const two = (n: number): string => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)} h ${two(Math.floor((s % 3600) / 60))} min` : `${Math.floor(s / 60)}:${two(s % 60)}`
}
export const amount = (n: number): string => Math.round(n).toLocaleString('en-US')

export function errorText(e: CaravanError): string {
  switch (e.reason) {
    case 'funds': return `You are ${amount(e.missing)} gold short.`
    case 'no-room': return e.room > 0 ? `Your stores have room for only ${amount(e.room)} more essence.` : 'Your essence stores are full.'
    case 'daily-limit': return e.left > 0 ? `Only ${amount(e.left)} more essence today.` : 'No more essence today. The scales are out again tomorrow.'
    case 'closed': return 'That deal is not open right now.'
    case 'sold-out': return 'That deal is sold out.'
    case 'price-changed': return 'The price has just changed. Have another look.'
    case 'no-caravan': return 'The caravan has gone.'
    case 'not-stored': return 'That could not be saved, so nothing was bought.'
    default: return 'That cannot be bought.'
  }
}

export function gainText(r: Extract<CaravanResult, { ok: true }>['receipt']): string {
  return r.goods.length ? r.goods.map((g) => `${g.qty} ${GOODS[g.id].name}`).join(', ') : `${amount(r.essence)} essence`
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export class CaravanUI {
  readonly root = el('div', 'ebcv-root')
  private readonly host: CaravanUIHost
  private readonly style = el('style')
  private readonly panel = el('div', 'ebcv-panel')
  private readonly name = el('h2')
  private readonly time = el('p')
  private readonly gold = el('b')
  private readonly essence = el('b')
  private readonly deals = el('div', 'ebcv-deals')
  private readonly rate = el('p', 'ebcv-rate')
  private readonly chart = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  private readonly slider = el('input')
  private readonly pays = el('span')
  private readonly gets = el('span')
  private readonly left = el('p')
  private readonly weigh = el('button', 'go')
  private readonly say = el('div', 'ebcv-say')
  private drawn = ''
  private wait = 0
  private before: Element | null = null
  /** The purse as it is shown: it runs to its new value. */
  private shown = { gold: 0, essence: 0 }

  constructor(host: CaravanUIHost, parent: HTMLElement = document.body, calm = false) {
    this.host = host
    this.style.textContent = CSS
    const { root, panel } = this
    root.hidden = true
    root.classList.toggle('ebcv-calm', calm)
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Caravan')
    const head = el('div', 'ebcv-head'), title = el('div', 'ebcv-title'), purse = el('div', 'ebcv-purse'), close = el('button', '', 'Close')
    title.append(this.name, this.time)
    for (const [cls, n, label] of [['ebcv-dot', this.gold, 'Base Gold'], ['ebcv-dot e', this.essence, 'Elemental Essence']] as const) {
      const s = el('span')
      s.title = label
      s.append(el('i', cls), n)
      purse.append(s)
    }
    close.onclick = () => this.close()
    head.append(title, purse, close)
    const side = el('div', 'ebcv-side'), row = el('div', 'ebcv-amount'), sum = el('div', 'ebcv-sum')
    const less = el('button', '', '\u2212'), more = el('button', '', '+')
    less.setAttribute('aria-label', 'Less essence')
    more.setAttribute('aria-label', 'More essence')
    Object.assign(this.slider, { type: 'range', min: String(EXCHANGE.step), max: String(EXCHANGE.daily), step: String(EXCHANGE.step), value: '20' })
    this.slider.setAttribute('aria-label', 'Essence to buy')
    this.slider.oninput = () => this.weighing()
    const nudge = (by: number) => (): void => { this.slider.value = String(Number(this.slider.value) + by * EXCHANGE.step); this.weighing() }
    less.onclick = nudge(-1)
    more.onclick = nudge(1)
    row.append(less, this.slider, more)
    sum.append(this.pays, this.gets)
    this.chart.setAttribute('class', 'ebcv-chart')
    this.chart.setAttribute('viewBox', '0 0 240 40')
    this.chart.setAttribute('preserveAspectRatio', 'none')
    this.chart.setAttribute('aria-hidden', 'true')
    this.weigh.onclick = () => this.exchange()
    side.append(el('h3', '', 'Gold for Essence'), this.rate, this.chart, row, sum, this.weigh, this.left)
    const body = el('div', 'ebcv-body')
    body.append(this.deals, side)
    this.say.setAttribute('role', 'status')
    panel.append(head, body, this.say)
    root.append(this.style, panel)
    // nothing that happens in here reaches the game
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'click', 'wheel', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup']) root.addEventListener(type, (e) => e.stopPropagation())
    root.addEventListener('click', (e) => { if (e.target === root) this.close() })
    parent.append(root)
  }

  get isOpen(): boolean {
    return !this.root.hidden
  }

  open(): void {
    if (this.isOpen) return
    this.before = document.activeElement
    this.root.hidden = false
    this.drawn = ''
    this.message('', '')
    const v = this.host.view()
    this.shown = { gold: v.gold, essence: v.essence }
    this.draw()
    document.addEventListener('keydown', this.keys, true)
    this.root.querySelector<HTMLElement>('.ebcv-head button')?.focus({ preventScroll: true })
  }

  close(): void {
    if (!this.isOpen) return
    this.root.hidden = true
    document.removeEventListener('keydown', this.keys, true)
    if (this.before instanceof HTMLElement) this.before.focus({ preventScroll: true })
    this.before = null
    this.host.closed?.()
  }

  private readonly keys = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      this.close()
    } else if (e.key === 'Tab') {
      const all = [...this.root.querySelectorAll<HTMLElement>('button:not(:disabled),input')]
      const i = all.indexOf(document.activeElement as HTMLElement)
      const to = i < 0 ? 0 : i + (e.shiftKey ? -1 : 1)
      if (to >= 0 && to < all.length && i >= 0) return
      e.preventDefault()
      all[(to + all.length) % all.length]?.focus()
    }
  }

  update(dt: number): void {
    if (!this.isOpen) return
    const v = this.host.view()
    for (const [k, node] of [['gold', this.gold], ['essence', this.essence]] as const) {
      const d = v[k] - this.shown[k]
      this.shown[k] = Math.abs(d) < 1 ? v[k] : this.shown[k] + d * (1 - Math.exp(-dt * 7))
      const text = amount(this.shown[k])
      if (node.textContent !== text) node.textContent = text
    }
    this.wait -= dt
    if (this.wait > 0) return
    this.wait = 0.5
    this.draw()
  }

  private draw(): void {
    const v = this.host.view(), t = CARAVAN_THEMES[v.visitor]
    const set = (k: string, n: number): void => this.root.style.setProperty(k, hex(n))
    set('--ebcv-trim', t.trim); set('--ebcv-glow', t.glow); set('--ebcv-cloth', t.clothB)
    this.name.textContent = v.house
    this.time.textContent = v.leaves === null ? 'The wagons have rolled on.' : `${FACTION_NAMES[v.visitor]} caravan \u00b7 leaves in ${clock(v.leaves)}`
    // (only drawn anew when something in it has changed, so a finger on a button keeps its button)
    const key = JSON.stringify([v.offers.map((o) => [o.id, o.gold, o.left, o.open, v.trend(o.good)]), v.gold, v.leaves === null])
    if (key !== this.drawn) {
      this.drawn = key
      this.list(v)
    }
    for (const o of v.offers) {
      const node = this.deals.querySelector(`[data-time="${o.id}"]`)
      if (node) node.textContent = this.when(o, v.now)
    }
    this.rate.textContent = `${v.rate.toFixed(2)} gold for 1 essence `
    const trend = v.trend('essence')
    if (trend !== 'steady') this.rate.append(el('span', `ebcv-${trend}`, trend === 'up' ? '\u25b2 rising' : '\u25bc falling'))
    this.plot(v.rates)
    this.weighing()
  }

  private when(o: DealOffer, now: number): string {
    if (now < o.from) return `opens in ${clock((o.from - now) / 1000)}`
    if (now >= o.until) return 'over for today'
    return `${o.left} left \u00b7 ${o.kind === 'flash' ? 'closes' : 'changes'} in ${clock((o.until - now) / 1000)}`
  }

  private list(v: CaravanView): void {
    const held = (document.activeElement as HTMLElement | null)?.dataset?.deal
    const top = this.deals.scrollTop
    const rank = (o: DealOffer): number => (o.open && o.left ? (o.kind === 'flash' ? 0 : 1) : v.now < o.from ? 2 : 3)
    this.deals.replaceChildren(...[...v.offers].sort((a, b) => rank(a) - rank(b) || a.from - b.from).map((o) => {
      const g = GOODS[o.good]
      const card = el('div', `ebcv-deal${o.kind === 'flash' ? ' flash' : ''}${rank(o) > 1 ? ' shut' : ''}`)
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      icon.setAttribute('viewBox', '0 0 44 44')
      icon.setAttribute('aria-hidden', 'true')
      icon.innerHTML = ICONS[g.cargo]
      const text = el('div'), h = el('h3', '', `${o.name}`), when = el('p')
      h.append(el('small', '', o.good === 'essence' ? `${o.qty} essence` : `${o.qty} \u00d7 ${g.name}`))
      when.dataset.time = o.id
      text.append(h, el('p', '', g.note), when)
      const buy = el('div', 'ebcv-buy'), b = el('button', 'go', o.left ? `${amount(o.gold)} gold` : 'Sold out')
      b.dataset.deal = o.id
      b.disabled = !o.open || !o.left || v.leaves === null
      b.setAttribute('aria-label', `Buy ${o.name} for ${o.gold} gold`)
      b.onclick = () => this.buy(o, b)
      const was = el('span', 'ebcv-was'), trend = v.trend(o.good)
      was.append(el('s', '', amount(o.worth)), ' ', el('b', '', `\u2212${o.saves}%`))
      if (trend !== 'steady') was.append(' ', el('span', `ebcv-${trend}`, trend === 'up' ? '\u25b2' : '\u25bc'))
      buy.append(b, was)
      card.append(icon, text, buy)
      return card
    }))
    this.deals.scrollTop = top
    if (held) this.deals.querySelector<HTMLElement>(`[data-deal="${held}"]`)?.focus({ preventScroll: true })
  }

  private plot(rates: readonly number[]): void {
    const lo = Math.min(...rates), hi = Math.max(...rates), span = Math.max(0.05, hi - lo)
    const at = rates.map((r, i) => `${((i / (rates.length - 1)) * 236 + 2).toFixed(1)},${(35 - ((r - lo) / span) * 30).toFixed(1)}`)
    this.chart.innerHTML = `<polygon points="2,40 ${at.join(' ')} 238,40" fill="var(--ebcv-glow)" opacity=".18"/><polyline points="${at.join(' ')}" fill="none" stroke="var(--ebcv-glow)" stroke-width="2" vector-effect="non-scaling-stroke"/>`
  }

  private weighing(): void {
    const n = Number(this.slider.value), q = this.host.quote(n), v = this.host.view()
    this.pays.textContent = q ? `${amount(q.gold)} gold` : '\u2013'
    this.gets.textContent = `${amount(n)} essence`
    this.left.textContent = q ? `${amount(q.left)} essence left on the scales today. The rate climbs as you buy.` : ''
    this.weigh.textContent = 'Weigh it out'
    this.weigh.disabled = !q || v.leaves === null || q.left < EXCHANGE.step
  }

  private message(kind: 'yes' | 'no' | '', text: string): void {
    this.say.className = 'ebcv-say'
    void this.say.offsetWidth
    if (kind) this.say.classList.add(kind)
    this.say.textContent = text
  }

  private done(r: CaravanResult, from: HTMLElement): void {
    if (r.ok) {
      this.message('yes', `Struck! ${gainText(r.receipt)} for ${amount(r.receipt.gold)} gold.`)
      const a = from.getBoundingClientRect(), p = this.panel.getBoundingClientRect()
      const chip = el('span', 'ebcv-chip', `+${gainText(r.receipt)}`)
      chip.style.left = `${Math.min(p.width - 110, Math.max(110, a.left + a.width / 2 - p.left))}px`
      chip.style.top = `${a.top - p.top}px`
      chip.addEventListener('animationend', () => chip.remove())
      this.panel.append(chip)
    } else this.message('no', errorText(r.error))
    this.wait = 0
    this.draw()
  }

  private buy(o: DealOffer, from: HTMLElement): void {
    this.done(this.host.buy(o.id, o.gold), from)
  }
  private exchange(): void {
    const n = Number(this.slider.value), q = this.host.quote(n)
    if (q) this.done(this.host.exchange(n, q.gold), this.weigh)
  }

  dispose(): void {
    this.close()
    this.root.remove()
  }
}
