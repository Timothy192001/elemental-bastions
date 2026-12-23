// The prompt on screen: one button near the bottom, there while the walker stands at a building (`ebwk-` CSS).
import type { InteractionPoint } from './interact.ts'

const CSS = `
.ebwk-prompt { position: absolute; left: 50%; bottom: calc(22px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%);
  min-width: 168px; min-height: 48px; padding: 10px 22px; border: 1px solid rgba(255, 226, 160, 0.7); border-radius: 24px;
  background: rgba(14, 16, 22, 0.82); color: #fff3d6; font: 600 17px/1.2 system-ui, sans-serif; cursor: pointer;
  touch-action: manipulation; user-select: none; -webkit-user-select: none; }
.ebwk-prompt[hidden] { display: none; }
.ebwk-prompt:active { background: rgba(70, 56, 26, 0.92); }
`

export class WalkerPrompt {
  private readonly button: HTMLButtonElement
  private readonly style: HTMLStyleElement

  /** `onTap`: `() => walker.tap()`. The parent has to be positioned. */
  constructor(parent: HTMLElement, onTap: () => void) {
    this.style = document.createElement('style')
    this.style.textContent = CSS
    document.head.append(this.style)
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'ebwk-prompt'
    b.hidden = true
    // never focused by a click: Enter would then be both the key and the button
    b.tabIndex = -1
    b.addEventListener('mousedown', (e) => e.preventDefault())
    b.addEventListener('click', onTap)
    this.button = b
    parent.append(b)
  }

  /** Give it to the walker as `onPrompt`. */
  show = (prompt: InteractionPoint | null): void => {
    this.button.hidden = !prompt
    if (prompt) this.button.textContent = prompt.label
  }

  dispose(): void {
    this.button.remove()
    this.style.remove()
  }
}
