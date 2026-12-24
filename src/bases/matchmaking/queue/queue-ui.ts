import { DIFFICULTY_LABEL, FACTION_CSS, addStyles } from './styles.ts'
import {
  QUEUE, QueueSession, clockText, pickAiBase, queueText, searchingLabel, waitLabel,
  type AiBase, type QueueStatus, type Rival,
} from './queue.ts'
import { FACTION_NAMES, type FactionId } from '../../core/index.ts'

export interface MatchQueueProps {
  /** Ask the server for a rival: called on opening and on "Search again". Answer through `update`, `found`, `lost`. */
  onSearch: () => void
  /** A rival was found; the overlay has closed. */
  onMatched: (rival: Rival) => void
  /** The player attacks the AI base instead: take them out of the server's queue. The overlay has closed. */
  onAttackAi: (base: AiBase) => void
  /** Left without a battle: take them out of the server's queue. The overlay has closed. */
  onCancel: () => void
  /** Where the overlay goes; the page's body by default. */
  parent?: HTMLElement
  /** Milliseconds that only go forward; the page's own clock by default. */
  now?: () => number
}

export interface OpenQueueOptions {
  /** The rating to match at: picks the AI base's strength. */
  rating: number
  /** The player's faction: the AI base is of another. */
  faction?: FactionId
  /** Which AI base; random by default. */
  seed?: number
}

/** Each visit ends in exactly one of `onMatched`, `onAttackAi` and `onCancel`. */
export interface MatchQueue {
  open(options: OpenQueueOptions): void
  /** News of the queue; as often as the server likes. */
  update(status: QueueStatus): void
  /** False when the player has already left or chosen the AI base: tell the server the rival is free again. */
  found(rival: Rival): boolean
  /** The server cannot be reached. */
  lost(): void
  /** Leaves the queue, as Cancel does. */
  close(): void
  readonly isOpen: boolean
  /** Leaves the queue if it is open and takes the overlay off the page for good. */
  destroy(): void
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

/** Only writes what changed: a screen reader hears a live line again each time it is written. */
function say(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text
}

export function createMatchQueue(props: MatchQueueProps): MatchQueue {
  addStyles(document)
  const now = props.now ?? (() => performance.now())
  let session = new QueueSession()
  let base: AiBase = pickAiBase(0, 0)
  let isOpen = false
  let beat = 0
  let hold = 0
  let returnFocus: HTMLElement | null = null

  const root = make('div', 'ebmq-root')
  root.hidden = true
  root.tabIndex = -1
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Matchmaking')

  const dial = make('div', 'ebmq-dial')
  const timer = make('span', 'ebmq-timer', '0:00')
  timer.setAttribute('role', 'timer')
  timer.setAttribute('aria-label', 'Time searching')
  const again = make('button', 'ebmq-again', 'Search again')
  again.type = 'button'
  dial.append(timer, again)

  const news = make('div', 'ebmq-news')
  news.setAttribute('aria-live', 'polite')
  const title = make('h2', '')
  const line = make('p', '')
  news.append(title, line)

  const facts = make('dl', 'ebmq-facts')
  const fact = (name: string): HTMLElement => {
    const box = make('div', '')
    const value = make('dd', '')
    box.append(make('dt', '', name), value)
    facts.append(box)
    return value
  }
  const wait = fact('Estimated wait')
  const others = fact('Others searching')

  const attack = make('button', 'ebmq-ai')
  attack.type = 'button'
  const about = make('span', 'ebmq-about')
  attack.append(make('span', 'ebmq-go', 'Attack Smart AI Base Now'), about)
  const cancel = make('button', 'ebmq-cancel', 'Cancel')
  cancel.type = 'button'
  const acts = make('div', 'ebmq-acts')
  acts.append(attack, cancel)

  const side = make('div', 'ebmq-side')
  side.append(news, facts, acts)
  const panel = make('div', 'ebmq-panel')
  panel.append(dial, side)
  root.append(panel)
  ;(props.parent ?? document.body).append(root)

  function draw(): void {
    const t = session.elapsed(now())
    root.dataset.phase = session.phase
    root.classList.toggle('ebmq-offer', session.offer !== null && session.phase !== 'found')
    say(timer, clockText(t))
    const text = queueText(session)
    say(title, text.title)
    say(line, text.line)
    const offline = session.phase === 'offline'
    say(wait, offline ? 'Unknown' : waitLabel(session.status, t))
    say(others, offline ? 'Unknown' : searchingLabel(session.status))
    timer.hidden = offline
    again.hidden = !offline
    attack.disabled = cancel.disabled = session.phase === 'found'
  }

  function tick(): void {
    session.tick(now())
    draw()
  }

  function search(): void {
    if (!isOpen || !session.start(now())) return
    // the button that was pressed goes away
    root.focus({ preventScroll: true })
    draw()
    props.onSearch()
  }

  function shut(): void {
    isOpen = false
    clearInterval(beat)
    clearTimeout(hold)
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  function takeAi(): void {
    if (!isOpen || !session.takeAi(now())) return
    shut()
    props.onAttackAi(base)
  }

  /** Cancel and Escape: a found rival is not walked out on. */
  function leave(): void {
    if (!isOpen || !session.cancel(now())) return
    shut()
    props.onCancel()
  }

  /** The host's own way out, also while "Rival found" stands. */
  function close(): void {
    if (!isOpen) return
    session.cancel(now())
    shut()
    props.onCancel()
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    // a key still down from the screen before must not press anything here
    if (e.repeat && e.key !== 'Tab') return e.preventDefault()
    if (e.key === 'Escape') {
      e.preventDefault()
      leave()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const stops = [again, attack, cancel].filter((b) => !b.hidden && !b.disabled)
      if (!stops.length) return
      const at = stops.indexOf(document.activeElement as HTMLButtonElement)
      stops[at < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    }
  }

  again.addEventListener('click', search)
  attack.addEventListener('click', takeAi)
  cancel.addEventListener('click', leave)
  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open(options) {
      if (isOpen) return
      isOpen = true
      session = new QueueSession()
      base = pickAiBase(options.rating, options.seed ?? Math.floor(Math.random() * 2 ** 32), options.faction)
      about.textContent = `${base.name} · ${FACTION_NAMES[base.faction]} · ${DIFFICULTY_LABEL[base.skill]}`
      root.style.setProperty('--ebmq-c', FACTION_CSS[options.faction ?? 'flame'])
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      root.hidden = false
      root.scrollTop = 0
      window.addEventListener('keydown', onKey, true)
      beat = window.setInterval(tick, 200)
      search()
    },
    update(status) {
      if (isOpen && session.update(status)) tick()
    },
    found(rival) {
      if (!isOpen || !session.found(rival, now())) return false
      root.focus({ preventScroll: true })
      draw()
      hold = window.setTimeout(() => {
        shut()
        props.onMatched(rival)
      }, QUEUE.foundHold * 1000)
      return true
    },
    lost() {
      if (isOpen && session.lost(now())) draw()
    },
    close,
    get isOpen() { return isOpen },
    destroy() {
      close()
      root.remove()
    },
  }
}
