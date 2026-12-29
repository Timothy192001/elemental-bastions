import { onTap } from '../clean-hud-orders/tap.ts'
import type { Army, Order, Shape } from './army.ts'

type Action = Order | Shape | 'volley'
const commands: readonly Action[] = ['charge', 'hold', 'left', 'right', 'gate', 'volley', 'rally', 'line', 'wedge', 'phalanx']
const names: Record<Action, string> = {
  charge: 'Charge', hold: 'Hold', left: 'Flank Left', right: 'Flank Right', gate: 'Focus Gate',
  volley: 'Volley Fire', rally: 'Rally', line: 'Line', wedge: 'Wedge', phalanx: 'Phalanx',
}
const details: Partial<Record<Action, string>> = { hold: 'Shield Wall', gate: '& Walls', rally: 'Regroup' }
const icons: Record<Action, string> = {
  charge: 'M5 19 18 6M8 5h11v11M3 13l5-5m3 13 5-5',
  hold: 'M4 5l8-3 8 3v7q0 6-8 10-8-4-8-10ZM12 4v15',
  left: 'M19 20v-6q0-7-7-7H4m5-5L4 7l5 5M5 20v-4',
  right: 'M5 20v-6q0-7 7-7h8m-5-5 5 5-5 5m4 8v-4',
  gate: 'M3 21V4h4v4h3V4h4v4h3V4h4v17H3m6 0v-6a3 3 0 0 1 6 0v6',
  volley: 'M3 15 14 4H9m5 0v5M6 20 20 6h-4m4 0v4M13 21l8-8',
  rally: 'M6 22V3q4-2 7 0t7 0v10q-4 2-7 0t-7 0M3 22h7',
  line: 'M2 9h3v3H2zm6 0h3v3H8zm6 0h3v3h-3zm6 0h2v3h-2z',
  wedge: 'M11 4h2v2h-2zM6 10h2v2H6zm10 0h2v2h-2zM1 16h2v2H1zm20 0h2v2h-2z',
  phalanx: 'M4 4h3v3H4zm6 0h3v3h-3zm6 0h3v3h-3zM4 11h3v3H4zm6 0h3v3h-3zm6 0h3v3h-3zM4 18h15',
}

const CSS = `
.ebod.ebat-army:not(.ebho-2) .ebod-tiles>:is([data-id],.ebho-order[data-order]){display:none!important}
.ebod.ebat-army.ebho-2 .ebod-tiles>.ebho-order[data-order]{display:flex!important;grid-column:span 2}
.ebod.ebat-army.ebho-2 .ebod-drawer{max-height:calc(100dvh - 122px - env(safe-area-inset-bottom));overflow-y:auto;overscroll-behavior:contain}
.ebod.ebat-army:not(.ebho-2) .ebod-drawer{grid-template-columns:repeat(12,minmax(0,1fr));gap:5px;
 width:min(364px,calc(100vw - var(--safe-l) - var(--safe-r)));padding:7px;background:linear-gradient(155deg,#242321,#131414 75%);border-color:#bb985e}
.ebod.ebat-army:not(.ebho-2) .ebod-tiles>:is(.ebat-btn,.ebho-more){
 grid-column:span 3;min-height:58px;padding:3px 1px;gap:2px;border-radius:9px}
.ebod.ebat-army:not(.ebho-2) .ebod-tiles>.ebho-more{order:1}
.ebod.ebat-army:not(.ebho-2) .ebod-tiles>.ebat-shape{grid-column:span 4;order:2;flex-direction:row;gap:6px;min-height:44px;color:#e0f1ef}
.ebod.ebat-army .ebat-shape svg{color:#8fd8d5}
.ebod.ebat-army .ebat-shape[aria-pressed=true]{border-color:#95e4cf;box-shadow:inset 0 0 0 1px #6fb8b5;background:#224844}
.ebod.ebat-army .ebod-note{order:3}
.ebod.ebat-army .ebat-btn b{font-size:12px}
.ebod.ebat-army .ebat-btn small{font-size:10px}
.ebod.ebat-army .ebat-btn:active{background:#79592b}
.ebod.ebat-army .ebod-open{max-width:116px}
.ebod.ebat-army .ebat-state{font-size:11px;display:block;white-space:nowrap}
.ebod.ebat-army .ebat-state:empty,.ebsg-root.ebod-full .ebat-state,.ebsg-root:not(.ebod-full) .ebat-army .ebod-open small{display:none}
.ebod.ebat-still .ebod-drawer{transition:none}
@media(orientation:landscape) and (max-height:500px){
 .ebod.ebat-army:not(.ebho-2) .ebod-tiles>:is(.ebat-btn,.ebho-more){min-height:44px;gap:1px;padding:1px}
 .ebod.ebat-army .ebat-btn svg{height:16px}
 .ebod.ebat-army .ebat-btn:has(small) svg{display:none}
}
`

// Keep the original opener, timeout, More page, squad controls and keyboard
// handlers. The two specialist orders remain available on the second page.
export class Drawer {
  private readonly root: HTMLElement
  private readonly army: Army
  private readonly opener: HTMLButtonElement
  private readonly state = document.createElement('span')
  private readonly note: HTMLElement
  private readonly buttons: HTMLButtonElement[] = []
  private readonly style = document.createElement('style')
  private order: Order | null = null
  private shape: Shape | null = null
  private wait = -1
  private still = false
  private active: boolean | null = null

  constructor(root: HTMLElement, army: Army) {
    this.root = root
    this.army = army
    this.opener = root.querySelector('.ebod-open')!
    this.note = root.querySelector('.ebod-note')!
    this.state.className = 'ebat-state'
    this.state.setAttribute('role', 'status')
    this.opener.querySelector('span')!.append(this.state)
    this.style.textContent = CSS
    document.head.append(this.style)
    const tiles = root.querySelector('.ebod-tiles')!
    for (const id of commands) {
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.tactic = id
      b.className = 'ebod-tile ebho-order ebat-btn' + (isShape(id) ? ' ebat-shape' : '')
      if (isShape(id)) b.setAttribute('aria-label', names[id] + ' formation')
      b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${icons[id]}"/></svg><b>${names[id]}</b>${details[id] ? '<small>' + details[id] + '</small>' : ''}`
      onTap(b, () => this.act(id))
      this.buttons.push(b)
      tiles.append(b)
    }
    this.update()
  }

  private act(id: Action): void {
    if (!this.active || this.opener.getAttribute('aria-expanded') !== 'true') return
    if (isShape(id)) {
      this.army.shape = id
      this.note.textContent = ''
      this.update()
      return
    }
    const why = id === 'volley' ? this.army.fire() : this.army.give(id)
    if (why) this.note.textContent = why
    else {
      this.update()
      this.opener.click()
    }
  }

  update(): void {
    const a = this.army
    const active = a.match.stage === 'outer'
    if (active !== this.active) {
      this.state.hidden = !active
      this.root.classList.toggle('ebat-army', active)
      for (let i = 0; i < this.buttons.length; i++) this.buttons[i].hidden = !active
      this.active = active
    }
    if (!active) return
    if (a.still !== this.still) this.root.classList.toggle('ebat-still', this.still = a.still)
    const wait = Math.ceil(a.reload)
    if (a.shape === this.shape && a.order === this.order && wait === this.wait) return
    const changed = a.shape !== this.shape || a.order !== this.order
    this.shape = a.shape
    this.order = a.order
    this.wait = wait
    this.state.textContent = a.volley > 0 ? 'Volley Fire' : names[a.order ?? a.shape]
    for (let j = 0; j < commands.length; j++) {
      const id = commands[j]
      const b = this.buttons[j]
      if (id === 'volley') {
        b.setAttribute('aria-disabled', String(wait > 0))
        b.querySelector('b')!.textContent = wait ? 'Volley · ' + wait + 's' : names[id]
      } else if (changed) b.setAttribute('aria-pressed', String(id === a.order || id === a.shape))
    }
  }

  dispose(): void {
    this.root.classList.remove('ebat-army', 'ebat-still')
    this.style.remove()
    this.state.remove()
    for (const b of this.buttons) b.remove()
  }
}

function isShape(id: Action): id is Shape {
  return id === 'line' || id === 'phalanx' || id === 'wedge'
}
