// The surge on the page: a thin line along the foot of the stamina bar that is there already (`ebzu-` CSS), which glows when
// it is full, and a few words over it then. No button, nothing that takes a touch.
const CSS = `
.ebzu-line{display:block;position:absolute;left:0;right:0;bottom:0;height:3px;transform:scaleX(0);transform-origin:0 50%;background:linear-gradient(90deg,#b9791c,#ffd76a);pointer-events:none}
.ebzu-line.full{background:#fff1b8;box-shadow:0 0 6px #ffd76a;animation:ebzu-glow .8s ease-in-out infinite alternate}
.ebzu-line.calm{animation:none}
.ebzu-host{position:relative}
.ebzu-say{display:block;font-style:normal;position:absolute;left:50%;bottom:calc(100% + 4px);transform:translateX(-50%);padding:3px 9px;border-radius:8px;white-space:nowrap;pointer-events:none;
  background:rgba(44,32,8,.92);color:#ffe9a8;font:normal 700 11px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;opacity:0;visibility:hidden;transition:opacity .25s,visibility 0s .25s}
.ebzu-say.on{opacity:1;visibility:visible;transition:none}
@keyframes ebzu-glow{to{background:#ffc531}}
`
/** how long the words stay (s), and so often the bar is looked for (the Harmonist has one for each element) */
const SAY = 3.2
const LOOK = 0.25

export class SurgeLine {
  readonly line = document.createElement('em') // (the bar styles every div, span and i in it)
  readonly say = document.createElement('em')
  private readonly style = document.createElement('style')
  private percent = 0
  private full = false
  private host: HTMLElement | null = null
  private look = 0
  private left = 0

  constructor() {
    this.style.textContent = CSS
    this.line.className = 'ebzu-line'
    this.line.setAttribute('aria-hidden', 'true')
    this.say.className = 'ebzu-say'
    this.say.setAttribute('role', 'status')
    document.head.append(this.style)
  }

  /** Once a frame; the page is touched only when something on it changes. */
  update(dt: number, share: number, name: string, calm: boolean): void {
    this.look -= dt
    if (this.look <= 0) {
      this.look = LOOK
      this.stand(document.querySelector<HTMLElement>('#ebe-hud:not([hidden]) .ebe-stam'))
    }
    const percent = Math.round(share * 100)
    if (percent !== this.percent) {
      this.percent = percent
      this.line.style.transform = `scaleX(${percent / 100})`
    }
    const full = share >= 1
    if (full !== this.full) {
      this.full = full
      this.line.classList.toggle('full', full)
      this.line.classList.toggle('calm', calm)
      if (full) this.tell(`${name} ready: hold a move to full`)
    }
    if (this.left > 0 && (this.left -= dt) <= 0) this.say.classList.remove('on')
  }

  tell(text: string): void {
    this.say.textContent = text
    this.say.classList.add('on')
    this.left = SAY
  }

  /** Off the page (another screen). */
  hide(): void {
    this.stand(null)
    this.look = this.left = 0
    this.say.classList.remove('on')
  }

  private stand(host: HTMLElement | null): void {
    if (host === this.host) return
    this.host?.classList.remove('ebzu-host')
    this.host = host
    this.line.remove()
    this.say.remove()
    if (!host) return
    host.classList.add('ebzu-host')
    host.querySelector('div')?.append(this.line)
    host.append(this.say)
  }

  dispose(): void {
    this.hide()
    this.style.remove()
  }
}
