// The start menu, mode first (Tim, 12 Dec: "the menu at the start should just let you choose your mode and then go
// from there"). Step 1: four mode cards. Step 2: the bastion cards (the existing #choices) under "Choose your
// bastion" with a Back link. Step 3: the match setup panel (setup-panel.ts) opens with that mode already set.
// Keys: 1-4 pick a mode on step 1 (then 1-4 pick a bastion as before), Esc / Backspace go back a step.
// Rules: menu-flow.ts. CSS prefix `ebo-`.
import { ELEMENTS } from './elements.ts'
import { MENU_MODES, menuModeName, type MenuStep } from './menu-flow.ts'
import type { ModeId } from './modes.ts'

const CSS = `
.ebo-step { display: flex; align-items: center; gap: 10px; margin: 0 0 10px; }
.ebo-step h2 { margin: 0; font-size: 22px; }
.ebo-step small { display: block; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--gold, #e2b84a); }
.ebo-back { min-height: 36px; padding: 4px 12px; font-size: 14px; }
.ebo-modes { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.ebo-mode { text-align: left; display: grid; gap: 4px; align-content: start; min-height: 96px; padding: 12px;
  background: rgba(255, 244, 220, 0.04); border-color: rgba(226, 184, 74, 0.6); }
.ebo-mode:hover, .ebo-mode:focus-visible { background: rgba(226, 184, 74, 0.16); transform: translateY(-1px); }
.ebo-mode strong { font-family: var(--serif, Georgia, serif); font-size: 21px; }
.ebo-mode em { font-style: normal; font-size: 13px; line-height: 1.35; color: #e7d7b4; }
.ebo-mode .ebo-n { font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--gold, #e2b84a); }
.ebo-mode.last { border-width: 2px; }
#menu[data-ebo='mode'] #choices, #menu[data-ebo='mode'] .help, #menu[data-ebo='bastion'] .ebo-modes { display: none; }
#menu[data-ebo='bastion'] .lead { display: none; }
#menu.ebq-open .ebo-step, #menu.ebq-open .ebo-modes { display: none; }
@media (pointer: coarse), (max-width: 760px) {
  .ebo-mode { min-height: 0; padding: 9px 10px; }
  .ebo-mode strong { font-size: 18px; }
  .ebo-mode em { font-size: 12px; }
  #menu[data-ebo] .lead { display: none; }
}
@media (max-height: 430px) { .ebo-mode .ebo-n { display: none; } .ebo-step h2 { font-size: 19px; } }
`

export interface ModeMenuOptions {
  /** the mode played last (its card is marked) */
  last(): ModeId
  /** a mode was picked: the game sets it (and a map that offers it) in the match setup */
  onMode(id: ModeId): void
  /** the menu is showing and no panel is open over it */
  active(): boolean
}

export class ModeMenu {
  step: MenuStep = 'mode'
  private head: HTMLDivElement
  private title: HTMLHeadingElement
  private sub: HTMLElement
  private back: HTMLButtonElement
  private cards: HTMLButtonElement[] = []
  private mode: ModeId | null = null

  constructor(private readonly menu: HTMLElement, choices: HTMLElement, private readonly opts: ModeMenuOptions) {
    if (!document.getElementById('ebo-css')) {
      const s = document.createElement('style')
      s.id = 'ebo-css'
      s.textContent = CSS
      document.head.append(s)
    }
    this.head = document.createElement('div')
    this.head.className = 'ebo-step'
    this.back = document.createElement('button')
    this.back.type = 'button'
    this.back.className = 'ebo-back'
    this.back.textContent = '← Modes'
    this.back.addEventListener('click', () => this.show('mode'))
    const words = document.createElement('div')
    this.sub = document.createElement('small')
    this.title = document.createElement('h2')
    words.append(this.sub, this.title)
    this.head.append(this.back, words)
    const grid = document.createElement('div')
    grid.className = 'ebo-modes'
    grid.id = 'ebo-modes'
    MENU_MODES.forEach((m, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ebo-mode'
      b.dataset.mode = m.id
      b.innerHTML = `<span class="ebo-n">${i + 1}</span><strong>${menuModeName(m.id)}</strong><em>${m.line}</em>`
      b.addEventListener('click', () => this.pick(m.id))
      grid.append(b)
      this.cards.push(b)
    })
    choices.before(this.head, grid)
    // 1-4 pick a mode, Esc / Backspace go back; on the bastion step 1-4 fall through to the game's bastion keys
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.opts.active()) return
        if (this.step === 'mode') {
          const d = /^Digit([1-4])$/.exec(e.code)
          if (!d) return
          e.preventDefault()
          e.stopImmediatePropagation()
          this.pick(MENU_MODES[Number(d[1]) - 1].id)
        } else if (e.key === 'Escape' || e.key === 'Backspace') {
          e.preventDefault()
          e.stopImmediatePropagation()
          this.show('mode')
        }
      },
      true,
    )
    this.show('mode')
  }

  private pick(id: ModeId): void {
    this.mode = id
    this.opts.onMode(id)
    this.show('bastion')
  }

  /** Show a step ('setup' is the setup panel's own; the menu keeps the bastion step behind it). */
  show(step: MenuStep): void {
    this.step = step === 'setup' ? 'bastion' : step
    this.menu.dataset.ebo = this.step
    const last = this.opts.last()
    if (this.step === 'mode') {
      this.back.hidden = true
      this.sub.textContent = 'Step 1 of 3'
      this.title.textContent = 'Choose a mode'
      for (const c of this.cards) c.classList.toggle('last', c.dataset.mode === last)
      ;(this.cards.find((c) => c.dataset.mode === last) ?? this.cards[0])?.focus({ preventScroll: true })
    } else {
      this.back.hidden = false
      this.sub.textContent = `Step 2 of 3 · ${menuModeName(this.mode ?? last)}`
      this.title.textContent = 'Choose your bastion'
      this.menu.querySelector<HTMLButtonElement>('#choices .choice')?.focus({ preventScroll: true })
    }
  }

  /** Back on the menu from a match: start at the modes again. */
  reset(): void {
    this.mode = null
    this.show('mode')
  }

  /** The setup panel was opened straight from a match (Change setup): its Back lands on the bastions. */
  resume(mode: ModeId): void {
    this.mode = mode
    this.show('bastion')
  }

  info(): { step: MenuStep; mode: ModeId | null; elements: string[] } {
    return { step: this.step, mode: this.mode, elements: Object.keys(ELEMENTS) }
  }
}
