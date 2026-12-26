// The charge bar (`ebch-` CSS): there only while a move charges, 0 to 100 %, a flash as it is full and a slow pulse while it
// is held there. The page is touched only when a number on it changes.
import type { ChargeElement, ChargeView } from '../../game/hold-charge.ts'
import { GLOW_COLORS, barLook } from './rules.ts'

const CSS = `
.ebch{position:absolute;left:50%;top:65%;z-index:5;width:210px;margin-left:-105px;pointer-events:none;opacity:0;visibility:hidden;transition:opacity .14s,visibility 0s .14s;
  font:800 12px/1 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.85);--a:#fff;--b:#888}
.ebch.on{opacity:1;visibility:visible;transition:opacity .08s}
.ebch-track{position:relative;height:9px;border-radius:5px;overflow:hidden;background:rgba(12,10,8,.62);box-shadow:0 0 0 1px rgba(255,255,255,.3),0 2px 8px rgba(0,0,0,.4)}
.ebch-track i{position:absolute;inset:0;transform:scaleX(0);transform-origin:0 50%;background:linear-gradient(90deg,var(--b),var(--a))}
.ebch-n{margin-top:5px;text-align:center;font-variant-numeric:tabular-nums;letter-spacing:.06em}
.ebch.full .ebch-track{box-shadow:0 0 0 2px #fff,0 0 16px 3px var(--a)}
.ebch.full .ebch-track i{background:linear-gradient(90deg,var(--a),#fff)}
.ebch-flash{position:absolute;left:-5px;right:-5px;top:-5px;height:19px;border-radius:10px;background:#fff;opacity:0}
.ebch.full .ebch-flash{animation:ebch-flash .32s ease-out}
.ebch.full .ebch-track{animation:ebch-pulse .7s .3s ease-in-out infinite alternate}
@keyframes ebch-flash{0%{opacity:.95;transform:scale(1)}100%{opacity:0;transform:scale(1.12,2.1)}}
@keyframes ebch-pulse{to{box-shadow:0 0 0 2px #fff,0 0 5px 0 var(--a)}}
.ebch.calm .ebch-flash,.ebch.calm .ebch-track{animation:none}
/* under the duel's Challenge chip (at 58 %) and over the stamina bar and the tips */
@media (max-width:560px){.ebch{width:170px;margin-left:-85px;top:calc(58% + 49px)}.ebch-track{height:7px}.ebch-n{font-size:11px;margin-top:3px}}
@media (max-height:500px){.ebch{width:168px;margin-left:-84px;top:calc(58% + 52px)}.ebch-track{height:7px}.ebch-n{font-size:11px;margin-top:4px}}
/* on a phone in a match it is a line of the stamina's own column, right over the bar: whatever stands there makes room */
.ebe-base>.ebch{display:none;position:relative;left:auto;top:auto;width:168px;max-width:100%;margin:0}
.ebe-base>.ebch.on{display:block}
`
const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`

export class ChargeBar {
  readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly fill: HTMLElement
  private readonly num: HTMLElement
  private el: ChargeElement | null = null
  private percent = -1
  private on = false
  private full = false
  private calm = false
  private past = Infinity
  private last = 0

  constructor() {
    this.style.textContent = CSS
    this.root.className = 'ebch'
    this.root.setAttribute('aria-hidden', 'true')
    this.root.innerHTML = '<div class="ebch-track"><i></i></div><div class="ebch-flash"></div><div class="ebch-n"></div>'
    this.fill = this.root.querySelector('i')!
    this.num = this.root.querySelector('.ebch-n')!
    document.head.append(this.style)
  }

  /** `hostOf` is only asked as the bar comes. */
  update(dt: number, v: ChargeView, hostOf: () => HTMLElement | null, calm: boolean): void {
    if (v.on) {
      this.past = 0
      this.last = v.level
    } else this.past += dt
    const { show, percent, full } = barLook(v.on, v.level, this.past, this.last)
    if (show !== this.on) {
      this.on = show
      if (show) this.stand(hostOf())
      if (calm !== this.calm) this.root.classList.toggle('calm', (this.calm = calm))
      this.root.classList.toggle('on', show)
    }
    if (full !== this.full) this.root.classList.toggle('full', (this.full = full))
    if (!show) return
    if (v.on && v.el !== this.el) {
      this.el = v.el
      this.root.style.setProperty('--a', css(GLOW_COLORS[v.el][0]))
      this.root.style.setProperty('--b', css(GLOW_COLORS[v.el][1]))
    }
    if (percent === this.percent) return
    this.percent = percent
    this.fill.style.transform = `scaleX(${percent / 100})`
    this.num.textContent = `${percent}%`
  }

  private stand(host: HTMLElement | null): void {
    const column = document.body.classList.contains('ebe-ontouch') ? host?.querySelector<HTMLElement>('#ebe-hud:not([hidden]) .ebe-base') : null
    const to = column ?? host
    if (to && this.root.parentElement !== to) to.insertBefore(this.root, column?.querySelector(':scope > .ebe-row') ?? null)
  }

  /** At once (another screen). */
  hide(): void {
    this.past = Infinity
    if (!this.on && !this.full) return
    this.on = this.full = false
    this.root.classList.remove('on', 'full')
  }

  dispose(): void {
    this.root.remove()
    this.style.remove()
  }
}
