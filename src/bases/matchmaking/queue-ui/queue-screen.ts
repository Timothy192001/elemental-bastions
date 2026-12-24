// The queue of an online siege on the page (prefix ebqs-): the search, the wait, the AI base, and the curtain between
// the queue and the walk-up cutscene. What happens when is in flow.ts.
import { FACTION_COLORS, FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { LINK_TEXT, QueueFlow, aiButtonText, clockText, queueText, type QueueHost, type QueuePhase, type QueueVisit, type Side } from './flow.ts'
import { SWEEP, addStyles } from './styles.ts'

export interface QueueScreenProps extends QueueHost {
  /** The game's Reduce motion setting; the device's own counts as well. */
  reduceMotion?: () => boolean
  /** Where the screen goes; the page's body by default. */
  parent?: HTMLElement
  /** Milliseconds that only go forward; the page's own clock by default. */
  now?: () => number
}

/** Each visit ends in one `onBattle` or one `onCancel`; only a siege that could not start can still be cancelled. */
export interface QueueScreen {
  /** Opens and starts searching. False if it is open already. */
  open(visit: QueueVisit): boolean
  /** Takes it down at any moment, the curtain too. `onCancel` follows unless the siege was handed over. */
  close(): void
  readonly phase: QueuePhase
  readonly isOpen: boolean
  /** Closes it and takes it off the page for good. */
  destroy(): void
}

const css = (f: FactionId): string => `#${FACTION_COLORS[f].accent.toString(16).padStart(6, '0')}`

/** A walled gate seen from the front, round 0 0, about 20 wide. */
const GATE = '<path fill="currentColor" d="M-10 8V-7h2v2h2v-2h2v5h1.5v-2h1.6v2h1.8v-2h1.6v2H4v-5h2v2h2v-2h2V8H3V3.5a3 3 0 0 0-6 0V8z"/>'
/** The bases around: angle (degrees) and distance from the middle (of 100). */
const FAR: readonly (readonly [number, number])[] = [[-160, 44], [-98, 74], [-38, 52], [14, 84], [66, 46], [118, 80], [172, 88]]

function mapPicture(): string {
  const far = FAR.map(([deg, r]) => {
    const a = (deg * Math.PI) / 180
    const at = `${(100 + Math.cos(a) * r).toFixed(1)} ${(100 + Math.sin(a) * r).toFixed(1)}`
    // (the ring grows from .12 to 1 of its size at an even pace)
    const when = (((r / 98 - 0.12) / 0.88) * SWEEP).toFixed(2)
    return `<g transform="translate(${at}) scale(.75)"><g class="ebqs-far" style="animation-delay:${when}s">${GATE}</g></g>`
  }).join('')
  const ways = [34, 66, 98].map((r) => `<circle cx="100" cy="100" r="${r}" fill="none" stroke="#f3e6c8" stroke-opacity=".13"/>`).join('')
  return `<svg class="ebqs-map" viewBox="0 0 200 200" aria-hidden="true">${ways}<circle class="ebqs-ring" cx="100" cy="100" r="98"/>${far}<g class="ebqs-mine" transform="translate(100 100) scale(1.5)">${GATE}</g></svg>`
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

/** Only writes what changed: a screen reader hears a live line again each time it is written. */
function say(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text
}

function makeButton(cls: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

function makeWho() {
  const el = make('div', 'ebqs-who')
  const name = make('b')
  const about = make('span')
  el.innerHTML = `<svg viewBox="-11 -11 22 22" aria-hidden="true">${GATE}</svg>`
  el.append(name, about)
  return {
    el,
    show(s: Side, ai: boolean): void {
      el.style.setProperty('--c', css(s.faction))
      say(name, s.name)
      say(about, `${ai ? 'AI, ' : ''}${FACTION_NAMES[s.faction]}, ${s.trophies} trophies`)
    },
  }
}

export function createQueueScreen(props: QueueScreenProps): QueueScreen {
  addStyles()
  const flow = new QueueFlow(props, props.now ?? (() => performance.now()), draw)
  const device = window.matchMedia('(prefers-reduced-motion: reduce)')
  const net = (): boolean => navigator.onLine !== false
  let shown: QueuePhase = 'closed'
  let beat = 0
  let returnFocus: HTMLElement | null = null

  const root = make('div', 'ebqs-root')
  root.hidden = true
  root.tabIndex = -1
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Siege matchmaking')

  const link = make('div', 'ebqs-link')
  link.setAttribute('role', 'status')
  const news = make('div', 'ebqs-news')
  news.setAttribute('aria-live', 'polite')
  const title = make('h2')
  const line = make('p')
  news.append(title, line)

  const facts = make('dl', 'ebqs-facts')
  const fact = (name: string): HTMLElement => {
    const box = make('div')
    const value = make('dd')
    box.append(make('dt', '', name), value)
    facts.append(box)
    return value
  }
  const timer = fact('Time searching')
  timer.setAttribute('role', 'timer')
  const wait = fact('Estimated wait')

  const fight = makeButton('ebqs-ai', '', () => { flow.fightAi() })
  const fightText = make('b')
  const fightWho = make('span')
  fight.append(fightText, fightWho)
  const again = makeButton('', 'Search again', () => { if (flow.retry(net())) root.focus({ preventScroll: true }) })
  const cancel = makeButton('', 'Cancel', () => { flow.cancel() })
  const acts = make('div', 'ebqs-acts')
  acts.append(fight, again, cancel)

  const side = make('div', 'ebqs-side')
  side.append(link, news, facts, acts)
  const search = make('div', 'ebqs-search')
  search.innerHTML = mapPicture()
  search.append(side)
  const page = make('div', 'ebqs-page')
  page.append(search)

  const pair = make('div', 'ebqs-pair')
  const pairTitle = make('h2')
  pairTitle.setAttribute('role', 'status')
  const mine = makeWho()
  const theirs = makeWho()
  const two = make('div', 'ebqs-pair')
  two.append(mine.el, theirs.el)
  pair.append(two, pairTitle)

  const way = make('div', 'ebqs-way')
  root.append(page, pair, make('div', 'ebqs-bar'), make('div', 'ebqs-bar'), way)
  ;(props.parent ?? document.body).append(root)

  function draw(): void {
    const { phase, visit, match } = flow
    if (phase !== shown) enter(phase)
    if (!visit || (phase !== 'searching' && phase !== 'stopped')) return
    if (root.dataset.link !== flow.link) root.dataset.link = flow.link
    say(link, LINK_TEXT[flow.link])
    const [head, text] = queueText(flow)
    say(title, head)
    say(line, text)
    say(timer, clockText(flow.elapsed))
    say(wait, flow.wait)
    again.hidden = !flow.canRetry
    say(cancel, match ? 'Back' : 'Cancel')
  }

  function enter(phase: QueuePhase): void {
    const from = shown
    shown = phase
    const { visit, match } = flow
    root.dataset.phase = phase
    page.hidden = phase !== 'searching' && phase !== 'stopped'
    // (it stays under the curtain until that has closed)
    pair.hidden = phase !== 'found' && phase !== 'closing'
    if (phase === 'found' && visit && match) {
      const { opponent } = match
      mine.show(visit.me, false)
      theirs.show(opponent, opponent.ai)
      say(pairTitle, opponent.ai ? 'The computer answers' : 'Rival found')
      say(way, match.role === 'attack' ? `Marching to the gate of ${opponent.name}` : `${opponent.name} marches to your gate`)
      root.focus({ preventScroll: true })
    } else if (phase === 'opening') {
      // the cutscene is under it: its Skip button and its keys work from now on
      listen(false)
    } else if (phase === 'closed') {
      shut(from !== 'loading' && from !== 'opening')
    }
  }

  function listen(on: boolean): void {
    root.inert = !on
    if (on) {
      root.setAttribute('aria-modal', 'true')
      window.addEventListener('keydown', onKey, true)
    } else {
      root.removeAttribute('aria-modal')
      window.removeEventListener('keydown', onKey, true)
    }
  }

  function shut(back: boolean): void {
    clearInterval(beat)
    listen(false)
    window.removeEventListener('online', onNet)
    window.removeEventListener('offline', onNet)
    root.hidden = true
    if (back && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  const onNet = (): void => flow.net(net())

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    // a key still down from the War Gate must not press anything here
    if (e.repeat && e.key !== 'Tab') return e.preventDefault()
    if (e.key === 'Escape') {
      e.preventDefault()
      flow.cancel()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      if (page.hidden) return
      const stops = [fight, again, cancel].filter((b) => !b.hidden)
      const at = stops.indexOf(document.activeElement as HTMLButtonElement)
      stops[at < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    }
  }

  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open(visit) {
      if (flow.phase !== 'closed') return false
      root.style.setProperty('--me', css(visit.me.faction))
      root.classList.toggle('ebqs-calm', device.matches || !!props.reduceMotion?.())
      say(fightText, aiButtonText(visit.role ?? 'attack'))
      say(fightWho, `${visit.ai.name}, ${FACTION_NAMES[visit.ai.faction]}, ${visit.ai.trophies} trophies`)
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      root.hidden = false
      page.scrollTop = 0
      listen(true)
      window.addEventListener('online', onNet)
      window.addEventListener('offline', onNet)
      beat = window.setInterval(() => {
        flow.step()
        draw()
      }, 100)
      root.focus({ preventScroll: true })
      return flow.open(visit, net())
    },
    close() { flow.close() },
    get phase() { return flow.phase },
    get isOpen() { return flow.phase !== 'closed' },
    destroy() {
      flow.close()
      root.remove()
    },
  }
}
