// The emote wheel on the page: a round button bottom right, and a ring of five over the city. A tap opens it and a tap
// picks; or press, slide toward one and let go. CSS prefix `ebem-`.
import type { Emote, EmoteId } from './emotes.ts'

export const RING = {
  /** the ring's radius and a place's size (px); a slide shorter than `dead` picks nothing */
  radius: 92,
  size: 74,
  dead: 26,
} as const

/** Place `i` of `n`, clockwise from the top (radians, 0 = right, y down). */
export const angleOf = (i: number, n: number): number => -Math.PI / 2 + (i * Math.PI * 2) / n

/** The place a slide of (dx, dy) px points at, or -1. */
export function pickAt(dx: number, dy: number, n: number): number {
  if (n < 1 || Math.hypot(dx, dy) < RING.dead) return -1
  const turn = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) / (Math.PI * 2)
  return Math.round(turn * n) % n
}

const ICONS: Readonly<Record<EmoteId, string>> = {
  bow: '<circle cx="17.5" cy="8.5" r="2.3"/><path d="M15 10 8 9.5 7 21M10 9.7 12 15"/>',
  salute: '<path d="M8 20V9.5a1.5 1.5 0 0 1 3 0V13M11 13h6.5a2 2 0 0 1 2 2v2a3 3 0 0 1-3 3H8M14 13v3M17 13v3M9.5 5V3M5 7 3.6 5.6M14 7l1.4-1.4"/>',
  meditate: '<circle cx="12" cy="5" r="2.3"/><path d="M12 8v7M12 9.5 6.5 15M12 9.5l5.5 5.500M4 19c3-3 13-3 16 0M7 20h10"/>',
  flex: '<circle cx="12" cy="6" r="2.3"/><path d="M4 5v6h16V5M9 11l1 10M15 11l-1 10"/>',
  kindle: '<path d="M12 21c-4 0-6-2.6-6-5.700C6 11 10 9.5 10.5 3 15 6 18 10.5 18 15.300c0 3.1-2 5.7-6 5.700ZM12 21c-1.8-1.2-2-4 0-6 2 2 1.8 4.8 0 6Z"/>',
  'tidal-sweep': '<path d="M3 14c3 0 4-8 9.5-8 4 0 5.5 3 4.5 5.5-1.5-1.5-4.5-1-4 1.5.500 2 4 2 8 1M3 19c3-2 6-2 9 0s6 2 9 0"/>',
  bedrock: '<path d="M4 19 7 9l5-4 6 3 2 11ZM7 9l5 3 6-4M12 12v7"/>',
  'open-sky': '<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7a2 2 0 1 1-2 2"/>',
}
const icon = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
const FACE = '<circle cx="12" cy="5.5" r="2.5"/><path d="M12 8.500V15M4 7l8 4 8-4M8 21l4-6 4 6"/>'

const FONT = '"Avenir Next","Segoe UI",sans-serif'
const CSS = `
.ebem-open,.ebem-layer button{box-sizing:border-box;padding:0;border:1px solid rgba(243,230,200,.45);border-radius:50%;background:rgba(20,17,14,.84);color:#f3e6c8;font:600 12px/1.1 ${FONT};cursor:pointer;
  touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
:is(.ebem-open,.ebem-layer button):hover{border-color:#f3e6c8}
:is(.ebem-open,.ebem-layer button):focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebem-open{position:absolute;z-index:2;right:max(14px,env(safe-area-inset-right));bottom:calc(20px + env(safe-area-inset-bottom,0px));width:52px;height:52px;display:grid;place-items:center}
.ebem-open svg{width:28px;height:28px}
.ebem-open[aria-pressed=true]{border-color:var(--c);box-shadow:0 0 0 2px var(--c)}
.ebem-layer{position:absolute;inset:0;z-index:5;touch-action:none;background:radial-gradient(circle,rgba(10,8,6,.5),rgba(10,8,6,.18) 60%)}
.ebem-layer[hidden]{display:none}
.ebem-ring{position:absolute;left:50%;top:50%;width:0;height:0}
.ebem-ring button{position:absolute;width:${RING.size}px;height:${RING.size}px;margin:${-RING.size / 2}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;text-align:center}
.ebem-ring button.ebem-own{border:2px solid var(--c)}
.ebem-ring button:is(.at,[aria-pressed=true]){background:#f1ce88;color:#21180c;border-color:#ffe2a9}
.ebem-ring svg{width:25px;height:25px}
.ebem-ring .ebem-shut{width:48px;height:48px;margin:-24px;font-size:22px}
/* not in the raid, not while something is built, dressed or shown round, not behind the loading picture */
:is(.ebct-building,.ebct-defend,.ebct-manning,.ebcu-on) :is(.ebem-open,.ebem-layer),.ebct-root:has(.ebct-veil:not(.gone)) .ebem-open{display:none}
/* while the wheel is open nothing else of the page lies under a thumb */
.ebem-on :is(.ebct-top,.ebct-hint,.ebwk-prompt,.ebcs-open,.ebcs-near,.ebdt-near,.ebcu-open,.ebgd-root,.ebnv-hud,.ebcx-strip,.ebtt-card){visibility:hidden!important}
.ebem-on :is(.ebcx-strip,.ebgd-root,.ebnv-hud,.ebtt-card) *{visibility:hidden!important}
/* (seen no more, but still there: the thumb that opened the wheel is on it) */
.ebem-on .ebem-open{opacity:0}
/* (on a phone held sideways the city's first hint lies right over the hero) */
:has(> .ebem-open[aria-pressed=true]) > .ebct-hint{visibility:hidden}
@media (prefers-reduced-motion:no-preference){.ebem-ring button{animation:ebem-in .14s ease-out}}
@keyframes ebem-in{from{opacity:0;transform:scale(.7)}}
`

export interface WheelHost {
  emotes: readonly Emote[]
  /** the city's own layer */
  city: HTMLElement
  pick(emote: Emote): void
  playing(): Emote | null
}

export class EmoteWheel {
  readonly button = document.createElement('button')
  private readonly layer = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly places: HTMLButtonElement[]
  private from: { id: number; x: number; y: number } | null = null
  /** a press that has opened the wheel ends in a click on the button: that one is spent */
  private spent = false
  private shown: Emote | null = null

  constructor(private readonly host: WheelHost) {
    const { button, layer, style } = this
    style.id = 'ebem-css'
    style.textContent = CSS
    document.head.append(style)
    button.type = 'button'
    button.className = 'ebem-open'
    button.setAttribute('aria-label', 'Emotes')
    button.setAttribute('aria-pressed', 'false')
    button.title = 'Emotes (R)'
    button.innerHTML = icon(FACE)
    layer.className = 'ebem-layer'
    layer.hidden = true
    layer.setAttribute('role', 'group')
    layer.setAttribute('aria-label', 'Choose an emote')
    const ring = document.createElement('div')
    ring.className = 'ebem-ring'
    const n = host.emotes.length
    this.places = host.emotes.map((e, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.emote = e.id
      b.innerHTML = `${icon(ICONS[e.id])}<span></span>`
      b.lastElementChild!.textContent = e.label
      if (i === n - 1) b.classList.add('ebem-own')
      b.style.left = `${Math.round(Math.cos(angleOf(i, n)) * RING.radius)}px`
      b.style.top = `${Math.round(Math.sin(angleOf(i, n)) * RING.radius)}px`
      b.addEventListener('click', () => this.pick(i))
      ring.append(b)
      return b
    })
    const shut = document.createElement('button')
    shut.type = 'button'
    shut.className = 'ebem-shut'
    shut.setAttribute('aria-label', 'Close')
    shut.textContent = '×'
    shut.addEventListener('click', () => this.show(false))
    ring.append(shut)
    layer.append(ring)
    // (the city listens on its own layer: neither a walk nor a waypoint begins under the wheel)
    for (const type of ['pointerdown', 'click', 'wheel'] as const) layer.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
    layer.addEventListener('pointerdown', () => { this.spent = false })
    layer.addEventListener('click', (e) => {
      // (a tap's click goes to what lies under the thumb by then: the one that opened the wheel does not shut it)
      if (e.target === layer && !this.spent) this.show(false)
      this.spent = false
    })
    button.addEventListener('pointerdown', this.down)
    button.addEventListener('pointermove', this.move)
    button.addEventListener('pointerup', this.up)
    button.addEventListener('pointercancel', this.cancel)
    button.addEventListener('click', this.click)
    host.city.append(button, layer)
  }

  get open(): boolean {
    return !this.layer.hidden
  }

  /** A press on the button would reach it: nothing lies over it, and the city shows it. */
  get offered(): boolean {
    const r = this.button.getBoundingClientRect()
    return r.width > 0 && this.button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  }

  show(on: boolean): void {
    if (on === this.open) return
    this.layer.hidden = !on
    this.host.city.classList.toggle('ebem-on', on)
    this.point(-1)
    const now = this.host.playing()
    this.places.forEach((b, i) => b.setAttribute('aria-pressed', String(on && this.host.emotes[i] === now)))
    // (Enter and Space belong to the walk again)
    if (!on && document.activeElement instanceof HTMLElement && (this.layer.contains(document.activeElement) || document.activeElement === this.button)) document.activeElement.blur()
  }

  pick(i: number): void {
    const emote = this.host.emotes[i]
    this.show(false)
    if (emote) this.host.pick(emote)
  }

  /** True if the key was used. */
  key(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey) return false
    if (this.open) {
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1]
      if (e.key === 'Escape' || e.code === 'KeyR') {
        if (!e.repeat) this.show(false)
        return true
      }
      if (n && !e.repeat) this.pick(Number(n) - 1)
      return !!n
    }
    if (e.code !== 'KeyR' || e.repeat || (e.target instanceof Element && e.target.closest('input,textarea,select')) || !this.offered) return false
    this.show(true)
    return true
  }

  /** Once a frame: the button says whether something is played. */
  update(): void {
    const now = this.host.playing()
    if (now === this.shown) return
    this.shown = now
    this.button.setAttribute('aria-pressed', String(!!now))
  }

  dispose(): void {
    this.host.city.classList.remove('ebem-on')
    this.button.remove()
    this.layer.remove()
    this.style.remove()
  }

  private point(i: number): void {
    this.places.forEach((b, k) => b.classList.toggle('at', k === i))
  }

  private readonly down = (e: PointerEvent): void => {
    if (this.from || (e.pointerType === 'mouse' && e.button !== 0)) return
    this.from = { id: e.pointerId, x: e.clientX, y: e.clientY }
    try {
      this.button.setPointerCapture(e.pointerId)
    } catch {
      // the pointer is gone already
    }
    this.spent = true
    this.show(true)
  }

  private readonly move = (e: PointerEvent): void => {
    const { from } = this
    if (from?.id === e.pointerId) this.point(pickAt(e.clientX - from.x, e.clientY - from.y, this.places.length))
  }

  private readonly up = (e: PointerEvent): void => {
    const { from } = this
    if (from?.id !== e.pointerId) return
    this.from = null
    const i = pickAt(e.clientX - from.x, e.clientY - from.y, this.places.length)
    if (i >= 0) this.pick(i)
  }

  private readonly cancel = (e: PointerEvent): void => {
    if (this.from?.id !== e.pointerId) return
    this.from = null
    this.show(false)
  }

  private readonly click = (): void => {
    // (a keyboard's or a screen reader's press comes without a pointer)
    if (!this.spent) this.show(true)
    this.spent = false
  }
}
