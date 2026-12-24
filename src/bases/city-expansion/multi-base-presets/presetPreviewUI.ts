// The Base Gallery: the player's own bases and the ready-made ones as cards, each drawn, with what it is worth and what
// can be done with it. It changes the slot store and nothing else: walking a base, or defending it, is the host's.
import { FACTION_COLORS, FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { baseStats, type BaseLayout } from './baseLayout.ts'
import { drawBasePicture } from './basePicture.ts'
import { MAX_BASES, NAME_MAX, createBaseSlotStore, type BaseSlotStore, type SavedBase, type SlotRefusal } from './baseSlotStore.ts'
import { button, el, hex } from './dom.ts'
import { createPlanEditor, type PlanEditor } from './planEditor.ts'
import { MAX_LEVEL } from './pieces.ts'
import { BASE_PRESETS, type BasePreset } from './presetCatalog.ts'
import { addStyles } from './styles.ts'

export interface WalkRequest {
  layout: BaseLayout
  name: string
  /** The saved base, or null when a blueprint is only being looked at. */
  id: string | null
}

export interface BaseGalleryOptions {
  /** Load & Walk. The gallery has closed by then; `walkSite(layout)` gives solids, prompts and the spawn. */
  onWalk: (request: WalkRequest) => void
  store?: BaseSlotStore
  /** The player's city level, 1-5: blueprints above it are locked, and pieces cannot be raised past it. All open if left out. */
  cityLevel?: () => number
  /** Opens another editor (the 3D base builder) in place of the plan editor. Hand the result to `store.save(id, ...)`. */
  onCustomize?: (base: SavedBase) => void
  /** Another base is defended now. */
  onDefend?: (base: SavedBase) => void
  /** Closed without walking anywhere. */
  onClose?: () => void
  parent?: HTMLElement
}

export interface BaseGallery {
  readonly root: HTMLElement
  readonly store: BaseSlotStore
  readonly isOpen: boolean
  open(): void
  close(): void
  destroy(): void
}

const REFUSED: Readonly<Record<SlotRefusal, string>> = {
  full: `All ${MAX_BASES} base slots are taken. Delete one to make room.`,
  missing: 'That base is gone.',
  name: 'A base needs a name.',
  unreadable: 'That is not a base design.',
  newer: 'These bases were made by a newer version of the game. Reload to update.',
}

const PICTURE = [416, 260] as const

export function createBaseGallery(o: BaseGalleryOptions): BaseGallery {
  addStyles(document)
  const store = o.store ?? createBaseSlotStore()
  const cityLevel = (): number => o.cityLevel?.() ?? MAX_LEVEL

  const root = el('div', 'ebmb-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Bases')
  const head = el('div', 'ebmb-head')
  const exportAll = button('Export all', () => openExport())
  const shutButton = button('Close', dismiss)
  head.append(el('h2', '', 'Bases'), button('Import', openImport), exportAll, shutButton)
  const body = el('div', 'ebmb-body')
  const mine = el('section')
  const mineTitle = el('h3', '', 'Your bases')
  const count = el('span', 'ebmb-count')
  mineTitle.append(count)
  const empty = el('p', 'ebmb-empty', 'No base yet. Add a blueprint below and make it your own.')
  const mineCards = el('div', 'ebmb-cards')
  mine.append(mineTitle, empty, mineCards)
  const plans = el('section')
  const planCards = el('div', 'ebmb-cards')
  plans.append(el('h3', '', 'Blueprints'), planCards)
  body.append(mine, plans)
  const status = el('div', 'ebmb-say')
  status.setAttribute('role', 'status')
  root.append(head, body, status)
  ;(o.parent ?? document.body).append(root)

  let isOpen = false
  let editor: PlanEditor | null = null
  let sheet: HTMLElement | null = null
  let returnFocus: HTMLElement | null = null
  let hush = 0

  function say(text: string): void {
    status.textContent = text
    status.classList.add('ebmb-shown')
    clearTimeout(hush)
    hush = window.setTimeout(() => status.classList.remove('ebmb-shown'), 3600)
  }

  /** What to tell once a change went through, unless the device would not keep it. */
  const done = (text: string): void => say(store.persisted ? text : 'This device will not store bases. Export the design to keep it.')

  // ---------- cards ----------

  function card(layout: BaseLayout, kind: string, faction: FactionId): { root: HTMLElement; info: HTMLElement; acts: HTMLElement } {
    const c = el('article', 'ebmb-card')
    c.style.setProperty('--c', hex(FACTION_COLORS[faction].main))
    const pic = el('div', 'ebmb-pic')
    const canvas = el('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    drawBasePicture(canvas, layout, ...PICTURE)
    pic.append(canvas)
    const info = el('div', 'ebmb-info')
    const s = baseStats(layout)
    const stats = el('dl', 'ebmb-stats')
    for (const [word, n] of [['Defense', s.defense], ['Army', s.army], ['Buildings', s.buildings]] as const) {
      const d = el('div')
      d.append(el('dt', '', word), el('dd', '', String(n)))
      stats.append(d)
    }
    const acts = el('div', 'ebmb-acts')
    info.append(el('div', 'ebmb-kind', kind), stats)
    if (!s.enclosed) info.append(el('p', 'ebmb-warn', 'The wall has a gap.'))
    info.append(acts)
    c.append(pic, info)
    return { root: c, info, acts }
  }

  const level = (layout: BaseLayout): string => `${FACTION_NAMES[layout.faction]} · Level ${baseStats(layout).level}`

  function savedCard(base: SavedBase): HTMLElement {
    const c = card(base.layout, level(base.layout), base.layout.faction)
    const defended = store.slots().active === base.id
    c.root.classList.toggle('ebmb-on', defended)
    const name = button(base.name, () => renameOn(base, name), 'ebmb-name')
    name.setAttribute('aria-label', `${base.name}, rename`)
    c.info.prepend(name)
    const copy = button('Duplicate', () => {
      const r = store.duplicate(base.id)
      if (r.ok) done(`${r.base.name} added.`)
      else say(REFUSED[r.reason])
    })
    copy.disabled = store.slots().bases.length >= MAX_BASES
    const defend = defended
      ? el('div', 'ebmb-held ebmb-wide', 'This base is defended')
      : button('Defend this base', () => {
          const r = store.setActive(base.id)
          if (!r.ok) return say(REFUSED[r.reason])
          done(`${base.name} is now the base you defend.`)
          o.onDefend?.(r.base)
        }, 'ebmb-wide')
    c.acts.append(
      button('Load & Walk', () => walk({ layout: base.layout, name: base.name, id: base.id }), 'ebmb-go'),
      button('Customize', () => customize(base)),
      copy,
      deleteButton(base),
      defend,
      button('Export', () => openExport(base), 'ebmb-wide'),
    )
    key(c.root, base.id)
    return c.root
  }

  function planCard(p: BasePreset): { root: HTMLElement; refresh: () => void } {
    const c = card(p.layout, `${FACTION_NAMES[p.faction]} · ${p.size === 'grand' ? 'Grand Fortress' : 'Compact City'} · Level ${p.level}`, p.faction)
    c.info.prepend(el('div', 'ebmb-name', p.name))
    c.info.insertBefore(el('p', 'ebmb-blurb', p.blurb), c.acts)
    const custom = button('Customize', () => {
      const base = clone(p)
      if (base) customize(base)
    })
    const add = button('Add to your bases', () => {
      const base = clone(p)
      if (base) done(`${base.name} added.`)
    }, 'ebmb-wide')
    c.acts.append(button('Load & Walk', () => walk({ layout: p.layout, name: p.name, id: null }), 'ebmb-go'), custom, add)
    key(c.root, p.id)
    return {
      root: c.root,
      refresh() {
        const locked = p.level > cityLevel()
        const full = store.slots().bases.length >= MAX_BASES
        custom.disabled = add.disabled = locked || full
        add.textContent = locked ? `Needs city level ${p.level}` : full ? 'All base slots are taken' : 'Add to your bases'
      },
    }
  }

  /** Names a card's buttons, so the keyboard finds its place again after the cards are drawn anew. */
  function key(c: HTMLElement, id: string): void {
    c.querySelectorAll('button').forEach((b, i) => (b.dataset.key = `${id}/${i}`))
  }

  function clone(p: BasePreset): SavedBase | null {
    const r = store.create(p.layout, p.name, p.id)
    if (r.ok) return r.base
    say(REFUSED[r.reason])
    return null
  }

  function deleteButton(base: SavedBase): HTMLButtonElement {
    let sure = 0
    const b = button('Delete', () => {
      if (!sure) {
        b.textContent = 'Really delete?'
        b.classList.add('ebmb-sure')
        sure = window.setTimeout(() => {
          sure = 0
          b.textContent = 'Delete'
          b.classList.remove('ebmb-sure')
        }, 4000)
        return
      }
      clearTimeout(sure)
      const r = store.remove(base.id)
      if (!r.ok) return say(REFUSED[r.reason])
      done(`${base.name} deleted.`)
      const heir = store.active()
      if (heir && defendedBefore === base.id) o.onDefend?.(heir)
    }, 'ebmb-danger')
    const defendedBefore = store.slots().active
    return b
  }

  function renameOn(base: SavedBase, name: HTMLButtonElement): void {
    const input = el('input')
    input.maxLength = NAME_MAX
    input.value = base.name
    input.setAttribute('aria-label', 'Base name')
    name.replaceWith(input)
    input.focus()
    input.select()
    let over = false
    const end = (): void => {
      if (over) return
      over = true
      const changed = input.value.trim() !== base.name && !input.dataset.cancel
      const r = changed ? store.rename(base.id, input.value) : null
      if (r?.ok) return done('Renamed.')
      if (r) say(REFUSED[r.reason])
      input.replaceWith(name)
    }
    input.addEventListener('blur', end)
  }

  const planParts = BASE_PRESETS.map(planCard)
  planCards.append(...planParts.map((p) => p.root))

  function draw(): void {
    if (!isOpen) return
    const at = (document.activeElement as HTMLElement | null)?.dataset.key
    const { bases } = store.slots()
    count.textContent = `${bases.length} of ${MAX_BASES}`
    empty.hidden = bases.length > 0
    exportAll.disabled = bases.length === 0
    mineCards.replaceChildren(...bases.map(savedCard))
    for (const p of planParts) p.refresh()
    if (at && !document.activeElement?.closest('.ebmb-root')) {
      const again = [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.dataset.key === at && !b.disabled)
      ;(again ?? shutButton).focus({ preventScroll: true })
    }
  }
  const stopListening = store.onChange(draw)

  // ---------- what the buttons do ----------

  function walk(request: WalkRequest): void {
    shut()
    o.onWalk(request)
  }

  function customize(base: SavedBase): void {
    if (o.onCustomize) {
      shut()
      o.onCustomize(base)
      return
    }
    status.classList.remove('ebmb-shown')
    editor = createPlanEditor({
      layout: base.layout,
      name: base.name,
      cityLevel: cityLevel(),
      say,
      onCancel: closeEditor,
      onSave(layout, name) {
        const r = store.save(base.id, { layout, name })
        if (!r.ok) return say(REFUSED[r.reason])
        closeEditor()
        done(`${r.base.name} saved.`)
      },
    })
    root.append(editor.root, status)
    editor.root.querySelector('canvas')?.focus({ preventScroll: true })
  }

  function closeEditor(): void {
    editor?.destroy()
    editor = null
    shutButton.focus({ preventScroll: true })
  }

  function openSheet(title: string, text: string): HTMLElement {
    closeSheet()
    const back = el('div', 'ebmb-sheet')
    const panel = el('div')
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-label', title)
    panel.append(el('h3', '', title), el('p', '', text))
    back.append(panel)
    back.addEventListener('click', (e) => { if (e.target === back) closeSheet() })
    root.append(back, status)
    sheet = back
    return panel
  }

  function closeSheet(): void {
    if (!sheet) return
    sheet.remove()
    sheet = null
    shutButton.focus({ preventScroll: true })
  }

  function openExport(base?: SavedBase): void {
    const text = store.export(base?.id)
    const panel = openSheet(base ? `Export ${base.name}` : 'Export all bases', 'Save this to a file, or copy it and send it to somebody.')
    const area = el('textarea')
    area.readOnly = true
    area.value = text
    area.setAttribute('aria-label', 'Base design')
    const row = el('div', 'ebmb-row')
    const copy = button('Copy', () => {
      const byHand = (): void => {
        area.focus()
        area.select()
        say('Copying was refused. The text is selected: copy it by hand.')
      }
      if (!navigator.clipboard) return byHand()
      navigator.clipboard.writeText(text).then(() => say('Copied.'), byHand)
    }, 'ebmb-go')
    const file = button('Save file', () => {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      const a = el('a')
      a.href = url
      a.download = `${(base?.name ?? 'all-bases').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'base'}.json`
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
    })
    row.append(button('Close', closeSheet), file, copy)
    panel.append(area, row)
    copy.focus()
  }

  function openImport(): void {
    const panel = openSheet('Import bases', 'Paste a base design, or choose a file.')
    const area = el('textarea')
    area.setAttribute('aria-label', 'Base design')
    const take = (text: string): void => {
      const r = store.import(text)
      if (!r.ok) return say(REFUSED[r.reason])
      closeSheet()
      const n = r.added.length
      let told = n === 1 ? `${r.added[0].name} added.` : `${n} bases added.`
      if (r.noRoom) told += ` No free slot for ${r.noRoom} more.`
      if (r.dropped) told += ` ${r.dropped} pieces did not fit and were left out.`
      done(told)
    }
    const file = el('input')
    file.type = 'file'
    file.accept = '.json,application/json'
    file.hidden = true
    file.addEventListener('change', () => {
      const f = file.files?.[0]
      file.value = ''
      if (!f) return
      if (f.size > 2_000_000) return say(REFUSED.unreadable)
      f.text().then(take, () => say('That file cannot be read.'))
    })
    const row = el('div', 'ebmb-row')
    row.append(button('Cancel', closeSheet), button('Choose file', () => file.click()), button('Import', () => take(area.value), 'ebmb-go'))
    panel.append(area, file, row)
    area.focus()
  }

  // ---------- opening and closing ----------

  /** On window, before the game's own listeners, and only while open: no key gets through to the game. */
  function onKey(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.type !== 'keydown') return
    if (e.key === 'Tab') return trapTab(e)
    const typing = e.target instanceof HTMLInputElement ? e.target : null
    if (typing && !editor && (e.key === 'Enter' || e.key === 'Escape')) {
      if (e.key === 'Escape') typing.dataset.cancel = '1'
      typing.blur()
    } else if (editor && !sheet && editor.key(e)) {
      /* the editor's own */
    } else if (e.key === 'Escape') {
      if (sheet) closeSheet()
      else if (editor) editor.back()
      else dismiss()
    } else return
    e.preventDefault()
  }

  function trapTab(e: KeyboardEvent): void {
    const within = sheet ?? editor?.root ?? root
    const stops = [...within.querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea,canvas[tabindex]')].filter((s) => s.offsetParent !== null)
    if (!stops.length) return
    const at = stops.indexOf(document.activeElement as HTMLElement)
    const next = at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length
    e.preventDefault()
    stops[next].focus()
  }

  function open(): void {
    if (isOpen) return
    isOpen = true
    if (document.pointerLockElement) document.exitPointerLock()
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.hidden = false
    root.scrollTop = 0
    for (const t of ['keydown', 'keyup'] as const) window.addEventListener(t, onKey, true)
    draw()
    shutButton.focus({ preventScroll: true })
  }

  function shut(): void {
    if (!isOpen) return
    closeSheet()
    if (editor) closeEditor()
    isOpen = false
    root.hidden = true
    for (const t of ['keydown', 'keyup'] as const) window.removeEventListener(t, onKey, true)
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  function dismiss(): void {
    if (!isOpen) return
    shut()
    o.onClose?.()
  }

  // Nothing done on this screen reaches the game underneath.
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    root,
    store,
    get isOpen() { return isOpen },
    open,
    close: dismiss,
    destroy() {
      shut()
      clearTimeout(hush)
      stopListening()
      if (!o.store) store.dispose()
      root.remove()
    },
  }
}
