// "Your Base" with three buttons on top where there were six: Grounds, Upgrades and Menu. Menu holds the tabs that are
// needed now and then, and the way out. They are only put out of sight and pressed from here; the open tab always shows.
import { onTap } from './tap.ts'

/** the first tabs stay; the others are in the menu */
export const KEPT = 2

export class BaseMenu {
  readonly screen: HTMLElement
  private readonly top: HTMLElement
  private readonly wrap = document.createElement('div')
  private readonly button = document.createElement('button')
  private readonly list = document.createElement('div')
  private readonly entries: { b: HTMLButtonElement; of: HTMLElement }[] = []
  private readonly tabs: readonly HTMLElement[]

  /** Null while the base screen has not been made yet, or is laid out in a way this does not know. */
  static on(screen: HTMLElement | null): BaseMenu | null {
    const top = screen?.querySelector<HTMLElement>('.ebst-top')
    const tabs = top ? [...top.querySelectorAll<HTMLElement>('.ebst-tabs [role=tab]')] : []
    const leave = top?.querySelector<HTMLElement>('.ebst-leave')
    return screen && top && leave && tabs.length > KEPT ? new BaseMenu(screen, top, tabs, leave) : null
  }

  private constructor(screen: HTMLElement, top: HTMLElement, tabs: readonly HTMLElement[], leave: HTMLElement) {
    this.screen = screen
    this.top = top
    this.tabs = tabs
    const { wrap, button, list } = this
    wrap.className = 'ebho-base'
    button.type = 'button'
    button.className = 'ebho-menu'
    button.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg><span>Menu</span>'
    button.setAttribute('aria-expanded', 'false')
    button.setAttribute('aria-label', 'Base menu')
    list.className = 'ebho-list'
    list.setAttribute('role', 'group')
    list.setAttribute('aria-label', 'Base menu')
    list.hidden = true
    for (const of of [...tabs.slice(KEPT), leave]) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = of.textContent
      if (of === leave) b.className = 'ebho-leave'
      onTap(b, () => {
        this.toggle(false)
        of.click()
      })
      this.entries.push({ b, of })
      list.append(b)
    }
    onTap(button, () => this.toggle())
    wrap.append(button, list)
    top.append(wrap)
    tabs.forEach((t, i) => i >= KEPT && t.classList.add('ebho-tab'))
    top.classList.add('ebho-top')
    // a tap anywhere else puts it away
    screen.addEventListener('pointerdown', this.elsewhere, true)
  }

  get isOpen(): boolean {
    return !this.list.hidden
  }

  toggle(on = !this.isOpen): void {
    if (on === this.isOpen) return
    if (on) for (const { b, of } of this.entries) b.setAttribute('aria-current', String(of.getAttribute('aria-selected') === 'true'))
    this.list.hidden = !on
    this.button.setAttribute('aria-expanded', String(on))
  }

  private readonly elsewhere = (e: Event): void => {
    if (this.isOpen && !this.wrap.contains(e.target as Node)) this.toggle(false)
  }

  /** True: the key was for the menu. */
  key(code: string): boolean {
    if (code !== 'Escape' || !this.isOpen || this.screen.hidden) return false
    this.toggle(false)
    this.button.focus({ preventScroll: true })
    return true
  }

  dispose(): void {
    this.screen.removeEventListener('pointerdown', this.elsewhere, true)
    this.top.classList.remove('ebho-top')
    for (const t of this.tabs) t.classList.remove('ebho-tab')
    this.wrap.remove()
  }
}
