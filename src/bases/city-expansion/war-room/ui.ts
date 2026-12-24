// The War Table panel (prefix ebwr-): army power and defense readiness beside a plan of the city, how the factions
// compare, and the trophy ladder. It changes nothing: it reads the status it is given and shows it.
import { FACTION_COLORS, FACTION_IDS, FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { FACTION_STATS, STAT_IDS, STRENGTHS, WEAKNESSES } from '../../factions/stats/index.ts'
import { emblemSvg } from '../../factions/picker/index.ts'
import { TROOP_ROLE_NAMES } from '../../army/roster/index.ts'
import type { TacticalCity, TacticalKind } from './city.ts'
import type { WarRoomSpot } from './layout.ts'
import { STAT_NAMES, armyReport, defenseReport, matchupText, trophyReport, type WarRoomStatus } from './rules.ts'
import { addStyles } from './styles.ts'
import { WAR_ROOM_THEMES } from './theme.ts'
import { LEAGUE_METAL } from './trophies.ts'

export interface WarRoomUIProps {
  /** The player's own faction. */
  faction: FactionId
  read: () => WarRoomStatus
  /** The city for the plan; none: no plan. */
  city?: () => TacticalCity | null
  parent?: HTMLElement
  onOpen?: () => void
  onClose?: () => void
}

export interface WarRoomUI {
  open(spot?: WarRoomSpot): void
  close(): void
  /** Army, defense, trophies or city changed while it is open. */
  refresh(): void
  readonly isOpen: boolean
  readonly tab: WarRoomSpot['tab']
  /** Takes the panel off the page for good. */
  destroy(): void
}

type Tab = WarRoomSpot['tab']
const TABS: readonly (readonly [Tab, string])[] = [['overview', 'Army and defense'], ['factions', 'Factions'], ['trophies', 'Trophies']]

type Kid = Node | string
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.append(...kids)
  return e
}
function button(cls: string, onClick: () => void, ...kids: Kid[]): HTMLButtonElement {
  const b = h('button', cls, ...kids)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}
function icon(svg: string): HTMLElement {
  const e = h('i')
  e.innerHTML = svg
  e.setAttribute('aria-hidden', 'true')
  return e
}
const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`
const number = (n: number): string => n.toLocaleString('en-US')
/** (Gale's own white-grey would be lost among the text) */
const colorOf = (f: FactionId): string => css(f === 'gale' ? 0x8fb0c4 : FACTION_COLORS[f].main)

function bar(share: number, mark?: number): HTMLElement {
  const fill = h('i')
  fill.style.width = `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%`
  const e = h('div', 'ebwr-bar', fill)
  if (mark !== undefined) {
    const u = h('u')
    u.style.left = `${mark * 100}%`
    e.append(u)
  }
  return e
}
function rows(list: readonly (readonly [name: string, share: number, text: string, mark?: number])[]): HTMLElement {
  const dl = h('dl', 'ebwr-rows')
  for (const [name, share, text, mark] of list) dl.append(h('div', '', h('dt', '', name), h('dd', '', bar(share, mark)), h('dd', '', text)))
  return dl
}

const cupSvg = (rank: number): string => `<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="currentColor"><path d="M19 12h26c0 14-3 23-11 26v8h6l4 8H20l4-8h6v-8C22 35 19 26 19 12z"/>${
  rank >= 5 ? '<path d="M15 14C8 15 4 20 2 27c5 0 9 1 13 5zM49 14c7 1 11 6 13 13-5 0-9 1-13 5z"/>' : ''}${
  rank >= 6 ? '<path d="M20 10l1-8 5 5 6-6 6 6 5-5 1 8z"/>' : ''}</g>${
  rank >= 1 ? '<path d="M18 16h-7c0 9 3 14 10 16M46 16h7c0 9-3 14-10 16" fill="none" stroke="currentColor" stroke-width="3.4"/>' : ''}${
  rank >= 4 ? '<path d="M32 16l5 6-5 7-5-7z" fill="#14110e"/>' : ''}</svg>`

/** The city from above, its gate at the foot. */
export function drawPlan(canvas: HTMLCanvasElement, c: TacticalCity, faction: FactionId, walls: number): void {
  const size = 440
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  if (!g) return
  const th = WAR_ROOM_THEMES[faction], k = size / (c.half * 2)
  g.fillStyle = css(th.land)
  g.fillRect(0, 0, size, size)
  g.setTransform(k, 0, 0, k, size / 2, size / 2)
  const outline = (p: readonly { x: number; z: number }[]): void => {
    g.beginPath()
    p.forEach((q, i) => (i ? g.lineTo(q.x, q.z) : g.moveTo(q.x, q.z)))
    g.closePath()
  }
  g.fillStyle = 'rgba(20,17,14,.22)'
  outline(c.inside)
  g.fill()
  g.fillStyle = css(th.road)
  g.globalAlpha = 0.5
  for (const y of c.yards) { outline(y); g.fill() }
  g.globalAlpha = 1
  g.strokeStyle = css(th.road)
  g.lineCap = 'round'
  for (const r of c.roads) { g.lineWidth = r.width; g.beginPath(); g.moveTo(r.from.x, r.from.z); g.lineTo(r.to.x, r.to.z); g.stroke() }
  const paint: Record<TacticalKind, string> = {
    wall: '#e8dfc8', gate: css(th.metal), tower: '#e8dfc8', turret: css(th.glow), keep: css(th.cloth), house: css(th.roof), stall: css(th.wood), post: css(th.wood), ring: 'transparent',
  }
  g.lineWidth = 0.7
  g.strokeStyle = '#14110e'
  for (const p of [...c.pieces].sort((a, b) => a.h - b.h)) {
    g.save()
    g.translate(p.x, p.z)
    g.rotate(-p.yaw)
    g.fillStyle = paint[p.kind]
    g.globalAlpha = p.kind === 'wall' ? 0.35 + 0.65 * walls : 1
    g.beginPath()
    if (p.kind === 'ring' || p.kind === 'turret') g.arc(0, 0, p.kind === 'ring' ? p.w / 2 : 2.2, 0, Math.PI * 2)
    else g.rect(-p.w / 2, -p.d / 2, p.w, p.d)
    g.fill()
    if (p.kind !== 'wall') g.stroke()
    g.restore()
  }
}

export function createWarRoomUI(props: WarRoomUIProps): WarRoomUI {
  addStyles()
  const { faction } = props
  let open = false
  let tab: Tab = 'overview'
  let rival: FactionId = faction
  let returnFocus: HTMLElement | null = null

  const root = h('div', 'ebwr-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'War Table')
  root.style.setProperty('--c', colorOf(faction))
  const tabs = h('div', 'ebwr-tabs')
  tabs.setAttribute('role', 'tablist')
  tabs.setAttribute('aria-label', 'War Table')
  const tabButtons = TABS.map(([id, name]) => {
    const b = button('', () => show(id), name)
    b.setAttribute('role', 'tab')
    tabs.append(b)
    return b
  })
  const back = button('ebwr-back', () => close(), 'Leave')
  const body = h('div', 'ebwr-body')
  body.setAttribute('role', 'tabpanel')
  root.append(h('div', 'ebwr-head', h('h2', '', WAR_ROOM_THEMES[faction].name), tabs, back), body)
  ;(props.parent ?? document.body).append(root)

  function overview(s: WarRoomStatus): HTMLElement {
    const a = armyReport(s), d = defenseReport(s)
    const percent = (n: number): string => `${Math.round(n * 100)}%`
    const army = h('section', '', h('h3', '', 'Army power'),
      h('div', 'ebwr-figure', h('b', '', number(a.power)), h('p', '', `${number(a.soldiers)} of ${number(a.capacity)} soldiers ready`)), bar(a.filled))
    const roles = h('ul', 'ebwr-roles')
    for (const r of a.roles) roles.append(h('li', '', h('b', '', number(r.count)), ` ${TROOP_ROLE_NAMES[r.role]}`))
    army.append(roles)
    const word = h('p', d.ready.level === 'good' ? '' : 'ebwr-low', d.ready.title)
    const defense = h('section', '', h('h3', '', 'Defense readiness'), h('div', 'ebwr-figure', h('b', '', `${d.score}%`), word),
      rows([
        ['Walls', d.walls, percent(d.walls)],
        ['Turrets', d.turrets, `${d.turretsReady} of ${d.turretsTotal}`],
        ['Garrison', d.garrison, percent(d.garrison)],
      ]))
    if (d.advice) { const p = h('p', '', d.advice); p.style.marginTop = '8px'; defense.append(p) }
    const right = h('div', 'ebwr-stack', army, defense)
    const city = props.city?.()
    if (!city) return right
    const canvas = h('canvas')
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', 'Plan of your city, its gate at the bottom')
    drawPlan(canvas, city, faction, d.walls)
    return h('div', 'ebwr-two ebwr-over', h('figure', 'ebwr-plan', canvas, h('figcaption', '', 'Your city, gate at the bottom')), right)
  }

  function factions(): HTMLElement {
    const pick = h('div', 'ebwr-pick')
    pick.setAttribute('role', 'group')
    pick.setAttribute('aria-label', 'Faction')
    for (const f of FACTION_IDS) {
      const b = button('', () => { rival = f; draw(); body.querySelector<HTMLElement>(`[data-faction=${f}]`)?.focus({ preventScroll: true }) },
        icon(emblemSvg(f)), h('span', '', FACTION_NAMES[f], ...(f === faction ? [h('em', '', ' (yours)')] : [])))
      b.dataset.faction = f
      b.style.setProperty('--b', colorOf(f))
      b.setAttribute('aria-pressed', String(f === rival))
      pick.append(b)
    }
    const mine = FACTION_STATS[faction], theirs = FACTION_STATS[rival]
    const stats = rows(STAT_IDS.map((id) => [STAT_NAMES[id], theirs[id] / 100, String(theirs[id]), rival === faction ? undefined : mine[id] / 100] as const))
    stats.style.setProperty('--b', colorOf(rival))
    const left = h('section', '', h('h3', '', `${FACTION_NAMES[rival]}’s bars`), stats)
    if (rival !== faction) { const p = h('p', '', h('span', 'ebwr-key'), `marks ${FACTION_NAMES[faction]}, yours`); p.style.marginTop = '10px'; left.append(p) }
    const traits = h('dl', 'ebwr-traits')
    const add = (name: string, text: string): void => { traits.append(h('div', '', h('dt', '', name), h('dd', '', text))) }
    add('Strengths', STRENGTHS[rival])
    add('Weaknesses', WEAKNESSES[rival])
    add(rival === faction ? 'Against your own kind' : `${FACTION_NAMES[faction]} against ${FACTION_NAMES[rival]}`, matchupText(faction, rival))
    return h('div', '', pick, h('div', 'ebwr-two ebwr-facts', left, traits))
  }

  function trophies(s: WarRoomStatus): HTMLElement {
    const t = trophyReport(s.trophies)
    const ladder = h('ol', 'ebwr-ladder')
    t.places.forEach((p, i) => {
      const li = h('li', '', icon(cupSvg(i)), h('b', '', p.league.name), h('span', '', p.current ? 'You are here' : p.earned ? 'Won' : `From ${number(p.league.min)}`))
      li.style.setProperty('--b', p.earned ? css(LEAGUE_METAL[i]) : '#6d6457')
      if (p.current) li.setAttribute('aria-current', 'true')
      ladder.append(li)
    })
    return h('div', '', h('h3', '', t.league.name),
      h('div', 'ebwr-figure', h('b', '', number(t.trophies)), h('p', '', t.trophies === 1 ? 'trophy' : 'trophies')),
      h('div', 'ebwr-goal', bar(t.progress), h('p', '', t.next ? `${number(t.toNext)} more for ${t.next.name}.` : 'The highest league. No cup is left to win.')), ladder)
  }

  function draw(): void {
    TABS.forEach(([id], i) => {
      tabButtons[i].setAttribute('aria-selected', String(id === tab))
      tabButtons[i].tabIndex = id === tab ? 0 : -1
    })
    const s = props.read()
    body.setAttribute('aria-label', TABS.find(([id]) => id === tab)![1])
    body.replaceChildren(tab === 'overview' ? overview(s) : tab === 'factions' ? factions() : trophies(s))
  }
  function show(next: Tab): void {
    tab = next
    draw()
    body.scrollTop = 0
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    const at = document.activeElement as HTMLElement | null
    if (e.key === 'Tab') {
      const stops = [...root.querySelectorAll<HTMLElement>('button')].filter((b) => b.tabIndex >= 0)
      const i = stops.indexOf(at as HTMLElement)
      e.preventDefault()
      stops[i < 0 ? 0 : (i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.repeat && (e.key === 'Enter' || e.key === ' ')) {
      // (still down from opening the panel)
      e.preventDefault()
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && at?.getAttribute('role') === 'tab') {
      e.preventDefault()
      const i = TABS.findIndex(([id]) => id === tab), n = (i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length
      show(TABS[n][0])
      tabButtons[n].focus()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      body.scrollTop += e.key === 'ArrowDown' ? 60 : -60
    }
  }
  // nothing done on this panel reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  function close(): void {
    if (!open) return
    open = false
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
    props.onClose?.()
  }

  return {
    open(spot) {
      if (spot?.tab === 'factions') rival = spot.faction
      if (!open) {
        open = true
        if (document.pointerLockElement) document.exitPointerLock()
        returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
        root.hidden = false
        window.addEventListener('keydown', onKey, true)
        props.onOpen?.()
      }
      show(spot?.tab ?? 'overview')
      tabButtons[TABS.findIndex(([id]) => id === tab)].focus({ preventScroll: true })
    },
    close,
    refresh() {
      if (!open) return
      const at = body.scrollTop, had = (document.activeElement as HTMLElement | null)?.dataset?.faction
      draw()
      body.scrollTop = at
      if (had) body.querySelector<HTMLElement>(`[data-faction=${had}]`)?.focus({ preventScroll: true })
    },
    get isOpen() { return open },
    get tab() { return tab },
    destroy() {
      close()
      root.remove()
    },
  }
}
