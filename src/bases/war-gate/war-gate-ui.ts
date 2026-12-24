// The Front War Gate's overlay (prefix ebwg-): Attack Enemy Base or Defend Your Base. Rules in war-gate.ts.
import {
  GateSession, STANCES, STANCE_IDS, attackReadiness, count, defenseReadiness, gateKey, matchPlan, share, trophyLine,
  type GateCallbacks, type GateStatus, type Readiness, type StanceId,
} from './war-gate.ts'

export interface WarGateProps extends GateCallbacks {
  /** Where the overlay goes; the page's body by default. */
  parent?: HTMLElement
}

export interface WarGate {
  /** `stance` is the one shown first; otherwise the last one looked at. */
  open(status: GateStatus, stance?: StanceId): void
  /** New numbers while it is open (a turret repaired, a new wait estimate). */
  update(status: GateStatus): void
  /** Closes without choosing. */
  close(): void
  readonly isOpen: boolean
  readonly stance: StanceId
  /** Takes the overlay off the page for good. */
  destroy(): void
}

const CSS = `
.ebwg-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:clamp(6px,2vh,20px);
  overflow:auto;overscroll-behavior:contain;touch-action:pan-y;
  padding:max(10px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;font:400 clamp(13px,1.3vw,17px)/1.3 "Avenir Next","Segoe UI",sans-serif;background:#14110e;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebwg-root *{box-sizing:border-box}
.ebwg-root[hidden]{display:none}
.ebwg-head,.ebwg-body{width:100%;max-width:1120px;margin:0 auto}
.ebwg-head{display:flex;flex:none;align-items:center;justify-content:space-between;gap:16px}
.ebwg-head h2,.ebwg-side h3{margin:0;font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600;line-height:1.15}
.ebwg-head h2{font-size:clamp(20px,3.4vh,34px)}
.ebwg-body{display:grid;flex:0 1 600px;grid-template-columns:1fr 1fr;gap:clamp(10px,1.6vw,22px);min-height:304px}
.ebwg-side{display:flex;flex-direction:column;gap:clamp(6px,1.8vh,16px);min-width:0;padding:clamp(10px,2.4vh,24px) clamp(12px,1.9vw,26px);
  border-radius:12px;background:linear-gradient(color-mix(in srgb,var(--c) 17%,#1b1713),#1b1713 75%)}
.ebwg-attack{--c:#f0733f}
.ebwg-defend{--c:#7db8e0}
.ebwg-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px;min-height:44px}
.ebwg-side h3{font-size:clamp(17px,2vw,27px)}
.ebwg-side[data-level=low] h3{color:#ffd166}
.ebwg-side[data-level=blocked] h3{color:#ff9c8a}
.ebwg-stances{display:flex;gap:6px}
.ebwg-root button{min-height:44px;border-radius:10px;font:600 14px/1.1 "Avenir Next","Segoe UI",sans-serif;color:inherit;cursor:pointer;touch-action:manipulation}
.ebwg-root .ebwg-stance{padding:0 11px;border:1px solid color-mix(in srgb,var(--c) 40%,transparent);background:transparent}
.ebwg-root .ebwg-stance[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 30%,#1b1713)}
.ebwg-scene{display:grid;flex:1 1 0;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:12px;min-height:74px}
.ebwg-scene svg{display:block;width:100%;height:100%;min-height:0;max-height:210px;color:var(--c)}
.ebwg-scene p{margin:0;color:#d3c7ac;text-wrap:pretty}
.ebwg-facts{display:grid;gap:clamp(3px,1vh,10px);margin:0}
.ebwg-facts div{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.ebwg-facts dt{color:#d3c7ac}
.ebwg-facts dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.ebwg-root .ebwg-go{flex:none;width:100%;min-height:clamp(52px,8.6vh,72px);border:0;background:var(--c);color:#14110e;font-size:clamp(18px,1.9vw,24px);font-weight:700}
.ebwg-root .ebwg-go:hover:enabled{filter:brightness(1.1)}
.ebwg-root .ebwg-go:active:enabled{transform:translateY(1px)}
.ebwg-root .ebwg-go:disabled{background:#3a332b;color:#b9ad93;cursor:default}
.ebwg-root .ebwg-cancel{flex:none;padding:0 18px;border:1px solid rgba(243,230,200,.35);background:transparent;font-size:16px}
.ebwg-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
@media (min-width:901px) and (min-height:561px){
  .ebwg-top{flex-direction:column;align-items:stretch;justify-content:flex-start;min-height:92px}
  .ebwg-root .ebwg-stance{flex:1;font-size:16px}
  .ebwg-scene{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
  .ebwg-scene p{min-height:2.6em}
}
@media (orientation:portrait) and (max-width:700px){
  .ebwg-root{justify-content:flex-start}
  .ebwg-body{flex:none;grid-template-columns:minmax(0,1fr)}
  .ebwg-scene{flex:none}
}
`

function addStyles(): void {
  if (document.getElementById('ebwg-css')) return
  const s = document.createElement('style')
  s.id = 'ebwg-css'
  s.textContent = CSS
  document.head.append(s)
}

// Small side-on drawings. Your side is in the panel's colour, the other side in grey.
const FOE = '#8d8373'
const fighters = (xs: number[], y: number, color: string): string =>
  xs.map((x) => `<path fill="${color}" d="M${x - 4} ${y}l1.5-13h5l1.5 13z"/><circle cx="${x}" cy="${y - 16.5}" r="3.6" fill="${color}"/>`).join('')

/** The wall on the right, its gate barred or open. */
function wall(color: string, open: boolean): string {
  const door = open
    ? '<path d="M149 86V60a11 11 0 0 1 22 0v26z" fill="#14110e"/>'
    : `<path d="M149 86V60a11 11 0 0 1 22 0v26z" fill="#14110e"/><path d="M154 86V52M160 86V49M166 86V52M149 64h22M149 75h22" stroke="${color}" stroke-width="2"/>`
  return `<path fill="${color}" fill-opacity=".55" d="M136 86V39h3v-5h6v5h6v-5h6v5h6v-5h6v5h6v-5h6v5h3v47z"/>`
    + `<path fill="${color}" fill-opacity=".8" d="M118 86V24h4v5h5v-5h5v5h4v57zM184 86V24h4v5h5v-5h5v5h4v57z"/>${door}`
}

const scene = (inner: string): string =>
  `<svg viewBox="0 0 210 92" aria-hidden="true">${inner}<path d="M4 87.5H206" stroke="#6b6151" stroke-width="2" stroke-linecap="round"/></svg>`

const ATTACK_SCENE = scene(
  wall(FOE, false) + fighters([14, 28, 42], 86, 'currentColor')
  + '<path d="M56 70h44l9 5-9 5H56z" fill="currentColor"/><g fill="none" stroke="currentColor" stroke-width="3"><circle cx="67" cy="82" r="4"/><circle cx="92" cy="82" r="4"/></g>',
)
const STANCE_SCENE: Record<StanceId, string> = {
  sally: scene(wall('currentColor', true) + fighters([12, 26, 40], 86, FOE) + fighters([76, 90, 104], 86, 'currentColor')
    + '<path d="M68 62H52m6-5-6 5 6 5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'),
  lockdown: scene(wall('currentColor', false) + fighters([12, 26, 40], 86, FOE) + fighters([146, 160, 174], 38, 'currentColor')
    + '<path d="M120 23v-8h12v8zM121 18l-13-3" fill="currentColor" stroke="currentColor" stroke-width="3"/><path d="M102 18Q70 24 50 58" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="5 6"/>'),
}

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

/** One of the two choices: how ready it is, a picture with a sentence, the numbers, and the button. */
function makeSide(cls: string, facts: string[], goText: string, onGo: () => void) {
  const el = make('section', `ebwg-side ${cls}`)
  el.setAttribute('aria-label', goText)
  const top = make('div', 'ebwg-top')
  const title = make('h3')
  top.append(title)
  const pic = make('div', 'ebwg-scene')
  const art = make('div')
  art.style.cssText = 'height:100%;min-height:0'
  const text = make('p')
  pic.append(art, text)
  const list = make('dl', 'ebwg-facts')
  const values = facts.map((name) => {
    const row = make('div')
    const dd = make('dd')
    row.append(make('dt', '', name), dd)
    list.append(row)
    return dd
  })
  const go = makeButton('ebwg-go', goText, onGo)
  el.append(top, pic, list, go)
  return {
    el, top, art, text, go,
    show(ready: Readiness, numbers: string[]): void {
      el.dataset.level = ready.level
      title.textContent = ready.title
      go.disabled = ready.level === 'blocked'
      values.forEach((dd, i) => { dd.textContent = numbers[i] })
    },
  }
}

export function createWarGate(props: WarGateProps): WarGate {
  addStyles()
  let session: GateSession | null = null
  let stance: StanceId = 'lockdown'
  let returnFocus: HTMLElement | null = null

  const root = make('div', 'ebwg-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Front War Gate')

  const head = make('div', 'ebwg-head')
  const cancel = makeButton('ebwg-cancel', 'Back', () => { session?.cancel() })
  head.append(make('h2', '', 'Front War Gate'), cancel)

  const attack = makeSide('ebwg-attack', ['Squad', 'Trophies, win / lose', 'Wait for a rival'], 'Attack Enemy Base', () => { session?.attack() })
  attack.art.innerHTML = ATTACK_SCENE

  const defend = makeSide('ebwg-defend', ['Walls', 'Turrets'], 'Defend Your Base', () => { session?.defend() })
  const stances = make('div', 'ebwg-stances')
  stances.setAttribute('role', 'group')
  stances.setAttribute('aria-label', 'Defence stance')
  const stanceButtons = STANCE_IDS.map((id) => {
    const b = makeButton('ebwg-stance', STANCES[id].name, () => pickStance(id))
    stances.append(b)
    return b
  })
  defend.top.append(stances)

  const body = make('div', 'ebwg-body')
  body.append(attack.el, defend.el)
  root.append(head, body)
  ;(props.parent ?? document.body).append(root)

  function pickStance(id: StanceId): void {
    stance = id
    if (session) session.stance = id
    STANCE_IDS.forEach((s, i) => stanceButtons[i].setAttribute('aria-pressed', String(s === id)))
    defend.art.innerHTML = STANCE_SCENE[id]
    defend.text.textContent = STANCES[id].text
  }

  function show({ attack: a, defense: d }: GateStatus): void {
    const plan = matchPlan(a)
    attack.show(attackReadiness(a), [`${count(a.squadReady)} of ${count(a.squadSize)} ready`, trophyLine(a), plan.wait])
    attack.text.textContent = plan.note
    defend.show(defenseReadiness(d), [`${Math.round(share(d.walls) * 100)}%`, `${count(d.turretsReady)} of ${count(d.turretsTotal)} ready`])
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.key === 'Tab') return trapTab(e)
    // a key still down from opening the gate must not choose
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) return e.preventDefault()
    const act = gateKey(e.key)
    if (!act) return
    e.preventDefault()
    if (act === 'cancel') session?.cancel()
    else if (act === 'to-attack' && !attack.go.disabled) attack.go.focus()
    else defend.go.focus()
  }

  function trapTab(e: KeyboardEvent): void {
    const stops = [cancel, attack.go, ...stanceButtons, defend.go].filter((b) => !b.disabled)
    const at = stops.indexOf(document.activeElement as HTMLButtonElement)
    e.preventDefault()
    stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
  }

  function shut(): void {
    session = null
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open(status, first) {
      if (session) return
      session = new GateSession(status, props, first ?? stance, shut)
      pickStance(session.stance)
      show(status)
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      root.hidden = false
      root.scrollTop = 0
      window.addEventListener('keydown', onKey, true)
      ;(attack.go.disabled ? defend.go : attack.go).focus({ preventScroll: true })
    },
    update(status) {
      if (!session) return
      session.status = status
      const had = document.activeElement === attack.go
      show(status)
      if (had && attack.go.disabled) defend.go.focus({ preventScroll: true })
    },
    close() { session?.cancel() },
    get isOpen() { return !!session },
    get stance() { return stance },
    destroy() {
      if (session) shut()
      root.remove()
    },
  }
}
