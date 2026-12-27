// What of it is on the page (`ebcm-`): one button in the head of the War Gate (its popup and its full screen), and on the
// summary of a campaign siege one line and one button. Nothing on any HUD: they come and go with what they stand in.
import type { WayOn } from './rules.ts'

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/></svg>'

const CSS = `
.ebcm-map{display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;font-variant-numeric:tabular-nums}
.ebcm-map svg{flex:none;width:17px;height:17px;fill:#ffd166}
.ebga-gate .ebcm-map{margin-left:auto;padding:0 12px;border:1px solid rgba(255,209,102,.6);background:transparent}
.ebwg-root .ebcm-map{border-color:rgba(255,209,102,.6)}
.ebcf-card .ebcm-news{margin-top:8px;color:#ffd76a;font-weight:600;text-wrap:pretty}
.ebcf-acts .ebcm-next{border-color:#e2b84a}
/* (the full gate's head also holds the relics' line and the saved armies: on a phone the star has to do) */
@media (max-width:900px){.ebwg-root .ebcm-map span{display:none}}
@media (max-width:480px){.ebcm-map span{display:none}.ebwg-root .ebcm-map{padding:0 10px}.ebwg-root .ebcm-head h2{font-size:20px}}
`

/** A press this soon (ms) after the summary came up was still meant for the fight. */
export const EARLY = 450

function button(cls: string, press: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = cls
  b.addEventListener('click', press)
  return b
}

export function addStyles(): () => void {
  const s = document.createElement('style')
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

/** The button in the gate's head. One for both gates: the popup is made anew each time, the full screen is kept. */
export class GateDoor {
  private readonly button: HTMLButtonElement
  private head: Element | null = null

  constructor(press: () => void) {
    this.button = button('ebcm-map', press)
  }

  put(host: Element, t: { text: string; spoken: string }): void {
    const { button } = this
    const popup = host.matches('.ebga-gate')
    // (the full gate dresses its head's buttons by the class of its own "Back")
    button.classList.toggle('ebwg-cancel', !popup)
    button.innerHTML = `<span>Campaign</span>${STAR}${t.text}`
    button.setAttribute('aria-label', t.spoken)
    host.querySelector(popup ? '.ebga-x' : '.ebwg-cancel:not(.ebcm-map)')?.before(button)
    this.head = button.parentElement
    this.head?.classList.add('ebcm-head')
  }

  remove(): void {
    this.button.remove()
    this.head?.classList.remove('ebcm-head')
    this.head = null
  }
}

/** On the summary (`campaign-flow`'s card). They go when it goes. */
export function putWayOn(card: Element, way: WayOn, name: string, go: () => void): void {
  if (way.news) {
    const p = document.createElement('p')
    p.className = 'ebcm-news'
    p.setAttribute('role', 'status')
    p.textContent = way.news
    card.querySelector('.ebcf-stars')?.after(p)
  }
  const at = performance.now()
  const b = button('ebcm-next', () => {
    if (performance.now() - at > EARLY) go()
  })
  b.textContent = way.label
  b.setAttribute('aria-label', `${way.label}: ${name}`)
  card.querySelector('.ebcf-home')?.after(b)
}
