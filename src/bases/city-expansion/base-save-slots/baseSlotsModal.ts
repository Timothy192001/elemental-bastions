// "Your bases" (prefix ebsl-): every base as a tile with its map, and what can be done with the chosen one. It holds
// nothing of its own: each button is one `changeBaseSlots`, stored at once.
import { FACTION_IDS, FACTION_NAMES } from '../../core/index.ts'
import {
  MAX_BASES, NAME_MAX, activeBase, changeBaseSlots, createBase, deleteBase, duplicateBase, importBase, loadBaseSlots,
  renameBase, setBaseFaction, useBase, type BaseSlot, type BaseSlots, type SlotChange,
} from './baseSlotStore.ts'
import { exportCity } from './cityCode.ts'
import { cityMap } from './cityMap.ts'
import { FACTION_CSS, addStyles } from './styles.ts'

export interface BaseSlotsModalProps {
  /** "Use this base" was pressed and stored; the screen has closed. Build this city now. */
  onUse?: (base: BaseSlot) => void
  /** Something was stored. If the base in use is another one now, or was changed, `activeBase(slots)` is new. */
  onChange?: (slots: BaseSlots) => void
  /** Closed without choosing another base. */
  onClose?: () => void
  /** Where the screen goes; the page's body by default. */
  parent?: HTMLElement
}

export interface BaseSlotsModal {
  open(): void
  close(): void
  readonly isOpen: boolean
  /** Takes the screen off the page for good. */
  destroy(): void
}

type View = 'base' | 'rename' | 'delete' | 'export' | 'import' | 'new'

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export function createBaseSlotsModal(props: BaseSlotsModalProps = {}): BaseSlotsModal {
  addStyles(document)
  let slots = loadBaseSlots()
  let chosen = slots.active
  let view: View = 'base'
  let isOpen = false
  let returnFocus: HTMLElement | null = null

  const root = make('div', 'ebsl-root')
  root.hidden = true
  root.tabIndex = -1
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Your bases')
  const head = make('div', 'ebsl-head')
  const count = make('span', 'ebsl-count')
  const closeButton = button('Close', 'close', close)
  const msg = make('p', 'ebsl-msg')
  msg.setAttribute('role', 'status')
  head.append(make('h2', '', 'Your bases'), msg, count, closeButton)
  const left = make('div', 'ebsl-left')
  const side = make('div', 'ebsl-side')
  const body = make('div', 'ebsl-body')
  body.append(left, side)
  root.append(head, body)
  ;(props.parent ?? document.body).append(root)

  /** `key` is how the focus finds the button again after everything has been drawn anew. */
  function button(text: string, key: string, press: () => void, cls = ''): HTMLButtonElement {
    const b = make('button', cls, text)
    b.type = 'button'
    b.dataset.key = key
    b.addEventListener('click', press)
    return b
  }

  function say(text: string, bad = false): void {
    msg.textContent = text
    msg.dataset.bad = String(bad)
  }

  const base = (): BaseSlot => slots.bases.find((b) => b.id === chosen) ?? activeBase(slots)

  function go(to: View, focus: string): void {
    view = to
    say('')
    draw(focus)
  }

  /** Stores one change. The answer goes to the screen: what was done, or why not. */
  function apply(change: (s: BaseSlots) => SlotChange, done: (b: BaseSlot) => string, focus: string): boolean {
    const r = changeBaseSlots(change)
    if (!r.ok) {
      // what is stored may not be what is shown: another tab may have changed it
      slots = loadBaseSlots()
      if (view === 'base' || !slots.bases.some((b) => b.id === chosen)) draw(focus)
      say(r.error, true)
      return false
    }
    slots = r.slots
    chosen = r.id
    view = 'base'
    draw(focus)
    say(done(base()))
    props.onChange?.(slots)
    return true
  }

  function draw(focus?: string): void {
    const full = slots.bases.length >= MAX_BASES
    const now = base()
    chosen = now.id
    root.style.setProperty('--c', FACTION_CSS[now.city.faction])
    count.textContent = `${slots.bases.length} of ${MAX_BASES}`

    const tiles = make('ul', 'ebsl-tiles')
    for (const b of slots.bases) {
      const { faction, name } = b.city
      const tile = button('', b.id, () => {
        chosen = b.id
        go('base', b.id)
      }, 'ebsl-tile')
      tile.style.setProperty('--c', FACTION_CSS[faction])
      tile.setAttribute('aria-pressed', String(b === now && view !== 'new' && view !== 'import'))
      tile.append(cityMap(b.city), make('b', '', name), make('span', '', b.id === slots.active ? `${FACTION_NAMES[faction]} · In use` : FACTION_NAMES[faction]))
      const li = make('li', '')
      li.append(tile)
      tiles.append(li)
    }
    const more = make('div', 'ebsl-more')
    const add = button('New base', 'new', () => go('new', 'stone'))
    const paste = button('Paste a city', 'import', () => go('import', 'paste'))
    add.disabled = paste.disabled = full
    more.append(add, paste)
    if (full) more.append(make('span', 'ebsl-count', 'All places are taken. Delete a base to make room.'))
    left.replaceChildren(tiles, more)

    side.replaceChildren(...PANELS[view](now))
    if (!focus) return
    const target = root.querySelector<HTMLElement>(`[data-key="${focus}"]:not(:disabled)`) ?? root.querySelector<HTMLElement>(`[data-key="${chosen}"]`)
    target?.focus({ preventScroll: true })
    if (target instanceof HTMLInputElement || (target instanceof HTMLTextAreaElement && target.readOnly)) target.select()
    // on an upright phone the chosen base stands above the tiles
    root.scrollTop = side.scrollTop = 0
  }

  const back = (focus: string): HTMLButtonElement => button('Cancel', 'back', () => go('base', focus))

  function row(...buttons: HTMLElement[]): HTMLElement {
    const r = make('div', 'ebsl-row')
    r.append(...buttons)
    return r
  }

  /** The four factions as buttons. */
  function factions(pressed: string | null, press: (f: (typeof FACTION_IDS)[number]) => void): HTMLElement {
    return row(...FACTION_IDS.map((f) => {
      const b = button(FACTION_NAMES[f], f, () => press(f), 'ebsl-faction')
      b.style.setProperty('--c', FACTION_CSS[f])
      if (pressed) b.setAttribute('aria-pressed', String(f === pressed))
      return b
    }))
  }

  const PANELS: Readonly<Record<View, (b: BaseSlot) => (HTMLElement | SVGElement)[]>> = {
    base(b) {
      const inUse = b.id === slots.active
      const use = button(inUse ? 'In use' : 'Use this base', 'use', () => {
        if (!apply((s) => useBase(s, b.id), (n) => `${n.city.name} is in use`, 'use')) return
        shut()
        props.onUse?.(activeBase(slots))
      }, 'ebsl-main')
      use.disabled = inUse
      const copy = button('Duplicate', 'duplicate', () => {
        apply((s) => duplicateBase(s, b.id), (n) => `Copied as ${n.city.name}`, 'duplicate')
      })
      copy.disabled = slots.bases.length >= MAX_BASES
      const remove = button('Delete', 'delete', () => go('delete', 'back'))
      remove.disabled = slots.bases.length === 1
      const themes = factions(b.city.faction, (f) => {
        if (f === b.city.faction) return
        apply((s) => setBaseFaction(s, b.id, f), (n) => `${n.city.name} is a ${FACTION_NAMES[f]} city now`, f)
      })
      themes.setAttribute('role', 'group')
      themes.setAttribute('aria-label', 'Faction theme')
      return [
        make('h3', '', b.city.name), cityMap(b.city), themes, use,
        row(copy, button('Rename', 'rename', () => go('rename', 'name')), button('Copy as text', 'export', () => go('export', 'text')), remove),
      ]
    },
    rename(b) {
      const form = make('form', '')
      const label = make('label', '', 'Name')
      const input = make('input', '')
      input.value = b.city.name
      input.maxLength = NAME_MAX
      input.dataset.key = 'name'
      input.autocomplete = 'off'
      label.append(input)
      const save = button('Save name', 'save', () => {}, 'ebsl-main')
      save.type = 'submit'
      form.append(label, row(save, back('rename')))
      form.addEventListener('submit', (e) => {
        e.preventDefault()
        apply((s) => renameBase(s, b.id, input.value), (n) => `Now called ${n.city.name}`, 'rename')
      })
      return [make('h3', '', `Rename ${b.city.name}`), form]
    },
    delete(b) {
      const { name } = b.city
      const rest = b.id === slots.active ? ' You are using this base; the one beside it will be used instead.' : ''
      return [
        make('h3', '', `Delete ${name}?`),
        make('p', '', `This cannot be undone.${rest}`),
        row(button('Delete', 'yes', () => {
          // the focus goes to the list: the next Enter must not land on another Delete
          apply((s) => deleteBase(s, b.id), () => `${name} is deleted`, slots.active)
        }, 'ebsl-danger'), back('delete')),
      ]
    },
    export(b) {
      const text = make('textarea', '')
      text.readOnly = true
      text.spellcheck = false
      text.value = exportCity(b.city, b.extras)
      text.dataset.key = 'text'
      text.setAttribute('aria-label', `${b.city.name} as text`)
      const copy = button('Copy', 'copy', async () => {
        text.focus({ preventScroll: true })
        text.select()
        try {
          await navigator.clipboard.writeText(text.value)
          say('Copied. Send it to a friend, or paste it on another device.')
        } catch {
          say('Copy the selected text yourself: this browser would not.', true)
        }
      }, 'ebsl-main')
      const done = back('export')
      done.textContent = 'Done'
      return [make('h3', '', `${b.city.name} as text`), text, row(copy, done)]
    },
    import() {
      const form = make('form', '')
      const label = make('label', '', 'Paste the whole text of a city. It becomes a new base.')
      const text = make('textarea', '')
      text.spellcheck = false
      text.dataset.key = 'paste'
      label.append(text)
      const save = button('Add base', 'add', () => {}, 'ebsl-main')
      save.type = 'submit'
      form.append(label, row(save, back('import')))
      form.addEventListener('submit', (e) => {
        e.preventDefault()
        apply((s) => importBase(s, text.value), (n) => `Added ${n.city.name}`, 'use')
      })
      return [make('h3', '', 'Paste a city'), form]
    },
    new: () => [
      make('h3', '', 'New base'),
      make('p', '', 'Whose city should it start as? The theme can be changed later.'),
      factions(null, (f) => apply((s) => createBase(s, f), (n) => `Added ${n.city.name}`, 'use')),
      row(back('new')),
    ],
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back. Typing, copying
  // and pasting still work: only the listeners are kept from hearing it.
  function onKey(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (e.repeat) return
      if (view === 'base') close()
      else go('base', view)
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const stops = [...root.querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea')]
      const at = stops.indexOf(document.activeElement as HTMLElement)
      stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    } else if (e.key === 'Enter' && e.repeat && !(e.target instanceof HTMLTextAreaElement)) e.preventDefault() // one press, one copy
  }

  function shut(): void {
    isOpen = false
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  function close(): void {
    if (!isOpen) return
    shut()
    props.onClose?.()
  }

  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open() {
      if (isOpen) return
      isOpen = true
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      slots = loadBaseSlots()
      chosen = slots.active
      view = 'base'
      say('')
      root.hidden = false
      root.scrollTop = 0
      window.addEventListener('keydown', onKey, true)
      draw(chosen)
    },
    close,
    get isOpen() { return isOpen },
    destroy() {
      if (isOpen) shut()
      root.remove()
    },
  }
}
