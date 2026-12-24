// The five formations under the Orders button (`ebgf-` CSS): it takes over a button that is there already, or makes its own.
// Press and slide to a formation, or tap twice; on a keyboard the Orders key, then 1 to 5. The fight never stops for it.
import type { GarrisonOrderBridge } from './garrisonOrderBridge.ts'
import type { FormationId } from './formationPresets.ts'

export interface FormationMenuOptions {
  bridge: GarrisonOrderBridge
  /** a positioned element over the picture */
  parent: HTMLElement
  /** the HUD's Orders button, if there is one already; else `bindButton` later, or `ownButton` */
  button?: HTMLElement
  ownButton?: boolean
  /** a `KeyboardEvent.code` that opens it; null: none */
  key?: string | null
  /** false while another screen is open */
  active?: () => boolean
  /** other orders that stay in the menu, such as manning the cannons (no number key) */
  extras?: readonly { name: string; does: string; icon: readonly string[]; run: () => void }[]
}

const OPEN_FOR = 7
const svg = (icon: readonly string[]): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon.map((d) => `<path d="${d}"/>`).join('')}</svg>`
const FLAG = ['M6 22V3', 'M6 4c4-2 7 2 13 0v9c-6 2-9-2-13 0']

const CSS = `
.ebgf{position:absolute;inset:0;pointer-events:none;z-index:8;color:#f7f1e3;font:600 12px/1.15 system-ui,-apple-system,sans-serif;user-select:none;-webkit-user-select:none}
.ebgf[data-off]{display:none}
.ebgf button{font:inherit;color:inherit;margin:0;pointer-events:auto;touch-action:none;cursor:pointer;-webkit-tap-highlight-color:transparent;background:rgba(15,17,21,.88);border:1px solid color-mix(in srgb,var(--t,#d8c48a) 60%,transparent)}
.ebgf button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.ebgf svg{width:24px;height:24px;flex:none;color:var(--t,#d8c48a)}
.ebgf kbd{position:absolute;left:5px;top:5px;font:700 10px/1 system-ui,sans-serif;padding:2px 4px;border-radius:4px;background:rgba(255,255,255,.14)}
.ebgf-open{position:absolute;left:max(12px,env(safe-area-inset-left));top:42%;transform:translateY(-50%);width:64px;height:64px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font-size:11px}
.ebgf-bar{position:absolute;display:flex;gap:5px}
.ebgf-bar[hidden],.ebgf-chip[hidden]{display:none}
.ebgf-pill{position:relative;width:88px;min-height:64px;padding:8px 5px 7px;border-radius:14px;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;animation:ebgf-in .16s ease-out backwards;animation-delay:calc(var(--i)*18ms)}
.ebgf-pill[aria-pressed=true]{background:color-mix(in srgb,var(--t) 26%,#0f1115);border-color:var(--t)}
.ebgf .ebgf-over,.ebgf-pill:active{background:var(--t,#d8c48a);color:#14161a}
.ebgf .ebgf-over svg,.ebgf-pill:active svg{color:#14161a}
@media (hover:hover){.ebgf-pill:hover{border-color:var(--t,#d8c48a)}}
.ebgf-chip{position:absolute;padding:4px 9px;border-radius:8px;background:rgba(12,14,18,.8);border-left:3px solid var(--t);font-weight:500;white-space:nowrap}
@keyframes ebgf-in{from{opacity:0;transform:translateX(-12px) scale(.92)}}
@media (prefers-reduced-motion:reduce){.ebgf-pill{animation:none}}`

export class FormationMenu {
  private readonly o: FormationMenuOptions
  private readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly bar: HTMLElement
  private readonly chip: HTMLElement
  private readonly pills = new Map<FormationId, HTMLButtonElement>()
  private readonly off: (() => void)[] = []
  private button: HTMLElement | null = null
  private closing = 0
  private chipLeft = 0
  /** ends a press that is still down */
  private endPress: (() => void) | null = null

  constructor(o: FormationMenuOptions) {
    this.o = o
    this.style.textContent = CSS
    document.head.append(this.style)
    this.root.className = 'ebgf'
    this.root.innerHTML = '<div class="ebgf-bar" role="group" aria-label="Formations for the garrison" hidden></div><div class="ebgf-chip" role="status" hidden></div>'
    this.bar = this.root.querySelector<HTMLElement>('.ebgf-bar')!
    this.chip = this.root.querySelector<HTMLElement>('.ebgf-chip')!
    const pill = (name: string, does: string, icon: readonly string[], run: () => void): HTMLButtonElement => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ebgf-pill'
      b.title = does
      b.style.setProperty('--i', String(this.bar.childElementCount))
      b.innerHTML = `${svg(icon)}<span></span>`
      b.querySelector('span')!.textContent = name
      b.addEventListener('click', () => {
        this.toggle(false)
        run()
      })
      this.bar.append(b)
      return b
    }
    for (const item of o.bridge.items()) {
      const b = pill(item.name, item.does, item.icon, () => o.bridge.order(item.id))
      b.style.setProperty('--t', `#${item.tone.toString(16).padStart(6, '0')}`)
      b.insertAdjacentHTML('afterbegin', `<kbd>${item.key}</kbd>`)
      this.pills.set(item.id, b)
    }
    for (const x of o.extras ?? []) pill(x.name, x.does, x.icon, x.run)
    o.parent.append(this.root)
    if (o.button) this.bindButton(o.button)
    else if (o.ownButton) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ebgf-open'
      b.setAttribute('aria-label', 'Orders')
      b.innerHTML = `${svg(FLAG)}<span>Orders</span>`
      this.root.append(b)
      this.bindButton(b)
    }
    window.addEventListener('keydown', this.keyDown, true)
    this.off.push(
      o.bridge.on('ordered', () => this.mark()),
      o.bridge.on('cleared', () => this.mark()),
      o.bridge.on('refused', ({ why }) => {
        if (why !== 'too-soon') this.say(why === 'nobody-left' ? 'Nobody left to command' : 'No orders just now')
      }),
    )
    this.mark()
  }

  /** Takes over a button: what it did on a press before, it does no longer. */
  bindButton(el: HTMLElement): void {
    this.unbind()
    this.button = el
    el.addEventListener('pointerdown', this.press, true)
    el.addEventListener('click', this.click, true)
    el.setAttribute('aria-expanded', 'false')
  }

  private unbind(): void {
    this.button?.removeEventListener('pointerdown', this.press, true)
    this.button?.removeEventListener('click', this.click, true)
    this.button = null
  }

  get isOpen(): boolean {
    return !this.bar.hidden
  }

  toggle(on = !this.isOpen): void {
    clearTimeout(this.closing)
    if (on && !this.isActive()) return
    this.bar.hidden = !on
    this.button?.setAttribute('aria-expanded', String(on))
    if (!on) return
    this.chip.hidden = true
    this.beside(this.bar)
    this.closing = window.setTimeout(() => this.toggle(false), OPEN_FOR * 1000)
  }

  private isActive(): boolean {
    return this.o.active?.() ?? true
  }

  /** Beside the button, on the side with more room. */
  private beside(el: HTMLElement): void {
    const p = this.root.getBoundingClientRect()
    const b = this.button?.getBoundingClientRect()
    const x = b ? b.left + b.width / 2 - p.left : 40
    const right = b && x > p.width / 2
    el.style.left = right ? '' : `${b ? b.right - p.left + 8 : 80}px`
    el.style.right = right ? `${p.right - b.left + 8}px` : ''
    el.style.top = `${b ? b.top + b.height / 2 - p.top : p.height * 0.42}px`
    el.style.transform = 'translateY(-50%)'
  }

  private mark(): void {
    for (const [id, b] of this.pills) b.setAttribute('aria-pressed', String(id === this.o.bridge.active))
  }

  private say(text: string, tone = '#d8c48a', seconds = 2): void {
    if (this.isOpen) return
    if (this.chip.textContent !== text) this.chip.textContent = text
    this.chip.style.setProperty('--t', tone)
    if (this.chip.hidden) {
      this.chip.hidden = false
      this.beside(this.chip)
    }
    this.chipLeft = seconds
  }

  /** Once a frame: how many stand at their posts, until they all do. */
  update(dt: number): void {
    const off = !this.isActive()
    if (off !== this.root.hasAttribute('data-off')) {
      this.root.toggleAttribute('data-off', off)
      if (off) {
        this.endPress?.()
        this.toggle(false)
      }
    }
    const { plan, arrived } = this.o.bridge
    if (plan && plan.posts.length > arrived.size && plan !== this.done) {
      const item = this.o.bridge.items().find((i) => i.active)
      if (item) this.say(`${item.short} ${arrived.size}/${plan.posts.length}`, `#${item.tone.toString(16).padStart(6, '0')}`, 1.2)
    } else if (plan) this.done = plan
    if (!this.chip.hidden && (this.chipLeft -= dt) <= 0) this.chip.hidden = true
  }
  /** the plan whose men have all been there: somebody stepping aside does not count again */
  private done: unknown = null

  private press = (e: Event): void => {
    if (!(e instanceof PointerEvent) || e.button > 0) return
    e.preventDefault()
    e.stopImmediatePropagation()
    this.endPress?.()
    const was = this.isOpen
    this.toggle(!was)
    if (was || !this.isOpen) return
    let over: HTMLButtonElement | null = null
    const move = (m: PointerEvent): void => {
      if (m.pointerId !== e.pointerId) return
      const hit = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLButtonElement>('.ebgf-pill') ?? null
      if (hit === over) return
      over?.classList.remove('ebgf-over')
      over = hit
      over?.classList.add('ebgf-over')
    }
    const end = (): void => {
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
      over?.classList.remove('ebgf-over')
      this.endPress = null
    }
    const up = (m: PointerEvent): void => {
      if (m.pointerId !== e.pointerId) return
      const chosen = over
      end()
      if (m.type === 'pointerup') chosen?.click()
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    this.endPress = end
  }

  /** (a keyboard's click only: a pointer's was dealt with on its way down) */
  private click = (e: Event): void => {
    e.stopImmediatePropagation()
    if (e instanceof MouseEvent && e.detail === 0) this.toggle()
  }

  private keyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || !this.isActive()) return
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
    const item = this.isOpen ? this.o.bridge.items().find((i) => e.code === `Digit${i.key}`) : undefined
    if (item) {
      this.toggle(false)
      this.o.bridge.order(item.id)
    } else if (this.o.key && e.code === this.o.key) {
      if (!e.repeat) this.toggle()
    } else if (e.code === 'Escape' && this.isOpen) this.toggle(false)
    else return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  dispose(): void {
    clearTimeout(this.closing)
    this.endPress?.()
    this.unbind()
    window.removeEventListener('keydown', this.keyDown, true)
    for (const f of this.off) f()
    this.root.remove()
    this.style.remove()
  }
}
