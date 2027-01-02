import { onTap } from '../clean-hud-orders/tap.ts'
import type { Field } from './field.ts'
import type { Sector, Tactic } from './ranks.ts'

const css = `
/* The touch HUD scales the whole tray slightly. Leave room for the
   longest name and for a 44 px target after that scale. */
body.eb-phone.ebsc-on .ebod.ebod-siege.ebmm-on:not(.ebho-2) .ebod-drawer{
 width:min(352px,calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right)))}
body.eb-phone.ebsc-on .ebod.ebod-siege.ebmm-on:not(.ebho-2) .ebod-tiles>:is(.ebho-order,.ebho-more){
 min-height:47px}
body.eb-phone.ebsc-on .ebod.ebod-siege.ebmm-on .ebmm-btn b{font-size:11px;letter-spacing:0}
.ebod.ebmm-on:not(.ebho-2) .ebod-tiles>.ebmm-btn{grid-column:span 3;min-height:44px;padding:2px 0;gap:2px}
.ebod.ebmm-on .ebmm-btn b{font-size:11px}
.ebod.ebmm-on .ebmm-btn svg{height:17px;color:#f4d18c}
.ebod.ebmm-on .ebmm-btn[aria-pressed=true]{background:#584022;border-color:#f4d18c}
.ebod.ebmm-on:not(.ebho-2) .ebod-drawer{max-height:calc(100dvh - 120px - env(safe-area-inset-bottom));overflow-y:auto;overscroll-behavior:contain}
.ebod.ebmm-on:not(.ebho-2) .ebod-tiles>.ebmm-btn{order:1}
.ebod.ebmm-on.ebmm-select:not(.ebho-2) .ebod-tiles>.ebmm-btn{background:#25423e;border-color:#9dd8c8}
`
const names = ['Advance', 'Concentrate', 'Pincer', 'Reserve']
const icons = ['M5 15l7-7 7 7M5 21l7-7 7 7', 'M2 19l10-12 10 12M12 7v14M7 7h10', 'M9 20Q-2 10 9 5H5M9 5v5M15 20Q26 10 15 5h4M15 5v5', 'M4 5h4m2 0h4m2 0h4M4 10h4m2 0h4m2 0h4M9 18h6']
const orders: Tactic[] = ['advance', 'concentrate', 'pincer', 'reserve']
const directions = ['Left', 'Centre', 'Right', 'Back']
const sectors: Sector[] = [1, 0, 2]

export class Orders {
  private readonly root: HTMLElement
  private readonly field: Field
  private readonly opener: HTMLElement
  private readonly note: HTMLElement
  private readonly buttons: HTMLButtonElement[] = []
  private readonly style = document.createElement('style')
  private selecting = false
  private last = ''

  constructor(root: HTMLElement, field: Field) {
    this.field = field
    this.root = root
    this.opener = root.querySelector('.ebod-open')!
    this.note = root.querySelector('.ebod-note')!
    const tiles = root.querySelector('.ebod-tiles')!
    this.style.textContent = css
    document.head.append(this.style)
    root.classList.add('ebmm-on')
    for (let i = 0; i < 4; i++) {
      const b = document.createElement('button')
      b.className = 'ebod-tile ebho-order ebmm-btn'
      b.type = 'button'
      b.dataset.march = orders[i]
      b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="' + icons[i] + '"/></svg><b>' + names[i] + '</b>'
      this.buttons.push(b)
      tiles.append(b)
      onTap(b, () => this.act(i))
    }
  }

  private select(on: boolean): void {
    this.selecting = on
    this.root.classList.toggle('ebmm-select', on)
    this.note.textContent = on ? 'Concentrate on which sector?' : ''
    for (let i = 0; i < 4; i++) {
      const b = this.buttons[i]
      b.querySelector('b')!.textContent = on ? directions[i] : names[i]
      b.querySelector('svg')!.style.display = on ? 'none' : ''
    }
  }

  private act(i: number): void {
    if (this.opener.getAttribute('aria-expanded') !== 'true') return
    if (!this.selecting && i === 1) return this.select(true)
    if (this.selecting && i === 3) return this.select(false)
    const why = this.selecting ? this.field.give('concentrate', sectors[i]) : this.field.give(orders[i])
    if (why) this.note.textContent = why
    else {
      this.select(false)
      this.opener.click()
    }
  }

  update(): void {
    if (this.selecting && this.opener.getAttribute('aria-expanded') !== 'true') this.select(false)
    const order = this.field.ranks.order
    if (this.last === order) return
    this.last = order
    for (let i = 0; i < 4; i++) this.buttons[i].setAttribute('aria-pressed', String(orders[i] === order))
  }

  dispose(): void {
    this.root.classList.remove('ebmm-on', 'ebmm-select')
    this.style.remove()
    for (const b of this.buttons) b.remove()
  }
}
