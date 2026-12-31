// The mark on the side a blow came from: a slim, sharp crescent with a point, which goes on pointing there while the camera
// turns. It was a wide red smear over the fight that stayed where it was put. When it shows, and for how long, is the game's
// business as before (src/game/hurt-overlay.ts). Looks only. See README.md.
import { HurtOverlay } from '../../game/hurt-overlay.ts'
import { HURT } from '../../game/hurt.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { MARK, angleIn, angleNow, headingOf, markAlpha } from './rules.ts'

/** What `HurtOverlay` keeps to itself (tests/hurt-direction.vitest.ts fails if it changes). */
interface Inside {
  arcs: { el: HTMLElement; t: number; k: number }[]
}

// A crescent about a centre far below the picture, thick in the middle, with a point outward. Two of them: a heavy blow's is
// longer, thicker and has a second, thin line behind it.
const shape = (heavy: boolean) => `
<svg viewBox="-60 -20 120 40" aria-hidden="true">
<path d="${heavy
  ? 'M-54 12Q-28 -3 -8 -5L0 -15L8 -5Q28 -3 54 12Q27 5 0 5Q-27 5 -54 12Z'
  : 'M-38 7Q-20 -2 -6 -3.5L0 -11L6 -3.5Q20 -2 38 7Q19 3 0 3Q-19 3 -38 7Z'}"/>
${heavy ? '<path class="ebhm-back" d="M-34 14Q0 6 34 14Q0 10 -34 14Z"/>' : ''}
</svg>`

// (They stand on an oval about the middle of the picture: beside the hero, under the names and the clock, over the stamina bar.)
const CSS = `
.ebh-arcs.ebh-arcs { display: none; }
.ebhm { position: fixed; inset: 0; pointer-events: none; overflow: hidden; --ebhm-x: min(42vh, 41vw); --ebhm-y: min(30vh, 41vw); }
.ebhm-mark { position: absolute; left: 50%; top: 50%; width: 0; height: 0; opacity: 0; visibility: hidden; will-change: transform, opacity; }
.ebhm-mark svg { position: absolute; left: -60px; top: -20px; width: 120px; height: 40px; overflow: visible; }
.ebhm-mark svg + svg, .ebhm-mark.ebhm-heavy svg { display: none; }
.ebhm-mark.ebhm-heavy svg + svg { display: block; }
.ebhm-mark path { fill: #f0381f; stroke: rgba(24, 6, 4, 0.82); stroke-width: 3; stroke-linejoin: round; paint-order: stroke; }
.ebhm-mark path.ebhm-back { fill: #ffd9b8; stroke-width: 2; }
`

/** Puts `make(own)` in a method's place. What it returns puts the method back. */
function instead<T extends object, K extends keyof T>(of: T, name: K, make: (own: T[K]) => T[K]): () => void {
  const own = of[name]
  const mine = make(own)
  of[name] = mine
  // (somebody may have wrapped it again since: theirs stays, and ours only passes on)
  return () => void (of[name] === mine && (of[name] = own))
}

interface Mark {
  el: HTMLElement
  /** the age of the game's arc when it was last looked at (s): younger now means a new blow */
  t: number
  /** where the blow came from, and which way the camera looked then */
  angle: number
  yaw: number
  /** what the page shows, in the steps it is written in */
  alpha: number
  turn: number
}

class Marks {
  private readonly ctx: FeatureContext
  private readonly style = document.createElement('style')
  private readonly box = document.createElement('div')
  private readonly marks: Mark[] = []
  private readonly offs: (() => void)[]
  /** which way the game took the camera to look when the last blow came */
  private yaw = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.style.textContent = CSS
    this.box.className = 'ebhm'
    for (let i = 0; i < HURT.arc.max; i++) {
      const el = document.createElement('div')
      el.className = 'ebhm-mark'
      el.innerHTML = shape(false) + shape(true)
      this.box.append(el)
      this.marks.push({ el, t: 99, angle: 0, yaw: 0, alpha: 0, turn: -1 })
    }
    document.head.append(this.style)
    // (in the place of the game's own: over the picture, under every button)
    const theirs = document.querySelector('.ebh-arcs')
    if (theirs) theirs.after(this.box)
    else document.body.prepend(this.box)
    const self = this
    this.offs = [
      // (the camera moves on between a blow and the drawing of its mark: so now)
      instead(HurtOverlay.prototype, 'hit', (own) => function (this: HurtOverlay, weight, angle, before) {
        self.yaw = ctx.hook<number>('camYaw')
        own.call(this, weight, angle, before)
      }),
      instead(HurtOverlay.prototype, 'update', (own) => function (this: HurtOverlay, dt, share, alive) {
        own.call(this, dt, share, alive)
        self.follow((this as unknown as Inside).arcs, dt)
      }),
      instead(HurtOverlay.prototype, 'clear', (own) => function (this: HurtOverlay, share) {
        own.call(this, share)
        self.hide()
      }),
    ]
  }

  hide(): void {
    for (const m of this.marks) {
      m.t = 99
      this.show(m, 0)
    }
  }

  dispose(): void {
    for (const off of this.offs) off()
    this.box.remove()
    this.style.remove()
  }

  /** Every frame, after the game has aged its arcs. */
  private follow(arcs: Inside['arcs'], dt: number): void {
    let now = NaN
    for (let i = 0; i < this.marks.length; i++) {
      const a = arcs[i]
      const m = this.marks[i]
      if (a.t >= HURT.arc.life) {
        m.t = a.t
        if (m.alpha !== 0) this.show(m, 0)
        continue
      }
      if (now !== now) now = headingOf(this.ctx.camera.quaternion)
      if (a.t < m.t || (a.t === m.t && dt > 0)) {
        const angle = angleIn(a.el.style.transform)
        m.angle = angle === angle ? angle : 0
        m.yaw = this.yaw
        m.el.classList.toggle('ebhm-heavy', a.k >= MARK.heavy)
      }
      m.t = a.t
      this.show(m, Math.round(markAlpha(a.t, a.k) * 50))
      const turn = Math.round(angleNow(m.angle, m.yaw, now) * 2)
      if (turn === m.turn) continue
      m.turn = turn
      const rad = (turn * Math.PI) / 360
      m.el.style.transform = `translate(calc(var(--ebhm-x) * ${Math.sin(rad).toFixed(3)}), calc(var(--ebhm-y) * ${(-Math.cos(rad)).toFixed(3)})) rotate(${turn / 2}deg)`
    }
  }

  private show(m: Mark, alpha: number): void {
    if (alpha === m.alpha) return
    if (!alpha !== !m.alpha) m.el.style.visibility = alpha ? 'visible' : 'hidden'
    m.alpha = alpha
    m.el.style.opacity = String(alpha / 50)
  }
}

let marks: Marks | null = null

const plugin: FeaturePlugin = {
  id: 'hurt-direction',
  label: 'Clear marks for where a blow came from',

  mount(ctx) {
    const mine = (marks = new Marks(ctx))
    return () => {
      mine.dispose()
      if (marks === mine) marks = null
    }
  },

  onModeChange() {
    marks?.hide()
  },
}

export default plugin
