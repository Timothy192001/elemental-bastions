// What a station says on screen: the prompt that floats over its signpost (`[E] Enter the forge`, or `Tap` on a phone)
// and the panel that opens beside the hero, clear enough to see the city through. Page elements, `ebwh-` CSS.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import type { StationAction, StationInfo } from './stations.ts'

/** Fills a station's panel with something of the host's own, in place of the plain buttons. Give back how to clean up. */
export type PanelContent = (body: HTMLElement) => void | (() => void)

export interface PromptEvents {
  /** the prompt was tapped */
  onUse(): void
  onClose(): void
  onAction(action: StationAction): void
}

const CSS = `
.ebwh-prompt { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 9px; min-height: 44px; max-width: min(320px, 82vw);
  padding: 6px 16px 6px 7px; border: 1px solid rgba(255, 255, 255, 0.24); border-radius: 23px; background: rgba(12, 15, 22, 0.66); color: #fff;
  font: 600 15px/1.2 system-ui, sans-serif; text-align: left; white-space: nowrap; cursor: pointer; opacity: 0; pointer-events: none;
  transition: opacity 0.2s; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; will-change: transform; z-index: 4; }
.ebwh-prompt[data-on] { opacity: 1; pointer-events: auto; }
.ebwh-prompt kbd { min-width: 32px; height: 32px; padding: 0 8px; box-sizing: border-box; border-radius: 16px; background: var(--ebwh); color: #0c0f16;
  font: 700 14px/32px system-ui, sans-serif; text-align: center; }
.ebwh-prompt small { display: block; margin-bottom: 1px; font: 500 11px/1.2 system-ui, sans-serif; opacity: 0.74; }
.ebwh-panel { position: absolute; right: calc(20px + env(safe-area-inset-right, 0px)); top: 50%; width: min(340px, 42vw);
  max-height: calc(100% - 28px); box-sizing: border-box; padding: 18px; overflow: auto; overscroll-behavior: contain; border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.18); border-top: 2px solid var(--ebwh); background: rgba(12, 15, 22, 0.58); color: #fff;
  font: 400 14px/1.4 system-ui, sans-serif; opacity: 0; visibility: hidden; transform: translate(26px, -50%);
  transition: opacity 0.26s, transform 0.26s cubic-bezier(0.2, 0.7, 0.2, 1), visibility 0s 0.26s; z-index: 5; touch-action: pan-y; }
.ebwh-panel[data-on] { opacity: 1; visibility: visible; transform: translate(0, -50%); transition-delay: 0s; }
@media (hover: hover) { .ebwh-panel { backdrop-filter: blur(7px); -webkit-backdrop-filter: blur(7px); } }
.ebwh-panel button { -webkit-tap-highlight-color: transparent; }
.ebwh-panel h2 { margin: 0 46px 2px 0; font: 650 20px/1.2 system-ui, sans-serif; }
.ebwh-panel p { margin: 0 0 12px; opacity: 0.8; }
.ebwh-status { font-weight: 600; opacity: 1 !important; color: var(--ebwh); }
.ebwh-status:empty { display: none; }
.ebwh-close { position: absolute; right: 8px; top: 8px; width: 44px; height: 44px; border: 0; border-radius: 50%; background: transparent; color: #fff;
  font: 400 24px/1 system-ui, sans-serif; cursor: pointer; }
.ebwh-act { display: block; width: 100%; min-height: 52px; margin-top: 8px; padding: 8px 14px; box-sizing: border-box; border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.09); color: #fff; font: 600 15px/1.25 system-ui, sans-serif; text-align: left; cursor: pointer; }
.ebwh-act small { display: block; font: 400 12.5px/1.3 system-ui, sans-serif; opacity: 0.76; }
.ebwh-act:active { background: rgba(255, 255, 255, 0.24); }
@media (hover: hover) { .ebwh-act:hover, .ebwh-close:hover { background: rgba(255, 255, 255, 0.18); } }
.ebwh-act:focus-visible, .ebwh-close:focus-visible { outline: 2px solid var(--ebwh); outline-offset: 1px; }
@media (max-height: 460px) { .ebwh-panel { padding: 12px 14px; } .ebwh-panel h2 { font-size: 18px; } .ebwh-panel p { margin-bottom: 6px; }
  .ebwh-act { min-height: 46px; margin-top: 6px; padding: 5px 12px; } }
@media (orientation: portrait) and (max-width: 640px) { .ebwh-panel { left: 10px; right: 10px; top: auto; bottom: calc(10px + env(safe-area-inset-bottom, 0px));
  width: auto; max-height: 48%; transform: translate(0, 26px); } .ebwh-panel[data-on] { transform: none; } }
@media (prefers-reduced-motion: reduce) { .ebwh-panel, .ebwh-prompt { transition: none; transform: translate(0, -50%); } }
`

/** The nearest a prompt comes to the picture's edge (px, from its middle). */
const EDGE = { x: 96, top: 40, bottom: 74 }

/** Where a point of the picture (-1..1 both ways, `ahead` of the camera or not) puts the prompt, in px, kept on screen. */
export function promptPlace(ndcX: number, ndcY: number, ahead: boolean, width: number, height: number): { x: number; y: number } {
  const side = ahead ? 1 : -1
  const x = (ndcX * side * 0.5 + 0.5) * width
  // (behind the camera it waits at the bottom, on the side to turn to)
  const y = ahead ? (-ndcY * 0.5 + 0.5) * height : height
  const ex = Math.min(EDGE.x, width / 2)
  return { x: Math.max(ex, Math.min(width - ex, x)), y: Math.max(EDGE.top, Math.min(height - EDGE.bottom, y)) }
}

export class WalkupPrompts {
  private readonly style = document.createElement('style')
  private readonly prompt = document.createElement('button')
  private readonly cap = document.createElement('kbd')
  private readonly said = document.createElement('span')
  private readonly panel = document.createElement('section')
  private readonly events: PromptEvents
  private clean: (() => void) | null = null
  private shown = ''

  /** `parent` has to be positioned. */
  constructor(parent: HTMLElement, faction: FactionId, events: PromptEvents) {
    this.events = events
    this.style.textContent = CSS
    document.head.append(this.style)
    const tone = `#${FACTION_COLORS[faction].accent.toString(16).padStart(6, '0')}`
    for (const el of [this.prompt, this.panel]) el.style.setProperty('--ebwh', tone)
    this.prompt.type = 'button'
    this.prompt.className = 'ebwh-prompt'
    // never focused by a click: Enter would then be both the key and the button
    this.prompt.tabIndex = -1
    this.prompt.addEventListener('mousedown', (e) => e.preventDefault())
    this.prompt.addEventListener('click', () => events.onUse())
    this.prompt.append(this.cap, this.said)
    this.panel.className = 'ebwh-panel'
    this.panel.setAttribute('role', 'region')
    this.panel.inert = true
    // a drag, a wheel or a tap on the panel is the panel's, not the camera's
    for (const e of ['pointerdown', 'wheel', 'contextmenu'] as const) this.panel.addEventListener(e, (v) => v.stopPropagation())
    this.panel.addEventListener('mousedown', (e) => {
      if (e.target instanceof Element && !e.target.closest('input, textarea, select')) e.preventDefault()
    })
    parent.append(this.prompt, this.panel)
  }

  dispose(): void {
    this.empty()
    this.prompt.remove()
    this.panel.remove()
    this.style.remove()
  }

  /** The prompt, its middle at `x, y` px of the parent; null: none. */
  show(to: { x: number; y: number; key: string; name: string; verb: string } | null): void {
    this.prompt.toggleAttribute('data-on', to !== null)
    if (!to) return
    const text = `${to.key}|${to.name}|${to.verb}`
    if (text !== this.shown) {
      this.shown = text
      this.cap.textContent = to.key
      const name = document.createElement('small')
      name.textContent = to.name
      this.said.replaceChildren(name, to.verb)
      this.prompt.setAttribute('aria-label', `${to.name}: ${to.verb}`)
    }
    this.prompt.style.transform = `translate(${to.x.toFixed(1)}px, ${to.y.toFixed(1)}px) translate(-50%, -50%)`
  }

  /** Opens the panel of a station. `status` is a line of the host's (its gold, a queue); `content` replaces the buttons. */
  open(info: StationInfo, status: string | null, content: PanelContent | null): void {
    this.empty()
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag)
      e.textContent = text
      if (cls) e.className = cls
      return e
    }
    const close = make('button', '×', 'ebwh-close')
    close.type = 'button'
    close.setAttribute('aria-label', 'Close')
    close.addEventListener('click', () => this.events.onClose())
    const body = make('div')
    if (content) this.clean = content(body) ?? null
    else {
      for (const a of info.actions) {
        const b = make('button', a.label, 'ebwh-act')
        b.type = 'button'
        b.append(make('small', a.detail))
        b.addEventListener('click', () => this.events.onAction(a))
        body.append(b)
      }
    }
    this.panel.setAttribute('aria-label', info.name)
    this.panel.replaceChildren(close, make('h2', info.name), make('p', info.about), make('p', status ?? '', 'ebwh-status'), body)
    this.panel.scrollTop = 0
    this.panel.inert = false
    this.panel.setAttribute('data-on', '')
  }

  /** Another status line on the open panel. */
  status(text: string | null): void {
    const p = this.panel.querySelector('.ebwh-status')
    if (p) p.textContent = text ?? ''
  }

  close(): void {
    // (what it holds stays until the next one: it fades out with its words on)
    this.panel.inert = true
    this.panel.removeAttribute('data-on')
    this.clean?.()
    this.clean = null
  }

  /** A controller's step through the buttons, and its press. */
  step(way: -1 | 1): void {
    const list = [...this.panel.querySelectorAll<HTMLElement>('button, a, input, select')].filter((b) => !b.classList.contains('ebwh-close'))
    if (!list.length) return
    const at = list.indexOf(document.activeElement as HTMLElement)
    const to = at < 0 ? (way > 0 ? 0 : list.length - 1) : (at + way + list.length) % list.length
    list[to].focus({ focusVisible: true } as FocusOptions)
  }

  choose(): void {
    const on = document.activeElement
    if (on instanceof HTMLElement && this.panel.contains(on)) on.click()
    else this.step(1)
  }

  private empty(): void {
    this.clean?.()
    this.clean = null
    this.panel.replaceChildren()
  }
}
