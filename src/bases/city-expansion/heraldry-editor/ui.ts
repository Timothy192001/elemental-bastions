// The heraldry editor's screen: the real banner, flag or shield on one side, the choices on the other. Every choice shows at
// once, on the picture and on the city behind; Save keeps it, Cancel puts the city back as it was.
import {
  BORDERS, BORDER_IDS, DYES, SCALE, decodeHeraldry, describeHeraldry, dyeName, encodeHeraldry, hex, isMetal, legibilityNote,
  type HeraldryDesign,
} from './heraldry.ts'
import type { HeraldryEditor } from './editor.ts'
import { HeraldryPainter } from './paint.ts'
import { createHeraldryPreview, type HeraldryPreview } from './preview.ts'
import {
  CUTS, CUT_IDS, DIVISIONS, DIVISION_IDS, FRAMES, FRAME_IDS, KIND, MOTIFS, MOTIF_IDS, divisionPolys, framePolys, outlineOf, svgPath,
  type HeraldryKind,
} from './shapes.ts'
import { addHeraldryStyles } from './styles.ts'

export interface HeraldryUIProps {
  editor: HeraldryEditor
  /** Where the screen goes; the page's body by default. */
  parent?: HTMLElement
  /** After Save. `stored` is false if this device could not keep it. */
  onSave?(design: HeraldryDesign, stored: boolean): void
  /** After it closes, either way. */
  onClose?(): void
  /** Where the wall behind the banner finds its stone; './textures' by default. */
  textures?: string
}

export interface HeraldryUI {
  open(kind?: HeraldryKind): void
  /** Closes as Cancel does. */
  close(): void
  readonly isOpen: boolean
  /** Takes the screen off the page for good. The editor stays: it is the city's. */
  dispose(): void
}

type Slot = 'field' | 'second' | 'emblem' | 'trim'
const SLOTS: Readonly<Record<Slot, string>> = { field: 'Cloth', second: 'Second', emblem: 'Emblem', trim: 'Trim' }
const SLOT_IDS = Object.keys(SLOTS) as Slot[]
const TABS = { colors: 'Colors', field: 'Field', emblem: 'Emblem', edge: 'Edge' } as const
type Tab = keyof typeof TABS
const TAB_IDS = Object.keys(TABS) as Tab[]
const KIND_NAMES: Readonly<Record<HeraldryKind, string>> = { banner: 'Banner', flag: 'Flag', shield: 'Shield' }

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(cls: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

const css = (c: number): string => `#${hex(c)}`

/** A row of tiles of which one is chosen. `draw` gives each its picture, in the design's own colours. */
function tiles<T extends string>(ids: readonly T[], names: Readonly<Record<T, string>>, draw: (id: T, d: HeraldryDesign) => string, choose: (id: T) => void) {
  const el = make('div', 'ebhe-grid')
  const all = ids.map((id) => {
    const b = button('ebhe-tile', '', () => choose(id))
    const pic = make('span')
    pic.style.display = 'contents'
    b.append(pic, make('span', '', names[id]))
    el.append(b)
    return { id, b, pic, drawn: '' }
  })
  return {
    el,
    show(d: HeraldryDesign, chosen: T): void {
      for (const t of all) {
        const svg = draw(t.id, d)
        if (svg !== t.drawn) t.pic.innerHTML = t.drawn = svg
        t.b.setAttribute('aria-pressed', String(t.id === chosen))
      }
    },
  }
}

const svg = (box: string, inner: string): string => `<svg viewBox="${box}" aria-hidden="true">${inner}</svg>`
const path = (d: string, fill: number): string => `<path d="${d}" fill="${css(fill)}" fill-rule="evenodd"/>`
/** A small square of the chosen cloth to draw on. */
const swatch = (d: HeraldryDesign): string => `<rect x="-1.4" y="-1.4" width="2.8" height="2.8" rx=".25" fill="${css(d.field)}"/>`

function borderIcon(id: HeraldryDesign['border'], d: HeraldryDesign): string {
  const p: Record<HeraldryDesign['border'], string> = {
    plain: 'M0 0H40V9H0Z', double: 'M0 0H40V5H0ZM0 9H40V13H0Z', rope: '', blocks: 'M0 0H40V5H0ZM3 5H10V14H3ZM17 5H23V14H17ZM30 5H37V14H30Z',
    teeth: 'M0 0H40V4L33 16L27 4L20 16L13 4L7 16L0 4Z', wave: 'M0 0H40V9Q35 17 30 9T20 9T10 9T0 9Z',
  }
  const rope = [0, 1, 2, 3, 4, 5].map((i) => `M${i * 7 - 1} 10L${i * 7 + 5} 0H${i * 7 + 10}L${i * 7 + 4} 10Z`).join('')
  return svg('0 0 40 40', `<rect width="40" height="40" rx="3" fill="${css(d.field)}"/>${path(id === 'rope' ? rope : p[id], d.trim)}`)
}

export function createHeraldryUI(props: HeraldryUIProps): HeraldryUI {
  const { editor } = props
  addHeraldryStyles()
  let openNow = false
  let before = editor.design
  let kind: HeraldryKind = 'banner'
  let tab: Tab = 'colors'
  let slot: Slot = 'field'
  let preview: HeraldryPreview | null = null
  let flat: { canvas: HTMLCanvasElement; painter: HeraldryPainter } | null = null
  let flatTimer = 0
  let returnFocus: HTMLElement | null = null
  let stop: (() => void) | null = null
  let codeNote = ''
  const sliders: ((d: HeraldryDesign) => void)[] = []

  const root = make('div', 'ebhe-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'City Heraldry')

  // ---------- the picture ----------
  const stage = make('div', 'ebhe-stage')
  const view = make('div', 'ebhe-view')
  view.setAttribute('role', 'img')
  const kinds = make('div', 'ebhe-kinds')
  kinds.setAttribute('role', 'group')
  kinds.setAttribute('aria-label', 'Show on')
  const kindButtons = (Object.keys(KIND_NAMES) as HeraldryKind[]).map((k) => {
    const b = button('', KIND_NAMES[k], () => look(k))
    kinds.append(b)
    return { k, b }
  })
  stage.append(view, kinds)

  // ---------- the head ----------
  const side = make('div', 'ebhe-side')
  const head = make('div', 'ebhe-head')
  const icon = (label: string, d: string, act: () => void): HTMLButtonElement => {
    const b = button('ebhe-icon', '', act)
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
    b.setAttribute('aria-label', label)
    b.title = label
    return b
  }
  const undo = icon('Undo', 'M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3', () => editor.undo())
  const redo = icon('Redo', 'M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3', () => editor.redo())
  const shuffle = icon('Surprise me', 'M3 7h4l9 10h5M3 17h4l3-3.4M13.4 10.2L16 7h5M18 4l3 3-3 3M18 14l3 3-3 3', () => editor.shuffle())
  head.append(make('h2', '', 'City Heraldry'), undo, redo, shuffle)

  const tabs = make('div', 'ebhe-tabs')
  tabs.setAttribute('role', 'tablist')
  const tabButtons = TAB_IDS.map((id) => {
    const b = button('', TABS[id], () => turn(id))
    b.setAttribute('role', 'tab')
    tabs.append(b)
    return { id, b }
  })

  // ---------- the choices ----------
  const panel = make('div', 'ebhe-panel')
  panel.setAttribute('role', 'tabpanel')
  const pages = Object.fromEntries(TAB_IDS.map((id) => [id, make('div')])) as Record<Tab, HTMLDivElement>
  panel.append(...Object.values(pages))

  const slots = make('div', 'ebhe-slots')
  const slotButtons = SLOT_IDS.map((id) => {
    const b = button('ebhe-slot', '', () => {
      slot = id
      show()
    })
    b.append(make('i'), make('span', '', SLOTS[id]))
    slots.append(b)
    return { id, b }
  })
  const dyes = make('div', 'ebhe-dyes')
  const dyeButtons = DYES.map((d) => {
    const b = button(d.metal ? 'ebhe-dye ebhe-metal' : 'ebhe-dye', '', () => editor.set({ [slot]: d.color }))
    b.style.setProperty('--dye', css(d.color))
    b.setAttribute('aria-label', d.name)
    b.title = d.name
    dyes.append(b)
    return { d, b }
  })
  const mix = make('label', 'ebhe-mix')
  const mixer = make('input')
  mixer.type = 'color'
  mixer.addEventListener('input', () => editor.set({ [slot]: parseInt(mixer.value.slice(1), 16) }, `mix-${slot}`))
  const mixText = make('span')
  mix.append(mixer, mixText)
  pages.colors.append(slots, dyes, mix)

  const banner = KIND.banner
  const divisions = tiles(DIVISION_IDS, DIVISIONS, (id, d) =>
    svg('-.5 0 2 2', path(svgPath([[[0, 0], [1, 0], [1, 2], [0, 2]]]), d.field) + path(svgPath(divisionPolys(id, banner.w, banner.h, banner.cx, banner.cy)), d.second)), (division) => editor.set({ division }))
  pages.field.append(divisions.el, slider('Weathering', 0, 1, 0.05, (d) => d.wear, (wear) => editor.set({ wear }, 'wear')))

  const motifs = tiles(MOTIF_IDS, Object.fromEntries(MOTIF_IDS.map((m) => [m, MOTIFS[m].name])) as Record<(typeof MOTIF_IDS)[number], string>, (id, d) =>
    svg('-1.4 -1.4 2.8 2.8', swatch(d) + path(svgPath(MOTIFS[id].main, true), d.emblem) + path(svgPath(MOTIFS[id].accent, true), d.trim)), (motif) => editor.set({ motif }))
  const frames = tiles(FRAME_IDS, FRAMES, (id, d) => {
    const { polys, inner } = framePolys(id)
    const k = 0.8 * inner
    const p = MOTIFS[d.motif].main.map((q) => q.map(([x, y]) => [x * k, y * k] as const))
    return svg('-1.4 -1.4 2.8 2.8', swatch(d) + path(svgPath(p, true), d.emblem) + path(svgPath(polys.map((q) => q.map(([x, y]) => [x * 0.86, y * 0.86] as const)), true), d.trim))
  }, (frame) => editor.set({ frame }))
  pages.emblem.append(motifs.el, slider('Size', SCALE.min, SCALE.max, 0.05, (d) => d.scale, (scale) => editor.set({ scale }, 'scale')), make('h3', '', 'Frame'), frames.el)

  const cuts = tiles(CUT_IDS, CUTS, (id, d) => svg('-.5 0 2 2', path(svgPath([outlineOf('banner', id, d.faction)]), d.field)), (cut) => editor.set({ cut }))
  const borders = tiles(BORDER_IDS, BORDERS, borderIcon, (border) => editor.set({ border }))
  const codeRow = make('div', 'ebhe-code')
  const code = make('input')
  code.type = 'text'
  code.spellcheck = false
  code.autocomplete = 'off'
  code.setAttribute('aria-label', 'Design code')
  const load = button('', 'Load', () => {
    const d = decodeHeraldry(code.value)
    codeNote = d ? '' : 'That code is not a design. Check it for typing mistakes.'
    // the city keeps its own faction: only its smiths' shield shape and fittings belong to that
    if (d) editor.set({ ...d, faction: editor.faction })
    show()
  })
  const copy = button('', 'Copy', () => {
    code.select()
    void navigator.clipboard?.writeText(code.value).then(() => { copy.textContent = 'Copied' }, () => { /* it is selected: the player can copy it */ })
  })
  code.addEventListener('input', () => {
    codeNote = ''
    showNote()
  })
  codeRow.append(code, copy, load)
  pages.edge.append(make('h3', '', 'Cut'), cuts.el, make('h3', '', 'Trim'), borders.el, make('h3', '', 'Design code'), codeRow)

  // ---------- the foot ----------
  const note = make('p', 'ebhe-note')
  note.setAttribute('aria-live', 'polite')
  const foot = make('div', 'ebhe-foot')
  const cancel = button('', 'Cancel', () => close())
  const save = button('ebhe-save', 'Save Heraldry', () => {
    const stored = editor.save()
    const design = editor.design
    shut()
    props.onSave?.(design, stored)
    props.onClose?.()
  })
  foot.append(cancel, save)
  side.append(head, tabs, panel, note, foot)
  root.append(stage, side)
  ;(props.parent ?? document.body).append(root)

  function slider(name: string, min: number, max: number, by: number, read: (d: HeraldryDesign) => number, write: (v: number) => void): HTMLElement {
    const el = make('label', 'ebhe-slide')
    const range = make('input')
    Object.assign(range, { type: 'range', min: String(min), max: String(max), step: String(by) })
    range.addEventListener('input', () => write(Number(range.value)))
    el.append(make('span', '', name), range)
    sliders.push((d) => { range.value = String(read(d)) })
    return el
  }

  // ---------- showing ----------
  function show(): void {
    const d = editor.design
    undo.disabled = !editor.canUndo
    redo.disabled = !editor.canRedo
    for (const { id, b } of slotButtons) {
      b.setAttribute('aria-pressed', String(id === slot))
      b.setAttribute('aria-label', `${SLOTS[id]}: ${dyeName(d[id])}`)
      b.style.setProperty('--dye', css(d[id]))
    }
    for (const { d: dye, b } of dyeButtons) b.setAttribute('aria-pressed', String(dye.color === d[slot]))
    mixer.value = css(d[slot])
    mixText.textContent = `Mix your own. Now: ${dyeName(d[slot])}${isMetal(d[slot]) ? ' thread' : ''}`
    // only the page in sight is drawn
    if (tab === 'field') divisions.show(d, d.division)
    if (tab === 'emblem') {
      motifs.show(d, d.motif)
      frames.show(d, d.frame)
    }
    if (tab === 'edge') {
      cuts.show(d, d.cut)
      borders.show(d, d.border)
    }
    for (const s of sliders) s(d)
    if (document.activeElement !== code) code.value = encodeHeraldry(d)
    copy.textContent = 'Copy'
    view.setAttribute('aria-label', describeHeraldry(d))
    showNote()
    paintFlat()
  }

  function showNote(): void {
    note.textContent = (tab === 'edge' && codeNote) || legibilityNote(editor.design)
  }

  function turn(to: Tab): void {
    tab = to
    for (const { id, b } of tabButtons) {
      b.setAttribute('aria-selected', String(id === to))
      b.tabIndex = id === to ? 0 : -1
      pages[id].hidden = id !== to
    }
    panel.scrollTop = 0
    panel.setAttribute('aria-label', TABS[to])
    show()
    if (to === 'field' || to === 'emblem') pages[to].querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
  }

  function look(at: HeraldryKind): void {
    kind = at
    for (const { k, b } of kindButtons) b.setAttribute('aria-pressed', String(k === at))
    preview?.show(at)
    if (flat) {
      flat.canvas.remove()
      flat = null
      startFlat()
    }
  }

  // Without WebGL to spare the painted cloth itself is shown.
  function startFlat(): void {
    const painter = new HeraldryPainter(kind, 256)
    const canvas = make('canvas', 'ebhe-flat')
    canvas.width = painter.pixels.width
    canvas.height = painter.pixels.height
    view.append(canvas)
    flat = { canvas, painter }
    paintFlat()
  }

  function paintFlat(): void {
    if (!flat) return
    clearTimeout(flatTimer)
    flatTimer = window.setTimeout(() => {
      const ctx = flat?.canvas.getContext('2d')
      if (!flat || !ctx) return
      const { color, width, height } = flat.painter.paint(editor.worn)
      const picture = ctx.createImageData(width, height)
      const row = width * 4
      for (let y = 0; y < height; y++) picture.data.set(color.subarray((height - 1 - y) * row, (height - y) * row), y * row)
      ctx.putImageData(picture, 0, 0)
    }, 60)
  }

  // ---------- keys ----------
  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    const typing = e.target === code
    if (e.key === 'Escape') {
      e.preventDefault()
      return close()
    }
    if (e.key === 'Tab') return trapTab(e)
    if (typing) {
      if (e.key === 'Enter') load.click()
      return
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase()
      if (k !== 'z' && k !== 'y') return
      e.preventDefault()
      if (k === 'y' || e.shiftKey) editor.redo()
      else editor.undo()
      return
    }
    const at = tabButtons.findIndex((t) => t.b === document.activeElement)
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (at >= 0 && by) {
      e.preventDefault()
      const next = tabButtons[(at + by + tabButtons.length) % tabButtons.length]
      turn(next.id)
      next.b.focus()
    }
  }

  function trapTab(e: KeyboardEvent): void {
    const stops = [...root.querySelectorAll<HTMLElement>('button,input')].filter((b) => !(b as HTMLButtonElement).disabled && b.tabIndex >= 0 && b.offsetParent)
    const first = stops[0]
    const last = stops[stops.length - 1]
    const here = document.activeElement
    if (!root.contains(here) || (e.shiftKey ? here === first : here === last)) {
      e.preventDefault()
      ;(e.shiftKey ? last : first)?.focus()
    }
  }

  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  function shut(): void {
    openNow = false
    stop?.()
    stop = null
    clearTimeout(flatTimer)
    preview?.dispose()
    preview = null
    flat?.canvas.remove()
    flat = null
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  function close(): void {
    if (!openNow) return
    editor.set(before)
    shut()
    props.onClose?.()
  }

  return {
    open(at = kind) {
      if (openNow) return
      openNow = true
      before = editor.design
      codeNote = ''
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      root.hidden = false
      preview = createHeraldryPreview(view, editor, { textures: props.textures, still: window.matchMedia('(prefers-reduced-motion: reduce)').matches })
      if (!preview) startFlat()
      stop = editor.onChange(show)
      look(at)
      turn(tab)
      window.addEventListener('keydown', onKey, true)
      tabButtons.find((t) => t.id === tab)?.b.focus({ preventScroll: true })
    },
    close,
    get isOpen() { return openNow },
    dispose() {
      close()
      root.remove()
    },
  }
}
