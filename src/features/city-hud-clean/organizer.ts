// Organizes the walkable city HUD so only essentials remain on screen and all secondary buttons live in one Menu drawer.
import { ensureStyles, removeStyles } from './styles.ts'

export type DrawerGroup = 'views' | 'city' | 'tools'

export interface ManagedControl {
  el: HTMLElement
  group: DrawerGroup
  icon: string
  fallbackLabel: string
}

const HIDDEN_ATTR = 'data-ebhc-hidden'
const ACTIVE_CLASS = 'ebhc-active'
const SHOW_NAV_CLASS = 'ebhc-show-nav'

const ESSENTIAL_SELECTORS = [
  '[data-do="leave"]',
  '.eb-hud-menu-btn',
  '.ebwk-prompt',
  '.ebwk-pad',
  '.ebwk-stick',
  '.ebwk-joy',
  '.ebct-veil',
  '.ebct-hint',
  '.ebct-builder',
  '.ebgd-root',
  '.ebhc-backdrop',
]

function isEssential(el: HTMLElement): boolean {
  if (el.tagName === 'CANVAS' || el.tagName === 'STYLE' || el.tagName === 'SCRIPT') return true
  const role = el.getAttribute('role')
  if (role === 'dialog' || role === 'alertdialog') return true
  for (const sel of ESSENTIAL_SELECTORS) {
    if (el.matches(sel) || el.closest(sel)) return true
  }
  const cls = typeof el.className === 'string' ? el.className : ''
  if (cls.includes('ebwk-') || cls.includes('ebgd-') || cls.includes('ebhc-')) return true
  // Keep active Build toggle visible while placing buildings so the player can exit Build mode directly
  if (el.getAttribute('data-do') === 'build' && el.getAttribute('aria-pressed') === 'true') return true
  return false
}

function classifyControl(el: HTMLElement): { group: DrawerGroup; icon: string; fallbackLabel: string } {
  const act = el.getAttribute('data-do') || ''
  const cls = typeof el.className === 'string' ? el.className : ''

  if (act === 'outpost') return { group: 'views', icon: '🏰', fallbackLabel: 'Military Outpost' }
  if (act === 'city') return { group: 'views', icon: '🌆', fallbackLabel: 'Giant City' }
  if (act === 'defend') return { group: 'views', icon: '⚔️', fallbackLabel: 'Defend' }
  if (act === 'build') return { group: 'views', icon: '🔨', fallbackLabel: 'Build' }

  if (act === 'base') return { group: 'city', icon: '🏛️', fallbackLabel: 'Base Menu' }
  if (act === 'defense') return { group: 'city', icon: '🛡️', fallbackLabel: 'Defense' }
  if (act === 'visit') return { group: 'city', icon: '🧭', fallbackLabel: 'Visit' }
  if (cls.includes('ebcs-open')) return { group: 'city', icon: '📍', fallbackLabel: 'Stations' }
  if (cls.includes('ebft-open')) return { group: 'city', icon: '🪧', fallbackLabel: 'Quick Travel' }
  if (cls.includes('ebcx-whole')) return { group: 'city', icon: '🗺️', fallbackLabel: 'City Map' }

  if (act === 'time') return { group: 'tools', icon: '🌅', fallbackLabel: 'Time of Day' }
  if (cls.includes('ebdq-pill')) return { group: 'tools', icon: '📜', fallbackLabel: 'Quests' }
  if (cls.includes('ebcu-open')) return { group: 'tools', icon: '🎀', fallbackLabel: 'Decorate' }
  if (cls.includes('ebsn-open') || cls.includes('ebpm-open')) return { group: 'tools', icon: '📷', fallbackLabel: 'Photo' }
  if (cls.includes('ebem-open')) return { group: 'tools', icon: '🙌', fallbackLabel: 'Emotes' }

  const text = (el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '').toLowerCase()
  if (text.includes('sound') || text.includes('audio') || text.includes('mix')) return { group: 'tools', icon: '🔊', fallbackLabel: 'Sound Mixer' }
  if (text.includes('quest')) return { group: 'tools', icon: '📜', fallbackLabel: 'Quests' }
  if (text.includes('photo')) return { group: 'tools', icon: '📷', fallbackLabel: 'Photo' }
  if (text.includes('emote')) return { group: 'tools', icon: '🙌', fallbackLabel: 'Emotes' }
  if (text.includes('weather')) return { group: 'tools', icon: '🌦️', fallbackLabel: 'Weather' }
  if (text.includes('chronicle') || text.includes('lore')) return { group: 'city', icon: '📖', fallbackLabel: 'Chronicle' }
  if (text.includes('loadout') || text.includes('wardrobe')) return { group: 'tools', icon: '🧥', fallbackLabel: 'Loadouts' }
  if (text.includes('skill')) return { group: 'tools', icon: '✨', fallbackLabel: 'Skills' }
  if (text.includes('map')) return { group: 'city', icon: '🗺️', fallbackLabel: 'City Map' }
  if (text.includes('travel')) return { group: 'city', icon: '🪧', fallbackLabel: 'Quick Travel' }

  return { group: 'tools', icon: '•', fallbackLabel: 'Tool' }
}

/** Its words, with a gap between a name and the count beside it ("Quests 0/4"). */
function wordsOf(node: Node): string {
  if (!node.childNodes?.length) return node.textContent || ''
  return Array.from(node.childNodes, wordsOf).join(' ')
}

export function labelForControl(ctrl: ManagedControl): string {
  const raw = wordsOf(ctrl.el).replace(/\s+/g, ' ').trim()
  if (raw) return raw
  if (ctrl.el.classList.contains('ebcx-whole')) return 'City Map'
  const aria = (ctrl.el.getAttribute('aria-label') || '').trim()
  if (aria) {
    const short = aria.split(':')[0]?.trim() || aria
    return short.length <= 18 ? short : ctrl.fallbackLabel
  }
  const title = (ctrl.el.getAttribute('title') || '').trim()
  if (title) return title
  return ctrl.fallbackLabel
}

const GROUP_TITLES: Record<DrawerGroup, string> = {
  views: 'Views & Build',
  city: 'City & Travel',
  tools: 'Activities & Tools',
}

const GROUP_ORDER: DrawerGroup[] = ['views', 'city', 'tools']

/** Written only when it is not so already: even the same value again works out the page's styles anew. */
function setClass(el: HTMLElement, name: string, on: boolean): void {
  if (el.classList.contains(name) !== on) el.classList.toggle(name, on)
}

export class CityHudOrganizer {
  private readonly doc: Document
  private root: HTMLElement | null = null
  private menuBtn: HTMLButtonElement | null = null
  private backdrop: HTMLElement | null = null
  private bodyEl: HTMLElement | null = null
  private observer: MutationObserver | null = null
  private managed = new Map<HTMLElement, ManagedControl>()
  private hiddenEls = new Set<HTMLElement>()
  private open = false
  private showNav = false
  private disposed = false
  private refreshing = false
  private lastSignature = ''

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.open) {
      e.preventDefault()
      e.stopPropagation()
      this.setOpen(false)
    }
  }

  constructor(doc: Document = document) {
    this.doc = doc
  }

  get isOpen(): boolean {
    return this.open
  }

  get managedCount(): number {
    return this.managed.size
  }

  /** Sync with the current DOM. Safe to call on mode change or periodically. */
  sync(inCityMode: boolean): void {
    if (this.disposed) return
    const found = inCityMode ? this.doc.querySelector<HTMLElement>('.ebct-root') : null
    if (!found) {
      this.detach()
      return
    }
    if (this.root !== found) {
      this.detach()
      this.attach(found)
    }
    this.refresh()
  }

  private attach(root: HTMLElement): void {
    this.root = root
    ensureStyles(this.doc)

    const top = root.querySelector<HTMLElement>('.ebct-top')
    if (top) {
      const btn = this.doc.createElement('button')
      btn.type = 'button'
      btn.className = 'eb-hud-menu-btn'
      btn.setAttribute('aria-label', 'City menu')
      btn.setAttribute('aria-haspopup', 'dialog')
      btn.setAttribute('aria-expanded', 'false')
      btn.innerHTML =
        '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
        '<path d="M3 5h14M3 10h14M3 15h14"/></svg><span>Menu</span>'
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        this.setOpen(!this.open)
      })
      top.appendChild(btn)
      this.menuBtn = btn
    }

    const backdrop = this.doc.createElement('div')
    backdrop.className = 'ebhc-backdrop'
    backdrop.hidden = true
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.setOpen(false)
    })

    const drawer = this.doc.createElement('div')
    drawer.className = 'ebhc-drawer'
    drawer.setAttribute('role', 'dialog')
    drawer.setAttribute('aria-modal', 'true')
    drawer.setAttribute('aria-label', 'City menu')

    const head = this.doc.createElement('div')
    head.className = 'ebhc-head'

    const title = this.doc.createElement('h3')
    title.className = 'ebhc-head-title'
    title.textContent = 'City Menu'

    const closeBtn = this.doc.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'ebhc-close'
    closeBtn.setAttribute('aria-label', 'Close menu')
    closeBtn.textContent = '✕'
    closeBtn.addEventListener('click', () => this.setOpen(false))

    head.appendChild(title)
    head.appendChild(closeBtn)

    const bodyEl = this.doc.createElement('div')
    bodyEl.className = 'ebhc-body'

    drawer.appendChild(head)
    drawer.appendChild(bodyEl)
    backdrop.appendChild(drawer)
    root.appendChild(backdrop)

    this.backdrop = backdrop
    this.bodyEl = bodyEl

    const win = this.doc.defaultView
    win?.addEventListener('keydown', this.onKeyDown, true)

    if (typeof MutationObserver !== 'undefined') {
      this.observer = new MutationObserver((records) => {
        if (records.some((r) => this.matters(r))) this.refresh()
      })
      this.observer.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ['class', 'aria-pressed', 'hidden'],
      })
    }
  }

  /**
   * Does the menu have to look again for this? Much of the city's page is written every frame, most of it with what was
   * there already; only a real change to the page's own state, to its rows of buttons or to a button in the menu counts.
   * (What this misses, `sync` finds within a second.)
   */
  private matters(r: MutationRecord): boolean {
    const t = r.target as HTMLElement
    const { root } = this
    if (!root) return false
    if (r.type === 'attributes') {
      if (t !== root && !this.managed.has(t) && t.parentElement !== root) return false
      return t !== this.backdrop && t.getAttribute(r.attributeName!) !== r.oldValue
    }
    if (t === root || t.parentElement === root) return !t.closest('.ebhc-backdrop') && [...r.addedNodes, ...r.removedNodes].some((n) => n.nodeType === 1)
    // the words on a button are read only while the menu shows them
    if (this.open) for (const el of this.managed.keys()) if (el.contains(t)) return true
    return false
  }

  refresh(): void {
    const root = this.root
    if (!root || this.refreshing) return
    this.refreshing = true
    try {
      this.refreshInner(root)
    } finally {
      this.refreshing = false
      // (all of it has just been seen, and the rest was written here)
      this.observer?.takeRecords()
    }
  }

  private refreshInner(root: HTMLElement): void {
    const defending = root.classList.contains('ebct-defend')
    setClass(root, ACTIVE_CLASS, !defending)
    setClass(root, SHOW_NAV_CLASS, this.showNav)

    if (this.menuBtn && this.menuBtn.hidden !== defending) {
      this.menuBtn.hidden = defending
    }
    if (defending) {
      if (this.open) this.setOpen(false)
      return
    }

    const nextManaged = new Map<HTMLElement, ManagedControl>()
    const nextHidden = new Set<HTMLElement>()

    // 1. Secondary buttons in .ebct-top (everything except Leave, Menu, and active Build)
    const top = root.querySelector<HTMLElement>('.ebct-top')
    if (top) {
      const views = top.querySelector<HTMLElement>('.ebct-views')
      if (views) {
        nextHidden.add(views)
        for (const btn of views.querySelectorAll<HTMLElement>('button')) {
          if (!isEssential(btn)) {
            nextManaged.set(btn, { el: btn, ...classifyControl(btn) })
          }
        }
      }
      for (const child of Array.from(top.children) as HTMLElement[]) {
        if (child === views || child.tagName === 'H2' || isEssential(child)) continue
        if (child.tagName === 'BUTTON' || child.getAttribute('role') === 'button') {
          nextHidden.add(child)
          nextManaged.set(child, { el: child, ...classifyControl(child) })
        }
      }
    }

    // 2. Quick Travel & Full Map buttons inside .ebnv-hud (the whole .ebnv-hud is hidden by CSS unless showNav is on)
    const navHud = root.querySelector<HTMLElement>('.ebnv-hud')
    if (navHud) {
      const quickTravel = navHud.querySelector<HTMLElement>('.ebft-open')
      if (quickTravel) {
        nextManaged.set(quickTravel, { el: quickTravel, ...classifyControl(quickTravel) })
      }
      const fullMap = navHud.querySelector<HTMLElement>('.ebcx-whole')
      if (fullMap) {
        nextManaged.set(fullMap, { el: fullMap, ...classifyControl(fullMap) })
      }
    }

    // 3. Direct floating plugin buttons / pills inside .ebct-root (Stations, Quests, Decorate, Photo, Emotes, future plugins)
    for (const child of Array.from(root.children) as HTMLElement[]) {
      if (
        child === top ||
        child === navHud ||
        child === this.backdrop ||
        child.classList.contains('ebcx-strip') ||
        isEssential(child)
      ) {
        continue
      }
      if (child.tagName === 'BUTTON' || child.getAttribute('role') === 'button') {
        nextHidden.add(child)
        nextManaged.set(child, { el: child, ...classifyControl(child) })
      }
    }

    // Apply/remove data-ebhc-hidden only when changed to avoid triggering MutationObserver loops
    for (const prev of this.hiddenEls) {
      if (!nextHidden.has(prev)) {
        prev.removeAttribute(HIDDEN_ATTR)
      }
    }
    for (const el of nextHidden) {
      if (el.getAttribute(HIDDEN_ATTR) !== '1') {
        el.setAttribute(HIDDEN_ATTR, '1')
      }
    }

    this.hiddenEls = nextHidden
    this.managed = nextManaged

    if (this.open && this.signature() !== this.lastSignature) this.renderDrawer()
  }

  /** What the open menu shows. */
  private signature(): string {
    return [...this.managed.values()]
      .map((c) => `${c.group}|${labelForControl(c)}|${c.el.getAttribute('aria-pressed') ?? ''}|${c.el.hidden ? '1' : '0'}`)
      .join('\n')
  }

  setOpen(open: boolean): void {
    if (this.open === open) return
    this.open = open
    if (this.menuBtn) {
      this.menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false')
    }
    if (this.backdrop) {
      this.backdrop.hidden = !open
    }
    if (open) this.renderDrawer()
  }

  private renderDrawer(): void {
    const body = this.bodyEl
    if (!body) return
    this.lastSignature = this.signature()
    // (drawn anew under a thumb that has scrolled it)
    const { scrollTop } = body
    body.innerHTML = ''

    const grouped: Record<DrawerGroup, ManagedControl[]> = {
      views: [],
      city: [],
      tools: [],
    }
    for (const ctrl of this.managed.values()) {
      if (ctrl.el.hidden) continue
      grouped[ctrl.group].push(ctrl)
    }

    let renderedAny = false
    for (const group of GROUP_ORDER) {
      const list = grouped[group]
      if (!list.length) continue
      renderedAny = true

      const section = this.doc.createElement('div')
      const heading = this.doc.createElement('p')
      heading.className = 'ebhc-group-label'
      heading.textContent = GROUP_TITLES[group]
      section.appendChild(heading)

      const grid = this.doc.createElement('div')
      grid.className = 'ebhc-grid'

      for (const ctrl of list) {
        const tile = this.doc.createElement('button')
        tile.type = 'button'
        tile.className = 'ebhc-tile'
        const pressed = ctrl.el.getAttribute('aria-pressed')
        if (pressed === 'true') tile.setAttribute('aria-pressed', 'true')

        const iconSpan = this.doc.createElement('span')
        iconSpan.className = 'ebhc-tile-icon'
        iconSpan.setAttribute('aria-hidden', 'true')
        iconSpan.textContent = ctrl.icon

        const textSpan = this.doc.createElement('span')
        textSpan.className = 'ebhc-tile-text'
        textSpan.textContent = labelForControl(ctrl)

        tile.appendChild(iconSpan)
        tile.appendChild(textSpan)

        tile.addEventListener('click', (e) => {
          e.stopPropagation()
          this.setOpen(false)
          ctrl.el.click()
        })
        grid.appendChild(tile)
      }

      section.appendChild(grid)
      body.appendChild(section)
    }

    // HUD Display toggle for Minimap & Compass
    const hasNav = !!(this.root?.querySelector('.ebnv-hud') || this.root?.querySelector('.ebcx-strip'))
    if (hasNav) {
      renderedAny = true
      const section = this.doc.createElement('div')
      const heading = this.doc.createElement('p')
      heading.className = 'ebhc-group-label'
      heading.textContent = 'Display'
      section.appendChild(heading)

      const grid = this.doc.createElement('div')
      grid.className = 'ebhc-grid'

      const navToggle = this.doc.createElement('button')
      navToggle.type = 'button'
      navToggle.className = 'ebhc-tile'
      navToggle.setAttribute('aria-pressed', this.showNav ? 'true' : 'false')
      navToggle.innerHTML =
        '<span class="ebhc-tile-icon" aria-hidden="true">🧭</span>' +
        '<span class="ebhc-tile-text">' + (this.showNav ? 'Minimap: On' : 'Minimap: Off') + '</span>'
      navToggle.addEventListener('click', (e) => {
        e.stopPropagation()
        this.showNav = !this.showNav
        this.root?.classList.toggle(SHOW_NAV_CLASS, this.showNav)
        this.renderDrawer()
      })
      grid.appendChild(navToggle)
      section.appendChild(grid)
      body.appendChild(section)
    }

    if (!renderedAny) {
      const empty = this.doc.createElement('p')
      empty.className = 'ebhc-empty'
      empty.textContent = 'No extra city tools available.'
      body.appendChild(empty)
    }
    if (scrollTop > 0) body.scrollTop = scrollTop
  }

  private detach(): void {
    this.observer?.disconnect()
    this.observer = null

    const win = this.doc.defaultView
    win?.removeEventListener('keydown', this.onKeyDown, true)

    for (const el of this.hiddenEls) {
      el.removeAttribute(HIDDEN_ATTR)
    }
    this.hiddenEls.clear()
    this.managed.clear()

    if (this.root) {
      this.root.classList.remove(ACTIVE_CLASS, SHOW_NAV_CLASS)
      this.root = null
    }
    this.menuBtn?.remove()
    this.menuBtn = null
    this.backdrop?.remove()
    this.backdrop = null
    this.bodyEl = null
    this.open = false
  }

  dispose(): void {
    this.disposed = true
    this.detach()
    removeStyles(this.doc)
  }
}
