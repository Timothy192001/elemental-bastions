// The thumbs on the page (prefix `ebfr-`): a ring where a thumb goes and what it does there. Not a button and in nobody's
// way: every touch goes through to the stick underneath. The words for a screen reader are the guide's own, so this is
// hidden from it.
import { HINT, type Field } from './rules.ts'

/** The base's keep under the guide's words on a phone held sideways. The fight's thumb keeps clear of the siege's orders and the stamina bar (844x390), and of the moves round the corner (390x844). */
const CSS = `
.ebfr{position:absolute;inset:0;z-index:3;pointer-events:none;opacity:0;transition:opacity ${HINT.fade}s ease;user-select:none;-webkit-user-select:none}
.ebfr.on{opacity:1}
.ebfr[hidden]{display:none}
.ebfr-thumb{position:absolute;width:88px;height:88px;margin:-44px;border:2px solid rgba(243,230,200,.6);border-radius:50%;background:rgba(20,17,14,.34);box-sizing:border-box}
.ebfr-thumb i{position:absolute;left:50%;top:50%;width:38px;height:38px;margin:-19px;border-radius:50%;background:rgba(226,184,74,.8);border:2px solid #f3e6c8;box-sizing:border-box}
.ebfr-thumb b{position:absolute;left:50%;bottom:calc(100% + 4px);transform:translateX(-50%);font:700 14px/1.2 "Avenir Next","Segoe UI",sans-serif;color:#fff4dc;text-shadow:0 0 4px #000,0 1px 3px #000;white-space:nowrap}
.ebfr-base .ebfr-thumb{top:72%}
.ebfr-walk{left:max(20%,calc(env(safe-area-inset-left) + 60px))}
.ebfr-look{right:max(20%,calc(env(safe-area-inset-right) + 60px))}
@media (max-height:480px) and (orientation:landscape){.ebfr-base .ebfr-thumb{top:auto;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 48px)}.ebfr-base .ebfr-thumb b{bottom:auto;top:50%;transform:translateY(-50%)}.ebfr-base .ebfr-walk b{left:calc(100% + 6px)}.ebfr-base .ebfr-look b{left:auto;right:calc(100% + 6px)}}
.ebfr-fight .ebfr-walk{left:calc(max(12px,env(safe-area-inset-left)) + 90px);bottom:calc(max(12px,env(safe-area-inset-bottom)) + 44px);width:72px;height:72px;margin:-36px}
.ebfr-fight .ebfr-walk b{bottom:auto;top:50%;left:calc(100% + 6px);transform:translateY(-50%)}
@media (orientation:portrait){.ebfr-fight .ebfr-walk{left:calc(max(12px,env(safe-area-inset-left)) + 32px);bottom:calc(max(12px,env(safe-area-inset-bottom)) + 32px);width:64px;height:64px;margin:-32px}.ebfr-fight .ebfr-walk i{width:32px;height:32px;margin:-16px}}
.ebfr:not(.calm).on .ebfr-walk i{animation:ebfr-walk 1.6s ease-in-out infinite}
.ebfr:not(.calm).on .ebfr-look i{animation:ebfr-look 2.2s ease-in-out infinite}
.ebfr.calm{transition:none}
@keyframes ebfr-walk{0%,100%{transform:none}45%,70%{transform:translateY(-22px)}}
@keyframes ebfr-look{0%,100%{transform:translateX(-20px)}50%{transform:translateX(20px)}}
@media (prefers-reduced-motion:reduce){.ebfr{transition:none}.ebfr.on .ebfr-thumb i{animation:none!important}}
`

const ring = (kind: 'walk' | 'look', word: string): HTMLElement => {
  const e = document.createElement('div')
  e.className = `ebfr-thumb ebfr-${kind}`
  const says = document.createElement('b')
  says.textContent = word
  e.append(document.createElement('i'), says)
  return e
}

export class Thumbs {
  private readonly style = document.createElement('style')
  private readonly root = document.createElement('div')
  private on = false
  private away = false

  constructor(parent: HTMLElement, field: Field, calm: boolean) {
    this.style.textContent = CSS
    document.head.append(this.style)
    this.root.className = `ebfr ebfr-${field}${calm ? ' calm' : ''}`
    this.root.setAttribute('aria-hidden', 'true')
    this.root.append(ring('walk', field === 'base' ? 'Walk' : 'Move'))
    if (field === 'base') this.root.append(ring('look', 'Look'))
    parent.append(this.root)
  }

  show(on: boolean): void {
    if (on === this.on) return
    this.on = on
    this.root.classList.toggle('on', on)
  }

  /** Out of the way at once while something lies over the field. (Asked at every look: written when it changes.) */
  aside(on: boolean): void {
    if (on === this.away) return
    this.away = on
    this.root.hidden = on
  }

  dispose(): void {
    this.root.remove()
    this.style.remove()
  }
}
