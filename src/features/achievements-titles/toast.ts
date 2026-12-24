// The toast for something reached. It never lies over a button or a line of text: it looks for a free place, and waits for
// one when a screen is full (the main menu always has one).
import { freeSpot, type Box, type Unlock } from './rules.ts'

export const TOAST = {
  /** seconds on the page, and between two */
  lasts: 4.2,
  rest: 0.4,
  /** seconds without a fight before the first: an end screen is still coming up then, and its places are not taken yet */
  settle: 1.2,
  /** on the page this long it has been read */
  read: 1.6,
  /** seconds between two looks for a place, or at whether something has come up under it */
  beat: 0.4,
  /** more than this many at once are told in one */
  most: 3,
} as const

const SOLID = 'button,a,input,select,textarea,h1,h2,h3,h4,p,span,small,strong,b,label,dt,dd,li,output,kbd,[role=status],[role=button]'

const PRESSES = ['click', 'keydown', 'keyup'] as const

/** Everything on the page that can be read or pressed now. */
function taken(self: HTMLElement): Box[] {
  const out: Box[] = []
  for (const e of document.body.querySelectorAll<HTMLElement>(SOLID)) {
    if (self.contains(e) || (e.tagName !== 'INPUT' && !e.textContent?.trim())) continue
    const r = e.getBoundingClientRect()
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight) continue
    if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    out.push({ x: r.x, y: r.y, w: r.width, h: r.height })
  }
  return out
}

export class Toast {
  private readonly el = document.createElement('p')
  private readonly screens = new MutationObserver(() => this.moved())
  private readonly queue: Unlock[] = []
  private now: Unlock | null = null
  private left = 0
  private wait = 0
  private calm = 0
  private up = false

  constructor() {
    this.el.className = 'ebtl-toast'
    this.el.setAttribute('role', 'status')
    document.body.append(this.el)
    // (told before the new screen is painted, where a frame would come after it)
    this.screens.observe(document.body, { attributes: true, attributeFilter: ['data-state'] })
    for (const t of PRESSES) window.addEventListener(t, this.pressed, true)
  }

  /** A press may open a panel under it: another look before the next picture. */
  private readonly pressed = (): void => {
    if (this.up) requestAnimationFrame(() => void (this.up && this.place()))
  }

  /** Another screen: what is up lies wrong there. It goes at once, and comes again if it was hardly there. */
  moved(): void {
    this.calm = 0
    if (this.up) this.cut()
  }

  add(fresh: readonly Unlock[]): void {
    if (fresh.length <= TOAST.most) return void this.queue.push(...fresh)
    const titles = fresh.reduce((n, u) => n + u.titles.length, 0)
    this.queue.push({ name: `${fresh.length} achievements`, line: `${titles ? `${titles} new title${titles > 1 ? 's' : ''}. ` : ''}See Titles in the main menu.`, titles: [] })
  }

  /** Every frame. `quiet`: nobody is fighting, a toast may come. */
  update(dt: number, quiet: boolean): void {
    this.calm = quiet ? this.calm + dt : 0
    if (!this.up && !this.queue.length) return
    this.wait -= dt
    if (this.up) {
      this.left -= dt
      if (!quiet) this.cut()
      else if (this.left <= 0) {
        this.up = false
        this.wait = TOAST.rest
        this.el.classList.remove('on')
      } else if (this.wait <= 0) {
        this.wait = TOAST.beat
        this.place()
      }
    } else if (this.calm >= TOAST.settle && this.wait <= 0) {
      this.wait = TOAST.beat
      this.write(this.queue[0])
      if (!this.place()) return
      this.now = this.queue.shift() ?? null
      this.left = TOAST.lasts
      this.up = true
      this.el.classList.add('on', 'fades')
    }
  }

  private write(u: Unlock): void {
    if (this.el.dataset.name === u.name) return
    this.el.dataset.name = u.name
    const b = document.createElement('b')
    b.textContent = u.name
    this.el.replaceChildren(b, u.line)
    if (!u.titles.length) return
    const i = document.createElement('i')
    i.textContent = `New title${u.titles.length > 1 ? 's' : ''}: ${u.titles.join(', ')}`
    this.el.append(i)
  }

  /** To a free place; one that is up and has none any more goes. */
  private place(): boolean {
    const { width: w, height: h } = this.el.getBoundingClientRect()
    // (the notch, as the styles hand it on)
    const css = getComputedStyle(this.el)
    const safe = (side: string): number => parseFloat(css.getPropertyValue(`--${side}`)) || 0
    const edge = 10 + Math.max(safe('l'), safe('r'))
    const at = freeSpot({ w, h }, { x: edge, y: 10 + safe('t'), w: innerWidth - 2 * edge, h: innerHeight - 20 - safe('t') - safe('b') }, taken(this.el))
    if (at) this.el.style.transform = `translate(${at.x}px,${at.y}px)`
    else if (this.up) this.cut()
    return !!at
  }

  /** Gone at once, without fading over what is there now. */
  private cut(): void {
    if (this.now && this.left > TOAST.lasts - TOAST.read) this.queue.unshift(this.now)
    this.up = false
    this.wait = TOAST.rest
    this.el.classList.remove('on', 'fades')
  }

  dispose(): void {
    this.screens.disconnect()
    for (const t of PRESSES) window.removeEventListener(t, this.pressed, true)
    this.el.remove()
  }
}
