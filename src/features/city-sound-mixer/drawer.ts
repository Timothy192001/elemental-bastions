// The button and the drawer in one walk through the city. It decides nothing: what a slider does is `MixerHost`'s.
import { CHANNELS, freeSpot, meets, type Box, type ChannelId } from './rules.ts'

export interface MixerHost {
  /** 0..1 */
  level(id: ChannelId): number
  set(id: ChannelId, level: number): void
  /** a slider was let go */
  settled(id: ChannelId): void
  readonly muted: boolean
  mute(): void
  reset(): void
  channels: ReadonlySet<ChannelId>
}

const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path class="ebmx-on" d="M15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/><path class="ebmx-off" d="m16 9.500 5 5m0-5-5 5"/></svg>`
/** Keys a slider or a button of the drawer has for itself; all others walk on. */
const OWN_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Enter', ' '])
const UNDER = 'data-ebmx-under'
/** What the button keeps clear of. */
const NEIGHBOURS = 'button,.ebct-hint:not(.gone),.ebwk-prompt,.ebgd-hint,.ebtt-card,.ebnv-chip,.ebcx-strip,.ebcw-state'

const boxOf = (e: Element): Box => {
  const r = e.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
}
const button = (cls: string, text: string, press: (e: MouseEvent) => void): HTMLButtonElement => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = cls
  b.textContent = text
  b.addEventListener('click', press)
  return b
}

export class MixerDrawer {
  readonly root: HTMLElement
  private readonly host: MixerHost
  private readonly opener: HTMLButtonElement
  private readonly drawer = document.createElement('section')
  private readonly muter: HTMLButtonElement
  private readonly rows = new Map<ChannelId, { input: HTMLInputElement; out: HTMLOutputElement }>()
  private at = ''

  constructor(root: HTMLElement, host: MixerHost) {
    this.root = root
    this.host = host
    const { drawer } = this
    this.opener = button('ebmx-open', '', (e) => this.show(true, e.detail === 0))
    this.opener.innerHTML = ICON
    this.opener.title = 'Sound mixer'
    this.opener.setAttribute('aria-label', 'Sound mixer')
    this.opener.setAttribute('aria-expanded', 'false')
    drawer.className = 'ebmx-drawer'
    drawer.hidden = true
    drawer.setAttribute('role', 'region')
    drawer.setAttribute('aria-label', 'Sound mixer')
    const head = document.createElement('header')
    const title = document.createElement('h2')
    title.textContent = 'Sound'
    this.muter = button('ebmx-mute', 'Mute', () => host.mute())
    const shut = button('ebmx-shut', '×', () => this.show(false))
    shut.setAttribute('aria-label', 'Close')
    head.append(title, this.muter, button('ebmx-reset', 'Reset', () => host.reset()), shut)
    drawer.append(head)
    for (const { id, label } of CHANNELS) if (host.channels.has(id)) drawer.append(this.row(id, label))
    // (the city listens on its own layer: neither a walk, a look nor a waypoint begins in the drawer)
    for (const e of [this.opener, drawer])
      for (const type of ['pointerdown', 'pointermove', 'wheel', 'click'] as const) e.addEventListener(type, (ev) => ev.stopPropagation(), { passive: true })
    root.append(this.opener, drawer)
    this.paint()
  }

  private row(id: ChannelId, label: string): HTMLElement {
    const row = document.createElement('label')
    row.className = 'ebmx-row'
    row.dataset.channel = id
    const name = document.createElement('span')
    name.textContent = label
    const input = document.createElement('input')
    Object.assign(input, { type: 'range', min: '0', max: '1', step: '0.01' })
    const out = document.createElement('output')
    input.addEventListener('input', () => this.host.set(id, Number(input.value)))
    input.addEventListener('change', () => this.host.settled(id))
    // (the arrows walk again once the thumb is off it)
    input.addEventListener('pointerup', () => input.blur())
    row.append(name, input, out)
    this.rows.set(id, { input, out })
    return row
  }

  get open(): boolean {
    return !this.drawer.hidden
  }

  show(on: boolean, byKey = false): void {
    if (on === this.open) return
    const had = this.drawer.contains(document.activeElement)
    this.drawer.hidden = !on
    this.opener.setAttribute('aria-expanded', String(on))
    this.clear()
    if (on) this.paint()
    if (on && byKey) this.rows.get('master')?.input.focus({ preventScroll: true })
    else if (on) this.opener.blur()
    else if (had) this.opener.focus({ preventScroll: true })
  }

  /** The levels as they are now. */
  paint(): void {
    const { muted } = this.host
    this.opener.toggleAttribute('data-muted', muted)
    this.muter.setAttribute('aria-pressed', String(muted))
    this.muter.textContent = muted ? 'Muted' : 'Mute'
    this.drawer.classList.toggle('ebmx-silent', muted)
    for (const [id, { input, out }] of this.rows) {
      const v = this.host.level(id)
      const text = `${Math.round(v * 100)}%`
      if (Number(input.value) !== v) input.value = String(v)
      if (out.textContent === text) continue
      out.textContent = text
      input.setAttribute('aria-valuetext', text)
      input.style.setProperty('--v', text)
    }
  }

  /** A look round, now and then: the button stands clear of all others, and nothing shines out from under the drawer. */
  survey(): void {
    if (this.open) {
      if (this.covered) this.show(false)
      else this.clear()
      return
    }
    const { opener } = this
    const { offsetWidth: w, offsetHeight: h } = opener
    if (!w) return // (not the moment: something is being built, or loaded)
    const home = { x: opener.offsetLeft, y: opener.offsetTop, w, h }
    const taken: Box[] = []
    for (const e of this.root.querySelectorAll(NEIGHBOURS)) {
      if (e === opener || this.drawer.contains(e)) continue
      const b = boxOf(e)
      if (b.w && b.h) taken.push(b)
    }
    const spot = freeSpot(home, taken, this.root.clientWidth)
    const at = spot ? `translate(${spot.x - home.x}px,${spot.y - home.y}px)` : 'none'
    if (at === this.at) return
    this.at = at
    opener.toggleAttribute('data-away', !spot)
    opener.style.transform = at
  }

  /** Something lies over the open drawer: a building's screen, a station, the map. */
  private get covered(): boolean {
    const b = boxOf(this.drawer)
    if (!b.w) return true
    const top = document.elementFromPoint(b.x + b.w / 2, b.y + b.h / 2)
    return !!top && !this.drawer.contains(top)
  }

  /** Hides what the open drawer lies on, for half a button beside it would still take a thumb; shut, all is back. */
  private clear(): void {
    const box = this.open ? boxOf(this.drawer) : null
    const under = new Set<Element>()
    const visit = (e: Element): void => {
      if (e === this.drawer || e === this.opener || e.matches('canvas:not(button *),script,style')) return
      for (const c of e.children) visit(c)
      // (a layer, or a row of buttons, is looked into; a thing that is drawn goes as a whole, a scale on a canvas too)
      if (e === this.root || e.matches('.ebct-top,.ebct-veil')) return
      const s = getComputedStyle(e)
      const drawn = e.tagName === 'BUTTON' || !e.children.length || e.querySelector(':scope > canvas') !== null || s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none'
      if (drawn && box && meets(box, boxOf(e), 4) && !(e.clientWidth >= innerWidth && e.clientHeight >= innerHeight)) under.add(e)
    }
    if (box?.w) visit(this.root)
    for (const e of this.root.querySelectorAll(`[${UNDER}]`)) if (!under.has(e)) e.removeAttribute(UNDER)
    for (const e of under) if (!e.hasAttribute(UNDER)) e.setAttribute(UNDER, '')
  }

  /** A key on its way to the city; true if the city is not to hear of it. */
  key(e: KeyboardEvent): boolean {
    if (!this.open || this.covered) return false
    if (e.key === 'Escape') {
      e.preventDefault()
      this.show(false)
      return true
    }
    return OWN_KEYS.has(e.key) && this.drawer.contains(document.activeElement)
  }

  dispose(): void {
    this.drawer.hidden = true
    this.clear()
    this.opener.remove()
    this.drawer.remove()
  }
}
