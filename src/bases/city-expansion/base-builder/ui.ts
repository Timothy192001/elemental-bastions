// The build-mode HUD (prefix ebcb-) and its hands: tap a card, drag the ghost, tap Build. Built for a phone on its
// side (844x390) first; mouse and keys work too. All state is the controller's.
import { FACTION_COLORS, clamp, type Resources } from '../../core/index.ts'
import { CATEGORIES, MAX_PIECE_LEVEL, PIECES, PIECE_KINDS, pieceName, refundFor, upgradeCost, type PieceCategory, type PieceKind } from './catalog.ts'
import type { BaseBuilderController, EditBlock, EditResult } from './controller.ts'
import { MAX_PIECES, asTurn, countOf, footprint } from './layout-state.ts'
import { CSS } from './styles.ts'
import type { BaseBuilderView } from './view.ts'

export interface BaseBuilderUIOptions {
  controller: BaseBuilderController
  /** What is pointed at. Without one the HUD still works by buttons and keys. */
  view?: BaseBuilderView
  /** Where it goes; the page's body by default. */
  parent?: HTMLElement
  onClose?: () => void
  /** Something was put down, taken away or refused: for a sound. */
  onFeedback?: (what: 'place' | 'remove' | 'upgrade' | 'turn' | 'refused') => void
}

export interface BaseBuilderUI {
  open(): void
  close(): void
  readonly isOpen: boolean
  readonly root: HTMLElement
  /** Takes it off the page for good. */
  destroy(): void
}

const WHY: Readonly<Record<EditBlock, string>> = {
  outside: 'Outside your land',
  road: 'The gate road must stay clear',
  occupied: 'Something stands there already',
  limit: 'No more of these allowed',
  full: `Your base is full (${MAX_PIECES})`,
  gold: 'Not enough gold',
  essence: 'Not enough essence',
  'top-level': 'Already at the top level',
  'plot-full': 'Your land cannot grow further',
  nothing: 'Nothing to do',
  purse: 'The payment did not go through',
}

const ICON = {
  undo: '<path d="M9 7 4 12l5 5M4.500 12H15a5 5 0 0 1 0 10h-3" transform="translate(0 -3)"/>',
  redo: '<path d="m15 7 5 5-5 5M19.500 12H9a5 5 0 0 0 0 10h3" transform="translate(0 -3)"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  view: '<path d="M4 12a8 8 0 1 0 3-6.200M7 2v4h4"/>',
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(cls: string, text: string, act: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', act)
  return b
}

function iconButton(icon: keyof typeof ICON, label: string, act: () => void): HTMLButtonElement {
  const b = button('ebcb-icon', '', act)
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[icon]}</svg>`
  b.setAttribute('aria-label', label)
  b.title = label
  return b
}

/** A price as coins; what the purse lacks in red. */
function price(cost: Readonly<Resources>, have: Readonly<Resources> | null): HTMLElement[] {
  const parts: HTMLElement[] = []
  for (const c of ['gold', 'essence'] as const) {
    if (!cost[c]) continue
    const e = make('span', `ebcb-coin${have && cost[c] > have[c] ? ' ebcb-short' : ''}`)
    e.append(make('i', c === 'essence' ? 'ebcb-ess' : ''), cost[c].toLocaleString('en'))
    e.setAttribute('aria-label', `${cost[c]} ${c}`)
    parts.push(e)
  }
  if (!parts.length) parts.push(make('span', '', 'Free'))
  return parts
}

const setDisabled = (b: HTMLElement, off: boolean): void => b.setAttribute('aria-disabled', String(off))

/** Further than this, in pixels, and a press is a drag. */
const DRAG = 8

export function createBaseBuilderUI(options: BaseBuilderUIOptions): BaseBuilderUI {
  const { controller: ctl, view } = options
  if (!document.getElementById('ebcb-css')) {
    const style = make('style', '', CSS)
    style.id = 'ebcb-css'
    document.head.append(style)
  }
  let isOpen = false
  let tab: PieceCategory = 'buildings'
  let returnFocus: HTMLElement | null = null
  let sayTimer = 0
  let pictureTimer = 0
  let builtFor = ''

  const root = make('div', 'ebcb-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Build mode')
  const stage = make('div', 'ebcb-stage')
  stage.tabIndex = -1

  const top = make('div', 'ebcb-top')
  const purse = make('div', 'ebcb-purse')
  const undo = iconButton('undo', 'Undo', () => after(ctl.undo(), 'turn'))
  const redo = iconButton('redo', 'Redo', () => after(ctl.redo(), 'turn'))
  const grow = button('ebcb-two ebcb-grow', '', () => after(ctl.expandPlot(), 'place', 'Your land has grown'))
  top.append(make('h2', '', 'Build'), purse, grow, undo, redo, button('', 'Done', () => close()))

  const side = make('div', 'ebcb-side')
  side.append(
    iconButton('plus', 'Zoom in', () => view?.zoom(0.8)),
    iconButton('minus', 'Zoom out', () => view?.zoom(1.25)),
    iconButton('view', 'Turn the view', () => view?.turn(Math.PI / 4)),
  )
  side.hidden = !view

  const say = make('div', 'ebcb-say')
  say.setAttribute('role', 'status')

  const low = make('div', 'ebcb-low')
  const tray = make('div', '')
  const tabs = make('div', 'ebcb-tabs')
  tabs.setAttribute('role', 'tablist')
  const cards = make('div', 'ebcb-cards')
  const tabButtons = CATEGORIES.map((c) => {
    const b = button('', c.name, () => {
      tab = c.id
      cards.scrollLeft = 0
      draw()
    })
    b.setAttribute('role', 'tab')
    tabs.append(b)
    return { id: c.id, b }
  })
  tray.append(tabs, cards)

  // In hand: turn, cancel, build.
  const hand = make('div', 'ebcb-bar')
  const handName = make('strong', '')
  const handLine = make('span', '')
  const handWhat = make('div', 'ebcb-what')
  handWhat.append(handName, handLine)
  const put = button('ebcb-main', 'Build', () => confirm())
  hand.append(handWhat, button('', 'Cancel', () => ctl.cancel()), button('', 'Rotate', () => ctl.rotateGhost()), put)

  // Picked: move, turn, upgrade, remove.
  const picked = make('div', 'ebcb-bar')
  const pickedName = make('strong', '')
  const pickedLine = make('span', '')
  const pickedWhat = make('div', 'ebcb-what')
  pickedWhat.append(pickedName, pickedLine)
  const upgrade = button('ebcb-two', '', () => after(ctl.upgrade(), 'upgrade'))
  const remove = button('ebcb-two ebcb-remove', '', () => after(ctl.remove(), 'remove'))
  picked.append(
    pickedWhat, button('', 'Back', () => ctl.select(null)), button('', 'Move', () => void ctl.beginMove()),
    button('', 'Rotate', () => turnPicked()), upgrade, remove,
  )
  low.append(tray, hand, picked)
  root.append(stage, top, side, say, low)
  ;(options.parent ?? document.body).append(root)

  // ---------- doing ----------

  function tell(text: string): void {
    say.textContent = text
    say.classList.add('ebcb-on')
    clearTimeout(sayTimer)
    sayTimer = window.setTimeout(() => say.classList.remove('ebcb-on'), 1900)
  }

  function after(r: EditResult, what: 'place' | 'remove' | 'upgrade' | 'turn', done = ''): void {
    if (r.ok) {
      options.onFeedback?.(what)
      if (done) tell(done)
    } else {
      options.onFeedback?.('refused')
      tell(WHY[r.reason])
    }
  }

  function confirm(): void {
    after(ctl.confirm(), 'place')
  }

  /** Turns on the spot if it fits, else takes the piece in hand, turned, to find it a place. */
  function turnPicked(): void {
    const r = ctl.rotate()
    if (r.ok || !ctl.beginMove()) return after(r, 'turn')
    ctl.rotateGhost()
  }

  function take(kind: PieceKind): void {
    const at = view?.centre ?? { x: 0, z: 0 }
    ctl.beginPlace(kind, at.x, at.z)
    const g = ctl.ghost
    if (g?.blocked) tell(WHY[g.blocked])
    if (g && view) {
      // The nearest free spot may lie out of sight.
      const { w, d } = footprint(kind, g.turn)
      const x = g.x + w / 2
      const z = g.z + d / 2
      if (Math.hypot(x - at.x, z - at.z) > 7) view.lookAt(x, z)
    }
  }

  // ---------- showing ----------

  function drawCards(): void {
    const { layout, resources } = ctl
    const key = `${tab}|${layout.faction}|${layout.seed}`
    if (key !== builtFor) {
      builtFor = key
      cards.replaceChildren(...PIECE_KINDS.filter((k) => PIECES[k].category === tab).map((kind) => {
        const card = button('ebcb-card', '', () => take(kind))
        card.dataset.kind = kind
        const plan = make('div', 'ebcb-plan')
        const shape = make('b', '')
        shape.style.width = `${PIECES[kind].w * 8}px`
        shape.style.height = `${PIECES[kind].d * 8}px`
        plan.append(shape)
        card.append(plan, make('span', '', pieceName(kind, layout.faction)), make('span', 'ebcb-cost'), make('span', 'ebcb-left'))
        return card
      }))
      nextPicture()
    }
    for (const card of cards.children as unknown as Iterable<HTMLElement>) {
      const kind = card.dataset.kind as PieceKind
      const { cost, limit, w, d } = PIECES[kind]
      const left = limit - countOf(layout, kind)
      card.querySelector('.ebcb-cost')!.replaceChildren(...price(cost, resources))
      card.querySelector('.ebcb-left')!.textContent = left > 0 ? `${w} × ${d}, ${left} left` : 'All built'
      setDisabled(card, left <= 0 || layout.pieces.length >= MAX_PIECES || ctl.short(cost) !== null)
    }
  }

  /** One picture at a time, so opening a tab never holds the game up. */
  function nextPicture(): void {
    clearTimeout(pictureTimer)
    if (!view || !isOpen) return
    const card = [...cards.children].find((c) => c.querySelector('.ebcb-plan')) as HTMLElement | undefined
    if (!card) return
    pictureTimer = window.setTimeout(() => {
      const url = view.thumbnail(card.dataset.kind as PieceKind)
      if (!url) return
      const img = make('img', '')
      img.src = url
      img.alt = ''
      card.querySelector('.ebcb-plan')?.replaceWith(img)
      nextPicture()
    }, 30)
  }

  function draw(): void {
    if (!isOpen) return
    const { layout, resources, ghost, selected } = ctl
    root.style.setProperty('--ebcb-c', `#${FACTION_COLORS[layout.faction].accent.toString(16).padStart(6, '0')}`)
    purse.replaceChildren(...(['gold', 'essence'] as const).map((c) => {
      const e = make('span', 'ebcb-coin')
      e.append(make('i', c === 'essence' ? 'ebcb-ess' : ''), resources[c].toLocaleString('en'))
      e.setAttribute('aria-label', `${resources[c]} ${c}`)
      return e
    }))
    setDisabled(undo, !ctl.undoLabel)
    undo.title = ctl.undoLabel ? `Undo: ${ctl.undoLabel}` : 'Undo'
    setDisabled(redo, !ctl.redoLabel)
    redo.title = ctl.redoLabel ? `Redo: ${ctl.redoLabel}` : 'Redo'
    const land = ctl.plotCost
    grow.hidden = !land || ghost !== null
    if (land) {
      const small = make('small', '')
      small.append(...price(land, resources))
      grow.replaceChildren('Expand land', small)
      setDisabled(grow, ctl.short(land) !== null)
    }

    tray.hidden = ghost !== null || selected !== null
    hand.hidden = ghost === null
    picked.hidden = ghost !== null || selected === null
    if (!tray.hidden) {
      for (const t of tabButtons) t.b.setAttribute('aria-selected', String(t.id === tab))
      drawCards()
    }
    if (ghost) {
      handName.textContent = pieceName(ghost.kind, layout.faction)
      put.textContent = ghost.moving === null ? 'Build' : 'Put down'
      setDisabled(put, ghost.blocked !== null)
      if (ghost.blocked) {
        handLine.className = 'ebcb-short'
        handLine.textContent = WHY[ghost.blocked]
      } else {
        handLine.className = 'ebcb-cost'
        handLine.replaceChildren(...(ghost.moving === null ? price(ghost.cost, resources) : ['Moving is free']))
      }
    } else if (selected) {
      const { kind, level, gift } = selected
      pickedName.textContent = pieceName(kind, layout.faction)
      pickedLine.textContent = `Level ${level} of ${MAX_PIECE_LEVEL}`
      const cost = upgradeCost(kind, level)
      const small = make('small', '')
      if (cost) small.append(...price(cost, resources))
      else small.textContent = 'Top level'
      upgrade.replaceChildren('Upgrade', small)
      setDisabled(upgrade, !cost || ctl.short(cost) !== null)
      const back = refundFor(kind, level, gift)
      const get = make('small', '')
      if (back.gold || back.essence) get.append('+', ...price(back, null))
      else get.textContent = 'No refund'
      remove.replaceChildren('Remove', get)
    }
  }

  // ---------- fingers and mouse ----------

  const held = new Map<number, { x: number; y: number }>()
  let mode: 'none' | 'press' | 'pan' | 'ghost' | 'pinch' | 'turn' = 'none'
  let from = { x: 0, y: 0 }
  let grip = { x: 0, z: 0 }

  const point = (x: number, y: number): [number, number] => {
    const r = stage.getBoundingClientRect()
    return [((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2]
  }

  /** Lift the ghost by where it was touched, so it does not jump under the finger. */
  function grab(x: number, y: number): void {
    const g = ctl.ghost
    const at = view?.groundAt(...point(x, y))
    if (!g || !at) return
    const { w, d } = footprint(g.kind, g.turn)
    grip = { x: g.x + w / 2 - at.x, z: g.z + d / 2 - at.z }
  }

  // Without this the browser sees a flick across the field as a scroll, and swallows the next tap to stop it.
  for (const t of ['touchstart', 'touchmove'] as const) stage.addEventListener(t, (e) => e.cancelable && e.preventDefault(), { passive: false })
  stage.addEventListener('contextmenu', (e) => e.preventDefault())
  stage.addEventListener('pointerdown', (e) => {
    if (!view) return
    e.preventDefault()
    stage.setPointerCapture(e.pointerId)
    held.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (held.size === 2) mode = 'pinch'
    if (held.size > 1) return
    from = { x: e.clientX, y: e.clientY }
    if (e.button === 2 || e.button === 1) mode = 'turn'
    else if (view.overGhost(...point(e.clientX, e.clientY))) {
      mode = 'ghost'
      grab(e.clientX, e.clientY)
    } else mode = 'press'
  })
  stage.addEventListener('pointermove', (e) => {
    const was = held.get(e.pointerId)
    if (!view || !was) return
    const now = { x: e.clientX, y: e.clientY }
    if (mode === 'pinch') {
      const other = [...held].find(([id]) => id !== e.pointerId)?.[1]
      if (other) {
        const a = { x: was.x - other.x, y: was.y - other.y }
        const b = { x: now.x - other.x, y: now.y - other.y }
        view.zoom(clamp(Math.hypot(a.x, a.y) / Math.max(1, Math.hypot(b.x, b.y)), 0.7, 1.4))
        view.turn(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y))
      }
    } else if (mode === 'turn') view.turn((was.x - now.x) * 0.006)
    else if (mode === 'ghost') {
      const at = view.groundAt(...point(now.x, now.y))
      if (at) ctl.moveGhost(at.x + grip.x, at.z + grip.z)
    } else if (mode === 'press' && Math.hypot(now.x - from.x, now.y - from.y) > DRAG) mode = 'pan'
    if (mode === 'pan') view.pan(...point(was.x, was.y), ...point(now.x, now.y))
    held.set(e.pointerId, now)
  })
  const lift = (e: PointerEvent): void => {
    if (!held.delete(e.pointerId)) return
    if (mode === 'press' && view && e.type === 'pointerup') {
      const p = point(e.clientX, e.clientY)
      if (ctl.ghost) {
        const at = view.groundAt(...p)
        if (at) ctl.moveGhost(at.x, at.z)
      } else ctl.select(view.pieceAt(...p))
    }
    // The finger left over from a pinch neither drags nor taps.
    mode = 'none'
  }
  stage.addEventListener('pointerup', lift)
  stage.addEventListener('pointercancel', lift)
  stage.addEventListener('wheel', (e) => {
    e.preventDefault()
    view?.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0016))
  }, { passive: false })

  // ---------- keys: none of them reach the game while this is open ----------

  const STEPS: Readonly<Record<string, number>> = { ArrowUp: 0, ArrowLeft: 1, ArrowDown: 2, ArrowRight: 3 }

  /** An arrow moves the ghost the way it points on the screen, however the view is turned. */
  function arrow(key: string): void {
    const way = asTurn((view?.facing ?? 2) + STEPS[key])
    const dx = [0, 1, 0, -1][way]
    const dz = [1, 0, -1, 0][way]
    if (ctl.ghost) ctl.nudgeGhost(dx, dz)
    else if (view) view.lookAt(view.centre.x + dx * 2, view.centre.z + dz * 2)
  }

  function onKey(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.type !== 'keydown') return
    const command = e.ctrlKey || e.metaKey
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
    const onButton = document.activeElement instanceof HTMLButtonElement && root.contains(document.activeElement)
    if (command && key === 'z') after(e.shiftKey ? ctl.redo() : ctl.undo(), 'turn')
    else if (command && key === 'y') after(ctl.redo(), 'turn')
    else if (command || e.altKey) return
    else if (key in STEPS) arrow(key)
    else if (key === 'Escape') {
      if (ctl.ghost) ctl.cancel()
      else if (ctl.selected) ctl.select(null)
      else close()
    } else if (key === 'r') ctl.ghost ? ctl.rotateGhost(e.shiftKey ? -1 : 1) : ctl.selected && turnPicked()
    else if (key === 'Enter' && ctl.ghost && !onButton) confirm()
    else if (key === 'm' && ctl.selected && !ctl.ghost) ctl.beginMove()
    else if (key === 'u' && ctl.selected && !ctl.ghost) after(ctl.upgrade(), 'upgrade')
    else if ((key === 'Delete' || key === 'Backspace') && ctl.selected && !ctl.ghost) after(ctl.remove(), 'remove')
    else return
    e.preventDefault()
  }

  // ---------- opening and closing ----------

  function fit(): void {
    if (!isOpen || !view) return
    const r = stage.getBoundingClientRect()
    if (r.width) view.resize(r.width, r.height, 44, r.height > 600 ? 130 : 96)
  }
  const stopListening = ctl.subscribe(draw)

  function open(): void {
    if (isOpen) return
    isOpen = true
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.hidden = false
    view?.setBuilding(true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    window.addEventListener('resize', fit)
    fit()
    draw()
    nextPicture()
    stage.focus({ preventScroll: true })
  }

  function shut(): void {
    if (!isOpen) return
    ctl.select(null)
    isOpen = false
    root.hidden = true
    held.clear()
    mode = 'none'
    clearTimeout(pictureTimer)
    view?.setBuilding(false)
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('keyup', onKey, true)
    window.removeEventListener('resize', fit)
    returnFocus?.focus({ preventScroll: true })
  }

  function close(): void {
    if (!isOpen) return
    shut()
    options.onClose?.()
  }

  return {
    open,
    close,
    get isOpen() {
      return isOpen
    },
    root,
    destroy() {
      shut()
      stopListening()
      clearTimeout(sayTimer)
      root.remove()
    },
  }
}
