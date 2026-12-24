// The siege command HUD on screen (EB 3.22): squad cards, the order wheel, roads, traps, stance, status and map.
// What a press means is in rules.ts. Presses are read from pointer events, not clicks: a phone sends no click for a
// second finger while the first one holds the stick.
import { WHEEL, wheelPick, wheelSpot } from '../../../game/move-wheel.ts'
import { formatTime } from '../../../game/flow.ts'
import { FACTION_COLORS } from '../../core/index.ts'
import { STANCES } from '../../war-gate/index.ts'
import { ORDER_ICONS, STANCE_ICONS, TRAP_ICONS } from './icons.ts'
import { SiegeMap, WALL_COLORS } from './map.ts'
import {
  ORDERS, ORDER_RING, RING_ITEMS, TRAPS, TRAP_IDS, clearPicks, giveOrder, headline, isUp, newPicks, orderRequest,
  prunePicks, screenLane, share, stepPick, tapLane, tapSquad, tapStance, tapTrap, wallLook,
  type HudAction, type OrderRequest, type Press, type SiegeView,
} from './rules.ts'
import { addStyles } from './styles.ts'

export interface OrderState {
  /** Seconds until these squads take it again; 0 = now. */
  wait: number
  /** Why it cannot be given, in the player's words; null = it can. */
  problem: string | null
}

export interface SiegeHudProps {
  /** Where the HUD goes; the page's body by default. */
  parent?: HTMLElement
  /** A button was pressed. Give back words for the player when it could not be done. */
  act(action: HudAction): string | null | void
  /** Asked for each order while the wheel is open. */
  orderState?(request: OrderRequest): OrderState
  /** The order wheel opened or closed: the match may slow down meanwhile, as with the move wheel. */
  onWheel?(open: boolean): void
  /** False while something else has the keys (a menu, a pause); presses on the page are not asked about. */
  keysFree?(): boolean
}

export interface SiegeHud {
  /** Every frame, or less often: it draws at most ten times a second. */
  update(view: SiegeView): void
  /** Off for scenes, results and pauses. Hiding lets go of every choice. */
  show(on: boolean): void
  readonly shown: boolean
  readonly wheelOpen: boolean
  closeWheel(): void
  destroy(): void
}

/** Milliseconds between two draws, how long words stay, and how far a finger may slide in a tap (px). */
const HUD = { every: 100, words: 2600, slip: 12 } as const
/** Ring radius (px), and the keys a computer uses. */
const RING = 100
export const HUD_KEYS = { squad: 'KeyI', orders: 'KeyO', lanes: ['BracketLeft', 'BracketRight', 'Backslash'] } as const

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  return e
}

/** Writes only what changed. */
function text(e: HTMLElement, s: string): void {
  if (e.textContent !== s) e.textContent = s
}
function attr(e: HTMLElement, name: string, s: string): void {
  if (e.getAttribute(name) !== s) e.setAttribute(name, s)
}
function css(e: HTMLElement, name: string, s: string): void {
  if (e.style.getPropertyValue(name) !== s) e.style.setProperty(name, s)
}
const bar = (e: HTMLElement, k: number): void => css(e, '--k', share(k).toFixed(2))

/** A press by finger, mouse, keyboard or screen reader. A finger that slides away (to scroll) presses nothing. */
function onTap(b: HTMLElement, fn: () => void): void {
  let id = -1
  let x = 0
  let y = 0
  const off = (): void => {
    id = -1
    b.classList.remove('ebsg-hit')
  }
  b.addEventListener('pointerdown', (e) => {
    if (id >= 0 || e.button > 0) return
    id = e.pointerId
    x = e.clientX
    y = e.clientY
    b.classList.add('ebsg-hit')
  })
  b.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return
    off()
    if (Math.hypot(e.clientX - x, e.clientY - y) <= HUD.slip) fn()
  })
  b.addEventListener('pointercancel', (e) => { if (e.pointerId === id) off() })
  b.addEventListener('pointerleave', (e) => { if (e.pointerId === id) off() })
  // Enter, Space and screen readers click without a pointer
  b.addEventListener('click', (e) => { if (e.detail === 0) fn() })
}

interface Card {
  root: HTMLButtonElement
  name: HTMLElement
  count: HTMLElement
  of: HTMLElement
  task: HTMLElement
  bar: HTMLElement
  id: string
  faction: string
}

export function createSiegeHud(props: SiegeHudProps): SiegeHud {
  addStyles()
  const root = make('div', 'ebsg-root')
  root.hidden = true
  const picks = newPicks()
  const map = new SiegeMap()
  let view: SiegeView | null = null
  let drawn = -Infinity
  let sayUntil = 0
  let mapSize = 0

  // ---- left: everything to press ----
  const left = make('div', 'ebsg-left')
  const squadBox = make('div', 'ebsg-squads')
  squadBox.setAttribute('role', 'group')
  squadBox.setAttribute('aria-label', 'Squads')
  const cards: Card[] = []
  const laneRow = make('div', 'ebsg-row')
  const orderBtn = make('button', 'ebsg-order', `${ORDER_ICONS['shield-march']}<span>Orders</span><small></small><kbd>O</kbd>`)
  orderBtn.type = 'button'
  orderBtn.setAttribute('aria-haspopup', 'true')
  const orderFor = orderBtn.querySelector('small') as HTMLElement
  laneRow.append(orderBtn)
  /** By place on the screen, left to right. */
  const lanes = [0, 1, 2].map((i) => {
    const b = make('button', 'ebsg-lane', `<span></span><b></b><i></i><kbd>${['[', ']', '\\'][i]}</kbd>`)
    b.type = 'button'
    onTap(b, () => pressLane(i))
    laneRow.append(b)
    return { root: b, name: b.querySelector('span') as HTMLElement, wall: b.querySelector('b') as HTMLElement, bar: b.querySelector('i') as HTMLElement }
  })
  const toolRow = make('div', 'ebsg-row')
  const traps = TRAP_IDS.map((id) => {
    const b = make('button', 'ebsg-trap', `${TRAP_ICONS[id]}<strong></strong><span>${TRAPS[id].short}</span>`)
    b.type = 'button'
    onTap(b, () => done(view && tapTrap(picks, view, id)))
    toolRow.append(b)
    return { id, root: b, count: b.querySelector('strong') as HTMLElement }
  })
  const stanceBtn = make('button', 'ebsg-stance', '<span></span><span></span><kbd>O</kbd>')
  stanceBtn.type = 'button'
  const [stanceIcon, stanceName] = stanceBtn.querySelectorAll('span')
  onTap(stanceBtn, () => done(view && tapStance(view)))
  toolRow.append(make('span', 'ebsg-gap'), stanceBtn)
  const say = make('div', 'ebsg-say')
  say.setAttribute('role', 'status')
  left.append(squadBox, laneRow, toolRow, say)

  // ---- right: only looked at ----
  const status = make('div', 'ebsg-status', `<div class="ebsg-top"><span></span><strong></strong></div>
    <div><span>Troops</span><b></b></div><i class="ebsg-bar"></i><div class="ebsg-timer"><span></span><b></b></div><div class="ebsg-taken"><span>Citadel taken</span><b></b></div>`)
  const topRow = status.querySelector('.ebsg-top') as HTMLElement
  const [title, clock] = topRow.children as unknown as HTMLElement[]
  const troops = status.querySelector('div:nth-child(2) b') as HTMLElement
  const troopBar = status.querySelector('.ebsg-bar') as HTMLElement
  const timerRow = status.querySelector('.ebsg-timer') as HTMLElement
  const [timerName, timerLeft] = timerRow.children as unknown as HTMLElement[]
  const takenRow = status.querySelector('.ebsg-taken') as HTMLElement
  const taken = takenRow.children[1] as HTMLElement

  // ---- the order wheel ----
  const wheel = make('div', 'ebsg-wheel')
  wheel.hidden = true
  const ring = make('div', 'ebsg-ring')
  ring.setAttribute('role', 'group')
  ring.setAttribute('aria-label', 'Orders')
  const mid = make('div', 'ebsg-mid')
  const spokes = ORDER_RING.map((id, i) => {
    const b = make('button', '', `${ORDER_ICONS[id]}<span>${ORDERS[id].short}</span><u></u>`)
    b.type = 'button'
    b.setAttribute('aria-label', ORDERS[id].name)
    const at = wheelSpot(i, RING_ITEMS, RING)
    b.style.left = `${at.x.toFixed(1)}px`
    b.style.top = `${at.y.toFixed(1)}px`
    onTap(b, () => choose(i))
    ring.append(b)
    return { id, root: b, wait: b.querySelector('u') as HTMLElement, problem: null as string | null }
  })
  ring.append(mid)
  wheel.append(ring)
  let open = false
  let hot = -1
  let drag = -1
  let dragX = 0
  let dragY = 0
  let dragAt = 0

  root.append(status, map.canvas, left, wheel)
  ;(props.parent ?? document.body).append(root)

  function tell(words: string): void {
    text(say, words)
    say.classList.add('ebsg-on')
    sayUntil = performance.now() + HUD.words
  }

  /** Does what a press came to, and shows the change at once. */
  function done(p: Press): void {
    if (p && 'say' in p) tell(p.say)
    else if (p) {
      const no = props.act(p.action)
      if (no) tell(no)
    }
    draw()
  }

  function pressLane(i: number): void {
    const lane = view?.lanes[screenLane(view.side, i)]
    if (view && lane) done(tapLane(picks, view, lane.id))
  }

  function setHot(i: number): void {
    hot = i
    spokes.forEach((s, j) => s.root.classList.toggle('ebsg-hot', j === i))
    drawMid()
  }

  function setWheel(on: boolean): void {
    if (on === open || (on && (!view || view.side !== 'attack' || view.stage === 'closed'))) return
    open = on
    wheel.hidden = !on
    attr(orderBtn, 'aria-expanded', `${on}`)
    setHot(-1)
    if (on) drawWheel()
    else drag = -1
    props.onWheel?.(on)
  }

  /** An order that cannot be given says why and leaves the wheel open for another. */
  function choose(i: number): void {
    const s = spokes[i]
    if (!view || !s) return
    if (s.problem) {
      text(mid, s.problem)
      tell(s.problem)
      return
    }
    setWheel(false)
    done(giveOrder(picks, view, s.id))
  }

  orderBtn.addEventListener('pointerdown', (e) => {
    if (drag >= 0 || e.button > 0) return
    if (open) return setWheel(false)
    setWheel(true)
    if (!open) return
    drag = e.pointerId
    dragX = e.clientX
    dragY = e.clientY
    dragAt = performance.now()
    orderBtn.setPointerCapture(e.pointerId)
  })
  orderBtn.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag) return
    const i = wheelPick(e.clientX - dragX, e.clientY - dragY, RING_ITEMS)
    if (i !== hot) setHot(i)
  })
  orderBtn.addEventListener('pointerup', (e) => {
    if (e.pointerId !== drag) return
    drag = -1
    if (hot >= 0) choose(hot)
    else if (performance.now() - dragAt > WHEEL.tapOpen * 1000) setWheel(false)
  })
  orderBtn.addEventListener('pointercancel', (e) => { if (e.pointerId === drag) setWheel(false) })
  orderBtn.addEventListener('click', (e) => { if (e.detail === 0) setWheel(!open) })
  wheel.addEventListener('pointerdown', (e) => { if (e.target === wheel) setWheel(false) })
  // nothing pressed here is also a punch or a look around
  for (const t of ['pointerdown', 'mousedown', 'touchstart'] as const) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
  root.addEventListener('contextmenu', (e) => e.preventDefault())

  const onKey = (e: KeyboardEvent): void => {
    if (root.hidden || !view || view.stage === 'closed' || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select')) return
    if (props.keysFree && !props.keysFree()) return
    const lane = (HUD_KEYS.lanes as readonly string[]).indexOf(e.code)
    const wheelKey = open && (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Backspace')
    if (lane < 0 && !wheelKey && e.code !== HUD_KEYS.squad && e.code !== HUD_KEYS.orders) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.repeat) return
    if (lane >= 0) pressLane(lane)
    else if (e.code === HUD_KEYS.squad) done(stepPick(picks, view))
    else if (e.code === 'Enter') { if (hot >= 0) choose(hot) } else if (wheelKey) setWheel(false)
    else if (view.side === 'defend') done(tapStance(view))
    else {
      const n = spokes.length
      if (!open) setWheel(true)
      setHot(hot < 0 ? 0 : (hot + (e.shiftKey ? n - 1 : 1)) % n)
    }
  }
  window.addEventListener('keydown', onKey, true)

  function newCard(): Card {
    const b = make('button', 'ebsg-card', '<b></b><strong><span></span><small></small></strong><em></em><i></i>')
    b.type = 'button'
    const q = (s: string): HTMLElement => b.querySelector(s) as HTMLElement
    const c: Card = { root: b, name: q('b'), count: q('strong span'), of: q('small'), task: q('em'), bar: q('i'), id: '', faction: '' }
    onTap(b, () => done(view && tapSquad(picks, view, c.id)))
    squadBox.append(b)
    return c
  }

  function drawCards(v: SiegeView): void {
    while (cards.length < v.squads.length) cards.push(newCard())
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i]
      const s = v.squads[i]
      c.root.hidden = !s
      if (!s) continue
      c.id = s.id
      if (c.faction !== s.faction) {
        c.faction = s.faction
        css(c.root, '--c', `#${FACTION_COLORS[s.faction].accent.toString(16).padStart(6, '0')}`)
      }
      const up = isUp(s)
      text(c.name, s.name)
      text(c.count, String(Math.max(0, s.soldiers)))
      text(c.of, `/${s.size}`)
      let where = 'Reserve'
      if (!up) where = 'Fallen'
      else if (s.task) where = s.task
      else if (v.stage === 'inner') where = 'Inside'
      else for (const l of v.lanes) if (l.id === s.lane) where = l.name
      text(c.task, where)
      bar(c.bar, s.health)
      c.root.classList.toggle('ebsg-shield', !!s.shield)
      c.root.classList.toggle('ebsg-shaken', !!s.shaken)
      attr(c.root, 'aria-pressed', `${picks.squads.includes(s.id)}`)
      attr(c.root, 'aria-disabled', `${!up}`)
    }
  }

  function drawStatus(v: SiegeView): void {
    text(title, headline(v))
    text(clock, formatTime(Math.ceil(v.timeLeft)))
    topRow.classList.toggle('ebsg-late', v.stage !== 'closed' && v.timeLeft <= 30)
    text(troops, `${Math.max(0, v.troops.left)} / ${v.troops.total}`)
    bar(troopBar, v.troops.left / Math.max(1, v.troops.total))
    timerRow.hidden = !v.timer
    if (v.timer) {
      text(timerName, v.timer.label)
      text(timerLeft, formatTime(Math.ceil(v.timer.left)))
    }
    takenRow.hidden = v.stage !== 'inner'
    text(taken, `${Math.round(share(v.captured) * 100)}%`)
  }

  function drawMid(): void {
    const v = view
    if (!v || !open) return
    if (hot >= 0) text(mid, spokes[hot].problem ?? ORDERS[spokes[hot].id].name)
    else text(mid, picks.squads.length ? `${picks.squads.length} chosen` : 'All squads')
  }

  function drawWheel(): void {
    if (!view) return
    for (const s of spokes) {
      const r = orderRequest(picks, view, s.id)
      const st = 'say' in r ? { wait: 0, problem: r.say } : props.orderState?.(r)
      const wait = st ? Math.ceil(st.wait) : 0
      s.problem = st?.problem ?? (wait > 0 ? 'Not ready yet.' : null)
      text(s.wait, wait > 0 ? String(wait) : '')
      attr(s.root, 'aria-disabled', `${s.problem !== null}`)
    }
    if (hot >= 0) drawMid()
  }

  function draw(): void {
    const v = view
    if (!v || root.hidden) return
    const now = performance.now()
    drawn = now
    prunePicks(picks, v)
    if (open && (v.side !== 'attack' || v.stage === 'closed')) setWheel(false)
    const attack = v.side === 'attack'
    const outer = v.stage === 'outer'
    attr(root, 'data-side', v.side)
    left.hidden = v.stage === 'closed'
    orderBtn.hidden = !attack
    toolRow.hidden = attack
    // a road waits for what is chosen
    root.classList.toggle('ebsg-armed', outer && !attack && (picks.trap !== null || picks.squads.length > 0))
    drawCards(v)
    for (let i = 0; i < lanes.length; i++) {
      const b = lanes[i]
      const l = v.lanes[screenLane(v.side, i)]
      b.root.hidden = !l || !outer
      if (!l) continue
      const look = wallLook(l.wall)
      text(b.name, l.name)
      text(b.wall, look === 'open' ? 'Open' : `${Math.ceil(share(l.wall) * 100)}%`)
      attr(b.root, 'data-look', look)
      attr(b.root, 'aria-label', `${l.name}, wall ${look === 'open' ? 'open' : b.wall.textContent}`)
      bar(b.bar, l.wall)
      css(b.bar, '--w', WALL_COLORS[look])
      attr(b.root, 'aria-pressed', `${picks.lane === l.id}`)
      attr(b.root, 'aria-disabled', `${picks.trap !== null && (l.trapRoom ?? 0) <= 0}`)
    }
    if (attack) text(orderFor, picks.squads.length ? `${picks.squads.length} of ${v.squads.length}` : 'All')
    else {
      for (const t of traps) {
        const n = v.trapStock?.[t.id] ?? 0
        text(t.count, String(n))
        attr(t.root, 'aria-label', `${TRAPS[t.id].name}, ${n} left`)
        attr(t.root, 'aria-pressed', `${picks.trap === t.id}`)
        attr(t.root, 'aria-disabled', `${n <= 0 || !outer}`)
      }
      const stance = v.stance ?? 'lockdown'
      if (stanceBtn.dataset.stance !== stance) {
        stanceBtn.dataset.stance = stance
        stanceIcon.innerHTML = STANCE_ICONS[stance]
        text(stanceName, stance === 'sally' ? 'Sally' : 'Lockdown')
        stanceBtn.setAttribute('aria-label', `Stance: ${STANCES[stance].name}. Press to change.`)
      }
    }
    drawStatus(v)
    if (open) drawWheel()
    map.draw(v, picks.lane, mapSize)
    if (now > sayUntil) say.classList.remove('ebsg-on')
  }

  /** The map's size comes from the style sheet; measured only when the page may have changed it. */
  function measure(): void {
    mapSize = map.canvas.clientWidth
  }
  const onResize = (): void => {
    measure()
    draw()
  }
  window.addEventListener('resize', onResize, { passive: true })

  return {
    update(v) {
      view = v
      if (!root.hidden && performance.now() - drawn >= HUD.every) draw()
    },
    show(on) {
      if (on === !root.hidden) return
      if (!on) {
        setWheel(false)
        clearPicks(picks)
        say.classList.remove('ebsg-on')
      }
      root.hidden = !on
      if (on) onResize()
    },
    get shown() { return !root.hidden },
    get wheelOpen() { return open },
    closeWheel: () => setWheel(false),
    destroy() {
      setWheel(false)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onResize)
      root.remove()
    },
  }
}
