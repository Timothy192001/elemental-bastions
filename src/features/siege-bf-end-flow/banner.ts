// The line over the field as a beat of the attack begins, and the look of everything this feature puts on the page (`ebfl-`).
// One line at a time; it goes by itself, no pointer ever meets it, and the page is written to once for each.
import { END, type Cue } from './rules.ts'

/** On `body` while an attack is on: the older lines that counted batches stay out of sight. */
export const ATTACK = 'ebfl-attack'

export const CSS = `
.ebfl-line{position:fixed;z-index:3;left:0;right:0;top:calc(25% + 44px);margin:0 auto;width:min(420px,60vw);box-sizing:border-box;padding:7px 22px 9px;pointer-events:none;user-select:none;-webkit-user-select:none;text-align:center;color:#e9dcbc;font:600 14px/1.25 system-ui,-apple-system,"Segoe UI",sans-serif;--k:#f0a45d;
  background:linear-gradient(90deg,transparent,rgba(14,12,10,.88) 18%,rgba(14,12,10,.88) 82%,transparent);border-block:1px solid;border-image:linear-gradient(90deg,transparent,var(--k) 25%,var(--k) 75%,transparent) 1;animation:ebfl-line ${END.stands}s both}
.ebfl-line b{display:block;font:600 25px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;letter-spacing:.02em;color:#fff3d6;text-wrap:balance}
.ebfl-line[data-kind=clear]{--k:#9fd08f}
.ebfl-line[data-kind=clear] b{color:#d6f3c4}
.ebfl-line[data-kind=win]{--k:#ffd98a}
.ebfl-line[data-kind=win] b{color:#ffe7a8;font-size:30px}
.ebfl-line[data-kind=lose]{--k:#ff8a75}
.ebfl-line[data-kind=lose] b{color:#ffc3b5;font-size:30px}
.ebfl-line:is([data-kind=win],[data-kind=lose]){animation-duration:${END.stands + 0.8}s}
@keyframes ebfl-line{0%{opacity:0;transform:scaleX(.75)}9%,86%{opacity:1;transform:none}100%{opacity:0}}
@keyframes ebfl-still{0%,92%{opacity:1}100%{opacity:0}}
.ebfl-line[data-still]{animation-name:ebfl-still}
@media (prefers-reduced-motion:reduce){.ebfl-line{animation-name:ebfl-still}}
/* under the announcer's line, as the siege's own lines stand. Phones held sideways: under it and the champion's bar, over the
   hero; upright, under the status card. An open Orders drawer has a phone's page to itself. */
@media (max-height:480px){.ebfl-line{top:calc(max(8px,env(safe-area-inset-top)) + 108px);width:min(340px,44vw);padding:4px 14px 6px;font-size:12px}.ebfl-line b{font-size:20px}.ebfl-line:is([data-kind=win],[data-kind=lose]) b{font-size:24px}}
@media (max-width:480px){.ebfl-line{top:calc(max(8px,env(safe-area-inset-top)) + 244px);width:min(340px,calc(100vw - 40px))}}
body.eb-phone.ebmo-open .ebfl-line{visibility:hidden}
/* the end card is over everything: no line of the fight stays on it */
body[data-state=ended] .ebfl-line{display:none}
/* (an attack is one battle: the lines that counted it out in batches are not shown in it) */
body.${ATTACK} .ebps-wave,body.${ATTACK} .ebtk-word[data-word=wave]{display:none!important}
`

export class Line {
  private up: HTMLElement | null = null
  private left = 0
  private readonly still: () => boolean

  constructor(still: () => boolean) {
    this.still = still
  }

  /** Is a line on the page now? */
  get busy(): boolean {
    return !!this.up && this.left > 0
  }

  show(c: Cue): void {
    this.clear()
    const el = document.createElement('div')
    el.className = 'ebfl-line'
    el.dataset.kind = c.kind
    el.dataset.beat = c.beat
    el.toggleAttribute('data-still', this.still())
    el.setAttribute('role', 'status')
    const title = document.createElement('b')
    title.textContent = c.title
    el.append(title, c.text)
    el.addEventListener('animationend', () => {
      if (this.up === el) this.clear()
    })
    document.body.append(el)
    this.up = el
    this.left = END.stands + (c.kind === 'win' || c.kind === 'lose' ? 0.8 : 0)
  }

  /** Every frame: a headless page or a hidden tab may never end the animation, so the line also goes by its own clock. */
  step(dt: number): void {
    if (!this.up) return
    if ((this.left -= dt) <= -0.5) this.clear()
  }

  clear(): void {
    this.up?.remove()
    this.up = null
    this.left = 0
  }
}

export function addStyles(): () => void {
  const style = document.createElement('style')
  style.id = 'ebfl-css'
  style.textContent = CSS
  document.head.append(style)
  return () => style.remove()
}
