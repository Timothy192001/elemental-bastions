// The trade screen (`ebtd-` CSS). It holds nothing but its page elements: what it shows is the link's view, what is
// pressed goes to the link, and the rules decide.
import { FACTION_NAMES, toFaction, type Resources } from '../../core/index.ts'
import { SLOTS } from '../../../shop/catalog.ts'
import type { TradeLink } from './desk.ts'
import { isNothing, lookOf, type Goods } from './goods.ts'
import { addStyles } from './styles.ts'
import { PROBLEM_TEXT, type TradeAction, type TradeEnd, type TradeProblem, type TradeView, type TradeWarning } from './trading.ts'

export interface TradePanelOptions {
  /** The screen closed. `done` holds what changed hands, if anything did. */
  onClose?: (done: { tradeId: string; gave: Goods; got: Goods } | null) => void
  /** Where the overlay goes; the page's body by default. */
  parent?: HTMLElement
}

export interface TradePanel {
  /** Show this trade. False if there is none, or one is open already. */
  open(link: TradeLink): boolean
  /** Close it; a trade still open is called off. */
  close(): void
  readonly isOpen: boolean
  destroy(): void
}

const HELD_BACK = [
  'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click',
  'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu',
]
const RES_STEP = 10

const END_TEXT: Readonly<Record<TradeEnd, string>> = {
  done: 'Trade complete',
  'called-off': 'Trade called off',
  left: 'They left the trade',
  timeout: 'Nobody did anything for a while',
  clash: 'One of you already has a look from this trade',
  restart: 'The trade was interrupted',
}

const nameOf = (id: string): string => lookOf(id)?.name ?? id
const amounts = (r: Resources): string => [r.gold && `${r.gold} gold`, r.essence && `${r.essence} essence`].filter(Boolean).join(', ')

export function warningText(w: TradeWarning): string {
  if (w.kind === 'nothing-back') return 'You get nothing back. This is a gift.'
  if (w.kind === 'uneven') return 'You give much more than you get.'
  const parts = [
    w.gone.length ? `Gone: ${w.gone.map(nameOf).join(', ')}.` : '',
    w.added.length ? `New: ${w.added.map(nameOf).join(', ')}.` : '',
    w.less ? 'Fewer resources.' : '',
  ].filter(Boolean)
  return `Their offer changed since you last checked. ${parts.join(' ')}`.trim()
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export function createTradePanel(o: TradePanelOptions = {}): TradePanel {
  addStyles(document)
  let link: TradeLink | null = null
  let unhear: (() => void) | null = null
  let timer = 0
  let returnFocus: HTMLElement | null = null
  /** The view as last drawn, and when it came in (its countdown runs from there). */
  let view: TradeView | null = null
  let cameAt = 0
  let phase = ''
  let accepted = false
  let problem: TradeProblem | null = null

  const root = make('div', 'ebtd-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Trade')
  const head = make('div', 'ebtd-head')
  const body = make('div', 'ebtd-body')
  const foot = make('div', 'ebtd-foot')
  const say = make('p', 'ebtd-say')
  say.setAttribute('role', 'status')
  root.append(head, body, foot)
  ;(o.parent ?? document.body).append(root)

  function send(action: TradeAction): void {
    if (!link) return
    const before = view
    problem = link.send(action)
    // (when it was done, the link has already said so)
    if (problem || view === before) draw()
  }

  /** `key` lets the focus find the same button again after a redraw. */
  function button(cls: string, key: string, text: string, press: () => void): HTMLButtonElement {
    const b = make('button', cls, text)
    b.type = 'button'
    b.dataset.key = key
    b.addEventListener('click', press)
    return b
  }

  function look(id: string, press: (() => void) | null, note = '', mark = ''): HTMLElement {
    const i = lookOf(id)
    const e = press ? button('ebtd-look', `look:${id}`, '', press) : make('div', 'ebtd-look')
    const words = make('span', 'ebtd-words')
    const kind = i ? `${FACTION_NAMES[toFaction(i.el)]}, ${SLOTS.find((s) => s.id === i.slot)?.name.toLowerCase()}` : ''
    words.append(make('b', '', nameOf(id)), make('small', '', note || kind))
    const chip = make('i', 'ebtd-chip')
    if (i) chip.style.background = `#${i.swatch.toString(16).padStart(6, '0')}`
    e.append(chip, words, make('span', 'ebtd-mark', mark))
    return e
  }

  function column(key: string, title: string, note: string, rows: HTMLElement[], empty: string): HTMLElement {
    const c = make('section', 'ebtd-col')
    const h = make('h3', '', title)
    if (note) h.append(make('span', '', note))
    const list = make('div', 'ebtd-list')
    list.dataset.list = key
    if (rows.length) list.append(...rows)
    else list.append(make('p', 'ebtd-empty', empty))
    c.append(h, list)
    return c
  }

  const goodsRows = (g: Goods): HTMLElement[] => {
    const rows = g.looks.map((id) => look(id, null))
    if (g.resources.gold || g.resources.essence) rows.push(make('div', 'ebtd-res', amounts(g.resources)))
    return rows
  }

  function resourceRows(v: TradeView): HTMLElement[] {
    if (!v.resources) return []
    return (['gold', 'essence'] as const).map((k) => {
      const at = v.me.offer.resources[k]
      const row = make('div', 'ebtd-res')
      const to = (n: number) => () => send({ do: 'resources', resources: { ...v.me.offer.resources, [k]: n } })
      const less = button('ebtd-step', `less:${k}`, '−', to(Math.max(0, at - RES_STEP)))
      const more = button('ebtd-step', `more:${k}`, '+', to(at + Math.min(RES_STEP, v.bag.resources[k])))
      less.setAttribute('aria-label', `Less ${k}`)
      more.setAttribute('aria-label', `More ${k}`)
      less.disabled = at <= 0
      more.disabled = v.bag.resources[k] <= 0
      row.append(make('span', 'ebtd-words', `${k === 'gold' ? 'Gold' : 'Essence'}: ${at}`), less, more)
      return row
    })
  }

  function drawOffer(v: TradeView): void {
    const bag = v.bag.looks.map((id) => {
      const theirs = v.theyHave.includes(id)
      const b = look(id, () => send({ do: 'put', look: id }), theirs ? 'They already have it' : '', theirs ? '' : '+') as HTMLButtonElement
      b.disabled = theirs || v.me.offer.looks.length >= v.maxLooks
      return b
    })
    const mine = v.me.offer.looks.map((id) => look(id, () => send({ do: 'take', look: id }), '', '−'))
    body.className = 'ebtd-body ebtd-three'
    body.replaceChildren(
      column('bag', 'Your looks', '', bag, 'No looks you can trade. Looks from a purchase stay with you.'),
      column('give', 'You give', `${v.me.offer.looks.length} of ${v.maxLooks}`, [...mine, ...resourceRows(v)], 'Tap a look to offer it.'),
      column('get', 'You get', v.them.ready ? 'Ready' : '', goodsRows(v.them.offer), `${v.them.name} has offered nothing yet.`),
    )
    say.textContent = problem ? PROBLEM_TEXT[problem]
      : v.me.ready ? `Waiting for ${v.them.name}. You both check everything once more.`
        : v.them.ready ? `${v.them.name} is ready.` : 'Any change means you both have to say ready again.'
    const ready = v.me.ready
      ? button('ebtd-main ebtd-quiet', 'main', 'Not ready', () => send({ do: 'edit' }))
      : button('ebtd-main', 'main', 'Ready', () => send({ do: 'ready', rev: v.rev }))
    ready.disabled = !v.me.ready && isNothing(v.me.offer) && isNothing(v.them.offer)
    foot.replaceChildren(say, ready)
  }

  function drawReview(v: TradeView): void {
    const side = make('section', 'ebtd-col ebtd-check')
    side.append(make('h3', '', 'Before you confirm'))
    for (const w of v.warnings) side.append(make('p', 'ebtd-warn', warningText(w)))
    side.append(make('p', '', `Only what is on this screen changes hands. A promise to give something later is not part of the trade.`))
    if (v.warnings.length && !v.me.confirmed) {
      const l = make('label', 'ebtd-tick')
      const box = make('input', '')
      box.type = 'checkbox'
      box.checked = accepted
      box.dataset.key = 'risk'
      box.addEventListener('change', () => { accepted = box.checked; paintConfirm() })
      l.append(box, make('span', '', 'I have read this and still want to trade'))
      side.append(l)
    }
    body.className = 'ebtd-body ebtd-review'
    body.replaceChildren(
      column('give', 'You give', '', goodsRows(v.me.offer), 'Nothing'),
      column('get', 'You get', '', goodsRows(v.them.offer), 'Nothing'),
      side,
    )
    say.textContent = problem ? PROBLEM_TEXT[problem]
      : v.me.confirmed ? `You confirmed. Waiting for ${v.them.name}.`
        : v.them.confirmed ? `${v.them.name} confirmed.` : 'Nothing changes hands until you both confirm.'
    const back = button('ebtd-quiet', 'back', 'Change offers', () => send({ do: 'edit' }))
    const yes = button('ebtd-main', 'main', '', () => send({ do: 'confirm', rev: v.rev, risk: accepted }))
    foot.replaceChildren(say, back, yes)
    paintConfirm()
  }

  /** The confirm button's words and whether it works yet: runs down by itself. */
  function paintConfirm(): void {
    window.clearTimeout(timer)
    const yes = foot.querySelector<HTMLButtonElement>('.ebtd-main')
    if (!view || view.phase !== 'review' || !yes) return
    const left = view.confirmIn - (performance.now() - cameAt)
    const { confirmed } = view.me
    yes.textContent = confirmed ? 'Confirmed' : left > 0 ? `Confirm in ${Math.ceil(left / 1000)}` : 'Confirm trade'
    yes.disabled = confirmed || left > 0 || (view.warnings.length > 0 && !accepted)
    if (left > 0) timer = window.setTimeout(paintConfirm, left % 1000 + 20)
  }

  function drawEnd(v: TradeView): void {
    const done = v.phase === 'done'
    body.className = 'ebtd-body ebtd-end'
    const words = make('div', 'ebtd-over')
    const title = v.end === 'left' && v.endedByMe ? 'You left the trade' : END_TEXT[v.end ?? 'called-off']
    words.append(make('h3', '', title))
    if (!done) {
      if (v.end === 'called-off' && !v.endedByMe) words.append(make('p', '', `${v.them.name} called it off.`))
      words.append(make('p', '', 'Everything you offered is back with you.'))
    }
    body.replaceChildren(words)
    if (done) body.append(column('get', 'You got', '', goodsRows(v.them.offer), 'Nothing'), column('give', 'You gave', '', goodsRows(v.me.offer), 'Nothing'))
    say.textContent = ''
    foot.replaceChildren(say, button('ebtd-main', 'main', 'Close', close))
  }

  function draw(): void {
    if (!link) return
    const v = link.view()
    // (a finished trade is forgotten after a while: the last picture of it stays)
    if (!v) {
      if (view && view.end === null) close()
      return
    }
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.key
    const inside = root.contains(document.activeElement)
    const scroll = new Map([...body.querySelectorAll<HTMLElement>('[data-list]')].map((e) => [e.dataset.list, e.scrollTop]))
    if (v.rev !== view?.rev || v.phase !== phase) accepted = false
    if (v.phase !== phase) body.scrollTop = 0
    const moved = v.phase !== phase
    view = v
    cameAt = performance.now()
    phase = v.phase

    const h = make('h2', '', `Trade with ${v.them.name}`)
    // (two players can share a name, never an id)
    h.append(make('span', '', `#${v.them.id.slice(-6)}`))
    head.replaceChildren(h)
    if (v.end === null) head.append(button('ebtd-quiet', 'cancel', 'Cancel trade', () => send({ do: 'cancel' })))
    if (v.phase === 'offer') drawOffer(v)
    else if (v.phase === 'review') drawReview(v)
    else drawEnd(v)
    problem = null

    for (const e of body.querySelectorAll<HTMLElement>('[data-list]')) e.scrollTop = scroll.get(e.dataset.list) ?? 0
    if (!inside) return
    const again = moved ? undefined : stops().find((e) => e.dataset.key === focus)
    ;(again ?? stops().find((e) => e.dataset.key === 'main') ?? stops()[0])?.focus({ preventScroll: !again })
  }

  const stops = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('button:not(:disabled),input')]

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    // (a key still down must not press through to the next step)
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) return e.preventDefault()
    if (e.key === 'Tab') {
      const all = stops()
      const at = all.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      all[at < 0 ? 0 : (at + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus()
    } else if (e.key === 'Escape' && !e.repeat) {
      e.preventDefault()
      if (view?.end !== null) close()
      else send({ do: view.phase === 'review' ? 'edit' : 'cancel' })
    }
  }

  function open(to: TradeLink): boolean {
    if (link || !to.view()) return false
    link = to
    view = null
    phase = ''
    problem = null
    if (document.pointerLockElement) document.exitPointerLock()
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.hidden = false
    unhear = to.onChange(draw)
    window.addEventListener('keydown', onKey, true)
    draw()
    stops()[0]?.focus({ preventScroll: true })
    return true
  }

  function close(): void {
    if (!link) return
    const was = link
    unhear?.()
    unhear = null
    if (view?.end === null) {
      was.send({ do: 'cancel' })
      // (it may have been settled at that very moment)
      view = was.view() ?? view
    }
    const v = view
    link = null
    view = null
    window.clearTimeout(timer)
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
    o.onClose?.(v?.phase === 'done' ? { tradeId: v.id, gave: v.me.offer, got: v.them.offer } : null)
  }

  // nothing done on this screen reaches the game underneath
  for (const type of HELD_BACK) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })

  return {
    open,
    close,
    get isOpen() { return link !== null },
    destroy() {
      close()
      root.remove()
    },
  }
}
