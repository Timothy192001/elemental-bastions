// The cue on the page (`ebwz-` CSS): one line and what to do about it, for two or three seconds. No button, and no pointer
// ever meets it. It has the room between the raid's state card and the wall's buttons; upright, under the card. The raid's
// own notes wait while it stands; the banner of an order just given, and the champion's, go before it.
const CSS = `
.ebwz{position:absolute;z-index:6;left:calc(max(12px,env(safe-area-inset-left)) + 188px);right:calc(max(12px,env(safe-area-inset-right)) + 198px);top:calc(max(8px,env(safe-area-inset-top)) + 58px);max-width:520px;margin:0 auto;box-sizing:border-box;padding:8px 22px 9px;pointer-events:none;user-select:none;-webkit-user-select:none;text-align:center;color:#f3e6c8;font:500 13px/1.25 system-ui,-apple-system,"Segoe UI",sans-serif;
  background:linear-gradient(90deg,transparent,rgba(14,12,10,.88) 14%,rgba(14,12,10,.88) 86%,transparent);border-block:1px solid var(--k);border-image:linear-gradient(90deg,transparent,var(--k) 25%,var(--k) 75%,transparent) 1;animation:ebwz var(--s) both}
.ebwz[data-kind=rest]{--k:#9fc3a4}.ebwz[data-kind=warning]{--k:#e0b566}.ebwz[data-kind=wave]{--k:#f06a45}.ebwz[data-kind=squad]{--k:#d98a5e}
.ebwz b{display:block;font:600 21px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;letter-spacing:.03em;color:#fff3d6;text-wrap:balance}
.ebwz span{display:block;margin-top:3px;color:#dccfb0;text-wrap:balance}
.ebwz span:empty{display:none}
.ebwz[data-kind=squad] b{font-size:16px}
@keyframes ebwz{0%{opacity:0;transform:scaleX(.7)}9%,86%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-6px)}}
@keyframes ebwz-still{0%,90%{opacity:1}100%{opacity:0}}
.ebwz-still{animation-name:ebwz-still}
@media (max-height:480px){.ebwz{padding:5px 16px 6px;font-size:12px;left:calc(max(12px,env(safe-area-inset-left)) + 164px)}.ebwz b{font-size:17px}.ebwz[data-kind=squad] b{font-size:14px}}
@media (max-width:675px){.ebwz{top:calc(max(6px,env(safe-area-inset-top)) + 112px)}}
@media (max-width:675px) and (orientation:portrait){.ebwz{padding:5px 14px 6px;font-size:12px;left:max(12px,env(safe-area-inset-left));right:calc(max(12px,env(safe-area-inset-right)) + 76px);top:calc(max(6px,env(safe-area-inset-top)) + 276px)}.ebwz b,.ebwz[data-kind=squad] b{font-size:16px;letter-spacing:.01em}}
@media (prefers-reduced-motion:reduce){.ebwz{animation-name:ebwz-still}}
.ebct-root.ebwz-on :is(.ebcw-note,.ebsx-say,.ebut-say){visibility:hidden!important}
.ebct-root:is(.ebbi-on,.ebbi-live) .ebwz{display:none}
`

export type CueKind = 'rest' | 'warning' | 'wave' | 'squad'
export interface Cue { kind: CueKind; title: string; text: string }
export const STANDS: Readonly<Record<CueKind, number>> = { rest: 3, warning: 3, wave: 2.8, squad: 1.8 }
const ORDERS = 'ebwd-banner'

export class CueBanner {
  private readonly city: HTMLElement
  private readonly still: () => boolean
  private readonly style = document.createElement('style')
  private root: HTMLElement | null = null
  private left = 0
  /** s an order's own banner still has the place */
  private taken = 0

  constructor(city: HTMLElement, still: () => boolean) {
    this.city = city
    this.still = still
    this.style.id = 'ebwz-css'
    this.style.textContent = CSS
    document.head.append(this.style)
    city.addEventListener('animationstart', this.order)
    city.addEventListener('animationend', this.done)
  }

  private readonly order = (e: AnimationEvent): void => {
    if (!(e.target as Element).classList.contains(ORDERS)) return
    this.taken = 3
    this.end()
  }

  private readonly done = (e: AnimationEvent): void => {
    if ((e.target as Element).classList.contains(ORDERS)) this.taken = 0
  }

  /** The champion's own banner or bar is up. */
  private get champion(): boolean {
    return this.city.classList.contains('ebbi-on') || this.city.classList.contains('ebbi-live')
  }

  /** False: somebody else has the place, and this is not worth waiting for. */
  show(c: Cue): boolean {
    if (this.taken > 0 || this.champion) return false
    this.end()
    const el = (this.root = document.createElement('div'))
    const title = document.createElement('b')
    const text = document.createElement('span')
    el.className = this.still() ? 'ebwz ebwz-still' : 'ebwz'
    el.dataset.kind = c.kind
    el.setAttribute('role', 'status')
    el.style.setProperty('--s', `${STANDS[c.kind]}s`)
    title.textContent = c.title
    text.textContent = c.text
    el.append(title, text)
    this.city.append(el)
    this.city.classList.add('ebwz-on')
    this.left = STANDS[c.kind]
    return true
  }

  update(dt: number): void {
    this.taken = Math.max(0, this.taken - dt)
    if (this.root && ((this.left -= dt) <= 0 || this.champion)) this.end()
  }

  end(): void {
    this.root?.remove()
    this.root = null
    this.city.classList.remove('ebwz-on')
  }

  dispose(): void {
    this.end()
    this.city.removeEventListener('animationstart', this.order)
    this.city.removeEventListener('animationend', this.done)
    this.style.remove()
  }
}
