// What of it is on the page (`ebrl-`): one line in the War Gate, in its popup and on its full screen, and one on the end
// card of a siege that brought a relic. Lines only: no button, nothing on any HUD, and they go with what they stand in.
import type { Relic } from './rules.ts'
import { summary, wonLine } from './rules.ts'

const CSS = `
.ebrl-gate{margin:0;color:#d3c7ac;font:400 13px/1.3 "Avenir Next","Segoe UI",sans-serif;text-align:left;text-wrap:pretty}
.ebrl-gate b{color:#ffd98a;font-weight:600}
.ebga-card .ebrl-gate{margin-top:10px}
.ebga-card .ebsr+.ebrl-gate{margin-top:0}
.ebwg-head .ebrl-gate{flex:1 1 0;min-width:0}
#end .ebrl-won{margin:6px 0 10px;font-size:13px}
:is(#end,.ebcf-card,.ebcw-end) .ebrl-won{color:#ffd98a!important;font-weight:600!important}
@media (max-width:600px){.ebwg-head:has(.ebrl-gate){flex-wrap:wrap}.ebwg-head .ebrl-gate{order:1;flex-basis:100%}}
`

export class Words {
  private readonly style = document.createElement('style')
  private readonly line = document.createElement('p')
  // (live lists: the full gate is made once, the popup each time)
  private readonly gates = document.getElementsByClassName('ebwg-root') as HTMLCollectionOf<HTMLElement>
  private readonly popups = document.getElementsByClassName('ebga-gate') as HTMLCollectionOf<HTMLElement>
  private readonly relics: () => Relic[]
  private host: HTMLElement | null = null
  private readonly banners = document.getElementsByClassName('ebcf-card') as HTMLCollectionOf<HTMLElement>
  /** won in the fight that is over */
  private news: Relic | null = null
  private said: HTMLElement | null = null
  /** what it stands under */
  private under: Element | null = null

  constructor(relics: () => Relic[]) {
    this.relics = relics
    this.style.textContent = CSS
    document.head.append(this.style)
    this.line.className = 'ebrl-gate'
  }

  tell(r: Relic): void {
    this.hush()
    this.news = r
  }

  /** Every frame in which a gate or an end card can be up. Touches the page only when one has come or gone. */
  update(): void {
    const gate = this.gates.length && !this.gates[0].hidden ? this.gates[0] : null
    const host = this.popups.length ? this.popups[0] : gate
    if (host !== this.host) {
      this.host = host
      this.put(host)
    }
    if (this.news) this.say(this.news)
  }

  private put(host: HTMLElement | null): void {
    this.line.remove()
    if (!host) return
    const { count, text } = summary(this.relics())
    const b = document.createElement('b')
    b.textContent = `${count}. `
    this.line.replaceChildren(b, text)
    const title = host.querySelector('.ebwg-head h2')
    if (title) title.after(this.line)
    else host.querySelector('.ebga-all')?.before(this.line)
  }

  /** Under the first words of the end card that is on top. The campaign lays its own over the match's, and the raid's score
   *  takes the place of the plain card: the line goes along. */
  private say(r: Relic): void {
    const under = this.card()
    if (!under || (under === this.under && this.said?.isConnected)) return
    this.under = under
    if (!this.said) {
      this.said = document.createElement('p')
      this.said.className = 'ebrl-won'
      this.said.setAttribute('role', 'status')
      this.said.textContent = wonLine(r)
    }
    under.after(this.said)
  }

  private card(): Element | null {
    if (this.banners.length) return this.banners[0].querySelector('p')
    const end = document.getElementById('end')
    if (end && !end.hidden) return end.querySelector('#ebst-end') ?? end.querySelector('#endbody')
    return document.querySelector('.ebcw-end:not([hidden]) h3 ~ p:not(.ebrl-won)')
  }

  /** The next fight, or another screen. */
  hush(): void {
    this.news = null
    this.said?.remove()
    this.said = this.under = null
  }

  dispose(): void {
    this.hush()
    this.line.remove()
    this.style.remove()
  }
}
