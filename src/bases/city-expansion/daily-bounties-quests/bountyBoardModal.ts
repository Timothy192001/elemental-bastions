// The board up close: today's three bounties, how far each one is, and a button that collects it. Holds back every key
// and pointer while it is open, like the base's other screens.
import { KIND_NAMES, untilNextDay, type BountyReward } from './bountyGenerator.ts'
import { boardViews, type BountyView } from './bountyRules.ts'
import { claimBounty, onBounties, readBounties, type BountyPurse } from './bountyStore.ts'
import { addBountyStyles } from './styles.ts'

export interface BountyBoardProps {
  purse: BountyPurse
  /** The page's body by default. */
  parent?: HTMLElement
  reduceMotion?: () => boolean
  onClose?: () => void
  /** For tests and the lab. */
  now?: () => Date
}

export interface BountyBoardModal {
  open(): void
  close(): void
  readonly isOpen: boolean
  /** Takes it off the page for good. */
  destroy(): void
}

const COIN = '<circle cx="12" cy="12" r="9.5" fill="#e0a92e" stroke="#7d5410"/><path d="M7.5 15.5v-7h2.4v2h1.1v-2h2v2h1.1v-2h2.4v7Z" fill="#7d5410" stroke="none"/>'
const SHARD = '<path d="m9.5 2.5 5 7.5-4.5 11.5L4.5 11Z" fill="#5bb7cf" stroke="#1d5b70"/><path d="m17.5 9 3 4.5-3.5 7-2-4.5Z" fill="#a5e1ee" stroke="#1d5b70"/>'
const icon = (paths: string): string => `<svg viewBox="0 0 24 24" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`

const HELD_BACK = [
  'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click',
  'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu',
]

const shardsText = (n: number): string => `${n} ${n === 1 ? 'Shard' : 'Shards'}`
export const rewardText = (r: Readonly<BountyReward>): string =>
  [r.gold > 0 ? `${r.gold} gold` : '', r.shards > 0 ? shardsText(r.shards) : ''].filter(Boolean).join(' and ')

/** "5 h 12 min", "12 min", "less than a minute". */
export function waitText(ms: number): string {
  const min = Math.floor(ms / 60_000)
  if (min < 1) return 'less than a minute'
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(cls: string, text: string): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  return b
}

export function createBountyBoard(props: BountyBoardProps): BountyBoardModal {
  addBountyStyles(document)
  const now = props.now ?? (() => new Date())
  let returnFocus: HTMLElement | null = null
  let timer = 0
  let shown = ''

  const root = make('div', 'ebdb-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Bounty board')
  const board = make('div', 'ebdb-board')
  const head = make('div', 'ebdb-head')
  const words = make('div', '')
  const time = make('p', 'ebdb-time')
  const close = button('ebdb-close', 'Close')
  words.append(make('h2', '', "Today's bounties"), time)
  head.append(words, close)
  const list = make('div', 'ebdb-list')
  const owedTitle = make('h3', 'ebdb-sub', 'Still to collect from earlier days')
  const owedList = make('div', 'ebdb-list')
  const say = make('p', 'ebdb-say')
  say.setAttribute('role', 'status')
  board.append(head, list, owedTitle, owedList, say)
  root.append(board)
  ;(props.parent ?? document.body).append(root)

  function card(v: BountyView): HTMLElement {
    const { def } = v
    const c = make('article', 'ebdb-card')
    c.dataset.state = v.state
    const count = make('div', 'ebdb-count')
    const bar = make('div', 'ebdb-bar')
    bar.setAttribute('role', 'progressbar')
    bar.setAttribute('aria-label', def.title)
    bar.setAttribute('aria-valuemin', '0')
    bar.setAttribute('aria-valuemax', String(def.goal))
    bar.setAttribute('aria-valuenow', String(v.n))
    const fill = make('i', '')
    fill.style.transform = `scaleX(${v.n / def.goal})`
    bar.append(fill)
    count.append(bar, make('span', '', `${v.n} / ${def.goal}`))
    const pay = make('div', 'ebdb-pay')
    for (const [n, text, mark] of [[def.reward.gold, `${def.reward.gold} gold`, COIN], [def.reward.shards, shardsText(def.reward.shards), SHARD]] as const) {
      if (n <= 0) continue
      const s = make('span', '')
      s.innerHTML = icon(mark)
      s.append(text)
      pay.append(s)
    }
    const b = button('ebdb-claim', v.state === 'claimed' ? 'Collected' : v.state === 'done' ? 'Collect' : 'In progress')
    b.dataset.key = v.key
    // (not `disabled`: a button that was just pressed would lose the focus)
    if (v.state !== 'done') b.setAttribute('aria-disabled', 'true')
    b.setAttribute('aria-label', `${b.textContent}: ${def.title}`)
    c.append(make('span', 'ebdb-kind', KIND_NAMES[def.kind]), make('h3', '', def.title), make('p', 'ebdb-note', def.note), count, pay, b)
    return c
  }

  function paint(): void {
    if (root.hidden) return
    const at = now()
    time.textContent = `New bounties in ${waitText(untilNextDay(at))}`
    const views = boardViews(readBounties(at))
    // (the clock's own beat must not build the cards anew under a finger)
    const text = JSON.stringify(views)
    if (text === shown) return
    shown = text
    const focus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const inside = !!focus && board.contains(focus)
    const key = inside ? focus.dataset.key : undefined
    const owed = views.filter((v) => v.owed)
    list.replaceChildren(...views.filter((v) => !v.owed).map(card))
    owedList.replaceChildren(...owed.map(card))
    owedTitle.hidden = owedList.hidden = !owed.length
    if (inside && !focus.isConnected) (stops().find((b) => b.dataset.key === key) ?? close).focus({ preventScroll: true })
  }

  const stops = (): HTMLButtonElement[] => [...board.querySelectorAll('button')]

  function claim(b: HTMLButtonElement): void {
    if (b.getAttribute('aria-disabled') === 'true') return
    const r = claimBounty(b.dataset.key!, props.purse, now())
    say.textContent = r.ok
      ? `Collected ${rewardText(r.reward)}.`
      : r.why === 'vault-full'
        ? 'Your vault has no room for this gold. Spend some or upgrade the vault: the bounty waits here.'
        : r.why === 'nothing' ? 'This one has been collected already.' : 'The reward could not be paid. Try again.'
    paint()
  }

  // On window, before the game's own listeners; only there while open.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) hide()
      return
    }
    const all = stops()
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    const step = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (step) {
      e.preventDefault()
      all[at < 0 ? 0 : (at + step + all.length) % all.length].focus()
    } else if ((e.key === 'Enter' || e.key === ' ') && e.repeat) e.preventDefault() // (still down from walking up)
  }

  function show(): void {
    if (!root.hidden) return
    if (document.pointerLockElement) document.exitPointerLock()
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.classList.toggle('ebdb-still', !!props.reduceMotion?.())
    root.hidden = false
    root.scrollTop = 0
    say.textContent = ''
    shown = ''
    paint()
    window.addEventListener('keydown', onKey, true)
    timer = window.setInterval(paint, 10_000)
    ;(stops().find((b) => b.dataset.key && b.getAttribute('aria-disabled') !== 'true') ?? close).focus({ preventScroll: true })
  }

  function hide(): void {
    if (root.hidden) return
    window.removeEventListener('keydown', onKey, true)
    window.clearInterval(timer)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
    props.onClose?.()
  }

  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button')
    if (b === close || e.target === root) hide()
    else if (b?.dataset.key) claim(b)
  })
  // nothing done on this screen reaches the game underneath
  for (const type of HELD_BACK) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  const unhear = onBounties(paint)

  return {
    open: show,
    close: hide,
    get isOpen() { return !root.hidden },
    destroy() {
      hide()
      unhear()
      root.remove()
    },
  }
}
