// The buttons on screen (`ebcp-` CSS): round ones under the right thumb on a phone, small key hints along the bottom at a
// desk. Three elements, made once; a button only shows while there is something for it to do. They act on the way down,
// and a finger that goes on dragging from one turns the view: aim and fire with the same thumb.
import { CITY_SLOTS, type CityAction, type CityButton, type CityDevice, type CitySlot } from './cityContext.ts'

export interface ButtonEvents {
  press(action: CityAction): void
  release(action: CityAction): void
  /** a finger drags on from a button (px) */
  look(dx: number, dy: number): void
}

/** The words on the key hints; a controller's come from its own names. */
export type KeyNames = Partial<Record<CityAction, string>>

const CSS = `
.ebcp-hud { position: absolute; inset: 0; pointer-events: none; z-index: 8; color: #fff; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  --r: calc(20px + env(safe-area-inset-right, 0px)); --b: calc(22px + env(safe-area-inset-bottom, 0px)); }
.ebcp-hud[data-off] { display: none; }
.ebcp-b { position: absolute; box-sizing: border-box; margin: 0; padding: 0; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center;
  border: 1.5px solid rgba(255, 255, 255, 0.42); background: rgba(12, 15, 22, 0.6); color: inherit; font: 650 15px/1.15 system-ui, sans-serif;
  touch-action: none; cursor: pointer; -webkit-tap-highlight-color: transparent; opacity: 0; visibility: hidden; pointer-events: none; transform: scale(0.86);
  transition: opacity 0.14s, transform 0.14s, visibility 0s 0.14s; }
.ebcp-b[data-on] { opacity: 1; visibility: visible; pointer-events: auto; transform: none; transition-delay: 0s; }
.ebcp-b[data-on][data-down] { transform: scale(0.94); background: rgba(255, 255, 255, 0.28); }
.ebcp-b[data-lit] { border-color: #ffd98a; background: rgba(74, 56, 20, 0.86); }
.ebcp-b i { position: absolute; inset: 0; background: rgba(255, 190, 92, 0.34); transform: scaleY(0); transform-origin: 50% 100%; }
.ebcp-b span, .ebcp-b small, .ebcp-b kbd { position: relative; }
.ebcp-b small { max-width: 100%; overflow: hidden; text-overflow: ellipsis; font: 500 11px/1.2 system-ui, sans-serif; opacity: 0.8; }
.ebcp-b small:empty { display: none; }
.ebcp-b kbd { display: none; }
.ebcp-hud[data-device=touch] .ebcp-corner { right: var(--r); bottom: var(--b); width: 80px; height: 80px; border-radius: 50%; }
.ebcp-hud[data-device=touch] .ebcp-main { right: calc(var(--r) + 92px); bottom: calc(var(--b) + 8px); min-width: 128px; max-width: 200px; height: 64px; padding: 0 18px; border-radius: 32px;
  border-color: #ffd98a; background: rgba(60, 46, 18, 0.84); }
.ebcp-hud[data-device=touch] .ebcp-side { right: calc(var(--r) + 92px); bottom: calc(var(--b) + 84px); width: 60px; height: 60px; border-radius: 50%; font-size: 12.5px; }
@media (orientation: portrait) {
  .ebcp-hud[data-device=touch] .ebcp-main { right: var(--r); bottom: calc(var(--b) + 92px); }
  .ebcp-hud[data-device=touch] .ebcp-side { bottom: calc(var(--b) + 10px); }
}
@media (orientation: landscape) and (max-height: 340px) {
  .ebcp-hud[data-device=touch] .ebcp-side { width: 44px; height: 44px; bottom: calc(var(--b) + 76px); font-size: 11px; }
}
.ebcp-hud:not([data-device=touch]) { display: flex; align-items: flex-end; justify-content: center; gap: 8px; padding-bottom: calc(18px + env(safe-area-inset-bottom, 0px)); box-sizing: border-box; }
.ebcp-hud:not([data-device=touch])[data-off] { display: none; }
.ebcp-hud:not([data-device=touch]) .ebcp-b { position: relative; flex-direction: row; gap: 9px; min-height: 40px; padding: 4px 14px 4px 6px; border-width: 1px; border-radius: 20px; }
.ebcp-hud:not([data-device=touch]) .ebcp-b:not([data-on]) { display: none; }
.ebcp-hud:not([data-device=touch]) .ebcp-main { order: -1; }
.ebcp-hud:not([data-device=touch]) .ebcp-b small { display: none; }
.ebcp-hud:not([data-device=touch]) .ebcp-b i { transform-origin: 0 50%; }
.ebcp-hud:not([data-device=touch]) .ebcp-b kbd { display: block; box-sizing: border-box; min-width: 30px; height: 30px; padding: 0 8px; border-radius: 15px; background: #ffd98a; color: #14110a; font: 700 13px/30px system-ui, sans-serif; text-align: center; }
@media (hover: hover) { .ebcp-b:hover { border-color: #ffd98a; } }
@media (prefers-reduced-motion: reduce) { .ebcp-b, .ebcp-b[data-on][data-down] { transition: none; transform: none; } }
/* the wall's own cannon prompt and Orders button (EB OV-32) are these buttons now */
[data-ebcp-replace] .ebwd-open, [data-ebcp-replace] .ebwd-gun { display: none !important; }
`

interface Shown {
  el: HTMLButtonElement
  key: HTMLElement
  name: HTMLElement
  label: HTMLElement
  fill: HTMLElement
  /** the button it is now (null: hidden) and the finger on it, with what it pressed */
  now: CityButton | null
  finger: { id: number; action: CityAction; x: number; y: number } | null
}

export class InteractButtonHud {
  readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly slots = {} as Record<CitySlot, Shown>
  private readonly events: ButtonEvents

  /** `parent` has to be positioned and to cover the picture. */
  constructor(parent: HTMLElement, events: ButtonEvents) {
    this.events = events
    this.style.textContent = CSS
    document.head.append(this.style)
    this.root.className = 'ebcp-hud'
    for (const slot of CITY_SLOTS) this.slots[slot] = this.make(slot)
    parent.append(this.root)
  }

  dispose(): void {
    this.letGo()
    this.root.remove()
    this.style.remove()
  }

  /** Once a frame: writes only what changed. */
  show(buttons: readonly CityButton[], device: CityDevice, keys: KeyNames, off = false): void {
    if (this.root.dataset.device !== device) this.root.dataset.device = device
    if (off !== this.root.hasAttribute('data-off')) this.root.toggleAttribute('data-off', off)
    for (const slot of CITY_SLOTS) {
      const s = this.slots[slot]
      const b = (!off && buttons.find((x) => x.slot === slot)) || null
      const was = s.now
      s.now = b
      if (!b) {
        if (was) {
          s.el.removeAttribute('data-on')
          this.up(s)
        }
        continue
      }
      if (!was) s.el.setAttribute('data-on', '')
      if (was?.action !== b.action) s.el.dataset.action = b.action
      if (was?.label !== b.label || was.name !== b.name) {
        s.label.textContent = b.label
        s.name.textContent = b.name
        s.el.setAttribute('aria-label', b.name ? `${b.name}: ${b.label}` : b.label)
      }
      const key = keys[b.action] ?? ''
      if (s.key.textContent !== key) {
        s.key.textContent = key
        s.key.hidden = !key
      }
      // (what is loaded fills up: from the bottom on the round button, from the left on the hint)
      const fill = b.load > 0 ? (1 - b.load).toFixed(2) : '0'
      const how = device === 'touch' ? `scaleY(${fill})` : `scaleX(${fill})`
      if (s.fill.style.transform !== how) s.fill.style.transform = how
      if (was?.on !== b.on) {
        s.el.toggleAttribute('data-lit', b.on)
        if (b.action === 'orders') s.el.setAttribute('aria-pressed', String(b.on))
        else s.el.removeAttribute('aria-pressed')
      }
    }
  }

  /** Every finger is let go (the page lost its focus, a screen opened). */
  letGo(): void {
    for (const slot of CITY_SLOTS) this.up(this.slots[slot])
  }

  private make(slot: CitySlot): Shown {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = `ebcp-b ebcp-${slot}`
    // never focused by a click: Space and Enter would then be both the key and the button
    el.tabIndex = -1
    el.innerHTML = '<i></i><kbd></kbd><small></small><span></span>'
    const $ = (q: string): HTMLElement => el.querySelector<HTMLElement>(q)!
    const s: Shown = { el, key: $('kbd'), name: $('small'), label: $('span'), fill: $('i'), now: null, finger: null }
    el.addEventListener('mousedown', (e) => e.preventDefault())
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      if (!s.now || s.finger || (e.pointerType === 'mouse' && e.button !== 0)) return
      s.finger = { id: e.pointerId, action: s.now.action, x: e.clientX, y: e.clientY }
      el.setAttribute('data-down', '')
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // the finger is gone already
      }
      this.events.press(s.now.action)
    })
    el.addEventListener('pointermove', (e) => {
      const f = s.finger
      if (f?.id !== e.pointerId) return
      this.events.look(e.clientX - f.x, e.clientY - f.y)
      f.x = e.clientX
      f.y = e.clientY
    })
    const end = (e: PointerEvent): void => {
      if (s.finger?.id === e.pointerId) this.up(s)
    }
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(t, end)
    // a screen reader's or a keyboard's press; a pointer's was dealt with on its way down
    el.addEventListener('click', (e) => {
      if (e.detail !== 0 || !s.now) return
      const { action } = s.now
      this.events.press(action)
      this.events.release(action)
    })
    this.root.append(el)
    return s
  }

  private up(s: Shown): void {
    const f = s.finger
    if (!f) return
    s.finger = null
    s.el.removeAttribute('data-down')
    this.events.release(f.action)
  }
}
