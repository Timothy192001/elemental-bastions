// What this feature shows (`ebhf-` CSS): words over the fight, a flash where a parry meets the blow, and a thin tint of the
// element at the picture's edge. All of it lies under the HUD and takes no touch.
//
// Every element and every animation is made once. Showing one sets its place and text and starts its animation again; from
// there the browser's compositor moves it, so a frame in which nothing lands runs none of this and allocates nothing.
import { ROOM, clampTo, lineFor, safeBox, type Box } from './rules.ts'

export type WordKind = 'damage' | 'heavy' | 'parry' | 'row'

export const SHOW = {
  words: 6,
  flashes: 2,
  /** how long each is there (ms) */
  word: { damage: 620, heavy: 760, parry: 820, row: 900 } as Readonly<Record<WordKind, number>>,
  flash: 230,
  hurt: 420,
  /** two flashes are at least this far apart (ms): never more than three a second */
  rest: 340,
  /** how strong the edge may get, and all of it with Reduce motion */
  edge: 0.5,
  calm: 0.45,
} as const

const CSS = `
.ebhf{position:fixed;inset:0;z-index:2;overflow:hidden;pointer-events:none;contain:strict;user-select:none;-webkit-user-select:none}
.ebct-root>.ebhf{z-index:1}
.ebhf-edge{position:absolute;inset:0;opacity:0}
.ebhf-edge i,.ebhf-aura{position:absolute;inset:0;opacity:0;background:radial-gradient(ellipse 72% 74% at 50% 50%,transparent 62%,var(--c,#fff) 128%)}
.ebhf-aura{transition:opacity .35s}
.ebhf-word,.ebhf-flash{position:absolute;left:0;top:0;width:0;height:0}
.ebhf-word b{position:absolute;opacity:0;white-space:nowrap;translate:-50% -50%;color:var(--c,#fff);font:italic 900 20px/1 system-ui,-apple-system,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums;letter-spacing:.02em;
  -webkit-text-stroke:3px rgba(10,8,6,.82);paint-order:stroke fill}
.ebhf-word[data-k=heavy] b{font-size:29px}
.ebhf-word[data-k=parry] b{font-size:24px;letter-spacing:.09em}
.ebhf-word[data-k=row] b{font-size:22px;letter-spacing:.06em}
.ebhf-flash i{position:absolute;width:190px;height:190px;left:-95px;top:-95px;opacity:0;
  background:radial-gradient(circle,#fff 0 5%,transparent 17%),radial-gradient(ellipse 50% 2.6%,#fff 30%,transparent),radial-gradient(ellipse 2.6% 50%,#fff 30%,transparent),radial-gradient(circle,transparent 48%,var(--c,#fff) 55%,transparent 64%)}
@media (max-height:480px),(max-width:480px){.ebhf-word b{font-size:16px}.ebhf-word[data-k=heavy] b{font-size:22px}.ebhf-word[data-k=parry] b,.ebhf-word[data-k=row] b{font-size:18px}
  .ebhf-flash i{width:130px;height:130px;left:-65px;top:-65px}}
`

const POP: Keyframe[] = [
  { opacity: 0, transform: 'scale(1.7)' },
  { opacity: 1, transform: 'scale(1)', offset: 0.12, easing: 'ease-out' },
  { opacity: 1, transform: `translateY(-${ROOM.y * 0.5}px)`, offset: 0.62 },
  { opacity: 0, transform: `translateY(-${ROOM.y * 0.85}px)` },
]
const POP_CALM: Keyframe[] = [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
const BURST: Keyframe[] = [
  { opacity: 1, transform: 'scale(.35) rotate(0deg)', easing: 'cubic-bezier(.1,.8,.3,1)' },
  { opacity: 0.9, transform: 'scale(1) rotate(14deg)', offset: 0.45 },
  { opacity: 0, transform: 'scale(1.18) rotate(18deg)' },
]
const BURST_CALM: Keyframe[] = [{ opacity: 0.35 }, { opacity: 0 }]
const FADE: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }]

export const css = (hex: number): string => COLORS.get(hex) ?? keep(hex)
const COLORS = new Map<number, string>()
function keep(hex: number): string {
  const s = `#${hex.toString(16).padStart(6, '0')}`
  COLORS.set(hex, s)
  return s
}

/** An animation that is made once and played again and again. */
class Play {
  readonly anim: Animation
  private readonly full: Keyframe[]
  private readonly still: Keyframe[]
  private calm = false
  constructor(el: HTMLElement, full: Keyframe[], still: Keyframe[], ms: number) {
    this.full = full
    this.still = still
    this.anim = el.animate(full, { duration: ms, fill: 'both', easing: 'linear' })
    this.anim.finish()
  }
  go(calm: boolean, ms?: number): void {
    const fx = this.anim.effect as KeyframeEffect
    if (calm !== this.calm) fx.setKeyframes(calm ? this.still : this.full)
    this.calm = calm
    if (ms !== undefined) fx.updateTiming({ duration: ms })
    this.anim.currentTime = 0
    this.anim.play()
  }
}

interface Word { el: HTMLElement; text: Text; play: Play; on: boolean; x: number; y: number; until: number }
interface Strike { el: HTMLElement; play: Play }

export class Overlay {
  readonly root = document.createElement('div')
  /** Reduce motion: nothing jumps, and what is bright is dimmer. */
  calm = false
  /** Damage numbers in the settings: no words without it. */
  wordsOn = true
  raid = false
  readonly shown = { words: 0, flashes: 0, hurts: 0, last: '' }
  private readonly style = document.createElement('style')
  private readonly words: Word[] = []
  private readonly flashes: Strike[] = []
  /** the edge struck in the foe's colour, the one that swells in the player's own, and the one that stays */
  private readonly struck: Strike
  private readonly swell: Strike
  private readonly aura = document.createElement('div')
  private readonly box: Box = { x0: 0, y0: 0, x1: 0, y1: 0 }
  private held = false
  private flashed = -1e9
  private next = 0

  constructor() {
    const { root } = this
    root.className = 'ebhf'
    root.setAttribute('aria-hidden', 'true')
    this.style.textContent = CSS
    document.head.append(this.style)
    const edge = (): Strike => {
      const el = document.createElement('div')
      el.className = 'ebhf-edge'
      const i = document.createElement('i')
      el.append(i)
      root.append(el)
      return { el, play: new Play(i, FADE, FADE, SHOW.hurt) }
    }
    this.aura.className = 'ebhf-aura'
    root.append(this.aura)
    this.struck = edge()
    this.swell = edge()
    for (let i = 0; i < SHOW.flashes; i++) {
      const el = document.createElement('div')
      el.className = 'ebhf-flash'
      const star = document.createElement('i')
      el.append(star)
      root.append(el)
      this.flashes.push({ el, play: new Play(star, BURST, BURST_CALM, SHOW.flash) })
    }
    for (let i = 0; i < SHOW.words; i++) {
      const el = document.createElement('div')
      el.className = 'ebhf-word'
      const b = document.createElement('b')
      const text = document.createTextNode('')
      b.append(text)
      el.append(b)
      root.append(el)
      this.words.push({ el, text, play: new Play(b, POP, POP_CALM, SHOW.word.damage), on: false, x: 0, y: 0, until: 0 })
    }
  }

  /** Where it lies: on the page in a match, in the city's own page there. Null: nowhere. */
  attach(to: HTMLElement | null): void {
    if (this.root.parentElement === to) return
    if (to) to.append(this.root)
    else this.root.remove()
  }

  /** `x`, `y`: 0-1 of the picture, of the thing it is about; the word itself stays where no control is. `now`: ms. */
  word(kind: WordKind, text: string, color: number, x: number, y: number, now: number): void {
    if (!this.wordsOn) return
    const box = safeBox(innerWidth, innerHeight, this.raid, this.box)
    let w = this.words[0]
    for (const o of this.words) {
      if (o.on && o.until <= now) o.on = false
      if (o.until < w.until) w = o
    }
    w.on = false
    w.x = clampTo(x * innerWidth, box.x0, box.x1)
    w.y = lineFor(w.x, clampTo(y * innerHeight, box.y0, box.y1), box, this.words)
    w.on = true
    w.until = now + SHOW.word[kind]
    w.text.nodeValue = text
    if (w.el.dataset.k !== kind) w.el.dataset.k = kind
    w.el.style.setProperty('--c', css(color))
    w.el.style.transform = `translate(${Math.round(w.x)}px,${Math.round(w.y)}px)`
    w.play.go(this.calm, SHOW.word[kind])
    this.shown.words++
    this.shown.last = text
  }

  flash(color: number, x: number, y: number, now: number): boolean {
    if (now - this.flashed < SHOW.rest) return false
    this.flashed = now
    const f = this.flashes[(this.next = (this.next + 1) % this.flashes.length)]
    f.el.style.setProperty('--c', css(color))
    f.el.style.transform = `translate(${Math.round(x * innerWidth)}px,${Math.round(y * innerHeight)}px)`
    f.play.go(this.calm)
    this.shown.flashes++
    return true
  }

  /** The edge strikes in the foe's colour. `k`: 0-1. */
  hurt(color: number, k: number): void {
    this.strike(this.struck, color, 0.3 + 0.7 * clampTo(k, 0, 1))
    this.shown.hurts++
  }

  /** The edge swells once in the player's own colour (a parry, a long row). */
  pulse(color: number, k: number): void {
    // (while it is held it is there already)
    if (!this.held) this.strike(this.swell, color, k)
  }

  private strike(e: Strike, color: number, k: number): void {
    // (how strong is the parent's; the animation only lets it go)
    e.el.style.setProperty('--c', css(color))
    e.el.style.opacity = this.level(k)
    e.play.go(false)
  }

  /** ... and stays, while the player is awakened. */
  hold(on: boolean, color: number): void {
    if (on === this.held) return
    this.held = on
    if (on) this.aura.style.setProperty('--c', css(color))
    this.aura.style.opacity = on ? this.level(0.6) : '0'
  }

  private level(k: number): string {
    return (SHOW.edge * k * (this.calm ? SHOW.calm : 1)).toFixed(2)
  }

  /** Everything gone at once (the fight is over). */
  clear(): void {
    this.hold(false, 0xffffff)
    for (const w of this.words) {
      w.on = false
      w.play.anim.finish()
    }
    for (const f of this.flashes) f.play.anim.finish()
    this.struck.play.anim.finish()
    this.swell.play.anim.finish()
  }

  dispose(): void {
    this.clear()
    for (const w of this.words) w.play.anim.cancel()
    for (const f of this.flashes) f.play.anim.cancel()
    this.struck.play.anim.cancel()
    this.swell.play.anim.cancel()
    this.root.remove()
    this.style.remove()
  }
}
