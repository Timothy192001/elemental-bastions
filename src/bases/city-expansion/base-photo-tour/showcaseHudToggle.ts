// Clears the page down to the picture, and puts it back exactly. Nothing is read, listed or changed on the HUD itself:
// the way from the page to the canvas is marked with attributes, and one stylesheet rule hides whatever stands beside it.
// So a HUD piece that comes up meanwhile is hidden too, one the game shows or hides meanwhile is as the game left it, and
// taking the marks off is the whole way back.

const PATH = 'data-ebpt-path'
const KEEP = 'data-ebpt-keep'

const CSS = `[${PATH}]>:not([${PATH}],[${KEEP}]){display:none!important}`

export interface HudToggle {
  readonly hidden: boolean
  hide(): void
  /** Everything as it was. Safe to call twice. */
  restore(): void
}

/** `canvas` is the game's picture. `keep` stays on screen: the tour's own buttons, and what the host asks for (elements
 *  anywhere on the page). */
export function createHudToggle(canvas: HTMLElement, keep: readonly HTMLElement[] = []): HudToggle {
  const doc = canvas.ownerDocument
  let marked: [HTMLElement, string][] = []
  let style: HTMLStyleElement | null = null

  const mark = (e: HTMLElement, name: string): void => {
    if (e.hasAttribute(name)) return
    e.setAttribute(name, '')
    marked.push([e, name])
  }

  return {
    get hidden() {
      return style !== null
    },
    hide() {
      if (style) return
      style = doc.createElement('style')
      style.textContent = CSS
      doc.head.append(style)
      for (const e of [canvas, ...keep]) {
        mark(e, KEEP)
        for (let p = e.parentElement; p && p !== doc.documentElement; p = p.parentElement) mark(p, PATH)
      }
    },
    restore() {
      style?.remove()
      style = null
      for (const [e, name] of marked) e.removeAttribute(name)
      marked = []
    },
  }
}
