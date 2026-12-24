// The debrief card on the page (prefix ebsd-). It decides nothing: debrief.ts writes it, the host does what is tapped.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { DEBRIEF_ACTIONS, buildDebrief, type DebriefAction, type Gain, type SiegeRewards } from './debrief.ts'
import type { SiegeStats } from './siegeStatsTracker.ts'
import { addStyles } from './styles.ts'

export interface SiegeDebriefProps {
  /** One of the three buttons. The card is closed by then; it is called once an opening. */
  onChoose: (action: DebriefAction) => void
  /** Where the card goes; the page's body by default. */
  parent?: HTMLElement
  reduceMotion?: () => boolean
}

export interface OpenSiegeDebrief {
  /** The player's. */
  faction: FactionId
  stats: SiegeStats
  rewards: SiegeRewards
  /** Buttons that cannot be used now, and why in a few words ("No soldiers left"). */
  blocked?: Partial<Record<Exclude<DebriefAction, 'base'>, string>>
}

export interface SiegeDebrief {
  /** Shows a siege; one that is still shown is replaced. */
  open(o: OpenSiegeDebrief): void
  /** Takes the card away without a choice. */
  close(): void
  readonly isOpen: boolean
  destroy(): void
}

/** Presses this soon (ms) were meant for the fight. */
const SETTLE = 450
/** The rewards count up this long (ms). */
const COUNT = 700

const HELD_BACK = [
  'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click',
  'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu',
]

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

const signed = (n: number): string => (n < 0 ? `\u2212${(-n).toLocaleString('en-US')}` : n > 0 ? `+${n.toLocaleString('en-US')}` : '0')

export function createSiegeDebrief(props: SiegeDebriefProps): SiegeDebrief {
  addStyles(document)
  let shownAt = 0
  let frame = 0
  let returnFocus: HTMLElement | null = null
  let buttons: HTMLButtonElement[] = []

  const root = make('div', 'ebsd-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Siege debrief')
  ;(props.parent ?? document.body).append(root)

  function choose(action: DebriefAction): void {
    if (root.hidden || performance.now() - shownAt < SETTLE) return
    close()
    props.onChoose(action)
  }

  function countUp(places: readonly { gain: Gain; at: HTMLElement }[]): void {
    const from = performance.now()
    const step = (): void => {
      const u = Math.min(1, (performance.now() - from) / COUNT)
      for (const { gain, at } of places) at.textContent = signed(Math.round(gain.value * (1 - (1 - u) ** 3)))
      frame = u < 1 ? requestAnimationFrame(step) : 0
    }
    step()
  }

  function draw(o: OpenSiegeDebrief): void {
    const d = buildDebrief(o.stats, o.rewards, o.blocked)
    root.style.setProperty('--c', `#${FACTION_COLORS[o.faction].accent.toString(16).padStart(6, '0')}`)
    const still = !!props.reduceMotion?.()
    root.classList.toggle('still', still)

    const gains = make('dl', 'ebsd-gains')
    const places = d.gains.map((gain) => {
      const box = make('div')
      const at = make('dd', gain.value > 0 ? 'up' : gain.value < 0 ? 'down' : '', signed(gain.value))
      box.append(make('dt', '', gain.label), at)
      gains.append(box)
      return { gain, at }
    })
    const told = make('div')
    told.append(make('p', 'ebsd-kicker', d.kicker), make('h2', '', d.title), make('p', 'ebsd-line', d.line), gains)
    if (d.notes.length) told.append(make('p', 'ebsd-notes', d.notes.join(', ')))

    const rows = make('dl', 'ebsd-rows')
    for (const r of d.rows) {
      const row = make('div')
      row.dataset.row = r.id
      row.append(make('dt', '', r.label), make('dd', 'val', r.value), make('dd', 'more', r.detail))
      if (r.bars) {
        const bars = make('dd', 'ebsd-bars')
        bars.setAttribute('aria-hidden', 'true')
        for (const b of r.bars) {
          const fill = make('i')
          fill.style.width = `${b * 100}%`
          const bar = make('span')
          bar.append(fill)
          bars.append(bar)
        }
        row.append(bars)
      }
      rows.append(row)
    }

    const go = make('div', 'ebsd-go')
    buttons = DEBRIEF_ACTIONS.map(({ id, label }) => {
      const b = make('button', id === d.next ? 'lit' : '', label)
      b.type = 'button'
      b.dataset.act = id
      const why = id === 'base' ? undefined : o.blocked?.[id]
      if (why) {
        b.disabled = true
        b.append(make('small', '', why))
      }
      b.addEventListener('click', () => choose(id))
      go.append(b)
      return b
    })

    const main = make('div', 'ebsd-main')
    main.append(told, rows)
    const card = make('div', `ebsd-card${d.won ? '' : ' lost'}`)
    card.append(main, go)
    root.replaceChildren(card)
    if (!still) countUp(places)
  }

  // On window, before the game's own listeners, and only while open. Keys let go still reach the game: one may have
  // been down since the fight.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) choose('base')
    } else if (e.key === 'Tab' || e.key.startsWith('Arrow')) {
      e.preventDefault()
      const on = buttons.filter((b) => !b.disabled)
      const back = e.key === 'Tab' ? e.shiftKey : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
      const at = on.indexOf(document.activeElement as HTMLButtonElement)
      on[at < 0 ? 0 : (at + (back ? on.length - 1 : 1)) % on.length].focus()
    } else if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault() // held since the fight
  }

  function open(o: OpenSiegeDebrief): void {
    cancelAnimationFrame(frame)
    if (root.hidden) {
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      window.addEventListener('keydown', onKey, true)
    }
    draw(o)
    root.hidden = false
    root.scrollTop = 0
    shownAt = performance.now()
    root.querySelector<HTMLButtonElement>('.lit')?.focus({ preventScroll: true })
  }

  function close(): void {
    if (root.hidden) return
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  // nothing done on this card reaches the game underneath
  for (const type of HELD_BACK) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })

  return {
    open,
    close,
    get isOpen() { return !root.hidden },
    destroy() {
      close()
      root.remove()
    },
  }
}
