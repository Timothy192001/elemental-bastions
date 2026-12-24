// The engines in the siege HUD: one line each with what it is doing. Only to be looked at; it lies in the siege HUD's own
// left column, under the orders, so that it moves with it on every screen.
import { engineLine, type Engine } from './engines.ts'
import { make } from './page.ts'

export class EngineHud {
  private readonly list = make('ul', 'ebcf-engines')
  private readonly rows: { e: Engine; el: HTMLElement; value: HTMLElement; line: string; state: string }[]

  constructor(hud: HTMLElement, engines: readonly Engine[]) {
    this.list.setAttribute('aria-label', 'Siege engines')
    this.rows = engines.map((e) => {
      const el = make('li')
      const value = make('span')
      el.dataset.role = e.role
      el.append(make('b', '', e.name), value)
      this.list.append(el)
      return { e, el, value, line: '', state: '' }
    })
    const column = document.querySelector('.ebsg-left')
    if (!column) this.list.classList.add('ebcf-alone')
    ;(column ?? hud).append(this.list)
  }

  /** `share`: what is left of a part of the wall, 0-1. */
  update(share: (target: Engine['target']) => number): void {
    for (const r of this.rows) {
      const line = engineLine(r.e, share(r.e.target))
      if (line !== r.line) r.value.textContent = r.line = line
      if (r.e.state !== r.state) r.el.dataset.state = r.state = r.e.state
    }
  }

  dispose(): void {
    this.list.remove()
  }
}
