// Injects crisp match-summary stats into the existing Victory/Defeat result screen
// (#end .sheet for Arena/Stand/Conquest/Assault, and .ebcw-end for City Siege/Defend).
// Adds zero permanent HUD buttons during active gameplay.
import { buildSummaryRows, type MatchLedger } from './rules.ts'

const SUMMARY_CLASS = 'ebbc-summary'

function createSummaryElement(doc: Document, ledger: MatchLedger): HTMLElement {
  const section = doc.createElement('section')
  section.className = SUMMARY_CLASS
  section.setAttribute('aria-label', 'Battle summary')

  const head = doc.createElement('div')
  head.className = 'ebbc-summary-head'
  const title = doc.createElement('span')
  title.textContent = 'Battle summary'
  head.appendChild(title)
  section.appendChild(head)

  const dl = doc.createElement('dl')
  dl.className = 'ebbc-summary-grid'

  const rows = buildSummaryRows(ledger)
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    const item = doc.createElement('div')
    item.className = 'ebbc-stat'
    item.dataset.stat = r.id

    const dt = doc.createElement('dt')
    dt.textContent = r.label
    const dd = doc.createElement('dd')
    dd.textContent = r.value
    item.append(dt, dd)

    if (r.sub) {
      const sub = doc.createElement('small')
      sub.textContent = r.sub
      item.appendChild(sub)
    }
    dl.appendChild(item)
  }

  section.appendChild(dl)
  return section
}

export class MatchSummaryView {
  private mounted: HTMLElement | null = null
  private host: Element | null = null

  /** Injects or refreshes the battle summary inside the given end-screen container. */
  show(container: Element, ledger: MatchLedger): void {
    const doc = container.ownerDocument || document
    if (this.mounted && this.host === container && container.contains(this.mounted)) return
    this.hide()
    const el = createSummaryElement(doc, ledger)
    const actions = container.querySelector('.row') ?? container.querySelector('button')
    if (actions && actions.parentElement === container) {
      container.insertBefore(el, actions)
    } else {
      container.appendChild(el)
    }
    this.mounted = el
    this.host = container
  }

  hide(): void {
    if (this.mounted) {
      this.mounted.remove()
      this.mounted = null
      this.host = null
    }
  }

  get visible(): boolean {
    return this.mounted !== null && this.mounted.isConnected
  }
}
