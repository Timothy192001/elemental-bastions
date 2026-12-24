import type { FactionId } from '../../core/index.ts'
import { emblemSvg } from './emblems.ts'
import {
  FACTIONS, FACTION_INFO, FILL_TIME, PickSession, STATS, barAt, keyAct, lowerIn, resolveStats, strongIn,
  type StatOverrides,
} from './factions.ts'
import { addStyles } from './styles.ts'

export interface FactionPickerProps {
  /** Called once each time the picker is opened and a faction confirmed. The picker has closed by then. */
  onChoose: (faction: FactionId) => void
  /** Stat numbers over the live table (`../stats/`). */
  stats?: StatOverrides
  /** Holds the player's 3D fighter (a canvas, or a box around one). Borrowed while open, put back on close. */
  previewMount?: HTMLElement
  /** The selection changed (and once on opening): dress the previewed fighter in this faction. */
  onPreview?: (faction: FactionId) => void
  /** Closed without choosing. */
  onCancel?: () => void
  /** Bars jump to their values. Left out: the device's own setting. */
  reduceMotion?: boolean
  /** Where the overlay goes; the page's body by default. */
  parent?: HTMLElement
}

export interface OpenOptions {
  /** The player's faction now. Marked on its card and selected; without it this is a first choice. */
  current?: FactionId
  /** Whether it can be closed without choosing. By default only when there is a `current` faction. */
  canCancel?: boolean
}

export interface FactionPicker {
  open(options?: OpenOptions): void
  /** Closes without choosing. */
  close(): void
  select(faction: FactionId): void
  readonly isOpen: boolean
  readonly selected: FactionId
  /** Takes the overlay off the page for good. */
  destroy(): void
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export function createFactionPicker(props: FactionPickerProps): FactionPicker {
  addStyles(document)
  const table = resolveStats(props.stats)
  let session = new PickSession(FACTIONS[0])
  let isOpen = false
  let canCancel = false
  let current: FactionId | undefined
  let frame = 0
  let returnFocus: HTMLElement | null = null
  let mountHome: { parent: Node; next: Node | null } | null = null
  const shown = STATS.map(() => 0)

  const root = make('div', 'ebfp-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')

  const head = make('div', 'ebfp-head')
  const title = make('h2', '')
  const cancel = make('button', 'ebfp-cancel', 'Cancel')
  cancel.type = 'button'
  head.append(title, cancel)

  const cards = make('div', 'ebfp-cards')
  cards.setAttribute('role', 'radiogroup')
  cards.setAttribute('aria-label', 'Faction')
  const cardOf = {} as Record<FactionId, { button: HTMLButtonElement; now: HTMLElement }>
  for (const f of FACTIONS) {
    const info = FACTION_INFO[f]
    const button = make('button', 'ebfp-card')
    button.type = 'button'
    button.dataset.faction = f
    button.setAttribute('role', 'radio')
    button.style.setProperty('--c', info.color)
    button.innerHTML = emblemSvg(f)
    const now = make('span', 'ebfp-now')
    button.append(make('span', 'ebfp-name', info.name), make('span', 'ebfp-lore', info.lore), now)
    button.addEventListener('click', () => select(f))
    cards.append(button)
    cardOf[f] = { button, now }
  }

  const preview = make('div', 'ebfp-preview')

  const panel = make('div', 'ebfp-panel')
  const stats = make('div', 'ebfp-stats')
  const bars = STATS.map(({ label }) => {
    const row = make('div', 'ebfp-row')
    const num = make('span', 'ebfp-num', '0')
    const track = make('div', 'ebfp-track')
    const fill = make('div', 'ebfp-fill')
    track.setAttribute('role', 'meter')
    track.setAttribute('aria-label', label)
    track.setAttribute('aria-valuemin', '0')
    track.setAttribute('aria-valuemax', '100')
    track.append(fill)
    row.append(make('span', '', label), num, track)
    stats.append(row)
    return { num, track, fill }
  })
  const lists = make('div', 'ebfp-lists')
  const strong = make('ul', '')
  const lower = make('ul', '')
  for (const [name, list] of [['Strong in', strong], ['Lower in', lower]] as const) {
    const box = make('div', '')
    box.append(make('h3', '', name), list)
    lists.append(box)
  }
  const confirm = make('button', 'ebfp-confirm')
  confirm.type = 'button'
  panel.append(stats, lists, confirm)

  const body = make('div', 'ebfp-body')
  body.append(cards, panel)
  root.append(head, body)
  ;(props.parent ?? document.body).append(root)

  const still = (): boolean => props.reduceMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches

  function drawBars(): void {
    bars.forEach((b, i) => {
      b.num.textContent = String(Math.round(shown[i]))
      b.fill.style.transform = `scaleX(${shown[i] / 100})`
    })
  }

  function runBars(): void {
    cancelAnimationFrame(frame)
    const from = shown.slice()
    const to = STATS.map(({ key }) => table[session.selected][key])
    const quick = still()
    let start = -1
    const tick = (now: number): void => {
      if (start < 0) start = now
      const t = quick ? FILL_TIME : (now - start) / 1000
      for (let i = 0; i < to.length; i++) shown[i] = barAt(from[i], to[i], t, i)
      drawBars()
      if (t < FILL_TIME) frame = requestAnimationFrame(tick)
    }
    if (quick) tick(0)
    else frame = requestAnimationFrame(tick)
  }

  function fillList(list: HTMLElement, names: string[]): void {
    list.replaceChildren(...(names.length ? names : ['None']).map((n) => make('li', '', n)))
  }

  function show(): void {
    const f = session.selected
    const info = FACTION_INFO[f]
    root.style.setProperty('--ebfp-c', info.color)
    for (const g of FACTIONS) {
      const { button, now } = cardOf[g]
      button.setAttribute('aria-checked', String(g === f))
      button.tabIndex = g === f ? 0 : -1
      now.textContent = g === current ? 'Your faction' : ''
    }
    bars.forEach((b, i) => b.track.setAttribute('aria-valuenow', String(table[f][STATS[i].key])))
    fillList(strong, strongIn(table[f]))
    fillList(lower, lowerIn(table[f]))
    confirm.textContent = f === current ? `Keep ${info.name}` : current ? `Switch to ${info.name}` : `Choose ${info.name}`
    runBars()
    props.onPreview?.(f)
  }

  function select(f: FactionId): void {
    if (!isOpen || f === session.selected) return
    session.selected = f
    show()
  }

  function choose(): void {
    if (!isOpen) return
    const f = session.confirm()
    if (!f) return
    shut()
    props.onChoose(f)
  }

  function dismiss(): void {
    if (!isOpen) return
    shut()
    props.onCancel?.()
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.key === 'Tab') return trapTab(e)
    if (e.key === 'Enter' && document.activeElement === cancel) return
    const act = keyAct(e.key, session.selected, canCancel)
    if (!act) return
    e.preventDefault()
    if (act === 'confirm') {
      // a key still down from the screen before must not choose
      if (!e.repeat) choose()
    } else if (act === 'cancel') dismiss()
    else {
      select(act.select)
      cardOf[session.selected].button.focus()
    }
  }

  function trapTab(e: KeyboardEvent): void {
    const stops = [...(canCancel ? [cancel] : []), cardOf[session.selected].button, confirm]
    const at = stops.indexOf(document.activeElement as HTMLButtonElement)
    e.preventDefault()
    stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
  }

  function open(options: OpenOptions = {}): void {
    if (isOpen) return
    isOpen = true
    current = options.current
    canCancel = options.canCancel ?? current !== undefined
    session = new PickSession(current ?? FACTIONS[0])
    title.textContent = current ? 'Change your faction' : 'Choose your faction'
    root.setAttribute('aria-label', title.textContent)
    cancel.hidden = !canCancel
    root.classList.toggle('ebfp-still', still())
    borrowMount()
    if (document.pointerLockElement) document.exitPointerLock()
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.hidden = false
    root.scrollTop = 0
    shown.fill(0)
    drawBars()
    window.addEventListener('keydown', onKey, true)
    show()
    cardOf[session.selected].button.focus({ preventScroll: true })
  }

  function shut(): void {
    isOpen = false
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    giveMountBack()
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  function borrowMount(): void {
    const m = props.previewMount
    root.classList.toggle('ebfp-has-preview', !!m)
    if (!m) return
    mountHome = m.parentNode ? { parent: m.parentNode, next: m.nextSibling } : null
    preview.append(m)
    cards.after(preview)
  }

  function giveMountBack(): void {
    const m = props.previewMount
    if (!m) return
    if (mountHome) {
      const { parent, next } = mountHome
      parent.insertBefore(m, next?.parentNode === parent ? next : null)
    } else m.remove()
    mountHome = null
  }

  cancel.addEventListener('click', dismiss)
  confirm.addEventListener('click', choose)
  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open,
    close: dismiss,
    select,
    get isOpen() { return isOpen },
    get selected() { return session.selected },
    destroy() {
      if (isOpen) shut()
      root.remove()
    },
  }
}
