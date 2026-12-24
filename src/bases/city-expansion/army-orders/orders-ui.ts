// The player's side of it (prefix ebao-): a round button that opens the order wheel anywhere in the city, the captain's
// dialogue, and a line of subtitles for what the garrison calls out.
import type { ArmyCallout, ArmyCommandController } from './controller.ts'
import { ARMY_ORDERS, ARMY_ORDER_INFO, type ArmyOrderType } from './orders.ts'

export interface ArmyOrdersUIOptions {
  army: ArmyCommandController
  /** Where it goes; the page's body by default. */
  parent?: HTMLElement
  /** The key that opens the wheel (`KeyboardEvent.code`); 'KeyO' by default, null for none. */
  key?: string | null
  /** False hides the round button, for a host with its own. */
  button?: boolean
  /** False hides the subtitles. */
  subtitles?: boolean
  /** While this says no, the key and the button do nothing (another screen is open). */
  canOpen?: () => boolean
  /** The wheel or the dialogue opened or closed: let go of the walker's stick meanwhile. */
  onToggle?: (open: boolean) => void
}

export interface ArmyOrdersUI {
  /** The wheel. */
  open(): void
  /** The captain's dialogue; call it when the walker uses the captain's prompt. */
  talk(): void
  close(): void
  readonly isOpen: boolean
  /** Takes everything off the page for good. */
  dispose(): void
}

const ICON: Readonly<Record<ArmyOrderType, string>> = {
  // the hero with two files behind
  RALLY_TO_HERO: '<circle cx="12" cy="4.6" r="2.4"/><path d="M8.6 12.4c0-2.6 1.4-3.9 3.4-3.9s3.4 1.3 3.4 3.9"/><path d="M4.5 16.2l3-2.6 3 2.6M13.5 16.2l3-2.6 3 2.6M4.5 21l3-2.6 3 2.6M13.5 21l3-2.6 3 2.6"/>',
  // battlements and a way along them
  PATROL_WALLS: '<path d="M2.5 21V10h3.6v2.6h3.5V10h4.8v2.6h3.5V10h3.6v11z"/><path d="M5 5.4h13M15.2 2.6 18.2 5.4l-3 2.8"/>',
  // ranks in a square
  HOLD_COURTYARD: '<path d="M2.6 6.4V2.6h3.8M17.6 2.6h3.8v3.8M21.4 17.6v3.8h-3.8M6.4 21.4H2.6v-3.8"/><path d="M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" stroke-width="3"/>',
  // locked shields and a level spear
  DRILL_FORMATION: '<path d="M3 9h5v7.4L5.5 19 3 16.4zM9.5 9h5v7.400L12 19l-2.5-2.600zM16 9h5v7.400L18.5 19 16 16.400z"/><path d="M2.5 5h16M16 2.6 19.8 5 16 7.4"/>',
  GARRISON_TOWERS: '<path d="M7.5 21.4 8.3 9.500h7.400l.8 11.900zM6 9.500V5.600h2.700v1.700h2V5.600h2.600v1.700h2V5.600H18v3.900z"/><path d="M12 13.200v2.600M12 1.600v2"/>',
  // the gate with a way through it
  MARCH_TO_WAR_GATE: '<path d="M3 21.400V7.600L6 5l3 2.600M21 21.400V7.600L18 5l-3 2.600M3 21.400h4.200M21 21.400h-4.200M7.2 21.400V13a4.8 4.8 0 0 1 9.6 0v8.4"/><path d="M12 21.400v-6.800M9.7 16.800l2.3-2.4 2.3 2.4"/>',
}
const icon = (paths: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`
const BANNER = icon('<path d="M6 22V2M6 3.500h12.500l-3 4 3 4H6"/>')

const CSS = `
.ebao-root{position:fixed;inset:0;z-index:40;pointer-events:none;color:#f3e6c8;font:500 14px/1.3 "Avenir Next","Segoe UI",sans-serif;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebao-root *{box-sizing:border-box}
.ebao-root [hidden]{display:none!important}
.ebao-root button{appearance:none;margin:0;color:inherit;font:inherit;cursor:pointer;touch-action:manipulation;pointer-events:auto}
.ebao-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebao-root svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.ebao-call{position:absolute;right:calc(14px + env(safe-area-inset-right));bottom:calc(92px + env(safe-area-inset-bottom));width:56px;height:56px;border-radius:50%;
  display:grid;place-items:center;border:1px solid color-mix(in srgb,var(--glow) 55%,#574b3a);background:rgba(20,17,14,.78)}
.ebao-call:hover{background:rgba(48,40,32,.9)}
.ebao-veil{position:absolute;inset:0;pointer-events:auto;background:radial-gradient(circle at 50% 50%,rgba(14,11,9,.62),rgba(14,11,9,.3) 62%,rgba(14,11,9,.12))}
.ebao-wheel{position:absolute;left:50%;top:50%;width:0;height:0}
.ebao-order{border:1px solid #574b3a;background:rgba(27,23,19,.93);border-radius:12px}
.ebao-order:hover,.ebao-order:focus-visible{background:color-mix(in srgb,var(--c) 30%,#1b1713);border-color:var(--glow)}
.ebao-order:active{transform:var(--at,none) scale(.97)}
.ebao-order[aria-pressed=true]{border-color:var(--glow);box-shadow:inset 0 0 0 1px var(--glow)}
.ebao-order svg{color:var(--glow)}
.ebao-wheel .ebao-order{--at:translate(-50%,-50%) translate(var(--x),var(--y));position:absolute;transform:var(--at);width:132px;height:66px;padding:6px 8px;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-weight:600;font-size:14px;line-height:1.1;white-space:nowrap}
.ebao-wheel .ebao-order{animation:ebao-out .16s ease-out backwards}
@keyframes ebao-out{from{opacity:0;transform:translate(-50%,-50%) translate(calc(var(--x)*.55),calc(var(--y)*.55))}}
.ebao-order kbd{display:none}
.ebao-who{position:absolute;transform:translate(-50%,-50%);width:max-content;max-width:290px;display:flex;flex-wrap:wrap;justify-content:center;gap:6px}
.ebao-who button{min-width:44px;min-height:44px;padding:0 12px;border-radius:22px;border:1px solid #574b3a;background:rgba(27,23,19,.93);font-weight:600;font-size:13px}
.ebao-who button[aria-pressed=true]{background:#f3e6c8;border-color:#f3e6c8;color:#1b1713}
.ebao-talk{position:absolute;left:50%;bottom:calc(12px + env(safe-area-inset-bottom));transform:translateX(-50%);pointer-events:auto;
  width:min(780px,calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right)));max-height:calc(100dvh - 24px);overflow:auto;
  padding:14px 18px 16px;border-radius:14px;border:1px solid #574b3a;background:rgba(27,23,19,.95)}
.ebao-talk h2{margin:0;font:600 20px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebao-talk p{margin:4px 0 12px;min-height:2.6em;font-size:16px;line-height:1.3;color:#e4d7b8;text-wrap:pretty}
.ebao-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.ebao-list .ebao-order{display:grid;grid-template-columns:24px 1fr;align-items:center;column-gap:10px;min-height:56px;padding:7px 11px;text-align:left}
.ebao-list b{display:block;font-weight:600;font-size:15px;line-height:1.15}
.ebao-list span span{display:block;margin-top:2px;font-size:12.500px;line-height:1.2;color:#c9bc9d}
.ebao-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-top:10px}
.ebao-foot .ebao-who{position:static;transform:none;max-width:none;justify-content:flex-start}
.ebao-foot div:last-child{display:flex;gap:8px}
.ebao-plain{min-height:44px;padding:0 15px;border-radius:10px;border:1px solid #574b3a;background:transparent;font-weight:600}
.ebao-plain:hover{background:#30281f}
.ebao-said{position:absolute;left:50%;bottom:calc(20px + env(safe-area-inset-bottom));transform:translateX(-50%);max-width:min(560px,calc(100vw - 190px));padding:7px 14px;border-radius:9px;
  background:rgba(20,17,14,.8);text-align:center;font-size:15px;line-height:1.3;text-wrap:balance;transition:opacity .25s}
.ebao-said b{color:var(--glow);font-weight:600;margin-right:6px}
.ebao-said[data-off]{opacity:0}
.ebao-root[data-open=wheel] .ebao-call,.ebao-root[data-open=talk] .ebao-call,.ebao-root[data-open] .ebao-said{visibility:hidden}
@media (hover:hover) and (pointer:fine){
  .ebao-order kbd{display:block;position:absolute;left:8px;top:6px;font:600 11px/1 inherit;color:#c9bc9d}
  .ebao-list .ebao-order{position:relative;padding-right:22px}
  .ebao-list kbd{left:auto!important;right:9px}
}
@media (max-width:620px){
  .ebao-list{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ebao-wheel .ebao-order{width:112px;font-size:13px}
  .ebao-said{max-width:calc(100vw - 28px);bottom:calc(158px + env(safe-area-inset-bottom))}
}
@media (max-height:430px){
  .ebao-talk{padding:9px 14px 10px}
  .ebao-talk p{margin:2px 0 8px;font-size:15px;min-height:1.3em}
  .ebao-list .ebao-order{min-height:46px}
  .ebao-list span span{display:none}
}
@media (prefers-reduced-motion:reduce){.ebao-wheel .ebao-order{animation:none}.ebao-said{transition:none}}
`

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

/** Where the wheel's six buttons sit round its middle (px), for a page this size: an ellipse, wide on a phone held sideways. */
export function wheelSpots(width: number, height: number): { x: number; y: number }[] {
  const narrow = width < 620, x = narrow ? Math.min(118, width / 2 - 62) : Math.min(210, width / 2 - 80), y = Math.min(narrow ? 165 : 150, height / 2 - 42)
  // Top and bottom in the middle, two each side: clockwise from the top.
  return [[0, -1], [1, -0.5], [1, 0.5], [0, 1], [-1, 0.5], [-1, -0.5]].map(([a, b]) => ({ x: Math.round(a * x), y: Math.round(b * y) }))
}

export function createArmyOrdersUI(o: ArmyOrdersUIOptions): ArmyOrdersUI {
  const { army } = o, key = o.key === undefined ? 'KeyO' : o.key
  if (!document.getElementById('ebao-css')) {
    const s = document.createElement('style')
    s.id = 'ebao-css'
    s.textContent = CSS
    document.head.append(s)
  }
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = ''): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag)
    e.className = cls
    e.innerHTML = html
    if (e instanceof HTMLButtonElement) e.type = 'button'
    return e
  }
  const root = make('div', 'ebao-root')
  root.style.setProperty('--glow', hex(army.colors.glow))
  root.style.setProperty('--c', hex(army.colors.main))

  /** null: whoever the order usually sends */
  let squad: number | null = null
  let shown: 'wheel' | 'talk' | null = null
  let back: HTMLElement | null = null
  let gone = false

  const orderButtons: { order: ArmyOrderType; at: HTMLButtonElement }[] = []
  const orderButton = (order: ArmyOrderType, i: number, full: boolean): HTMLButtonElement => {
    const info = ARMY_ORDER_INFO[order]
    const b = make('button', 'ebao-order', full
      ? `${icon(ICON[order])}<span><b>${info.name}</b><span>${info.does}</span></span><kbd>${i + 1}</kbd>`
      : `${icon(ICON[order])}${info.name}<kbd>${i + 1}</kbd>`)
    b.addEventListener('click', () => give(order))
    orderButtons.push({ order, at: b })
    return b
  }
  const whoButtons: { squad: number | null; at: HTMLButtonElement }[] = []
  const who = (): HTMLDivElement => {
    const row = make('div', 'ebao-who')
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', 'Who the order is for')
    const names = army.squadNames
    ;[null, ...names.map((_, i) => i)].forEach((q) => {
      const b = make('button', '')
      b.textContent = q === null ? 'All' : names[q]
      b.addEventListener('click', () => {
        squad = q
        refresh()
      })
      whoButtons.push({ squad: q, at: b })
      row.append(b)
    })
    return row
  }

  // --- the round button
  const call = make('button', 'ebao-call', BANNER)
  call.setAttribute('aria-label', 'Army orders')
  call.title = key ? `Army orders (${key.replace(/^Key|^Digit/, '')})` : 'Army orders'
  call.addEventListener('click', () => open('wheel'))
  call.hidden = o.button === false

  // --- the wheel
  const wheelView = make('div', '')
  const veil = make('div', 'ebao-veil')
  veil.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    e.preventDefault()
    close()
  })
  const wheel = make('div', 'ebao-wheel')
  wheel.setAttribute('role', 'dialog')
  wheel.setAttribute('aria-label', 'Army orders')
  const around = ARMY_ORDERS.map((order, i) => orderButton(order, i, false))
  wheel.append(...around, who())
  wheelView.append(veil, wheel)
  wheelView.hidden = true

  // --- the captain
  const talkView = make('div', 'ebao-talk')
  talkView.setAttribute('role', 'dialog')
  const title = make('h2', '')
  title.textContent = `Captain ${army.captainName}`
  talkView.setAttribute('aria-label', title.textContent)
  const line = make('p', '')
  line.setAttribute('aria-live', 'polite')
  const list = make('div', 'ebao-list')
  list.append(...ARMY_ORDERS.map((order, i) => orderButton(order, i, true)))
  const foot = make('div', 'ebao-foot'), more = make('div', '')
  const plain = (text: string, run: () => void): HTMLButtonElement => {
    const b = make('button', 'ebao-plain')
    b.textContent = text
    b.addEventListener('click', run)
    return b
  }
  more.append(
    plain('Report', () => { line.textContent = army.report() }),
    plain('Stand down', () => {
      line.textContent = army.standDown(squad === null ? undefined : [squad]) || 'They are at their posts already, Commander.'
      refresh()
    }),
    plain('Leave', () => close()),
  )
  foot.append(who(), more)
  talkView.append(title, line, list, foot)
  talkView.hidden = true

  // --- subtitles
  const said = make('div', 'ebao-said')
  said.setAttribute('role', 'status')
  said.dataset.off = ''
  let saidTimer = 0
  const stopCallouts = army.onCallout((c: ArmyCallout) => {
    if (o.subtitles === false) return
    said.textContent = ''
    const name = document.createElement('b')
    name.textContent = c.speaker
    said.append(name, c.text)
    delete said.dataset.off
    window.clearTimeout(saidTimer)
    saidTimer = window.setTimeout(() => { said.dataset.off = '' }, 1600 + c.text.length * 48)
  })

  root.append(call, said, wheelView, talkView)
  ;(o.parent ?? document.body).append(root)

  function refresh(): void {
    const { squads } = army.status()
    for (const b of whoButtons) b.at.setAttribute('aria-pressed', String(b.squad === squad))
    for (const b of orderButtons) {
      // Lit where the order runs already for those chosen.
      const at = squads.filter((_, i) => squad === null || i === squad)
      b.at.setAttribute('aria-pressed', String(at.length > 0 && (ARMY_ORDER_INFO[b.order].who === 'escort' && squad === null ? at.some((s) => s.order === b.order) : at.every((s) => s.order === b.order))))
    }
  }

  function give(order: ArmyOrderType): void {
    const reply = army.issue(order, squad === null ? {} : { squads: [squad] })
    if (shown === 'talk') {
      line.textContent = reply.line
      refresh()
    } else close()
  }

  function lay(): void {
    // (on a narrow page the squads would lie under the side buttons: they go below the wheel)
    const spots = wheelSpots(root.clientWidth || innerWidth, root.clientHeight || innerHeight), narrow = (root.clientWidth || innerWidth) < 620
    around.forEach((b, i) => {
      b.style.setProperty('--x', `${spots[i].x}px`)
      b.style.setProperty('--y', `${spots[i].y}px`)
    })
    const row = wheel.querySelector<HTMLElement>('.ebao-who')!
    row.style.top = narrow ? `${spots[3].y + 74}px` : '0'
    row.style.maxWidth = narrow ? `${(root.clientWidth || innerWidth) - 24}px` : ''
  }

  function open(view: 'wheel' | 'talk'): void {
    if (gone || shown || (o.canOpen && !o.canOpen())) return
    shown = view
    squad = null
    back = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.dataset.open = view
    if (view === 'talk') line.textContent = army.beginTalk()
    lay()
    refresh()
    wheelView.hidden = view !== 'wheel'
    talkView.hidden = view !== 'talk'
    ;(view === 'wheel' ? around[0] : list.querySelector('button'))?.focus({ preventScroll: true })
    o.onToggle?.(true)
  }

  function close(): void {
    if (!shown) return
    if (shown === 'talk') army.endTalk()
    shown = null
    delete root.dataset.open
    wheelView.hidden = talkView.hidden = true
    // (a hidden button that keeps the focus would swallow the walker's keys)
    if (document.activeElement instanceof HTMLElement && root.contains(document.activeElement)) document.activeElement.blur()
    if (back && back !== document.body && back.isConnected && !root.contains(back)) back.focus({ preventScroll: true })
    back = null
    o.onToggle?.(false)
  }

  const onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const t = e.target
    if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
    if (!shown) {
      if (key !== null && e.code === key && !e.repeat && !(o.canOpen && !o.canOpen())) {
        e.preventDefault()
        e.stopImmediatePropagation()
        open('wheel')
      }
      return
    }
    const n = /^(?:Digit|Numpad)([1-6])$/.exec(e.code)
    if (e.code === 'Escape' || (e.code === key && !e.repeat)) close()
    else if (n && !e.repeat) give(ARMY_ORDERS[Number(n[1]) - 1])
    else {
      // The rest stays here (Tab and Enter work the buttons): the hero must not walk off meanwhile.
      e.stopImmediatePropagation()
      return
    }
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  window.addEventListener('keydown', onKey, true)
  const onSize = (): void => { if (shown) lay() }
  window.addEventListener('resize', onSize)
  for (const type of ['pointerdown', 'touchstart', 'wheel'] as const) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open: () => open('wheel'),
    talk: () => {
      if (shown === 'wheel') close()
      open('talk')
    },
    close,
    get isOpen() {
      return shown !== null
    },
    dispose() {
      if (gone) return
      close()
      gone = true
      stopCallouts()
      window.clearTimeout(saidTimer)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onSize)
      root.remove()
    },
  }
}
