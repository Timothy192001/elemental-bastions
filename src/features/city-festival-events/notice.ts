// The one line the festival says (`ebfx-` CSS). The city's page is shared by many features, so it is measured what is there,
// and the line goes to the lowest place where it covers nothing. Without one it is only read out.
export interface Box { x: number; y: number; w: number; h: number }

/** Pixels to everything else, and from the page's edges. */
const GAP = 6
const EDGE = 12
const STEP = 6

/** The top of the lowest free place for a line in the middle of the page, `from` px over its bottom or higher (pure). */
export function freeRow(size: { w: number; h: number }, page: { w: number; h: number }, taken: readonly Box[], from: number): number | null {
  const x = (page.w - size.w) / 2
  for (let y = page.h - from - size.h; y >= EDGE; y -= STEP) {
    if (!taken.some((b) => b.x < x + size.w + GAP && x < b.x + b.w + GAP && b.y < y + size.h + GAP && y < b.y + b.h + GAP)) return y
  }
  return null
}

const CSS = `
.ebfx-say{position:absolute;z-index:7;left:50%;top:0;box-sizing:border-box;width:max-content;max-width:min(440px,calc(100% - 32px));margin:0;transform:translateX(-50%);
  padding:9px 16px;border:1px solid #f1ce88;border-radius:12px;background:rgba(24,18,11,.93);color:#f7ead0;font:600 14px/1.35 system-ui,-apple-system,sans-serif;text-align:center;text-wrap:balance;
  pointer-events:none;opacity:0;transition:opacity .25s}
.ebfx-say.on{opacity:1}
@media (prefers-reduced-motion:reduce){.ebfx-say{transition:none}}
`
const LASTS = 5.5
/** Seconds between two looks at what else is there now. */
const LOOK = 0.4
/** The walk's own prompt has the bottom edge. */
const ABOVE = 84

function boxes(mine: Element, root: Element): Box[] {
  const out: Box[] = []
  const see = (e: Element): void => {
    if (e === mine || !(e instanceof HTMLElement) || !e.isConnected) return
    let text = e.tagName === 'BUTTON' || e.tagName === 'SELECT' || e.tagName === 'INPUT'
    for (let n = e.firstChild; n && !text; n = n.nextSibling) text = n.nodeType === 3 && !!n.nodeValue?.trim()
    if (!text && e.tagName !== 'CANVAS') return
    if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return
    const r = e.getBoundingClientRect()
    // (not the picture itself)
    if (r.width && r.height && r.width * r.height < innerWidth * innerHeight * 0.6) out.push({ x: r.x, y: r.y, w: r.width, h: r.height })
  }
  for (const e of root.querySelectorAll('*')) see(e)
  // other features' lines lie on the page itself
  for (const e of document.body.children) {
    if (e === root || e.id === 'menu' || (e.checkVisibility && !e.checkVisibility())) continue
    see(e)
    for (const c of e.querySelectorAll('*')) see(c)
  }
  return out
}

export class Notice {
  private readonly style = document.createElement('style')
  private readonly line = document.createElement('p')
  private left = 0
  private since = 0

  constructor() {
    this.style.textContent = CSS
    document.head.append(this.style)
    this.line.className = 'ebfx-say'
    this.line.setAttribute('role', 'status')
  }

  /** `root`: the city's own layer, which takes the line along when it goes. */
  say(root: HTMLElement, text: string): void {
    if (this.line.parentNode !== root) root.append(this.line)
    this.line.textContent = text
    this.left = LASTS
    this.place(root)
  }

  private place(root: HTMLElement): void {
    this.since = 0
    const { line } = this
    const y = freeRow({ w: line.offsetWidth, h: line.offsetHeight }, { w: root.clientWidth, h: root.clientHeight }, boxes(line, root), ABOVE)
    if (y !== null) line.style.top = `${Math.round(y)}px`
    line.classList.toggle('on', y !== null)
  }

  update(dt: number): void {
    if (this.left <= 0) return
    this.left -= dt
    const root = this.line.parentElement
    if (this.left <= 0 || !root?.isConnected) this.hush()
    else if ((this.since += dt) > LOOK) this.place(root)
  }

  hush(): void {
    this.left = 0
    this.line.classList.remove('on')
  }

  dispose(): void {
    this.line.remove()
    this.style.remove()
  }
}
