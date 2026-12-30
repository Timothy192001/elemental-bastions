import { colors, names, sides, type Action, type Orders } from './orders.ts'

type Tap = (button: HTMLElement, action: () => void) => void
const inputs: Record<string, { onTap?: Tap }> = import.meta.env
  ? import.meta.glob<{ onTap?: Tap }>('../clean-hud-orders/tap.ts', { eager: true })
  : {}
const tap: Tap = inputs['../clean-hud-orders/tap.ts']?.onTap ?? ((button, act) => {
  button.addEventListener('pointerup', act)
  button.addEventListener('click', e => { if (!e.detail) act() })
})

const CSS = `
.ebod.eblo-on .ebod-tiles>:is([data-tactic=left],[data-tactic=right],[data-tactic=gate]){display:none!important}
.ebod.eblo-on:not(.ebat-army) .ebod-tiles>[data-id=flank]{display:none!important}
.ebod.eblo-on.ebat-army .ebod-tiles>.eblo-open{grid-column:span 9;order:1;flex-direction:column;gap:3px;background:linear-gradient(105deg,#463524,#30271c);border-color:#b68d53}
.ebod.eblo-on .ebod-tiles>.eblo-open{min-height:44px!important;padding:2px;gap:2px;color:#ffdf9c}
.eblo-open span{font-size:11px;color:#faf1d9;white-space:nowrap}
.ebod.eblo-on.ebat-army .eblo-open::after{content:'›';position:absolute;right:8px;font-size:18px}
.ebod.eblo-on:not(.ebat-army) .eblo-open span{display:none}
.ebod.eblo-on.eblo-page:not(.ebho-2) .ebod-tiles>:not(.eblo-grid),
.ebod.eblo-on:not(.eblo-page) .ebod-tiles>.eblo-grid{display:none!important}
.ebod.eblo-on .ebod-tiles>.eblo-grid{grid-column:1/-1;display:grid;gap:5px;min-height:0;padding:0!important}
.eblo-grid>div{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:4px}
.ebod.eblo-on .eblo-grid button{height:44px;min-height:44px!important;gap:2px;padding:0 1px;border-radius:8px;font-size:12px}
.ebod.eblo-on .eblo-grid button:active{background:#79592b}
.ebod.eblo-on .eblo-grid button:disabled{opacity:.42}
.eblo-grid button span{font-size:11px;color:var(--eblo-tint,#c8bcaa)}
.ebod.eblo-on .eblo-grid button[aria-pressed=true]{border-color:#ffdc90;background:#553e21;box-shadow:inset 0 0 0 1px #c79953}
.ebod.eblo-on .eblo-grid [data-lane]{border-bottom:2px solid var(--eblo-tint);background:linear-gradient(#242424,#33302b)}
.ebod.eblo-on .eblo-grid [data-lane] strong{color:var(--eblo-tint);font-size:13px}
.ebod.eblo-on .eblo-grid [data-lane][aria-pressed=true]{border-color:var(--eblo-tint);box-shadow:inset 0 0 0 1px var(--eblo-tint);background:#142727}
.ebod.eblo-on .eblo-grid .eblo-back{color:#ffdf9c;border-style:dashed}
.ebod.eblo-on.eblo-page .ebod-note:not(:empty){order:-1;height:14px;text-align:center}
.eblo-page .ebod-drawer:has(.ebod-note:not(:empty)) .ebaw{display:none}
`

export class Drawer {
  readonly root: HTMLElement
  private readonly orders: Orders
  private readonly style = document.createElement('style')
  private readonly grid = document.createElement('div')
  private readonly open = document.createElement('button')
  private readonly choices: HTMLButtonElement[] = []
  private readonly lanes: HTMLButtonElement[] = []
  private readonly drawer: HTMLElement
  private readonly note: HTMLElement
  private selected = ''
  private page = false
  private revision = -1

  constructor(root: HTMLElement, orders: Orders) {
    this.root = root
    this.orders = orders
    this.drawer = root.querySelector('.ebod-drawer')!
    this.note = root.querySelector('.ebod-note')!
    this.style.textContent = CSS
    document.head.append(this.style)
    this.open.type = 'button'
    this.open.className = 'eblo-open ebod-tile ebho-order'
    this.open.innerHTML = '<b>Squad lanes</b><span>Left · Center · Right · Gate</span>'
    tap(this.open, () => this.show(true))
    this.grid.className = 'eblo-grid ebho-order'
    const pick = document.createElement('div')
    const send = document.createElement('div')
    const tactics = document.createElement('div')
    this.grid.append(pick, send, tactics)
    const button = (row: HTMLElement, label: string, act: () => void) => {
      const b = document.createElement('button')
      b.className = 'ebod-tile'
      b.type = 'button'
      b.innerHTML = label
      tap(b, act)
      row.append(b)
      return b
    }
    for (let i = 0; i <= orders.parties.length; i++) {
      const b = button(pick, '<strong></strong><span></span>', () => {
        this.selected = b.dataset.squad!
        this.note.textContent = ''
        this.paint()
      })
      this.choices.push(b)
    }
    for (const side of sides) {
      const hint = side === 'center' ? 'Secure' : side === 'gate' ? 'Storm' : 'Flank'
      const b = button(send, '<strong>' + names[side] + '</strong><span>' + hint + '</span>', () => this.give(side))
      b.style.setProperty('--eblo-tint', colors[side])
      b.dataset.lane = side
      this.lanes.push(b)
    }
    button(tactics, '‹ Back', () => this.show(false)).classList.add('eblo-back')
    for (const act of ['charge', 'hold', 'rally'] as const) {
      button(tactics, names[act], () => this.give(act)).dataset.maneuver = act
    }
    root.querySelector('.ebod-tiles')!.append(this.open, this.grid)
    root.classList.add('eblo-on')
  }

  private show(on: boolean): void {
    this.page = on
    this.root.classList.toggle('eblo-page', on)
    this.selected = ''
    this.note.textContent = ''
    if (on) this.paint()
  }

  private give(act: Action): void {
    if (!this.page || this.drawer.hidden) return
    const why = this.orders.give(act, this.selected)
    this.note.textContent = why ?? ''
    this.paint()
  }

  private paint(): void {
    const parties = this.orders.parties
    this.revision = this.orders.revision
    let common = ''
    let count = 0
    for (let i = 0; i < parties.length; i++) {
      const p = parties[i], b = this.choices[i + 1]
      b.disabled = !p.id
      b.dataset.squad = p.id
      b.firstElementChild!.textContent = p.id ? 'Sq ' + p.number : '—'
      const label = p.lane ? names[p.lane] : p.action ? names[p.action] : 'Free'
      b.lastElementChild!.textContent = p.id ? label : ''
      b.style.setProperty('--eblo-tint', p.lane ? colors[p.lane] : '')
      b.setAttribute('aria-label', p.id ? 'Squad ' + p.number + ', ' + label : 'No squad')
      b.setAttribute('aria-pressed', String(!!p.id && p.id === this.selected))
      if (p.id && (!this.selected || p.id === this.selected)) {
        if (!count++) common = p.lane ?? ''
        else if (p.lane !== common) common = ''
      }
    }
    const all = this.choices[0]
    all.dataset.squad = ''
    all.firstElementChild!.textContent = 'All'
    all.lastElementChild!.textContent = 'Squads'
    all.setAttribute('aria-pressed', String(!this.selected))
    for (const b of this.lanes) b.setAttribute('aria-pressed', String(b.dataset.lane === common))
  }

  update(): void {
    if (!this.page) return
    if (this.drawer.hidden || this.root.classList.contains('ebho-2')) this.show(false)
    else if (this.revision !== this.orders.revision) this.paint()
  }

  dispose(): void {
    this.root.classList.remove('eblo-on', 'eblo-page')
    this.style.remove()
    this.open.remove()
    this.grid.remove()
  }
}
