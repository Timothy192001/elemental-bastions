// The command bar on the page (`ebtc-` CSS): one button with the squads' banners, and a drawer of five orders that opens
// round it. Tap and tap, or press, slide and let go; Q opens it, 1-5 give an order at any time. Writes only what changed.
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import type { SoldierOrder } from '../../bases/city-expansion/wall-defense/index.ts'
import { raidShown } from '../war-gate-army-orders/raid-watch.ts'
import type { Commander, CommandView } from './commander.ts'
import { COMMANDS, RATING_WORDS, commandOf } from './orders.ts'
import { CSS } from './styles.ts'

export const BAR = {
  key: 'KeyQ',
  /** the drawer closes by itself (s) */
  open: 7,
  /** seconds between two looks at the raid */
  every: 0.12,
} as const

const hex = (v: number): string => `#${v.toString(16).padStart(6, '0')}`
const svg = (inner: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`

interface Pill {
  el: HTMLButtonElement
  state: HTMLElement
  pips: HTMLElement
  shade: HTMLElement
  bar: HTMLElement
}

export class CommandBar {
  readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly commander: Commander
  /** wall-defense's page: its own Orders button is hidden while this bar is there */
  private readonly theirs: HTMLElement
  private readonly opener: HTMLButtonElement
  private readonly standing: HTMLElement
  private readonly openerIcon: HTMLElement
  private readonly openerBar: HTMLElement
  private readonly flags: HTMLElement[]
  private readonly pills = new Map<SoldierOrder, Pill>()
  private readonly was = new Map<string, string>()
  /** each squad's men, and the order, that the page shows now */
  private readonly alive = [-1, -1, -1]
  private labelled: SoldierOrder | null | undefined
  private closing = 0
  private wait = 0
  private open = false
  private letGo: (() => void) | null = null

  constructor(theirs: HTMLElement, faction: FactionId, commander: Commander) {
    this.theirs = theirs
    this.commander = commander
    this.style.textContent = CSS
    document.head.append(this.style)
    const { root } = this
    const c = FACTION_COLORS[faction]
    root.className = 'ebtc'
    root.style.setProperty('--c', hex(c.accent))
    root.style.setProperty('--m', hex(c.main))
    root.style.setProperty('--d', `color-mix(in srgb, ${hex(c.dark)} 88%, #000)`)
    root.innerHTML = `<div class="ebtc-grid" role="group" aria-label="Orders to your soldiers">
      <button type="button" class="ebtc-open" aria-expanded="false"><span class="ebtc-line"><span class="ebtc-icon ebtc-line"></span><span class="ebtc-standing"></span><kbd>Q</kbd></span>
        <span class="ebtc-flags">${'<span class="ebtc-flag"><i></i><span></span></span>'.repeat(3)}</span><i class="ebtc-bar"></i></button>
      ${COMMANDS.map((o, i) => `<button type="button" class="ebtc-pill" data-order="${o.order}" aria-pressed="false" hidden><i class="ebtc-shade"></i>
        <span class="ebtc-line">${svg(o.icon)}<span class="ebtc-state"></span><span class="ebtc-pips"><i></i><i></i><i></i></span><kbd>${i + 1}</kbd></span>
        <span class="ebtc-name"><span class="ebtc-long">${o.name}</span><span class="ebtc-short">${o.short}</span></span><i class="ebtc-bar"></i></button>`).join('')}</div>`
    const $ = <T extends HTMLElement>(s: string, of: HTMLElement = root): T => of.querySelector<T>(s)!
    this.opener = $('.ebtc-open')
    this.standing = $('.ebtc-standing')
    this.openerIcon = $('.ebtc-icon')
    this.openerIcon.style.width = 'auto'
    this.openerBar = $('.ebtc-bar', this.opener)
    this.flags = [...root.querySelectorAll<HTMLElement>('.ebtc-flag')]
    for (const el of root.querySelectorAll<HTMLButtonElement>('.ebtc-pill')) {
      const order = el.dataset.order as SoldierOrder
      this.pills.set(order, { el, state: $('.ebtc-state', el), pips: $('.ebtc-pips', el), shade: $('.ebtc-shade', el), bar: $('.ebtc-bar', el) })
      el.addEventListener('click', () => {
        this.give(order)
        // (Space and Enter are the hero's again)
        el.blur()
      })
    }
    this.opener.addEventListener('pointerdown', this.press)
    // (a keyboard's click only: a pointer's has been dealt with on its way down)
    this.opener.addEventListener('click', (e) => void (e.detail === 0 && this.toggle()))
    // a press on the bar is not a look about
    root.addEventListener('pointerdown', (e) => e.stopPropagation())
    theirs.classList.add('ebtc-on')
    theirs.parentElement!.append(root)
    this.update(1)
  }

  get isOpen(): boolean {
    return this.open
  }

  toggle(on = !this.open): void {
    this.open = on
    for (const p of this.pills.values()) p.el.hidden = !on
    this.opener.setAttribute('aria-expanded', String(on))
    clearTimeout(this.closing)
    if (on) this.closing = window.setTimeout(() => this.toggle(false), BAR.open * 1000)
    this.wait = 0
  }

  give(order: SoldierOrder): void {
    if (this.commander.give(order) === null) {
      this.toggle(false)
      const flag = this.theirs.querySelector('.ebwd-flag')
      if (flag) flag.textContent = order === 'focus-breachers' && !this.commander.champion ? 'Rams first' : commandOf(order).banner
      return
    }
    // not yet: the drawer shows how long
    this.toggle(true)
    const { el } = this.pills.get(order)!
    el.classList.remove('ebtc-no')
    void el.offsetWidth
    el.classList.add('ebtc-no')
  }

  /** False while another screen lies over the raid, or it is over. */
  get live(): boolean {
    return raidShown(this.theirs)
  }

  /** True: the key was for the bar. */
  key(e: KeyboardEvent): boolean {
    if (!this.live || e.ctrlKey || e.metaKey || e.altKey) return false
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return false
    const n = Number(/^Digit([1-5])$/.exec(e.code)?.[1] ?? 0)
    if (n) {
      if (!e.repeat) this.give(COMMANDS[n - 1].order)
    } else if (e.code === BAR.key) {
      if (!e.repeat) this.toggle()
    } else if (e.code === 'Escape' && this.open) this.toggle(false)
    else return false
    return true
  }

  /** Once a frame, real seconds. */
  update(dt: number): void {
    const { live } = this
    if (this.root.hidden === live) {
      this.root.hidden = !live
      if (!live && this.open) this.toggle(false)
    }
    if (!live || (this.wait -= dt) > 0) return
    this.wait = BAR.every
    const v = this.commander.view()
    this.showOpener(v)
    if (this.open) this.showPills(v)
  }

  /** Is it news? */
  private news(key: string, value: string): boolean {
    if (this.was.get(key) === value) return false
    this.was.set(key, value)
    return true
  }

  private showOpener(v: CommandView): void {
    const now = v.order && commandOf(v.order)
    if (this.news('order', v.order ?? '')) {
      this.openerIcon.innerHTML = svg(now ? now.icon : '<path d="M6 22V3M6 4c4-2 7 2 13 0v9c-6 2-9-2-13 0"/>')
      this.standing.textContent = now?.short ?? 'Orders'
    }
    const share = v.of ? v.there / v.of : 0
    if (this.news('there', share.toFixed(2))) this.openerBar.style.transform = `scaleX(${share.toFixed(2)})`
    let changed = v.order !== this.labelled
    v.squads.forEach((s, i) => {
      const f = this.flags[i]
      if (f.dataset.doing === s.doing && this.alive[i] === s.alive) return
      this.alive[i] = s.alive
      changed = true
      f.dataset.doing = s.doing
      f.title = `${s.name}: ${s.alive} of ${s.of}, ${SAYS[s.doing]}`
      f.querySelector('i')!.style.transform = `scaleY(${(s.of ? s.alive / s.of : 0).toFixed(2)})`
      f.querySelector('span')!.textContent = String(s.alive)
    })
    // (a long line, eight times a second otherwise)
    if (!changed) return
    this.labelled = v.order
    const label = `Orders. ${now ? now.name : 'None given'}. ${v.squads.map((s) => `${s.name} ${s.alive} of ${s.of}, ${SAYS[s.doing]}`).join('. ')}`
    this.opener.setAttribute('aria-label', label)
  }

  private showPills(v: CommandView): void {
    for (const c of COMMANDS) {
      const p = this.pills.get(c.order)!
      const on = v.order === c.order
      const wait = this.commander.cooldowns.wait(c.order)
      const r = this.commander.rating(c.order, v.situation)
      const moving = v.there < v.of
      // how the standing order does; how long another has to wait; or else how it would do
      const state = wait > 0 && !on ? `${Math.ceil(wait)} s` : on ? (moving ? `${v.there}/${v.of}` : v.felled ? `${v.felled} felled` : 'In place') : ''
      if (this.news(`${c.order} state`, state)) {
        p.state.textContent = state
        p.pips.hidden = !!state
      }
      if (this.news(`${c.order} on`, String(on))) p.el.setAttribute('aria-pressed', String(on))
      if (this.news(`${c.order} pips`, String(r.pips))) p.pips.dataset.n = String(r.pips)
      const shade = (wait / c.cooldown).toFixed(2)
      if (this.news(`${c.order} shade`, shade)) {
        p.shade.style.transform = `scaleY(${shade})`
        p.el.setAttribute('aria-disabled', String(wait > 0))
      }
      const bar = on && v.of ? (v.there / v.of).toFixed(2) : '0'
      if (this.news(`${c.order} bar`, bar)) p.bar.style.transform = `scaleX(${bar})`
      const label = `${c.name}. ${c.does}. ${RATING_WORDS[r.pips]} now: ${r.why}${state ? `. ${state}` : ''}`
      if (this.news(`${c.order} label`, label)) {
        p.el.setAttribute('aria-label', label)
        p.el.title = label
      }
    }
  }

  /** Down on the button: the drawer is there at once. Slide on to an order and let go gives it. */
  private readonly press = (e: PointerEvent): void => {
    e.preventDefault()
    if (e.button !== 0) return
    this.letGo?.()
    const was = this.open
    this.toggle(!was)
    if (was) return
    this.update(1)
    let over: HTMLElement | null = null
    const move = (m: PointerEvent): void => {
      if (m.pointerId !== e.pointerId) return
      const at = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>('.ebtc-pill') ?? null
      if (at === over) return
      over?.classList.remove('ebtc-over')
      over = at
      over?.classList.add('ebtc-over')
    }
    const up = (m: PointerEvent): void => {
      if (m.pointerId !== e.pointerId) return
      const order = over?.dataset.order as SoldierOrder | undefined
      this.letGo?.()
      if (order && m.type === 'pointerup') this.give(order)
    }
    this.letGo = () => {
      this.letGo = null
      over?.classList.remove('ebtc-over')
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
  }

  dispose(): void {
    clearTimeout(this.closing)
    this.letGo?.()
    this.theirs.classList.remove('ebtc-on')
    this.root.remove()
    this.style.remove()
  }
}

const SAYS = { marching: 'on their way', set: 'in place', guns: 'at the cannons', fallen: 'fallen' } as const
