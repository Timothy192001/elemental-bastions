// The page over the fight (`ebwd-` CSS): the Orders button and its bar of five pills, the banner an order is called with,
// the prompt at a cannon and its Fire and Hop off, and the two throws from the wall. The fight never stops for any of it.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { type ArmySide, ORDER_INFO, type OrderCall, SOLDIER_ORDERS, type SoldierOrder } from './soldierOrders.ts'

export const ORDERS_HUD = {
  /** the bar goes away by itself (s), the banner too */
  open: 7,
  banner: 2.8,
  key: 'KeyQ',
  cannonKey: 'KeyE',
  throwKeys: ['KeyR', 'KeyF'],
} as const

export interface WallHudHost {
  faction: FactionId
  side: ArmySide
  order: (order: SoldierOrder) => void
  /** at a cannon: take it; at one's own: leave it */
  cannon: () => void
  fire: () => void
  /** a throw's button went down (aim) or up (let go; `null`: given up) */
  aim: (slot: 0 | 1) => void
  release: (slot: 0 | 1 | null) => void
  /** a thumb that drags on a throw's button looks about (px) */
  look: (dx: number, dy: number) => void
  /** false while another screen is open: no keys, no buttons */
  active: () => boolean
}

export interface WallHudView {
  order: SoldierOrder | null
  /** the cannon in reach, the one being served, or none */
  cannon: { state: 'near' | 'mine'; name: string; shell: string; load: number } | null
  /** the two throws with what is left of their cool-down (0 ready .. 1), when on the wall */
  throws: readonly { name: string; wait: number; held: boolean }[] | null
}

const ICON: Readonly<Record<SoldierOrder, string>> = {
  'hold-ramparts': '<path d="M3 21V9h3v3h3V9h3v3h3V9h3v3h3V9M3 21h18V9"/><path d="M8 21v-5a4 4 0 0 1 8 0v5"/>',
  'forward-sally': '<path d="M4 21V10a8 8 0 0 1 8-7M4 21h5"/><path d="M9 14h11M15 8l6 6-6 6"/>',
  'lockdown-gate': '<path d="M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6z"/><path d="M12 8v8M8.5 12h7"/>',
  'man-cannons': '<path d="M3 13l13-6 3 5-13 5z"/><circle cx="9" cy="18" r="3"/><path d="M20 6l2-1M21 10h2"/>',
  'focus-breachers': '<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
}
const svg = (inner: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`

const CSS = `
.ebwd{position:absolute;inset:0;pointer-events:none;z-index:7;color:#f7f1e3;font:600 13px/1.15 system-ui,-apple-system,sans-serif;user-select:none;-webkit-user-select:none;
  --l:max(12px,env(safe-area-inset-left));--r:max(12px,env(safe-area-inset-right));--b:max(12px,env(safe-area-inset-bottom));--t:max(10px,env(safe-area-inset-top))}
.ebwd[data-off]{display:none}
.ebwd button{font:inherit;color:inherit;pointer-events:auto;touch-action:none;cursor:pointer;-webkit-tap-highlight-color:transparent;margin:0}
.ebwd button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.ebwd svg{width:24px;height:24px;flex:none}
.ebwd kbd{font:700 10px/1 system-ui,sans-serif;padding:3px 5px;border-radius:4px;background:rgba(255,255,255,.14)}
.ebwd-plate{background:rgba(15,17,21,.86);border:1px solid color-mix(in srgb,var(--c) 60%,transparent)}
.ebwd-dock{position:absolute;left:var(--l);top:42%;transform:translateY(-50%);display:flex;align-items:center;gap:8px}
.ebwd-open{width:64px;height:64px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font-size:11px}
.ebwd-open svg{color:var(--c)}
.ebwd-open kbd{position:absolute;left:46px;top:-4px;background:#22262d}
.ebwd-open[aria-expanded=true]{background:var(--d);border-color:var(--c)}
.ebwd-bar{display:flex;gap:6px}
.ebwd-bar[hidden]{display:none}
.ebwd-pill{position:relative;width:104px;min-height:64px;padding:7px 6px 6px;border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:4px;text-align:center;font-size:12px;
  animation:ebwd-in .18s cubic-bezier(.2,.9,.3,1.2) backwards;animation-delay:calc(var(--i)*22ms)}
.ebwd-pill svg{color:var(--c)}
.ebwd-pill kbd{position:absolute;left:6px;top:6px}
.ebwd-pill[aria-pressed=true]{background:var(--d)}
.ebwd-pill[aria-pressed=true]::after{content:'';position:absolute;left:30%;right:30%;bottom:3px;height:3px;border-radius:2px;background:var(--c)}
.ebwd-pill.ebwd-over,.ebwd-pill:active{background:var(--c);color:#14161a}.ebwd-pill.ebwd-over svg,.ebwd-pill:active svg{color:#14161a}
@media (hover:hover){.ebwd-pill:hover{border-color:var(--c);background:var(--d)}}
@keyframes ebwd-in{from{opacity:0;transform:translateX(-14px) scale(.9)}}
.ebwd-banner{position:absolute;left:50%;top:calc(var(--t) + 62px);width:min(430px,calc(100% - 24px));transform:translateX(-50%);text-align:center;opacity:0}
.ebwd-banner.ebwd-go{animation:ebwd-ban var(--s) both}
.ebwd-flag{padding:9px 34px 10px;background:linear-gradient(90deg,var(--d),color-mix(in srgb,var(--m) 72%,#000),var(--d));clip-path:polygon(0 0,100% 0,calc(100% - 18px) 50%,100% 100%,0 100%,18px 50%);font-size:21px;letter-spacing:.02em}
.ebwd-say{display:inline-block;margin-top:5px;padding:4px 10px;border-radius:8px;background:rgba(12,14,18,.78);font-weight:500;font-size:14px}
.ebwd-say b{color:var(--c);font-weight:700}
@keyframes ebwd-ban{0%{opacity:0;transform:translateX(-50%) scaleX(.25)}9%{opacity:1;transform:translateX(-50%) scaleX(1.04)}14%,82%{opacity:1;transform:translateX(-50%)}100%{opacity:0;transform:translateX(-50%) translateY(-10px)}}
.ebwd-gun{position:absolute;left:50%;bottom:calc(var(--b) + 12px);transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:8px}
.ebwd-gun[hidden],.ebwd-throws[hidden]{display:none}
.ebwd-row{display:flex;gap:8px}
.ebwd-gun button{min-height:48px;padding:0 20px;border-radius:24px;font-size:16px;white-space:nowrap}
.ebwd-gun .ebwd-fire{position:relative;overflow:hidden;min-width:150px;background:var(--d);border-color:var(--c)}
.ebwd-fire i{position:absolute;inset:0;background:var(--c);opacity:.35;transform-origin:0 50%}
.ebwd-fire span{position:relative}
.ebwd-fire[aria-disabled=true]{color:#cfc9bb}
.ebwd-name{padding:4px 10px;border-radius:8px;background:rgba(12,14,18,.78);font-size:13px;font-weight:500}
.ebwd-throws{position:absolute;right:var(--r);top:42%;transform:translateY(-50%);display:flex;flex-direction:column;gap:10px}
.ebwd-throw{position:relative;overflow:hidden;width:68px;height:68px;border-radius:50%;padding:3px;font-size:10px;letter-spacing:-.02em;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px}
.ebwd-throw i{position:absolute;left:0;right:0;bottom:0;height:100%;background:rgba(0,0,0,.6);transform-origin:50% 0}
.ebwd-throw span,.ebwd-throw kbd{position:relative}
.ebwd-throw[data-held]{background:var(--d);border-color:#fff}
@media (pointer:coarse){.ebwd kbd{display:none}}
@media (max-width:760px),(max-height:480px){.ebwd-pill{width:88px;font-size:11px}.ebwd-pill svg{width:21px;height:21px}.ebwd-flag{font-size:17px;padding:7px 28px 8px}.ebwd-say{font-size:13px}.ebwd-banner{top:calc(var(--t) + 48px)}}
@media (max-width:560px){.ebwd-dock{align-items:flex-start;top:24%;transform:none}.ebwd-bar{flex-direction:column}.ebwd-pill{width:176px;min-height:46px;flex-direction:row;justify-content:flex-start;text-align:left;padding:6px 12px;font-size:13px}.ebwd-throws{top:52%}}
@media (prefers-reduced-motion:reduce){.ebwd-pill{animation:none}.ebwd-banner.ebwd-go{animation:ebwd-still var(--s) both}}
@keyframes ebwd-still{0%,85%{opacity:1}100%{opacity:0}}
`

const hex = (v: number): string => `#${v.toString(16).padStart(6, '0')}`

export class SoldierOrdersHud {
  readonly root: HTMLElement
  private readonly host: WallHudHost
  private readonly style: HTMLStyleElement
  private readonly opener: HTMLButtonElement
  private readonly bar: HTMLElement
  private readonly pills = new Map<SoldierOrder, HTMLButtonElement>()
  private readonly banner: HTMLElement
  private readonly gun: HTMLElement
  private readonly take: HTMLButtonElement
  private readonly fireRow: HTMLElement
  private readonly fireBtn: HTMLButtonElement
  private readonly fireFill: HTMLElement
  private readonly fireText: HTMLElement
  private readonly gunName: HTMLElement
  private readonly throws: HTMLElement
  private readonly throwBtns: { el: HTMLButtonElement; fill: HTMLElement; name: HTMLElement }[] = []
  private view: WallHudView = { order: null, cannon: null, throws: null }
  private closing = 0
  private held: 0 | 1 | null = null
  private open = false

  /** `parent` has to be positioned and to cover the picture. */
  constructor(parent: HTMLElement, host: WallHudHost) {
    this.host = host
    this.style = document.createElement('style')
    this.style.textContent = CSS
    document.head.append(this.style)
    const root = (this.root = document.createElement('div'))
    root.className = 'ebwd'
    const c = FACTION_COLORS[host.faction]
    root.style.setProperty('--c', hex(c.accent))
    root.style.setProperty('--m', hex(c.main))
    root.style.setProperty('--d', `color-mix(in srgb, ${hex(c.dark)} 88%, #000)`)
    root.innerHTML = `
      <div class="ebwd-dock">
        <button type="button" class="ebwd-open ebwd-plate" aria-expanded="false" aria-label="Orders">${svg('<path d="M6 22V3M6 4c4-2 7 2 13 0v9c-6 2-9-2-13 0"/>')}<span>Orders</span><kbd>Q</kbd></button>
        <div class="ebwd-bar" role="group" aria-label="Orders to your soldiers" hidden></div>
      </div>
      <div class="ebwd-banner" role="status"><div class="ebwd-flag"></div><div class="ebwd-say"><b></b> <span></span></div></div>
      <div class="ebwd-gun" hidden>
        <div class="ebwd-name"></div>
        <button type="button" class="ebwd-take ebwd-plate">[E] / Tap: Fire Cannon</button>
        <div class="ebwd-row"><button type="button" class="ebwd-fire ebwd-plate"><i></i><span>Fire</span></button><button type="button" class="ebwd-leave ebwd-plate">Hop off <kbd>E</kbd></button></div>
      </div>
      <div class="ebwd-throws" hidden></div>`
    const $ = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!
    this.opener = $('.ebwd-open')
    this.bar = $('.ebwd-bar')
    this.banner = $('.ebwd-banner')
    this.gun = $('.ebwd-gun')
    this.take = $('.ebwd-take')
    this.fireRow = $('.ebwd-row')
    this.fireBtn = $('.ebwd-fire')
    this.fireFill = $('.ebwd-fire i')
    this.fireText = $('.ebwd-fire span')
    this.gunName = $('.ebwd-name')
    this.throws = $('.ebwd-throws')
    SOLDIER_ORDERS.forEach((o, i) => {
      const info = ORDER_INFO[host.side][o]
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ebwd-pill ebwd-plate'
      b.style.setProperty('--i', String(i))
      b.title = info.does
      b.dataset.order = o
      b.innerHTML = `<kbd>${i + 1}</kbd>${svg(ICON[o])}<span></span>`
      b.querySelector('span')!.textContent = info.name
      b.addEventListener('click', () => this.give(o))
      this.pills.set(o, b)
      this.bar.append(b)
    })
    this.opener.addEventListener('pointerdown', this.press)
    // (a keyboard's click only: a pointer's has been dealt with on its way down)
    this.opener.addEventListener('click', (e) => e.detail === 0 && this.toggle())
    this.take.addEventListener('click', () => host.cannon())
    $('.ebwd-leave').addEventListener('click', () => host.cannon())
    this.fireBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      host.fire()
    })
    this.fireBtn.addEventListener('click', (e) => e.detail === 0 && host.fire())
    for (const slot of [0, 1] as const) this.makeThrow(slot)
    parent.append(root)
    window.addEventListener('keydown', this.keyDown, true)
    window.addEventListener('keyup', this.keyUp, true)
    window.addEventListener('blur', this.lost)
  }

  get isOpen(): boolean {
    return this.open
  }

  toggle(on = !this.isOpen): void {
    this.open = on
    this.bar.hidden = !on
    this.opener.setAttribute('aria-expanded', String(on))
    clearTimeout(this.closing)
    if (on) this.closing = window.setTimeout(() => this.toggle(false), ORDERS_HUD.open * 1000)
  }

  private give(o: SoldierOrder): void {
    this.toggle(false)
    this.host.order(o)
  }

  /** The flag that drops with an order, and what the captain shouts. */
  announce(call: OrderCall): void {
    const b = this.banner
    b.querySelector('.ebwd-flag')!.textContent = ORDER_INFO[call.side][call.order].banner
    b.querySelector('b')!.textContent = `${call.speaker}:`
    b.querySelector('.ebwd-say span')!.textContent = call.text
    b.style.setProperty('--s', `${ORDERS_HUD.banner}s`)
    b.classList.remove('ebwd-go')
    // (asked for its size, the page starts the movement anew)
    void b.offsetWidth
    b.classList.add('ebwd-go')
  }

  /** Once a frame. Writes only what changed. */
  update(v: WallHudView): void {
    const off = !this.host.active()
    if (off !== this.root.hasAttribute('data-off')) {
      this.root.toggleAttribute('data-off', off)
      if (off) this.lost()
    }
    if (v.order !== this.view.order) for (const [o, el] of this.pills) el.setAttribute('aria-pressed', String(o === v.order))
    const g = v.cannon
    if (g?.state !== this.view.cannon?.state || g?.name !== this.view.cannon?.name) {
      this.gun.hidden = !g
      this.take.hidden = g?.state !== 'near'
      this.fireRow.hidden = g?.state !== 'mine'
      this.fireRow.style.display = g?.state === 'mine' ? '' : 'none'
      this.gunName.textContent = g ? (g.state === 'mine' ? `${g.name}: ${g.shell}` : g.name) : ''
    }
    if (g) {
      this.fireFill.style.transform = `scaleX(${(1 - g.load).toFixed(3)})`
      const text = g.load > 0 ? 'Loading' : 'Fire'
      if (this.fireText.textContent !== text) this.fireText.textContent = text
      this.fireBtn.setAttribute('aria-disabled', String(g.load > 0))
    }
    if (!v.throws !== this.throws.hidden) {
      this.throws.hidden = !v.throws
      if (!v.throws) this.lost()
    }
    v.throws?.forEach((t, i) => {
      const b = this.throwBtns[i]
      if (b.name.textContent !== t.name) b.name.textContent = t.name
      b.fill.style.transform = `scaleY(${t.wait.toFixed(3)})`
      b.el.toggleAttribute('data-held', t.held)
    })
    this.view = v
  }

  dispose(): void {
    clearTimeout(this.closing)
    window.removeEventListener('keydown', this.keyDown, true)
    window.removeEventListener('keyup', this.keyUp, true)
    window.removeEventListener('blur', this.lost)
    this.root.remove()
    this.style.remove()
  }

  private makeThrow(slot: 0 | 1): void {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = 'ebwd-throw ebwd-plate'
    el.innerHTML = `<i></i><span></span><kbd>${ORDERS_HUD.throwKeys[slot].slice(3)}</kbd>`
    let at: [number, number] | null = null
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      at = [e.clientX, e.clientY]
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // the finger is gone already
      }
      this.hold(slot)
    })
    el.addEventListener('pointermove', (e) => {
      if (!at) return
      this.host.look(e.clientX - at[0], e.clientY - at[1])
      at = [e.clientX, e.clientY]
    })
    const end = (go: boolean) => (): void => {
      if (at) this.letGo(slot, go)
      at = null
    }
    el.addEventListener('pointerup', end(true))
    el.addEventListener('pointercancel', end(false))
    this.throws.append(el)
    this.throwBtns.push({ el, fill: el.querySelector('i')!, name: el.querySelector('span')! })
  }

  private hold(slot: 0 | 1): void {
    this.held = slot
    this.host.aim(slot)
  }

  private letGo(slot: 0 | 1, go: boolean): void {
    if (this.held !== slot) return
    this.held = null
    this.host.release(go ? slot : null)
  }

  private lost = (): void => {
    if (this.held !== null) this.letGo(this.held, false)
  }

  /** Down on Orders: the bar is there at once. Slide on to a pill and let go gives it; let go on the button leaves it open. */
  private press = (e: PointerEvent): void => {
    e.preventDefault()
    const was = this.isOpen
    this.toggle(!was)
    if (was) return
    let over: HTMLButtonElement | null = null
    const find = (m: PointerEvent): void => {
      const el = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLButtonElement>('.ebwd-pill') ?? null
      if (el === over) return
      over?.classList.remove('ebwd-over')
      over = el
      over?.classList.add('ebwd-over')
    }
    const move = (m: PointerEvent): void => void (m.pointerId === e.pointerId && find(m))
    const up = (m: PointerEvent): void => {
      if (m.pointerId !== e.pointerId) return
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
      over?.classList.remove('ebwd-over')
      const o = over?.dataset.order as SoldierOrder | undefined
      if (o && m.type === 'pointerup') this.give(o)
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
  }

  private keyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || !this.host.active()) return
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
    const digit = this.isOpen ? SOLDIER_ORDERS[Number(/^Digit([1-5])$/.exec(e.code)?.[1] ?? 0) - 1] : undefined
    const slot = this.view.throws ? (ORDERS_HUD.throwKeys as readonly string[]).indexOf(e.code) : -1
    let used = true
    if (digit) this.give(digit)
    else if (e.code === ORDERS_HUD.key) {
      if (!e.repeat) this.toggle()
    } else if (e.code === 'Escape' && this.isOpen) this.toggle(false)
    else if (e.code === ORDERS_HUD.cannonKey && this.view.cannon) {
      if (!e.repeat) this.host.cannon()
    } else if (e.code === 'Space' && this.view.cannon?.state === 'mine') this.host.fire()
    else if (slot >= 0) {
      if (!e.repeat) this.hold(slot as 0 | 1)
    } else used = false
    if (!used) return
    // this key is ours for now: the game's own meaning for it waits
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  private keyUp = (e: KeyboardEvent): void => {
    const slot = (ORDERS_HUD.throwKeys as readonly string[]).indexOf(e.code)
    if (slot >= 0 && this.held === slot) this.letGo(slot as 0 | 1, true)
  }
}
