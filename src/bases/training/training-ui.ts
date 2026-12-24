// The Army Training Ground's overlay (prefix ebtr-): train soldiers, see and cancel orders, watch the yard drill.
// It shows what `read` gives and holds no state of its own; the owner lets time pass (`tickTraining`), open or not.
import { FACTION_COLORS, FACTION_NAMES, type Resources } from '../core/index.ts'
import {
  SOLDIERS, TRAINING, cancelTraining, drillCounts, drillsAt, queueTraining, roomQueued, roomUsed, soldiersOf,
  timesLeft, trainBlock, trainShare, troopCount,
  type DrillPose, type SoldierDef, type SoldierId, type TrainBlock, type TrainingGround,
} from './training.ts'

export interface TrainingPanelProps {
  /** The camp and the player's purse now; asked every frame while open. */
  read: () => { ground: TrainingGround; resources: Resources }
  /** An order was placed or cancelled: keep these. */
  write: (ground: TrainingGround, resources: Resources) => void
  onClose?: () => void
  /** The yard's figures stand still. Left out: the device's own setting. */
  reduceMotion?: boolean
  /** Where the overlay goes; the page's body by default. */
  parent?: HTMLElement
}

export interface TrainingPanel {
  open(): void
  close(): void
  readonly isOpen: boolean
  /** Takes the overlay off the page for good. */
  destroy(): void
}

const CSS = `
.ebtr-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(8px,2vh,18px);overflow:auto;
  overscroll-behavior:contain;touch-action:pan-y;color:#f3e6c8;background:#14110e;
  font:14px/1.3 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  padding:max(12px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.ebtr-root *{box-sizing:border-box}
.ebtr-root[hidden]{display:none}
.ebtr-head,.ebtr-body{width:100%;max-width:1080px;margin:0 auto}
.ebtr-head{display:flex;flex-wrap:wrap;align-items:center;gap:4px 20px}
.ebtr-head h2{margin:0 auto 0 0;font:600 clamp(20px,3.4vh,32px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebtr-num{font-weight:600;font-variant-numeric:tabular-nums}
.ebtr-root button{min-height:44px;border-radius:10px;font:600 15px/1.1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebtr-root .ebtr-close,.ebtr-root .ebtr-cancel{padding:0 14px;border:1px solid rgba(243,230,200,.35);background:transparent;color:inherit}
.ebtr-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebtr-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px clamp(16px,3vw,36px);align-items:start}
.ebtr-left{display:grid;gap:12px}
.ebtr-soldier{display:grid;grid-template-columns:minmax(0,1fr) 124px;gap:2px 14px;align-items:center;padding-bottom:12px;border-bottom:1px solid rgba(243,230,200,.14)}
.ebtr-soldier h3{margin:0;font:600 18px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebtr-soldier h3 span{margin-left:10px;font:13px/1 "Avenir Next","Segoe UI",sans-serif;color:#d3c7ac}
.ebtr-soldier p{margin:0;color:#d3c7ac}
.ebtr-side{grid-column:2;grid-row:1/4;display:grid;gap:4px;text-align:center}
.ebtr-root .ebtr-train{width:100%;border:0;background:var(--ebtr-c);color:#14110e}
.ebtr-root .ebtr-train[aria-disabled=true]{background:rgba(243,230,200,.13);color:#b9ad93;cursor:default}
.ebtr-why{min-height:1.3em;font-size:12px;color:#d3c7ac}
.ebtr-yard canvas{display:block;width:100%;height:112px;border-radius:10px;background:linear-gradient(#1d1915,#2a241d)}
.ebtr-line{display:flex;justify-content:space-between;gap:12px;margin:0 0 6px}
.ebtr-queue{margin:0;padding:0;list-style:none;display:grid;gap:6px}
.ebtr-order{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:4px 12px;align-items:center}
.ebtr-track{grid-column:1/3;height:6px;border-radius:3px;overflow:hidden;background:rgba(243,230,200,.13)}
.ebtr-fill{height:100%;background:var(--ebtr-c);transform-origin:0 50%}
.ebtr-order .ebtr-cancel{grid-column:3;grid-row:1/3}
.ebtr-wait span{grid-row:1/3}
.ebtr-wait .ebtr-track{display:none}
.ebtr-empty{margin:0;color:#d3c7ac}
@media (orientation:portrait) and (max-width:700px){
  .ebtr-body{grid-template-columns:minmax(0,1fr);gap:20px}
  .ebtr-head h2{flex:1 1 60%}
  .ebtr-head span{order:1}
}
@media (max-height:420px){.ebtr-yard canvas{height:92px}}
`

const BLOCK_TEXT: Record<TrainBlock, string> = {
  faction: 'Not your faction',
  queue: 'Queue is full',
  cap: 'No room in camp',
  gold: 'Not enough gold',
  essence: 'Not enough essence',
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

function costText({ gold, essence }: Readonly<Resources>): string {
  return essence ? `${gold} gold, ${essence} essence` : `${gold} gold`
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

/** Only touches the page when the words change: this runs every frame. */
function say(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text
}

function addStyles(): void {
  if (document.getElementById('ebtr-css')) return
  const s = make('style', '', CSS)
  s.id = 'ebtr-css'
  document.head.append(s)
}

/** One figure of the yard, seen from the front; `u` is pixels a metre. */
function drawFigure(c: CanvasRenderingContext2D, p: DrillPose, u: number, colors: { main: string; accent: string }): void {
  const face = Math.sign(Math.round(Math.sin(p.yaw)))
  const push = p.turn === 'strike' ? Math.sin(Math.PI * p.phase) : 0
  const breath = p.activity === 'idle' ? Math.sin(p.phase * Math.PI * 2) * 0.03 : 0
  const lean = face * push * 0.22
  const hip = -0.85
  const chest = -1.4 + breath
  c.lineCap = 'round'
  c.lineWidth = u * 0.17
  c.strokeStyle = colors.main
  const line = (...pts: number[]): void => {
    c.beginPath()
    for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i] * u, pts[i + 1] * u)
    c.stroke()
  }
  line(-0.24, 0, 0, hip, 0.24, 0)
  c.lineWidth = u * 0.32
  line(0, hip, lean, chest)
  c.lineWidth = u * 0.13
  c.strokeStyle = colors.accent
  if (p.turn === 'strike') {
    line(lean, chest, lean + face * (0.3 + push * 0.5), chest - 0.02)
    line(lean, chest, lean - face * 0.2, chest + 0.35)
  } else if (p.turn === 'block') {
    line(0, chest, face * 0.34, chest + 0.1, face * 0.3, chest - 0.42)
  } else if (p.activity === 'channeling') {
    const up = 0.35 * p.glow
    line(0, chest, -0.45, chest - up)
    line(0, chest, 0.45, chest - up)
  } else {
    line(0, chest, -0.27, hip)
    line(0, chest, 0.27, hip)
  }
  c.fillStyle = '#d8b48c'
  c.beginPath()
  c.arc(lean * 1.2 * u, (chest - 0.36) * u, u * 0.18, 0, Math.PI * 2)
  c.fill()
  if (p.glow > 0) {
    c.fillStyle = colors.accent
    for (const [k, r] of [[0.25, 0.42], [0.9, 0.2]]) {
      c.globalAlpha = k * p.glow
      c.beginPath()
      c.arc(0, (chest - 0.85) * u, u * r * (0.5 + 0.5 * p.glow), 0, Math.PI * 2)
      c.fill()
    }
    c.globalAlpha = 1
  }
}

export function createTrainingPanel(props: TrainingPanelProps): TrainingPanel {
  addStyles()
  let isOpen = false
  let frame = 0
  let returnFocus: HTMLElement | null = null
  let still = false

  const root = make('div', 'ebtr-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Training ground')

  const head = make('div', 'ebtr-head')
  const title = make('h2', '')
  const purse = make('span', 'ebtr-num')
  const room = make('span', 'ebtr-num')
  const closeButton = make('button', 'ebtr-close', 'Close')
  closeButton.type = 'button'
  head.append(title, purse, room, closeButton)

  const left = make('div', 'ebtr-left')
  const yard = make('div', 'ebtr-yard')
  const canvas = make('canvas', '')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', 'Soldiers drilling in the yard')
  const pen = canvas.getContext('2d')
  const yardLine = make('p', 'ebtr-line')
  const yardNow = make('span', '')
  yardLine.append(make('strong', '', 'Drills'), yardNow)
  yard.append(yardLine, canvas)

  const right = make('div', '')
  const queueLine = make('p', 'ebtr-line')
  const queueNow = make('span', 'ebtr-num')
  queueLine.append(make('strong', '', 'Queue'), queueNow)
  const queue = make('ul', 'ebtr-queue')
  const empty = make('p', 'ebtr-empty', 'Nobody in training.')
  right.append(queueLine, empty, queue)

  const body = make('div', 'ebtr-body')
  body.append(left, right)
  root.append(head, body)
  ;(props.parent ?? document.body).append(root)

  type Card = { def: Readonly<SoldierDef>; box: HTMLElement; have: HTMLElement; train: HTMLButtonElement; why: HTMLElement }
  let cards: Card[] = []
  let cardsFor = ''
  type Row = { box: HTMLElement; when: HTMLElement; track: HTMLElement; fill: HTMLElement; cancel: HTMLButtonElement }
  const rows = new Map<number, Row>()

  function makeCard(def: Readonly<SoldierDef>): Card {
    const box = make('section', 'ebtr-soldier')
    const name = make('h3', '', def.name)
    const have = make('span', '')
    name.append(have)
    const side = make('div', 'ebtr-side')
    const train = make('button', 'ebtr-train', 'Train')
    train.type = 'button'
    train.setAttribute('aria-label', `Train a ${def.name}`)
    train.addEventListener('click', () => order(def.id))
    const why = make('span', 'ebtr-why')
    side.append(train, why)
    const places = def.room === 1 ? '1 place' : `${def.room} places`
    box.append(name, make('p', '', def.blurb), make('p', 'ebtr-num', `${costText(def.cost)}, ${clock(def.time)}, ${places}`), side)
    return { def, box, have, train, why }
  }

  function makeRow(id: number, soldier: SoldierId): Row {
    const { name } = SOLDIERS[soldier]
    const box = make('li', 'ebtr-order')
    const when = make('span', 'ebtr-num')
    const track = make('div', 'ebtr-track')
    const fill = make('div', 'ebtr-fill')
    track.append(fill)
    const cancel = make('button', 'ebtr-cancel', 'Cancel')
    cancel.type = 'button'
    cancel.setAttribute('aria-label', `Cancel this ${name}`)
    cancel.addEventListener('click', () => drop(id))
    box.append(make('span', '', name), when, track, cancel)
    return { box, when, track, fill, cancel }
  }

  function order(id: SoldierId): void {
    const { ground, resources } = props.read()
    const r = queueTraining(ground, id, resources)
    if (r.ok) props.write(r.ground, r.resources)
    show()
  }

  function drop(id: number): void {
    const { ground, resources } = props.read()
    const r = cancelTraining(ground, id, resources)
    if (r) props.write(r.ground, r.resources)
    show()
  }

  function show(): void {
    const { ground: g, resources } = props.read()
    if (cardsFor !== g.faction) {
      cardsFor = g.faction
      root.style.setProperty('--ebtr-c', hex(FACTION_COLORS[g.faction].accent))
      title.textContent = `${FACTION_NAMES[g.faction]} training ground`
      cards = soldiersOf(g.faction).map(makeCard)
      left.replaceChildren(...cards.map((c) => c.box), yard)
    }
    say(purse, `${Math.floor(resources.gold)} gold, ${Math.floor(resources.essence)} essence`)
    const waiting = roomQueued(g)
    say(room, `Camp ${roomUsed(g)}${waiting ? ` + ${waiting}` : ''} / ${g.cap}`)

    for (const c of cards) {
      const block = trainBlock(g, c.def.id, resources)
      say(c.have, `${troopCount(g, c.def.id)} trained`)
      say(c.why, block ? BLOCK_TEXT[block] : '')
      // not `disabled`: that would throw the focus off the button the moment the gold runs out
      c.train.setAttribute('aria-disabled', String(block !== null))
    }

    say(queueNow, `${g.queue.length} / ${TRAINING.queue}`)
    empty.hidden = g.queue.length > 0
    const live = new Set(g.queue.map((o) => o.id))
    let lostFocus = false
    for (const [id, row] of rows) {
      if (live.has(id)) continue
      if (row.box.contains(document.activeElement)) lostFocus = true
      row.box.remove()
      rows.delete(id)
    }
    const ends = timesLeft(g)
    g.queue.forEach((o, i) => {
      let row = rows.get(o.id)
      if (!row) {
        row = makeRow(o.id, o.soldier)
        rows.set(o.id, row)
        queue.append(row.box)
      }
      say(row.when, i === 0 ? clock(ends[i]) : `ready in ${clock(ends[i])}`)
      row.box.classList.toggle('ebtr-wait', i > 0)
      row.fill.style.transform = `scaleX(${i === 0 ? trainShare(g) : 0})`
    })
    if (lostFocus) (g.queue.length ? rows.get(g.queue[0].id)!.cancel : closeButton).focus({ preventScroll: true })
    drawYard(g)
  }

  function drawYard(g: TrainingGround): void {
    const poses = drillsAt(g, still ? 0.5 : performance.now() / 1000)
    const n = drillCounts(poses)
    say(yardNow, poses.length === 0 ? 'The yard is empty'
      : still ? `${poses.length} in the yard`
      : `${n.sparring} sparring, ${n.channeling} channeling, ${n.idle} resting`)
    if (!pen) return
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    pen.setTransform(dpr, 0, 0, dpr, 0, 0)
    pen.clearRect(0, 0, w, h)
    const { main, accent } = FACTION_COLORS[g.faction]
    const colors = { main: hex(main), accent: hex(accent) }
    // as big as the height allows, smaller once the yard is too wide for that
    const reach = Math.max(3, ...poses.map((p) => Math.abs(p.x) + 1))
    const u = Math.min(h / 5, w / 2 / reach)
    // the back row first, so the front one stands before it
    for (const p of [...poses].sort((a, b) => a.z - b.z)) {
      pen.save()
      pen.translate(w / 2 + p.x * u, h - u * 1.2 + p.z * u * 0.45)
      drawFigure(pen, p, u, colors)
      pen.restore()
    }
  }

  function loop(): void {
    show()
    frame = requestAnimationFrame(loop)
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const stops = [...root.querySelectorAll('button')]
      const at = stops.indexOf(document.activeElement as HTMLButtonElement)
      stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    } else if (e.key === 'Enter' && e.repeat) e.preventDefault() // a held key must not spend the whole purse
  }

  function open(): void {
    if (isOpen) return
    isOpen = true
    still = props.reduceMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches
    if (document.pointerLockElement) document.exitPointerLock()
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.hidden = false
    root.scrollTop = 0
    window.addEventListener('keydown', onKey, true)
    loop()
    cards[0].train.focus({ preventScroll: true })
  }

  function shut(): void {
    isOpen = false
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  function close(): void {
    if (!isOpen) return
    shut()
    props.onClose?.()
  }

  closeButton.addEventListener('click', close)
  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open,
    close,
    get isOpen() { return isOpen },
    destroy() {
      if (isOpen) shut()
      root.remove()
    },
  }
}
