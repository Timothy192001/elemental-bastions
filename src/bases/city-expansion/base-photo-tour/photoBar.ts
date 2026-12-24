// The photo mode's own layer over the picture: a surface that takes every touch, a few buttons, the name of the place the
// tour is at, and a line of news. CSS prefix ebpt-.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'

const CSS = `
.ebpt-root{--l:max(12px,env(safe-area-inset-left));--r:max(12px,env(safe-area-inset-right));--t:max(10px,env(safe-area-inset-top));--b:max(12px,env(safe-area-inset-bottom));
  position:fixed;inset:0;z-index:41;overflow:hidden;color:#f3e6c8;font:600 14px/18px "Avenir Next","Segoe UI",system-ui,sans-serif;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebpt-root *{box-sizing:border-box}
.ebpt-surface{position:absolute;inset:0;cursor:grab;touch-action:none;outline:none}
.ebpt-surface:active{cursor:grabbing}
.ebpt-bar{position:absolute;left:0;right:0;bottom:var(--b);display:flex;justify-content:center;gap:6px;width:fit-content;max-width:calc(100% - var(--l) - var(--r));margin:0 auto;padding:6px;border-radius:14px;background:rgba(20,17,14,.84);transition:opacity .25s,visibility .25s}
.ebpt-btn{min-height:44px;margin:0;padding:0 14px;border:1px solid rgba(243,230,200,.2);border-radius:10px;background:rgba(243,230,200,.06);color:inherit;font:inherit;white-space:nowrap;cursor:pointer;touch-action:manipulation}
.ebpt-btn:hover{background:rgba(243,230,200,.16)}
.ebpt-btn:disabled{opacity:.5;cursor:default}
.ebpt-main{border-color:#d9b45b;background:#d9b45b;color:#1a1510}
.ebpt-main:hover{background:#e6c674}
.ebpt-btn:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebpt-place{position:absolute;left:var(--l);top:var(--t);padding:6px 14px 7px;border-left:3px solid var(--c);border-radius:0 10px 10px 0;background:rgba(20,17,14,.62);font-size:17px;line-height:22px;pointer-events:none;transition:opacity .4s}
.ebpt-say{position:absolute;left:0;right:0;top:var(--t);width:fit-content;max-width:min(420px,calc(100% - 24px));margin:0 auto;padding:9px 16px;border-radius:10px;background:rgba(20,17,14,.84);text-align:center;pointer-events:none;transition:opacity .25s}
.ebpt-off{opacity:0;visibility:hidden}
.ebpt-veil{position:absolute;inset:0;background:#0c0a08;opacity:0;pointer-events:none}
.ebpt-flash{background:#fff}
@media (max-width:420px){.ebpt-btn{padding:0 10px;font-size:13px}.ebpt-bar{gap:5px}}
@media (prefers-reduced-motion:reduce){.ebpt-bar,.ebpt-place,.ebpt-say{transition:none}}
`

export type BarAct = 'tour' | 'snap' | 'hide' | 'exit'

export interface PhotoBar {
  readonly root: HTMLElement
  /** Where drags, taps and the wheel land. */
  readonly surface: HTMLElement
  /** While the tour plays its button reads Stop. */
  touring(on: boolean): void
  /** The buttons and the place's name. */
  show(on: boolean): void
  place(label: string): void
  say(text: string): void
  busy(on: boolean): void
  /** The picture fades in from dark (a cut), or a short white flash (a picture was taken). */
  veil(kind: 'cut' | 'flash'): void
  dispose(): void
}

export function createPhotoBar(doc: Document, faction: FactionId, onAct: (a: BarAct) => void): PhotoBar {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag)
    e.className = cls
    e.textContent = text
    return e
  }
  const style = doc.createElement('style')
  style.textContent = CSS
  const root = make('div', 'ebpt-root')
  root.setAttribute('role', 'region')
  root.setAttribute('aria-label', 'Photo mode')
  root.style.setProperty('--c', `#${FACTION_COLORS[faction].accent.toString(16).padStart(6, '0')}`)
  const surface = make('div', 'ebpt-surface')
  surface.tabIndex = -1
  const veil = make('div', 'ebpt-veil')
  const place = make('div', 'ebpt-place ebpt-off')
  const say = make('div', 'ebpt-say ebpt-off')
  say.setAttribute('role', 'status')
  const bar = make('div', 'ebpt-bar')
  const button = (act: BarAct, text: string, title: string, cls = ''): HTMLButtonElement => {
    const b = make('button', `ebpt-btn ${cls}`, text)
    b.type = 'button'
    b.title = title
    b.addEventListener('click', () => onAct(act))
    bar.append(b)
    return b
  }
  const tour = button('tour', 'Play tour', 'Play or stop the tour (T)')
  const snap = button('snap', 'Take photo', 'Save a picture (P)', 'ebpt-main')
  button('hide', 'Hide buttons', 'Only the city; tap to bring them back (H)')
  button('exit', 'Done', 'Back to your hero (Esc)')
  root.append(surface, veil, place, say, bar)
  doc.head.append(style)
  doc.body.append(root)

  let shown = true
  let label = ''
  let timer = 0
  const names = (): void => {
    place.classList.toggle('ebpt-off', !shown || !label)
  }
  return {
    root,
    surface,
    touring(on) {
      tour.textContent = on ? 'Stop tour' : 'Play tour'
    },
    show(on) {
      shown = on
      // a hidden button must not keep the keys
      if (!on && bar.contains(doc.activeElement)) surface.focus({ preventScroll: true })
      bar.classList.toggle('ebpt-off', !on)
      names()
    },
    place(text) {
      label = text
      if (text) place.textContent = text
      names()
    },
    say(text) {
      clearTimeout(timer)
      say.textContent = text
      say.classList.remove('ebpt-off')
      timer = window.setTimeout(() => say.classList.add('ebpt-off'), 2600)
    },
    busy(on) {
      snap.disabled = on
    },
    veil(kind) {
      veil.classList.toggle('ebpt-flash', kind === 'flash')
      for (const a of veil.getAnimations()) a.cancel()
      veil.animate([{ opacity: kind === 'flash' ? 0.7 : 1 }, { opacity: 0 }], { duration: kind === 'flash' ? 260 : 600, easing: 'ease-out' })
    },
    dispose() {
      clearTimeout(timer)
      root.remove()
      style.remove()
    },
  }
}
