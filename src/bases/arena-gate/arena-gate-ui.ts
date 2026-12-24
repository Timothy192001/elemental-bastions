import type { Difficulty } from '../../game/bot-skill.ts'
import { FACTION_COLORS, type FactionId } from '../core/index.ts'
import {
  ARENA_DIFFICULTIES, ARENA_DIFFICULTY_NAMES, ARENA_MODES, ARENA_MODE_IDS, ArenaVisit, gateKey,
  type ArenaConfig, type ArenaModeId, type ArenaOutcome, type ArenaPlace, type ArenaReturn,
} from './arena-gate.ts'
import { addStyles } from './styles.ts'

export interface ArenaGateProps {
  /** Start this match. The doors have closed by then. If it throws, the doors open again and the error goes on. */
  onLaunchArena: (config: ArenaConfig) => void
  /** A match is over and the player stands at the doors again: show the base, bank `points`. Once a match. */
  onReturnToBase?: (back: ArenaReturn) => void
  /** Walked away from the doors without a match. */
  onLeave?: () => void
  /** Where the overlay goes; the page's body by default. */
  parent?: HTMLElement
}

export interface OpenArenaGate {
  faction: FactionId
  /** Left out: what was picked last time. */
  mode?: ArenaModeId
  difficulty?: Difficulty
}

export interface ArenaGate {
  /** Does nothing while the doors are open or a match is on. */
  open(options: OpenArenaGate): void
  /** Closes the doors without a match. */
  close(): void
  /** The game calls this when the match ends or is left ('left' too when it could not start). */
  finishMatch(outcome: ArenaOutcome): void
  readonly place: ArenaPlace
  /** Takes the overlay off the page for good. */
  destroy(): void
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(cls: string, text = ''): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  return b
}

const HELD_BACK = [
  'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click',
  'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu',
]

export function createArenaGate(props: ArenaGateProps): ArenaGate {
  addStyles(document)
  const visit = new ArenaVisit()
  let returnFocus: HTMLElement | null = null

  const root = make('div', 'ebag-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Arena doors')

  const head = make('div', 'ebag-head')
  const back = button('ebag-back', 'Back to base')
  head.append(make('h2', '', 'Arena doors'), back)

  const doors = make('div', 'ebag-doors')
  doors.setAttribute('role', 'radiogroup')
  doors.setAttribute('aria-label', 'Match')
  const doorOf = {} as Record<ArenaModeId, HTMLButtonElement>
  for (const id of ARENA_MODE_IDS) {
    const m = ARENA_MODES[id]
    const b = button('ebag-door')
    b.setAttribute('role', 'radio')
    b.append(make('span', 'ebag-tag', m.tag), make('span', 'ebag-name', m.name), make('span', 'ebag-blurb', m.blurb))
    b.addEventListener('click', () => { visit.mode = id; show() })
    doors.append(b)
    doorOf[id] = b
  }

  const panel = make('div', 'ebag-panel')
  const levels = make('div', 'ebag-levels')
  levels.setAttribute('role', 'radiogroup')
  levels.setAttribute('aria-label', 'Difficulty')
  const levelOf = {} as Record<Difficulty, HTMLButtonElement>
  for (const d of ARENA_DIFFICULTIES) {
    const b = button('ebag-level', ARENA_DIFFICULTY_NAMES[d])
    b.setAttribute('role', 'radio')
    b.addEventListener('click', () => { visit.difficulty = d; show() })
    levels.append(b)
    levelOf[d] = b
  }
  const level = make('div', '')
  level.append(make('h3', '', 'Difficulty'), levels)

  const prize = make('div', 'ebag-prize')
  prize.setAttribute('aria-live', 'polite')
  const win = make('p', 'ebag-win')
  const rest = make('p', 'ebag-rest')
  prize.append(make('h3', '', 'Bonus Mastery XP'), win, rest)

  const enter = button('ebag-enter')
  panel.append(level, prize, enter)

  const body = make('div', 'ebag-body')
  body.append(doors, panel)
  root.append(head, body)
  ;(props.parent ?? document.body).append(root)

  function show(): void {
    const { mode, difficulty, faction, config } = visit
    root.style.setProperty('--ebag-c', `#${FACTION_COLORS[faction].accent.toString(16).padStart(6, '0')}`)
    for (const id of ARENA_MODE_IDS) mark(doorOf[id], id === mode)
    for (const d of ARENA_DIFFICULTIES) mark(levelOf[d], d === difficulty)
    const r = config.reward
    win.textContent = r.win ? `+${r.win} for a win` : 'None'
    rest.textContent = r.win ? `+${r.draw} for a draw, +${r.loss} for a loss` : 'Training is only for practice.'
    enter.textContent = mode === 'training' ? 'Start training' : `Enter the ${ARENA_MODES[mode].name}`
  }

  function mark(b: HTMLButtonElement, on: boolean): void {
    b.setAttribute('aria-checked', String(on))
    b.tabIndex = on ? 0 : -1
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.key === 'Tab') return trapTab(e)
    const focus = document.activeElement
    if (e.key === 'Enter' && focus === back) return
    const act = gateKey(e.key, visit.mode, visit.difficulty, levels.contains(focus))
    if (!act) return
    e.preventDefault()
    if (act === 'launch' || act === 'leave') {
      // a key still down from the base must not walk through the doors, or away from them
      if (e.repeat) return
      if (act === 'launch') launch()
      else leave()
    } else if ('mode' in act) {
      visit.mode = act.mode
      show()
      doorOf[act.mode].focus()
    } else {
      visit.difficulty = act.difficulty
      show()
      levelOf[act.difficulty].focus()
    }
  }

  function trapTab(e: KeyboardEvent): void {
    const stops = [doorOf[visit.mode], levelOf[visit.difficulty], enter, back]
    const at = stops.indexOf(document.activeElement as HTMLButtonElement)
    e.preventDefault()
    stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
  }

  function reveal(): void {
    if (document.pointerLockElement) document.exitPointerLock()
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.hidden = false
    root.scrollTop = 0
    window.addEventListener('keydown', onKey, true)
    show()
    doorOf[visit.mode].focus({ preventScroll: true })
  }

  function conceal(): void {
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  function open(options: OpenArenaGate): void {
    if (!visit.open()) return
    visit.faction = options.faction
    if (options.mode) visit.mode = options.mode
    if (options.difficulty) visit.difficulty = options.difficulty
    reveal()
  }

  function leave(): void {
    if (!visit.leave()) return
    conceal()
    props.onLeave?.()
  }

  function launch(): void {
    const config = visit.launch()
    if (!config) return
    conceal()
    try {
      props.onLaunchArena(config)
    } catch (err) {
      // no match, so nothing to return from; if the game already said so itself, the player is in the base
      if (visit.finish('left') && visit.open()) reveal()
      throw err
    }
  }

  back.addEventListener('click', leave)
  enter.addEventListener('click', launch)
  // nothing done on this screen reaches the game underneath
  for (const type of HELD_BACK) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })

  return {
    open,
    close: leave,
    finishMatch(outcome) {
      const home = visit.finish(outcome)
      if (home) props.onReturnToBase?.(home)
    },
    get place() { return visit.place },
    destroy() {
      if (visit.leave()) conceal()
      root.remove()
    },
  }
}
