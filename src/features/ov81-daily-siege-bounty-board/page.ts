// What of it is on the page (`ebwb-`): one button inside the War Gate's dialogs and the campaign map, and a line of
// rewards on the bounty board. Nothing on any HUD: the button comes and goes with the dialog it stands in.
import { doorWords, payWords, type Tally } from './rules.ts'

const SCROLL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h11a2 2 0 0 1 2 2v11.5h-9V19a2 2 0 0 1-4 0zM9 7.5h7M9 11.5h7M6 21h11a2 2 0 0 0 2-2v-2.5"/></svg>'

const CSS = `
.ebwb-door{display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;font-variant-numeric:tabular-nums}
.ebwb-door svg{flex:none;width:18px;height:18px;fill:none;stroke:#ffd98a;stroke-width:1.7;stroke-linejoin:round;stroke-linecap:round}
.ebga-gate .ebwb-door{margin:8px 0 -6px 8px;padding:0 14px;border:1px solid rgba(255,217,138,.45);background:transparent;vertical-align:top}
.ebga-gate .ebwb-row{text-align:center}
.ebga-gate .ebwb-row .ebga-all{display:inline-block;margin:8px 8px -6px 0;vertical-align:top}
.ebwg-root .ebwb-door{padding:0 14px;border:1px solid rgba(255,217,138,.45);background:transparent}
.ebsc-root .ebsc-head .ebwb-door{padding:4px 12px;border-color:rgba(255,217,138,.45)}
.ebwb-door.ebwb-ready.ebwb-ready{border-color:#ffd98a;background:#ffd98a;color:#241a0c}
.ebwb-door.ebwb-ready svg{stroke:#241a0c}
.ebwb-pay{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px clamp(8px,1.2vw,16px);margin:0 0 clamp(8px,1.8vh,16px)}
.ebwb-pay div{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;min-width:0}
.ebwb-pay dt{color:#d3c7ac;font-size:13px;line-height:1.35}
.ebwb-pay dd{margin:0;font-size:14px;line-height:1.35;font-weight:600;font-variant-numeric:tabular-nums}
.ebwb-pay .ebwb-now dd{color:#ffd98a}
@media (max-width:640px){.ebwb-pay div{display:block}}
`

export function addStyles(): () => void {
  const s = document.createElement('style')
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

/** The one button, wherever it stands: the popup is made anew each time, the full gate is kept, the map is a station. */
export class Door {
  readonly button = document.createElement('button')
  private readonly words = document.createElement('span')
  private card: Element | null = null

  constructor(press: () => void) {
    const { button } = this
    button.type = 'button'
    button.className = 'ebwb-door'
    button.innerHTML = `${SCROLL}<span>Bounties</span>`
    button.append(this.words)
    button.addEventListener('click', press)
  }

  /** Beside "All siege options", across from Attack's title (as the stances are from Defend's), or before the map's buttons. */
  put(host: Element): void {
    this.remove()
    const { button } = this
    const all = host.querySelector('.ebga-all')
    if (all) {
      all.after(button)
      this.card = all.parentElement
      this.card?.classList.add('ebwb-row')
      return
    }
    const title = host.querySelector('.ebwg-attack .ebwg-top')
    if (title) title.append(button)
    else host.querySelector('.ebsc-head [data-do="view"]')?.before(button)
  }

  draw(t: Tally): void {
    const { text, spoken } = doorWords(t)
    this.words.textContent = text
    this.button.setAttribute('aria-label', spoken)
    this.button.classList.toggle('ebwb-ready', t.ready > 0)
  }

  remove(): void {
    this.button.remove()
    this.card?.classList.remove('ebwb-row')
    this.card = null
  }
}

/** What the day has paid and still pays, under the board's own head. It goes with the board. */
export class PayLine {
  private readonly cells: HTMLElement[]

  constructor(board: Element) {
    const list = document.createElement('dl')
    list.className = 'ebwb-pay'
    this.cells = ['Collected today', 'Ready to collect', 'Still to earn'].map((name, i) => {
      const cell = document.createElement('div')
      if (i === 1) cell.className = 'ebwb-now'
      const dt = document.createElement('dt')
      dt.textContent = name
      const dd = document.createElement('dd')
      cell.append(dt, dd)
      list.append(cell)
      return dd
    })
    board.querySelector('.ebdb-head')?.after(list)
  }

  draw(t: Tally): void {
    const said = [payWords(t.collected) || 'Nothing yet', payWords(t.waiting) || 'Nothing now', payWords(t.open) || 'All done']
    this.cells.forEach((c, i) => { c.textContent = said[i] })
  }
}
