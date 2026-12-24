// The defense screen: lay out traps, soldiers and the stance on one side, read what came of it on the other. Every
// change is saved at once. The rules are plan.ts and resolve.ts; keeping the state is the caller's.
import { FACTION_COLORS, FACTION_NAMES } from '../core/index.ts'
import { soldiersOf } from '../training/index.ts'
import { STANCES, STANCE_IDS } from '../war-gate/index.ts'
import { agoText, awayLine } from './away.ts'
import {
  LANE_NAMES, ROLES, TRAPS, TRAP_KINDS, TRAP_SPOTS, defaultLayout, moveTroops, reserveOf, setTrap, trapCount,
  trapLimit, type DefenseLayout, type DefenseSnapshot, type LaneId, type TrapKind, type TrapSlot, type TroopRole,
} from './plan.ts'
import type { DefenseEvent, DefenseReport, LaneResult } from './resolve.ts'
import { addStyles } from './styles.ts'

export type DefenseView = 'layout' | 'reports'

export interface DefenseScreenProps {
  read(): { defense: DefenseSnapshot; reports: readonly DefenseReport[] }
  /** Keep this layout; false if the device would not store it. */
  save(base: DefenseSnapshot, layout: DefenseLayout): boolean
  /** This report has been looked at. */
  seen(id: string): void
  onClose?: () => void
  /** Where the overlay goes; the page's body by default. */
  parent?: HTMLElement
}

export interface DefenseScreen {
  open(view?: DefenseView): void
  /** Read everything again (a new report came in). */
  refresh(): void
  close(): void
  readonly isOpen: boolean
  destroy(): void
}

/** As seen from the wall, looking out: the attackers' left road is on the right. */
const FROM_THE_WALL: readonly LaneId[] = ['right', 'center', 'left']
const TRAP_COLOR: Readonly<Record<TrapKind, string>> = { sinkpit: '#d9b27a', 'bramble-snare': '#9fdc8c', 'cinder-cache': '#ff9a5c' }
const TRAP_ART: Readonly<Record<TrapKind, string>> = {
  sinkpit: '<path d="M2 7h5l2 9h6l2-9h5" /><path d="M10 6h4M12 2v8m-3-3 3 3 3-3"/>',
  'bramble-snare': '<path d="M2 15c4-9 7 5 10-2s6-4 10-5M6 11 4 7m5 6 1 5m5-9-2-5m5 5 2 5"/>',
  'cinder-cache': '<circle cx="12" cy="15" r="6"/><path d="M12 9V5m0 0 4-3M5 6l2 2m12-2-2 2"/>',
}
const SPOT_NAME = { far: 'far out', middle: 'halfway', near: 'near the wall' } as const
const LANE_RESULT: Readonly<Record<LaneResult, string>> = { quiet: 'No attack', held: 'Held', broken: 'Wall broken' }

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function makeButton(cls: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

const icon = (kind: TrapKind): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRAP_ART[kind]}</svg>`

const count = (n: number, name: string): string => `${n} ${name}${n === 1 ? '' : 's'}`

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function eventText(e: DefenseEvent): string {
  const road = e.lane ? LANE_NAMES[e.lane] : ''
  switch (e.kind) {
    case 'trap': return `${e.trap ? TRAPS[e.trap].name : 'A trap'} sprung on the ${road}`
    case 'clash': return `Your guards met them on the ${road}`
    case 'lane-held': return `${road} held`
    case 'wall-down': return `The wall at the ${road} broke`
    case 'citadel': return 'Attackers reached the Citadel'
    case 'held': return 'The attack was over'
    case 'fell': return 'The Citadel was taken'
  }
}

export function createDefenseScreen(props: DefenseScreenProps): DefenseScreen {
  addStyles()
  let isOpen = false
  let view: DefenseView = 'layout'
  let base: DefenseSnapshot | null = null
  let layout: DefenseLayout | null = null
  let reports: readonly DefenseReport[] = []
  let shown: string | null = null
  let trap: TrapKind = 'sinkpit'
  let returnFocus: HTMLElement | null = null

  const root = make('div', 'ebda-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Base defense')

  const head = make('div', 'ebda-head')
  const title = make('h2', '', 'Base Defense')
  const saved = make('span', 'ebda-saved')
  saved.setAttribute('role', 'status')
  const tabs: Record<DefenseView, HTMLButtonElement> = {
    layout: makeButton('', 'Layout', () => show('layout')),
    reports: makeButton('', 'Reports', () => show('reports')),
  }
  head.append(title, saved, tabs.layout, tabs.reports, makeButton('', 'Back', () => shut()))

  // ---- the layout ----
  const body = make('div', 'ebda-body')
  const lanes = make('div', 'ebda-lanes')
  const slots = new Map<TrapSlot, HTMLButtonElement>()
  const rows: { lane: LaneId; role: TroopRole; less: HTMLButtonElement; more: HTMLButtonElement; n: HTMLElement; name: HTMLElement }[] = []
  const laneEls = FROM_THE_WALL.map((lane) => {
    const el = make('section', 'ebda-lane')
    el.setAttribute('aria-label', LANE_NAMES[lane])
    const road = make('div', 'ebda-road')
    for (const spot of TRAP_SPOTS) {
      const slot: TrapSlot = `${lane}-${spot}`
      const b = makeButton('ebda-slot', '', () => {
        if (base && layout) change(setTrap(layout, slot, layout.traps[slot] ? null : trap, base.level))
      })
      slots.set(slot, b)
      road.append(b)
    }
    el.append(make('h3', '', LANE_NAMES[lane]), road, make('div', 'ebda-wall'))
    for (const role of ROLES) {
      const row = make('div', `ebda-row ebda-${role}`)
      const step = (by: number): void => {
        if (base && layout) change(moveTroops(layout, lane, role, by, base.garrison))
      }
      const less = makeButton('ebda-step', '\u2212', () => step(-1))
      const more = makeButton('ebda-step', '+', () => step(1))
      const text = make('span')
      const n = make('b')
      const name = make('small')
      text.append(n, name)
      row.append(less, text, more)
      rows.push({ lane, role, less, more, n, name })
      el.append(row)
    }
    lanes.append(el)
    return el
  })

  const side = make('div', 'ebda-side')
  const stances = make('div', 'ebda-stances')
  stances.setAttribute('role', 'group')
  stances.setAttribute('aria-label', 'Stance')
  const stanceButtons = STANCE_IDS.map((id) => {
    const b = makeButton('', STANCES[id].name, () => { if (layout) change({ ...layout, stance: id }) })
    stances.append(b)
    return b
  })
  const stanceText = make('p', 'ebda-note')
  const trapHead = make('h3', '', 'Traps')
  const trapNumber = make('span')
  trapHead.append(trapNumber)
  const trapButtons = TRAP_KINDS.map((kind) => {
    const b = makeButton('ebda-trap', '', () => {
      trap = kind
      drawLayout()
    })
    b.style.setProperty('--t', TRAP_COLOR[kind])
    b.innerHTML = icon(kind)
    const text = make('span', '', TRAPS[kind].name)
    text.append(make('small', '', TRAPS[kind].text))
    b.append(text)
    return b
  })
  const reserve = make('h3', '', 'Citadel')
  const reserveNumber = make('span')
  reserve.append(reserveNumber)
  side.append(
    stances, stanceText, trapHead, ...trapButtons, reserve,
    makeButton('', 'Spread evenly', () => {
      if (base && layout) change({ ...layout, lanes: defaultLayout(base.garrison, base.level).lanes })
    }),
  )
  body.append(lanes, side)

  // ---- the reports ----
  const log = make('div', 'ebda-reports')
  const list = make('div', 'ebda-list')
  const detail = make('div', 'ebda-detail')
  const empty = make('p', 'ebda-empty', 'No attacks yet. When you are away for a while, your base fights with this layout, and what happened is told here.')
  log.append(list, detail)

  root.append(head, body, log, empty)
  ;(props.parent ?? document.body).append(root)

  function change(next: DefenseLayout): void {
    if (!base || next === layout) return
    layout = next
    const kept = props.save(base, next)
    saved.textContent = kept ? 'Saved' : 'Not stored: lasts until you close the page'
    saved.toggleAttribute('data-bad', !kept)
    drawLayout()
  }

  function drawLayout(): void {
    if (!base || !layout) return
    const soldiers = soldiersOf(base.faction)
    const nameOf = (role: TroopRole): string => soldiers[role === 'guards' ? 0 : 1].name
    const left = reserveOf(layout, base.garrison)
    const limit = trapLimit(base.level)
    const laid = trapCount(layout)
    for (const el of laneEls) el.dataset.stance = layout.stance
    for (const [slot, b] of slots) {
      const kind = layout.traps[slot]
      const [lane, spot] = slot.split('-') as [LaneId, keyof typeof SPOT_NAME]
      const label = kind ? TRAPS[kind].name : 'Lay a trap'
      b.innerHTML = kind ? icon(kind) : ''
      b.append(make('span', '', label))
      if (kind) {
        b.dataset.kind = kind
        b.style.setProperty('--t', TRAP_COLOR[kind])
      } else delete b.dataset.kind
      b.disabled = !kind && laid >= limit
      b.setAttribute('aria-label', `${kind ? `Pick up the ${label}` : label}, ${LANE_NAMES[lane]}, ${SPOT_NAME[spot]}`)
    }
    for (const r of rows) {
      const n = layout.lanes[r.lane][r.role]
      r.n.textContent = String(n)
      r.name.textContent = nameOf(r.role)
      r.less.disabled = n === 0
      r.more.disabled = left[r.role] === 0
      r.less.setAttribute('aria-label', `One ${nameOf(r.role)} fewer, ${LANE_NAMES[r.lane]}`)
      r.more.setAttribute('aria-label', `One ${nameOf(r.role)} more, ${LANE_NAMES[r.lane]}`)
    }
    STANCE_IDS.forEach((id, i) => stanceButtons[i].setAttribute('aria-pressed', String(id === layout?.stance)))
    stanceText.textContent = STANCES[layout.stance].text
    trapNumber.textContent = `${laid} of ${limit} laid`
    TRAP_KINDS.forEach((k, i) => trapButtons[i].setAttribute('aria-pressed', String(k === trap)))
    reserveNumber.textContent = `${count(left.guards, 'guard')}, ${count(left.callers, 'caller')}`
    reserveNumber.title = `${left.guards} ${nameOf('guards')}, ${left.callers} ${nameOf('callers')}`
  }

  function drawReports(): void {
    empty.hidden = view !== 'reports' || reports.length > 0
    log.hidden = view !== 'reports' || reports.length === 0
    const news = reports.filter((r) => !r.seen).length
    tabs.reports.textContent = news ? `Reports (${news} new)` : 'Reports'
    if (view !== 'reports') return
    const now = Date.now()
    list.replaceChildren(...reports.map((r) => {
      const b = makeButton('ebda-item', '', () => pick(r.id))
      b.dataset.id = r.id
      b.dataset.held = r.held ? '1' : '0'
      b.toggleAttribute('data-new', !r.seen)
      b.setAttribute('aria-pressed', String(r.id === shown))
      b.append(make('b', '', r.attacker), make('em', '', r.held ? 'Held' : 'Fell'), make('small', '', agoText(now - r.at)),
        make('small', '', `${r.destructionPct}% ruined`))
      return b
    }))
    const r = reports.find((x) => x.id === shown)
    if (!r) return detail.replaceChildren()
    detail.dataset.held = r.held ? '1' : '0'
    const facts = make('dl', 'ebda-facts')
    const fact = (name: string, value: string): void => {
      const d = make('div')
      d.append(make('dt', '', name), make('dd', '', value))
      facts.append(d)
    }
    fact('Attackers beaten', `${r.beaten} of ${r.attackers}`)
    fact('Defenders hurt', `${r.hurt.guards + r.hurt.callers} of ${r.garrison.guards + r.garrison.callers}`)
    fact('Base ruined', `${r.destructionPct}%`)
    for (const l of FROM_THE_WALL) fact(LANE_NAMES[l], LANE_RESULT[r.lanes[l]])
    const events = make('ol', 'ebda-log')
    for (const e of r.events) {
      const li = make('li')
      li.append(make('time', '', clock(e.t)), make('span', '', eventText(e)))
      events.append(li)
    }
    const who = `${r.by === 'raiders' ? 'Raiders' : 'A rival'} of ${FACTION_NAMES[r.faction]} against your ${FACTION_NAMES[r.own]} base, ${agoText(now - r.at)}. Walls and soldiers have recovered since.`
    detail.replaceChildren(make('h3', '', r.held ? `Your base held against ${r.attacker}` : `Your base fell to ${r.attacker}`), make('p', 'ebda-note', who), facts, events)
  }

  function pick(id: string): void {
    shown = id
    if (reports.some((r) => r.id === id && !r.seen)) {
      props.seen(id)
      reports = props.read().reports
    }
    drawReports()
    detail.scrollTop = 0
    // (the list was made anew)
    list.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
  }

  function show(next: DefenseView): void {
    view = next
    body.hidden = next !== 'layout'
    for (const v of ['layout', 'reports'] as const) tabs[v].setAttribute('aria-pressed', String(v === next))
    saved.textContent = ''
    saved.removeAttribute('data-bad')
    if (next === 'layout') drawLayout()
    else if (reports.length) {
      const fresh = reports.filter((r) => !r.seen)
      if (fresh.length) saved.textContent = awayLine(fresh)
      return pick((fresh[0] ?? reports[0]).id)
    }
    drawReports()
  }

  function load(): void {
    const now = props.read()
    base = now.defense
    layout = now.defense.layout
    reports = now.reports
    root.style.setProperty('--c', `#${FACTION_COLORS[base.faction].main.toString(16).padStart(6, '0')}`)
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) return e.preventDefault()
    if (e.key === 'Escape') {
      e.preventDefault()
      return shut()
    }
    if (e.key !== 'Tab') return
    const stops = [...root.querySelectorAll<HTMLButtonElement>('button:enabled')].filter((b) => b.offsetParent)
    const at = stops.indexOf(document.activeElement as HTMLButtonElement)
    e.preventDefault()
    stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length]?.focus()
  }

  function hide(): void {
    isOpen = false
    root.hidden = true
    window.removeEventListener('keydown', onKey, true)
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  function shut(): void {
    if (!isOpen) return
    hide()
    props.onClose?.()
  }

  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open(first = 'layout') {
      if (isOpen) return
      isOpen = true
      load()
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      root.hidden = false
      root.scrollTop = 0
      window.addEventListener('keydown', onKey, true)
      show(first)
      if (first === 'layout' || !reports.length) tabs[first].focus({ preventScroll: true })
    },
    refresh() {
      if (!isOpen) return
      load()
      if (view === 'layout') drawLayout()
      drawReports()
    },
    close: shut,
    get isOpen() { return isOpen },
    destroy() {
      if (isOpen) hide()
      root.remove()
    },
  }
}
