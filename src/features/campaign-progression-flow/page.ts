// What of it is on the page (prefix `ebcg-`): a note after a victory, which goes by itself, and one line at the top of the
// campaign map. No button, and nothing that stays on any HUD.

const CSS = `
.ebcg-note{--t:env(safe-area-inset-top,0px);--r:env(safe-area-inset-right,0px);--b:env(safe-area-inset-bottom,0px);--l:env(safe-area-inset-left,0px);
  position:fixed;left:0;top:0;z-index:60;box-sizing:border-box;width:min(276px,calc(100vw - 24px));margin:0;padding:8px 14px 9px;border:1px solid #8fd6a5;border-radius:12px;background:rgba(20,17,14,.96);
  color:#f3e6c8;font:400 12.5px/1.3 "Avenir Next","Segoe UI",sans-serif;text-align:center;text-wrap:pretty;pointer-events:none;opacity:0;visibility:hidden}
.ebcg-note.on{opacity:1;visibility:visible}
.ebcg-note b{display:block;color:#8fd6a5;font-weight:700;font-size:14.5px}
.ebsc-root .ebcg-line{display:flex;flex:none;flex-wrap:wrap;gap:0 14px;box-sizing:border-box;width:100%;max-width:1240px;margin:0 auto;color:#d3c7ac;font-size:13px;line-height:1.3}
.ebcg-line b{color:#8fd6a5;font-weight:600}
`

export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebcg-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

export const NOTE = {
  /** seconds on the page; seen this long it has been read */
  lasts: 6,
  read: 2,
  /** seconds without a fight before it comes: an end screen is still coming up */
  settle: 1.4,
  /** seconds between two looks for a place */
  beat: 0.4,
} as const

export interface Box { x: number; y: number; w: number; h: number }

/** A place in `area`, nearest the top and then the middle, that touches nothing of `taken`; null if there is none. */
export function freePlace(w: number, h: number, area: Box, taken: readonly Box[], gap = 6): { x: number; y: number } | null {
  const side = area.w - w
  if (side < 0) return null
  const columns = [side / 2, 0, side].map((x) => Math.round(area.x + x))
  for (let y = area.y; y <= area.y + area.h - h; y += 8) {
    for (const x of columns) if (!taken.some((b) => b.x < x + w + gap && b.x + b.w > x - gap && b.y < y + h + gap && b.y + b.h > y - gap)) return { x, y }
  }
  return null
}

const SOLID = 'button,a,input,select,textarea,h1,h2,h3,h4,p,span,small,strong,b,label,dt,dd,li,output,[role=status],[role=button]'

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

export interface Told {
  title: string
  text: string
  /** A new rank: later victories do not take its place while it waits. */
  rank?: boolean
}

/** One note at a time. It never lies over a button or a line of text, and waits when a screen has no room. */
export class Note {
  private readonly el = document.createElement('p')
  private readonly queue: Told[] = []
  private left = 0
  private wait = 0
  private calm = 0
  private up = false
  private at = ''

  constructor() {
    this.el.className = 'ebcg-note'
    this.el.setAttribute('role', 'status')
    document.body.append(this.el)
  }

  /** An older word on how far it is to the next rank is no longer true, and goes. */
  tell(t: Told): void {
    const keep = this.queue.filter((q) => q.rank)
    this.queue.splice(0, this.queue.length, ...keep, t)
    this.hide()
  }

  /** Another screen: what is up may lie wrong there. */
  moved(): void {
    this.calm = 0
    if (this.up && this.left < NOTE.lasts - NOTE.read) this.queue.shift()
    this.hide()
  }

  clear(): void {
    this.queue.length = 0
    this.hide()
  }

  /** The next fight has begun: a word on the last victory must not come up over how this one ends. A new rank still does. */
  private fought(): void {
    this.moved()
    for (let i = this.queue.length - 1; i >= 0; i--) if (!this.queue[i].rank) this.queue.splice(i, 1)
  }

  /** Is there anything to tell? */
  get waiting(): boolean {
    return this.queue.length > 0
  }

  /** Every frame. `quiet`: nobody is fighting. `held`: something else is being told, and this comes after it. */
  update(dt: number, quiet: boolean, held = false): void {
    if (!this.queue.length) return
    if (!quiet) return this.fought()
    if (held) return this.moved()
    this.calm += dt
    if (this.up && (this.left -= dt) <= 0) {
      this.queue.shift()
      return this.hide()
    }
    if (this.calm < NOTE.settle || (this.wait -= dt) > 0) return
    this.wait = NOTE.beat
    if (!this.up) {
      const b = document.createElement('b')
      b.textContent = this.queue[0].title
      this.el.replaceChildren(b, this.queue[0].text)
    }
    if (!this.place()) return this.moved()
    if (this.up) return
    this.up = true
    this.left = NOTE.lasts
    this.el.classList.add('on')
  }

  private place(): boolean {
    const { width: w, height: h } = this.el.getBoundingClientRect()
    const css = getComputedStyle(this.el)
    const safe = (side: string): number => parseFloat(css.getPropertyValue(`--${side}`)) || 0
    const edge = 10 + Math.max(safe('l'), safe('r'))
    const at = freePlace(w, h, { x: edge, y: 10 + safe('t'), w: innerWidth - 2 * edge, h: innerHeight - 20 - safe('t') - safe('b') }, taken(this.el))
    if (!at) return false
    const to = `translate(${at.x}px,${at.y}px)`
    if (to !== this.at) this.el.style.transform = this.at = to
    return true
  }

  private hide(): void {
    if (!this.up) return
    this.up = false
    this.el.classList.remove('on')
  }

  dispose(): void {
    this.el.remove()
  }
}

/** The line under the campaign map's head: the rank, and what the next one asks for. The map is made anew each time. */
export class MapLine {
  private readonly read: () => { rank: string; next: string }

  constructor(read: () => { rank: string; next: string }) {
    this.read = read
  }

  /** A few times a second. */
  look(): void {
    const head = document.querySelector('.ebsc-root:not([hidden]) .ebsc-head')
    if (!head || head.nextElementSibling?.classList.contains('ebcg-line')) return
    const { rank, next } = this.read()
    const line = document.createElement('p')
    line.className = 'ebcg-line'
    const b = document.createElement('b')
    b.textContent = rank
    const s = document.createElement('span')
    s.textContent = next
    line.append(b, s)
    head.after(line)
  }

  dispose(): void {
    for (const e of document.querySelectorAll('.ebcg-line')) e.remove()
  }
}
