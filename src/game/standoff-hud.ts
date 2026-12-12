// Combat depth Step 34: the Challenge chip (tap to start a standoff, D8) and the standoff's centre line ("Hold
// Punch... release when the foot slides"). `ebb-` CSS like the rest of the combat HUD. 44 px tall on phones.

const CSS = `
#ebb-challenge { position: absolute; left: 50%; top: 58%; transform: translateX(-50%); z-index: 6; pointer-events: auto;
  min-height: 44px; padding: 0 18px; border-radius: 22px; border: 1px solid rgba(255, 213, 106, 0.85); background: rgba(20, 14, 8, 0.72);
  color: #ffe6a8; font: 600 14px/44px system-ui, sans-serif; letter-spacing: 0.14em; text-transform: uppercase; cursor: pointer; }
#ebb-challenge[hidden], #ebb-stand[hidden] { display: none; }
#ebb-stand { position: absolute; left: 50%; top: 30%; transform: translateX(-50%); z-index: 6; pointer-events: none; text-align: center;
  color: #f3e6c6; font: 600 15px/1.3 system-ui, sans-serif; letter-spacing: 0.1em; text-shadow: 0 1px 4px #000; }
#ebb-stand b { display: block; font-size: 22px; letter-spacing: 0.2em; color: #ffd56a; }
body.eb-phone #ebb-stand { top: 22%; font-size: 12px; }
body.eb-phone #ebb-stand b { font-size: 17px; }
`

export class StandoffHud {
  private chip: HTMLButtonElement
  private line: HTMLDivElement
  tapped = false
  private lastLine = ''

  constructor(parent: HTMLElement) {
    if (!document.getElementById('ebb-stand-css')) {
      const st = document.createElement('style')
      st.id = 'ebb-stand-css'
      st.textContent = CSS
      document.head.appendChild(st)
    }
    this.chip = document.createElement('button')
    this.chip.id = 'ebb-challenge'
    this.chip.type = 'button'
    this.chip.textContent = 'Challenge'
    this.chip.hidden = true
    const tap = (e: Event): void => {
      e.preventDefault()
      e.stopPropagation()
      this.tapped = true
    }
    this.chip.addEventListener('pointerdown', tap)
    this.chip.addEventListener('click', (e) => e.stopPropagation())
    this.line = document.createElement('div')
    this.line.id = 'ebb-stand'
    this.line.hidden = true
    parent.appendChild(this.chip)
    parent.appendChild(this.line)
  }

  chipShown(on: boolean): void {
    if (this.chip.hidden === on) this.chip.hidden = !on
  }

  /** the centre line: a title and a hint, or '' to hide */
  say(title: string, hint = ''): void {
    const key = title + '|' + hint
    if (key === this.lastLine) return
    this.lastLine = key
    this.line.hidden = !title
    this.line.innerHTML = title ? `<b>${title}</b>${hint}` : ''
  }

  hide(): void {
    this.chipShown(false)
    this.say('')
    this.tapped = false
  }
}
