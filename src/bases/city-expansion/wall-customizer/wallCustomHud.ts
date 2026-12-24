// The customizer's screen: the player's own fortress on one side, the choices on the other. Every choice shows at once, in
// the picture and on any fortress in the city that follows the same customizer, and is stored in the active base at once.
import type { BaseLayout } from '../../layout/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { FACTION_NAMES } from '../../core/index.ts'
import { cannonIcon, choiceIcon } from './choiceIcons.ts'
import { addWallCustomStyles } from './styles.ts'
import { paintSurface } from './surfacePainter.ts'
import type { FortPart, FortQuality } from './towerCustomizer.ts'
import { createWallPreview, type PreviewView, type WallPreview } from './wallPreview.ts'
import { BASE_SLOTS, type WallCustomizer } from './wallStyleStore.ts'
import {
  BATTLEMENTS, BEACONS, CANNONS, CLOTHS, CRESTS, CUTS, GATES, GLOWS, MASONRY, ROOFS, ROOF_TONES, STYLE_SETS, THREADS, TOWERS,
  masonryOf, normalizeWallStyle, roofToneOf, sameStyle, clothOf, type Choice, type StyleField, type StylePatch, type Tone, type WallStyle,
} from './wallStylePresets.ts'

export interface WallCustomHudProps {
  customizer: WallCustomizer
  /** The base in the picture; the faction's starter base by default. */
  layout?: Pick<BaseLayout, 'walls' | 'solids'>
  /** Where the screen goes; the page's body by default. */
  parent?: HTMLElement
  /** The picture's quality: 'low' on touch devices, else 'medium', by default. */
  quality?: FortQuality
  onClose?(): void
}

export interface WallCustomHud {
  open(tab?: WallTab): void
  close(): void
  readonly isOpen: boolean
  /** The picture, while the screen is open and the device can draw it. */
  readonly preview: WallPreview | null
  /** Takes the screen off the page for good. The customizer stays: it is the city's. */
  dispose(): void
}

const TABS = { looks: 'Looks', walls: 'Walls', towers: 'Towers', gate: 'Gate', banners: 'Banners', cannons: 'Cannons' } as const
export type WallTab = keyof typeof TABS
const TAB_IDS = Object.keys(TABS) as WallTab[]
const VIEW: Readonly<Record<WallTab, PreviewView>> = { looks: 'whole', walls: 'walls', towers: 'towers', gate: 'gate', banners: 'banners', cannons: 'cannons' }
const TAB_OF: Readonly<Record<FortPart, WallTab>> = {
  walls: 'walls', battlements: 'walls', gate: 'gate', towers: 'towers', roofs: 'towers', beacons: 'towers', banners: 'banners', cannons: 'cannons',
}
const HELD_BACK = ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']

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

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

export function createWallCustomHud(props: WallCustomHudProps): WallCustomHud {
  const { customizer } = props
  const { faction } = customizer
  addWallCustomStyles()
  let openNow = false
  let tab: WallTab = 'looks'
  let preview: WallPreview | null = null
  let returnFocus: HTMLElement | null = null
  let stop: (() => void) | null = null
  /** Each brings its own buttons up to date with the look. */
  const shows: ((s: WallStyle) => void)[] = []

  const root = make('div', 'ebwc-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Fortress Look')

  const stage = make('div', 'ebwc-stage')
  const view = make('div', 'ebwc-view')
  const none = make('p', 'ebwc-none', 'This device cannot draw the fortress right now. Your choices are still saved.')
  none.hidden = true
  const bases = make('div', 'ebwc-bases')
  bases.setAttribute('role', 'group')
  bases.setAttribute('aria-label', `${FACTION_NAMES[faction]} bases`)
  const baseButtons = Array.from({ length: BASE_SLOTS }, (_, i) => {
    const b = button('', `Base ${i + 1}`, () => customizer.useSlot(i))
    bases.append(b)
    return b
  })
  stage.append(view, none, bases)

  const side = make('div', 'ebwc-side')
  const head = make('div', 'ebwc-head')
  const icon = (label: string, d: string, act: () => void): HTMLButtonElement => {
    const b = button('ebwc-icon', '', act)
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
    b.setAttribute('aria-label', label)
    b.title = label
    return b
  }
  const undo = icon('Undo', 'M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3', () => customizer.undo())
  const redo = icon('Redo', 'M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3', () => customizer.redo())
  const shuffle = icon('Surprise me', 'M3 7h4l9 10h5M3 17h4l3-3.4M13.4 10.2L16 7h5M18 4l3 3-3 3M18 14l3 3-3 3', () => customizer.shuffle())
  head.append(make('h2', '', 'Fortress Look'), undo, redo, shuffle)

  const tabs = make('div', 'ebwc-tabs')
  tabs.setAttribute('role', 'tablist')
  const tabButtons = TAB_IDS.map((id) => {
    const b = button('', TABS[id], () => turn(id))
    b.setAttribute('role', 'tab')
    tabs.append(b)
    return { id, b }
  })

  const panel = make('div', 'ebwc-panel')
  panel.setAttribute('role', 'tabpanel')
  const pages = Object.fromEntries(TAB_IDS.map((id) => [id, make('div')])) as Record<WallTab, HTMLDivElement>
  panel.append(...Object.values(pages))

  // ---------- the choices ----------
  function group(page: WallTab, title: string, cls: string): HTMLElement {
    const s = make('section')
    const grid = make('div', cls)
    grid.setAttribute('role', 'group')
    grid.setAttribute('aria-label', title)
    s.append(make('h3', '', title), grid)
    pages[page].append(s)
    return grid
  }

  /** Tiles with a picture drawn in the player's own colours. */
  function tiles<T extends Choice>(page: WallTab, title: string, field: StyleField, list: readonly T[], draw: (c: T, s: WallStyle) => string): void {
    const grid = group(page, title, 'ebwc-grid')
    const all = list.map((c) => {
      const b = button('ebwc-tile', '', () => customizer.choose({ [field]: c.id } as StylePatch))
      const pic = make('span')
      pic.style.display = 'contents'
      b.append(pic, make('span', '', c.name))
      grid.append(b)
      return { c, b, pic, drawn: '' }
    })
    shows.push((s) => {
      for (const t of all) {
        const next = draw(t.c, s)
        if (next !== t.drawn) t.pic.innerHTML = t.drawn = next
        t.b.setAttribute('aria-pressed', String(s[field] === t.c.id))
      }
    })
  }

  function dyes(page: WallTab, title: string, field: StyleField, list: readonly Tone[]): void {
    const grid = group(page, title, 'ebwc-dyes')
    const all = list.map((c) => {
      const b = button('ebwc-dye', '', () => customizer.choose({ [field]: c.id } as StylePatch))
      b.style.setProperty('--dye', css(c.color))
      b.append(make('i'), make('span', '', c.name))
      grid.append(b)
      return { c, b }
    })
    shows.push((s) => { for (const { c, b } of all) b.setAttribute('aria-pressed', String(s[field] === c.id)) })
  }

  function row(grid: HTMLElement, picture: HTMLElement, name: string, note: string, act: () => void): HTMLButtonElement {
    const b = button('ebwc-row', '', act)
    const text = make('span')
    text.append(make('b', '', name), make('small', '', note))
    b.append(picture, text)
    grid.append(b)
    return b
  }

  {
    const grid = group('looks', 'Ready-made looks', 'ebwc-list')
    const all = STYLE_SETS[faction].map((set) => {
      const whole = normalizeWallStyle(set.style, faction)
      const chips = make('span', 'ebwc-chips')
      for (const c of [masonryOf(whole).tones[0], roofToneOf(whole).color, clothOf(whole).color]) {
        const i = make('i')
        i.style.background = css(c)
        chips.append(i)
      }
      const b = row(grid, chips, set.name, masonryOf(whole).name, () => customizer.choose(set.style))
      return { whole, b }
    })
    shows.push((s) => { for (const { whole, b } of all) b.setAttribute('aria-pressed', String(sameStyle(whole, s))) })
  }
  /** Painted when the screen first opens. */
  const samples: (() => void)[] = []
  {
    const grid = group('walls', 'Masonry', 'ebwc-list')
    const all = MASONRY[faction].map((m) => {
      const canvas = make('canvas')
      canvas.width = 168
      canvas.height = 108
      samples.push(() => {
        const n = 192
        const { color, normal } = paintSurface(m, n)
        const g = canvas.getContext('2d')
        if (!g) return
        const out = g.createImageData(canvas.width, canvas.height)
        for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
          const from = ((n - 1 - y) * n + x) * 4, to = (y * canvas.width + x) * 4
          // lit from the upper left, as the wall is
          const k = Math.min(1.35, 0.55 + 0.55 * ((normal[from + 2] - 127 - (normal[from] - 127) * 0.7 + (normal[from + 1] - 127) * 0.7) / 127))
          for (let c = 0; c < 3; c++) out.data[to + c] = color[from + c] * k
          out.data[to + 3] = 255
        }
        g.putImageData(out, 0, 0)
      })
      return { m, b: row(grid, canvas, m.name, m.note, () => customizer.choose({ masonry: m.id })) }
    })
    shows.push((s) => { for (const { m, b } of all) b.setAttribute('aria-pressed', String(s.masonry === m.id)) })
  }
  const pic = (field: StyleField) => (c: Choice, s: WallStyle): string => choiceIcon(field, c.id, s)
  tiles('walls', 'Battlements', 'battlement', BATTLEMENTS, pic('battlement'))
  tiles('towers', 'Roof', 'roof', ROOFS, pic('roof'))
  dyes('towers', 'Roof tiles', 'roofTone', ROOF_TONES[faction])
  tiles('towers', 'Tower shape', 'tower', TOWERS, pic('tower'))
  tiles('towers', 'Beacon', 'beacon', BEACONS, pic('beacon'))
  dyes('towers', 'Beacon light', 'glow', GLOWS[faction])
  tiles('gate', 'War gate', 'gate', GATES, pic('gate'))
  dyes('gate', 'Metal fittings', 'thread', THREADS)
  tiles('banners', 'Crest', 'crest', CRESTS[faction], pic('crest'))
  dyes('banners', 'Cloth', 'cloth', CLOTHS)
  dyes('banners', 'Crest and trim', 'thread', THREADS)
  tiles('banners', 'Cut', 'cut', CUTS, pic('cut'))
  tiles('cannons', 'Rampart cannons', 'cannon', CANNONS[faction], (c) => cannonIcon(c.body, faction, c.barrel, c.bands))

  const foot = make('div', 'ebwc-foot')
  const note = make('p')
  note.setAttribute('aria-live', 'polite')
  const done = button('ebwc-done', 'Done', close)
  foot.append(note, done)
  side.append(head, tabs, panel, foot)
  root.append(stage, side)
  ;(props.parent ?? document.body).append(root)

  function show(): void {
    const s = customizer.style
    undo.disabled = !customizer.canUndo
    redo.disabled = !customizer.canRedo
    baseButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === customizer.slot)))
    for (const f of shows) f(s)
    note.classList.toggle('ebwc-bad', !customizer.stored)
    note.textContent = customizer.stored
      ? `Saved to Base ${customizer.slot + 1}`
      : 'This device would not save it. The look lasts until you close the game.'
  }

  function turn(to: WallTab): void {
    tab = to
    for (const { id, b } of tabButtons) {
      b.setAttribute('aria-selected', String(id === to))
      b.tabIndex = id === to ? 0 : -1
      pages[id].hidden = id !== to
    }
    tabButtons.find((t) => t.id === to)?.b.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    panel.scrollTop = 0
    panel.setAttribute('aria-label', TABS[to])
    preview?.look(VIEW[to])
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      return close()
    }
    if (e.key === 'Tab') return trapTab(e)
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase()
      if (k !== 'z' && k !== 'y') return
      e.preventDefault()
      if (k === 'y' || e.shiftKey) customizer.redo()
      else customizer.undo()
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
    const stops = [...root.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !b.disabled && b.tabIndex >= 0 && b.offsetParent)
    const first = stops[0]
    const last = stops[stops.length - 1]
    const here = document.activeElement
    if (!root.contains(here) || (e.shiftKey ? here === first : here === last)) {
      e.preventDefault()
      ;(e.shiftKey ? last : first)?.focus()
    }
  }

  // nothing done on this screen reaches the game underneath
  for (const type of HELD_BACK) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })

  function open(at: WallTab = tab): void {
    if (openNow) return turn(at)
    openNow = true
    if (document.pointerLockElement) document.exitPointerLock()
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    root.hidden = false
    window.addEventListener('keydown', onKey, true)
    stop = customizer.onChange(show)
    preview = createWallPreview(view, customizer, {
      layout: props.layout ?? starterBaseLayout(faction, 1),
      quality: props.quality ?? (window.matchMedia('(pointer: coarse)').matches ? 'low' : 'medium'),
      onPick: (part) => turn(TAB_OF[part]),
    })
    none.hidden = preview !== null
    for (const paint of samples.splice(0)) paint()
    show()
    turn(at)
    tabButtons.find((t) => t.id === at)?.b.focus({ preventScroll: true })
  }

  function close(): void {
    if (!openNow) return
    shut()
    props.onClose?.()
  }

  function shut(): void {
    openNow = false
    window.removeEventListener('keydown', onKey, true)
    stop?.()
    stop = null
    preview?.dispose()
    preview = null
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  return {
    open,
    close,
    get isOpen() { return openNow },
    get preview() { return preview },
    dispose() {
      if (openNow) shut()
      root.remove()
    },
  }
}
