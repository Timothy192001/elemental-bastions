// The words on screen in the quarters: what a trophy is and what the next grade takes, and (for a host without the
// walker's prompt) a button for what the hero stands at. `ebhq-` CSS.
const CSS = `
.ebhq-root { position: absolute; left: 50%; bottom: calc(84px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 5;
  width: max-content; max-width: min(420px, calc(100% - 24px)); display: flex; flex-direction: column; align-items: center; gap: 8px;
  color: #f6ead0; font: 500 15px/1.35 system-ui, sans-serif; pointer-events: none; }
.ebhq-card { padding: 10px 18px 12px; border: 1px solid rgba(255, 226, 160, 0.45); border-radius: 12px; background: rgba(14, 16, 22, 0.86); text-align: center;
  transition: opacity 0.25s; }
.ebhq-card h3 { margin: 0 0 2px; font-size: 17px; color: #ffe6a8; }
.ebhq-card p { margin: 0; }
.ebhq-card p + p { margin-top: 4px; color: #cfc3a8; font-size: 14px; }
.ebhq-press { pointer-events: auto; min-width: 168px; min-height: 48px; padding: 10px 22px; border: 1px solid rgba(255, 226, 160, 0.7); border-radius: 24px;
  background: rgba(14, 16, 22, 0.86); color: #fff3d6; font: 600 17px/1.2 system-ui, sans-serif; cursor: pointer; touch-action: manipulation; user-select: none; -webkit-user-select: none; }
.ebhq-press:active { background: rgba(70, 56, 26, 0.94); }
.ebhq-root [hidden] { display: none; }
@media (max-height: 460px) { .ebhq-root { bottom: calc(76px + env(safe-area-inset-bottom, 0px)); font-size: 14px; } }
@media (prefers-reduced-motion: reduce) { .ebhq-card { transition: none; } }
`

export interface Words {
  title: string
  lines: readonly string[]
}
/** Seconds a card stays. */
const STAYS = 6

export class Plaque {
  private readonly style = document.createElement('style')
  private readonly root = document.createElement('div')
  private readonly card = document.createElement('div')
  private readonly press = document.createElement('button')
  private left = 0

  /** `onPress` null: the host shows its own prompt, only the cards come from here. */
  constructor(parent: HTMLElement, onPress: (() => void) | null) {
    this.style.textContent = CSS
    document.head.append(this.style)
    this.root.className = 'ebhq-root'
    this.card.className = 'ebhq-card'
    this.card.setAttribute('role', 'status')
    this.card.hidden = this.press.hidden = true
    this.press.type = 'button'
    this.press.className = 'ebhq-press'
    this.press.tabIndex = -1
    this.press.addEventListener('mousedown', (e) => e.preventDefault())
    if (onPress) this.press.addEventListener('click', onPress)
    this.root.append(this.card, this.press)
    parent.append(this.root)
  }

  prompt(label: string | null): void {
    this.press.hidden = !label
    if (label) this.press.textContent = label
  }

  say(words: Words | null): void {
    this.left = words ? STAYS : 0
    this.card.hidden = !words
    if (!words) return
    const h = document.createElement('h3')
    h.textContent = words.title
    this.card.replaceChildren(h, ...words.lines.map((l) => {
      const p = document.createElement('p')
      p.textContent = l
      return p
    }))
  }

  update(dt: number): void {
    if (this.left > 0 && (this.left -= dt) <= 0) this.say(null)
  }

  dispose(): void {
    this.root.remove()
    this.style.remove()
  }
}
