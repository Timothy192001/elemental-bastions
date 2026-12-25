// What a fight says of itself: a line as each wave of a base siege begins and one word at its end, both gone by themselves
// and never in a pointer's way; and on the raid's end card what stone went home to the base.
import { SIEGE_WAVES, WAVE_NAMES, verdictLine, type Side, type Verdict } from './rules.ts'
import type { SiegeWords } from './siege.ts'

const CSS = `
.ebtk-word{position:fixed;z-index:7;left:0;right:0;top:26%;margin:0 auto;width:min(420px,60vw);box-sizing:border-box;padding:8px 24px 10px;pointer-events:none;user-select:none;-webkit-user-select:none;text-align:center;color:#f3e6c8;font:600 13px/1.25 system-ui,-apple-system,"Segoe UI",sans-serif;
  background:linear-gradient(90deg,transparent,rgba(14,12,10,.86) 18%,rgba(14,12,10,.86) 82%,transparent);animation:ebtk-word 2.4s both}
.ebtk-word b{display:block;font:600 25px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:#fff3d6;text-wrap:balance}
.ebtk-word[data-word=victory] b{font-size:46px;color:#ffd98a}
.ebtk-word[data-word=defeat] b{font-size:46px;color:#ff8a75}
.ebtk-word:is([data-word=victory],[data-word=defeat]){animation-duration:3s;font-size:15px}
.ebtk-stone{color:#ffe4af!important;font-weight:600!important}
@media (max-height:480px){.ebtk-word{top:22%;padding:5px 20px 7px;width:min(360px,46vw)}.ebtk-word b{font-size:20px}.ebtk-word:is([data-word=victory],[data-word=defeat]) b{font-size:38px}}
/* (upright: under the siege's own three rows of orders) */
@media (max-width:480px){.ebtk-word{top:calc(294px + env(safe-area-inset-top));width:calc(100vw - 24px)}}
@keyframes ebtk-word{0%{opacity:0;transform:scale(1.12)}8%,84%{opacity:1;transform:none}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.ebtk-word{animation-name:ebtk-still}}
@keyframes ebtk-still{0%,90%{opacity:1}100%{opacity:0}}
`

export class Words implements SiegeWords {
  private readonly style = document.createElement('style')
  private up: HTMLElement | null = null

  constructor() {
    this.style.textContent = CSS
    document.head.append(this.style)
  }

  private show(word: string, small: string, big: string, bigFirst: boolean): void {
    this.clear()
    const root = document.createElement('div')
    root.className = 'ebtk-word'
    root.dataset.word = word
    root.setAttribute('role', 'status')
    const b = document.createElement('b')
    b.textContent = big
    root.append(...(bigFirst ? [b, small] : [small, b]))
    root.addEventListener('animationend', () => {
      root.remove()
      if (this.up === root) this.up = null
    })
    document.body.append(root)
    this.up = root
  }

  wave(n: number, side: Side): void {
    this.show('wave', `Wave ${n} of ${SIEGE_WAVES.waves}`, WAVE_NAMES[side][n - 1], false)
  }

  over(v: Verdict, side: Side, wave: number): void {
    this.show(v, verdictLine(v, side, wave, SIEGE_WAVES.waves), v === 'victory' ? 'Victory' : 'Defeat', true)
  }

  /** On the raid's own end card, under its first line. False: there is no such card (yet). */
  stone(end: HTMLElement, held: boolean, stone: number): boolean {
    const line = end.querySelector('h3')?.parentElement?.querySelector('p')
    if (!line) return false
    let mine = end.querySelector<HTMLElement>('.ebtk-stone')
    if (!mine) {
      mine = document.createElement('p')
      mine.className = 'ebtk-stone'
      line.after(mine)
    }
    mine.textContent = `${held ? 'Victory' : 'Defeat'}: +${stone.toLocaleString('en-US')} Stone sent to your base`
    return true
  }

  clear(): void {
    this.up?.remove()
    this.up = null
  }

  dispose(): void {
    this.clear()
    this.style.remove()
  }
}
