// The bar over a visit: whose base it is and the way home (`ebvi-` CSS).
import { FACTION_NAMES } from '../../core/index.ts'
import type { VisitState } from './session.ts'

const CSS = `
.ebvi-bar{position:fixed;z-index:20;top:max(10px,env(safe-area-inset-top));left:max(12px,env(safe-area-inset-left));
  max-width:calc(100% - max(12px,env(safe-area-inset-left)) - max(12px,env(safe-area-inset-right)));box-sizing:border-box;
  display:flex;align-items:center;gap:14px;padding:6px 16px 6px 6px;border-radius:28px;background:rgba(14,16,22,.82);
  color:#fff3d6;font:500 14px/1.25 system-ui,sans-serif;pointer-events:none;user-select:none;-webkit-user-select:none}
.ebvi-bar[hidden]{display:none}
.ebvi-bar .ebvi-home{flex:none;min-height:44px;padding:0 18px;border:1px solid rgba(255,226,160,.7);border-radius:22px;background:#3a2f18;
  color:inherit;font:600 16px/1 system-ui,sans-serif;cursor:pointer;pointer-events:auto;touch-action:manipulation}
.ebvi-bar .ebvi-home:active{background:#5a4822}
.ebvi-bar .ebvi-home:focus-visible{outline:2px solid #fff3d6;outline-offset:2px}
.ebvi-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ebvi-text b{font-weight:650;font-size:16px}
.ebvi-text span{display:block;overflow:hidden;text-overflow:ellipsis;color:#d8cba9}
`

export class VisitBar {
  private readonly style = document.createElement('style')
  private readonly bar = document.createElement('div')
  private readonly home = document.createElement('button')
  private readonly title = document.createElement('b')
  private readonly line = document.createElement('span')

  constructor(parent: HTMLElement, onHome: () => void) {
    this.style.textContent = CSS
    document.head.append(this.style)
    this.bar.className = 'ebvi-bar'
    this.bar.hidden = true
    this.home.type = 'button'
    this.home.className = 'ebvi-home'
    // a click leaves the focus on the field: Enter there is the walker's
    this.home.addEventListener('mousedown', (e) => e.preventDefault())
    this.home.addEventListener('click', onHome)
    const text = document.createElement('div')
    text.className = 'ebvi-text'
    text.setAttribute('role', 'status')
    text.append(this.title, this.line)
    this.bar.append(this.home, text)
    parent.append(this.bar)
  }

  show(s: VisitState): void {
    this.bar.hidden = s.phase === 'home'
    if (s.phase === 'travelling') {
      this.home.textContent = 'Cancel'
      this.title.textContent = 'On the way'
      this.line.textContent = 'Opening the gate'
    } else if (s.phase === 'visiting') {
      this.home.textContent = 'Return home'
      this.title.textContent = s.base.owner
      this.line.textContent = `${FACTION_NAMES[s.base.faction]} base, level ${s.base.level}`
    }
  }

  dispose(): void {
    this.bar.remove()
    this.style.remove()
  }
}
