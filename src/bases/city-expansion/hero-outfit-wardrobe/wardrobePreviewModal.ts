// The wardrobe's side panel. The hero is not drawn here: they stand in the open part of the screen, and every pick goes
// to `onApply` at once, so the robe itself is the preview. Nothing is stored here either: `onSave` does that. Closed
// without saving, the hero is given back what they wore.
import type { FactionId } from '../../core/index.ts'
import { FACTION_INFO, emblemSvg } from '../../factions/picker/index.ts'
import {
  CRESTS, FABRICS, MANTLES, METALS, PRESETS, SASHES, normalizeOutfit, presetOf, sameOutfit, shownColor,
  type Outfit, type OutfitOption, type OutfitPart,
} from './outfitCatalog.ts'
import { addStyles } from './styles.ts'

export interface WardrobePanelProps {
  /** Dress the hero like this, now: after every pick, and once more with the old outfit when changes are dropped. A promise
   *  that comes back false (a cape's file did not come) is told to the player. */
  onApply: (outfit: Outfit) => void | Promise<boolean>
  /** Keep it. False: the device would not store it. */
  onSave: (outfit: Outfit) => boolean | void
  /** Shows the hero's other side; without it there is no button for it. */
  onTurn?: () => void
  onClose?: () => void
  /** Where the panel goes; the page's body by default. */
  parent?: HTMLElement
}

export interface WardrobePanel {
  /** `saved`: what the hero wears now. */
  open(faction: FactionId, saved: Outfit): void
  /** Changes that were not saved are taken back. */
  close(): void
  readonly isOpen: boolean
  readonly outfit: Outfit
  /** The panel's edges on the page, for a camera that keeps the hero beside it (`frameBeside`). */
  bounds(): DOMRect
  destroy(): void
}

type Tab = 'presets' | OutfitPart
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'presets', label: 'Outfits' },
  { id: 'fabric', label: 'Robe' },
  { id: 'metal', label: 'Trim' },
  { id: 'sash', label: 'Sash' },
  { id: 'mantle', label: 'Mantle' },
  { id: 'crest', label: 'Crest' },
]

const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`
const STORE_FAILED = 'This device would not store it. The outfit lasts until you leave the game.'
const GEAR_FAILED = 'The mantle could not be loaded. Check the connection and pick it again.'

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.textContent = text
  return e
}

function button(cls: string, text: string, key: string, press: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.dataset.key = key
  b.addEventListener('click', press)
  return b
}

export function createWardrobePanel(props: WardrobePanelProps): WardrobePanel {
  addStyles(document)
  let faction: FactionId = 'stone'
  let saved = normalizeOutfit()
  let outfit = saved
  let tab: Tab = 'presets'
  let isOpen = false
  let returnFocus: HTMLElement | null = null
  /** counts up with each pick: only the newest one's answer is told */
  let picks = 0

  const root = make('div', 'ebwo-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Wardrobe')
  const crest = make('span', 'ebwo-crest')
  const title = make('div', 'ebwo-title')
  const worn = make('span', '')
  title.append(make('h2', '', 'Wardrobe'), worn)
  const head = make('div', 'ebwo-head')
  head.append(crest, title)
  if (props.onTurn) {
    const turn = button('ebwo-close', 'Turn', 'turn', props.onTurn)
    turn.setAttribute('aria-label', 'Turn the hero around')
    head.append(turn)
  }
  head.append(button('ebwo-close', 'Close', 'close', shut))

  const tabs = make('div', 'ebwo-tabs')
  tabs.setAttribute('role', 'tablist')
  const tabButtons = TABS.map(({ id, label }) => {
    const b = button('ebwo-tab', label, `tab-${id}`, () => pickTab(id))
    b.id = `ebwo-tab-${id}`
    b.setAttribute('role', 'tab')
    b.setAttribute('aria-controls', 'ebwo-body')
    tabs.append(b)
    return b
  })
  const body = make('div', 'ebwo-body')
  body.id = 'ebwo-body'
  body.setAttribute('role', 'tabpanel')
  const said = make('p', '')
  said.setAttribute('role', 'status')
  const undo = button('ebwo-undo', 'Undo changes', 'undo', () => wear(saved))
  const save = button('ebwo-save', 'Save outfit', 'save', () => {
    const kept = props.onSave(outfit)
    saved = outfit
    said.textContent = kept === false ? STORE_FAILED : ''
    draw()
  })
  const foot = make('div', 'ebwo-foot')
  foot.append(said, undo, save)
  root.append(head, tabs, body, foot)
  ;(props.parent ?? document.body).append(root)

  function show(next: Outfit): void {
    const mine = ++picks
    void Promise.resolve(props.onApply(next)).then((ok) => {
      if (ok === false && mine === picks && isOpen) said.textContent = GEAR_FAILED
    }, () => {})
  }

  function wear(next: Outfit): void {
    if (!isOpen) return
    outfit = normalizeOutfit(next)
    said.textContent = ''
    show(outfit)
    draw()
  }

  function pickTab(id: Tab): void {
    tab = id
    body.scrollTop = 0
    draw()
  }

  function dot(hex: number, cls = ''): HTMLElement {
    const d = make('i', `ebwo-dot ${cls}`.trim())
    d.style.setProperty('--dye', css(hex))
    return d
  }

  function option(key: string, name: string, note: string, on: boolean, press: () => void, picture?: HTMLElement): HTMLElement {
    const b = button('ebwo-opt', '', key, press)
    b.setAttribute('aria-pressed', String(on))
    const words = make('span', 'ebwo-words')
    words.append(make('b', '', name))
    if (note) words.append(make('small', '', note))
    if (picture) b.append(picture)
    b.append(words)
    return b
  }

  function options(): HTMLElement[] {
    if (tab === 'presets') {
      return PRESETS[faction].map((p) => {
        const trio = make('span', 'ebwo-trio')
        for (const part of ['fabric', 'sash', 'metal'] as const) {
          const i = make('i', '')
          i.style.setProperty('--dye', css(shownColor(faction, part, p.outfit[part])))
          trio.append(i)
        }
        return option(p.id, p.name, p.note, sameOutfit(p.outfit, outfit), () => wear(p.outfit), trio)
      })
    }
    const part = tab
    const put = (o: OutfitOption, note = '', picture?: HTMLElement): HTMLElement => option(`${part}-${o.id}`, o.name, note, outfit[part] === o.id, () => wear({ ...outfit, [part]: o.id }), picture)
    switch (part) {
      case 'fabric': return FABRICS.map((o) => put(o, '', dot(shownColor(faction, part, o.id))))
      case 'metal': return METALS.map((o) => put(o, '', dot(shownColor(faction, part, o.id), 'metal')))
      case 'sash': return SASHES.map((o) => put(o, '', dot(shownColor(faction, part, o.id))))
      case 'mantle': return MANTLES.map((o) => put(o, o.note))
      case 'crest': return CRESTS.map((o) => put(o, o.note))
    }
  }

  function draw(): void {
    const active = document.activeElement
    const key = active instanceof HTMLElement && root.contains(active) ? active.dataset.key : undefined
    const changed = !sameOutfit(outfit, saved)
    root.style.setProperty('--ebwo-c', FACTION_INFO[faction].color)
    crest.innerHTML = emblemSvg(faction)
    worn.textContent = presetOf(faction, outfit)?.name ?? 'Your own mix'
    TABS.forEach(({ id }, i) => {
      tabButtons[i].setAttribute('aria-selected', String(id === tab))
      tabButtons[i].tabIndex = id === tab ? 0 : -1
    })
    body.setAttribute('aria-labelledby', `ebwo-tab-${tab}`)
    const list = make('div', `ebwo-list${['presets', 'mantle', 'crest'].includes(tab) ? ' wide' : ''}`)
    list.append(...options())
    const top = body.scrollTop
    body.replaceChildren(list)
    body.scrollTop = top
    undo.disabled = save.disabled = !changed
    save.textContent = changed ? 'Save outfit' : 'Saved'
    // the pressed button was drawn again, or can no longer be pressed
    if (key) (root.querySelector<HTMLButtonElement>(`[data-key="${key}"]:not(:disabled)`) ?? tabButtons[TABS.findIndex((t) => t.id === tab)]).focus({ preventScroll: true })
  }

  // On window, before the game's own listeners; only there while open, so the walk gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    const at = tabButtons.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) shut()
    } else if (e.key === 'Tab') {
      const stops = [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => b.tabIndex >= 0)
      const i = stops.indexOf(document.activeElement as HTMLButtonElement)
      e.preventDefault()
      stops[i < 0 ? 0 : (i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    } else if (at >= 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const to = (at + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length
      e.preventDefault()
      tabButtons[to].focus()
      pickTab(TABS[to].id)
    }
  }

  function shut(): void {
    if (!isOpen) return
    if (!sameOutfit(outfit, saved)) show((outfit = saved))
    isOpen = false
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
    props.onClose?.()
  }

  // nothing done on the panel reaches the walk beside it
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open(f, now) {
      if (isOpen) shut()
      isOpen = true
      faction = f
      saved = outfit = normalizeOutfit(now)
      said.textContent = ''
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      root.hidden = false
      window.addEventListener('keydown', onKey, true)
      pickTab('presets')
      tabButtons[0].focus({ preventScroll: true })
    },
    close: shut,
    get isOpen() { return isOpen },
    get outfit() { return outfit },
    bounds: () => root.getBoundingClientRect(),
    destroy() {
      shut()
      root.remove()
    },
  }
}
