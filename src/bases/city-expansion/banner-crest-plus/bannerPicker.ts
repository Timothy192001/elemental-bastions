// The small panel where a player makes their banner and says where it hangs. It lies at one side of the screen and
// changes the city's own banners as they choose, so the city is the preview.
import { FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { SITES, SITE_NAMES, isHung, planDots, setHung, type BannerSpot, type Hanging } from './bannerSpots.ts'
import { saveBanner } from './bannerStore.ts'
import { pickerCss } from './bannerPickerStyles.ts'
import type { CityBanners } from './cityBanners.ts'
import {
  ARRANGEMENTS, BORDERS, COLOR_SLOTS, CUTS, DYES, FIELDS, PANELS,
  decodeCrest, defaultCrest, encodeCrest, generateCrest, isLegible, type ColorSlot, type CrestDesign,
} from './crestGenerator.ts'
import { paintBanner } from './paintBanner.ts'
import { CHARGES, CHARGE_IDS, SYMBOLS, SYMBOL_IDS, symbolSvg } from './symbols.ts'

export interface BannerPickerOptions {
  faction: FactionId
  /** The banners it changes as the player chooses. */
  banners: Pick<CityBanners, 'design' | 'hanging' | 'spots' | 'setDesign' | 'setHanging'>
  /** The name it is kept under (the faction's). */
  city?: string
  /** After Save, with what was kept. */
  onSave?: (design: CrestDesign, hanging: Hanging) => void
  onClose?: () => void
  parent?: HTMLElement
}

export interface BannerPicker {
  readonly isOpen: boolean
  open(): void
  /** Closes without saving: the city goes back to how it was. */
  close(): void
  dispose(): void
}

const TABS = [['crest', 'Crest'], ['cloth', 'Cloth'], ['dyes', 'Dyes'], ['where', 'Where'], ['share', 'Share']] as const
type Tab = (typeof TABS)[number][0]

const SLOT_NAMES: Readonly<Record<ColorSlot, string>> = { field: 'Cloth', second: 'Pattern', charge: 'Symbol', accent: 'Accents', trim: 'Trim' }
const LABELS: Readonly<Record<string, string>> = { pale: 'Center stripe', bend: 'Diagonal', none: 'None', courses: 'Masonry' }
const title = (id: string): string => LABELS[id] ?? id[0].toUpperCase() + id.slice(1)
const hex = (n: number): string => `#${DYES[n].hex.toString(16).padStart(6, '0')}`

interface State { design: CrestDesign; hanging: Hanging }

export function createBannerPicker(options: BannerPickerOptions): BannerPicker {
  const { banners, faction, city = faction } = options
  let root: HTMLElement | null = null
  let before: State = { design: banners.design, hanging: banners.hanging }
  let past: State[] = []
  let tab: Tab = 'crest'
  let slot: ColorSlot = 'field'
  let seed = 0
  let note = ''
  let back: Element | null = null

  const now = (): State => ({ design: banners.design, hanging: banners.hanging })
  const $ = <T extends HTMLElement>(sel: string): T => root!.querySelector<T>(sel)!

  const change = (next: Partial<State>): void => {
    past = [...past.slice(-39), now()]
    show({ ...now(), ...next })
  }
  const show = (s: State): void => {
    if (s.design !== banners.design) banners.setDesign(s.design)
    if (s.hanging !== banners.hanging) banners.setHanging(s.hanging)
    render()
  }

  const choice = (act: string, value: string, on: boolean, inner: string, label = ''): string =>
    `<button type="button" data-act="${act}" data-v="${value}" aria-pressed="${on}"${label ? ` aria-label="${label}" title="${label}"` : ''}>${inner}</button>`
  const words = (name: string, key: 'arrangement' | 'panel' | 'pattern' | 'border' | 'cut', list: readonly string[]): string =>
    `<h3>${name}</h3><div class="ebbc-words" role="group" aria-label="${name}">${list.map((v) => choice(key, v, banners.design[key] === v, title(v))).join('')}</div>`

  const pages: Readonly<Record<Tab, () => string>> = {
    crest: () => {
      const d = banners.design
      // the city's own symbols first
      const list = [...SYMBOL_IDS].sort((a, b) => Number(SYMBOLS[b].faction === faction) - Number(SYMBOLS[a].faction === faction))
      return `<h3>Symbol</h3><div class="ebbc-icons" role="group" aria-label="Symbol">${list.map((id) => choice('symbol', id, d.symbol === id, symbolSvg(SYMBOLS[id].pieces), `${SYMBOLS[id].name} (${FACTION_NAMES[SYMBOLS[id].faction]})`)).join('')}</div>
        ${words('Arrangement', 'arrangement', ARRANGEMENTS)}
        <h3>Small sign</h3><div class="ebbc-icons" role="group" aria-label="Small sign">${CHARGE_IDS.map((id) => choice('charge', id, d.charge === id, symbolSvg([CHARGES[id]]), CHARGES[id].name)).join('')}</div>
        ${words('Panel', 'panel', PANELS)}`
    },
    cloth: () => words('Pattern', 'pattern', FIELDS) + words('Free end', 'cut', CUTS) + words('Edge', 'border', BORDERS),
    dyes: () => {
      const c = banners.design.colors
      return `<h3>Part</h3><div class="ebbc-words" role="group" aria-label="Part">${COLOR_SLOTS.map((s) => choice('slot', s, slot === s, `<i style="background:${hex(c[s])}"></i>${SLOT_NAMES[s]}`)).join('')}</div>
        <h3>Dye: ${DYES[c[slot]].name}</h3><div class="ebbc-dyes" role="group" aria-label="Dye">${DYES.map((d, i) => choice('dye', String(i), c[slot] === i, '', d.name).replace('<button ', `<button style="background:${hex(i)}" `)).join('')}</div>`
    },
    where: () => {
      const { spots, hanging } = banners
      const state = (list: readonly BannerSpot[]): { up: number; pressed: string } => {
        const up = list.filter((s) => isHung(hanging, s.id)).length
        return { up, pressed: up === 0 ? 'false' : up === list.length ? 'true' : 'mixed' }
      }
      const rows = SITES.map((site) => {
        const mine = spots.filter((s) => s.site === site)
        if (!mine.length) return ''
        const { up, pressed } = state(mine)
        return `<button type="button" data-act="site" data-v="${site}" aria-pressed="${pressed}"><span>${SITE_NAMES[site]}</span><b>${up} of ${mine.length}</b></button>`
      }).join('')
      const dots = planDots(spots).map((d) => {
        const name = d.id.replace(/-/g, ' ')
        const { pressed } = state(spots.filter((s) => d.ids.includes(s.id)))
        return `<button type="button" data-act="place" data-v="${d.id}" aria-pressed="${pressed}" aria-label="${name}" title="${name}" style="left:${(7 + d.x * 86).toFixed(1)}%;top:${(7 + d.y * 86).toFixed(1)}%"></button>`
      }).join('')
      return `<div class="ebbc-rows">${rows}</div><h3>One at a time</h3><div class="ebbc-plan" role="group" aria-label="City plan"><span>City</span><em>War Gate</em>${dots}</div>`
    },
    share: () => `<h3>Your code</h3><div class="ebbc-code"><input readonly value="${encodeCrest(banners.design)}" aria-label="Your code"><button type="button" data-act="copy">Copy</button></div>
      <h3>Use a code</h3><div class="ebbc-code"><input data-in="code" placeholder="EBBC1-" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" aria-label="Code to use"><button type="button" data-act="use">Use</button></div>`,
  }

  const preview = (): void => {
    const canvas = $<HTMLCanvasElement>('canvas')
    const p = paintBanner(banners.design, 'drape', 52)
    canvas.width = p.width
    canvas.height = p.height
    canvas.getContext('2d')?.putImageData(new ImageData(p.color, p.width, p.height), 0, 0)
  }

  let drawn: CrestDesign | null = null
  function render(): void {
    if (!root) return
    const held = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement.dataset : null
    const body = $('.ebbc-page')
    const scroll = body.dataset.tab === tab ? body.scrollTop : 0
    body.dataset.tab = tab
    body.innerHTML = pages[tab]()
    body.scrollTop = scroll
    for (const b of root.querySelectorAll<HTMLElement>('[data-act="tab"]')) b.setAttribute('aria-pressed', String(b.dataset.v === tab))
    $<HTMLButtonElement>('[data-act="undo"]').disabled = past.length === 0
    $('.ebbc-name').textContent = SYMBOLS[banners.design.symbol].name
    $('.ebbc-note').textContent = note || (isLegible(banners.design) ? '' : 'The symbol is hard to see on this cloth.')
    if (drawn !== banners.design) {
      drawn = banners.design
      preview()
    }
    if (held?.act) root.querySelector<HTMLElement>(`[data-act="${held.act}"]${held.v === undefined ? '' : `[data-v="${held.v}"]`}`)?.focus({ preventScroll: true })
  }

  const flip = (list: readonly BannerSpot[]): void => {
    const ids = list.map((s) => s.id)
    change({ hanging: setHung(banners.hanging, ids, !ids.every((id) => isHung(banners.hanging, id))) })
  }

  const useCode = (): void => {
    const design = decodeCrest($<HTMLInputElement>('[data-in="code"]').value)
    note = design ? 'Code used.' : 'That is not a banner code.'
    if (design) change({ design })
    else $('.ebbc-note').textContent = note
  }

  const act = (what: string, v: string): void => {
    note = ''
    const d = banners.design
    switch (what) {
      case 'tab': tab = v as Tab; return render()
      case 'slot': slot = v as ColorSlot; return render()
      case 'symbol': case 'charge': case 'arrangement': case 'panel': case 'pattern': case 'border': case 'cut':
        return d[what] === v ? undefined : change({ design: { ...d, [what]: v } as CrestDesign })
      case 'dye': return change({ design: { ...d, colors: { ...d.colors, [slot]: Number(v) } } })
      case 'site': return flip(banners.spots.filter((s) => s.site === v))
      case 'place': return flip(banners.spots.filter((s) => s.id.split('/')[0] === v))
      case 'surprise': return change({ design: generateCrest(faction, seed++) })
      case 'reset': return change({ design: defaultCrest(faction) })
      case 'undo': {
        const last = past.pop()
        return last && show(last)
      }
      case 'copy': {
        const box = $<HTMLInputElement>('.ebbc-code input')
        box.select()
        const said = (ok: boolean): void => {
          if (root) $('.ebbc-note').textContent = ok ? 'Copied.' : 'Copy the marked code.'
        }
        if (!navigator.clipboard) return said(false)
        navigator.clipboard.writeText(box.value).then(() => said(true), () => said(false))
        return
      }
      case 'use': return useCode()
      case 'cancel': return close()
      case 'save': {
        const { design, hanging } = now()
        if (!saveBanner(faction, { design, hanging }, city)) {
          note = 'This device would not keep it. It stays until you leave the city.'
          before = now()
          options.onSave?.(design, hanging)
          return render()
        }
        before = now()
        options.onSave?.(design, hanging)
        return close()
      }
    }
  }

  // Nothing pressed here may reach the game underneath.
  const onKey = (e: KeyboardEvent): void => {
    if (!root) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      return close()
    }
    if (e.key === 'Enter' && (e.target as HTMLElement | null)?.dataset?.in === 'code') return useCode()
    if (e.key !== 'Tab') return
    const all = [...root.querySelectorAll<HTMLElement>('button:not(:disabled), input')]
    const i = all.indexOf(document.activeElement as HTMLElement)
    const end = e.shiftKey ? 0 : all.length - 1
    if (i !== -1 && i !== end) return
    e.preventDefault()
    all[e.shiftKey ? all.length - 1 : 0].focus()
  }
  const hold = (e: Event): void => e.stopPropagation()

  function close(): void {
    if (!root) return
    if (banners.design !== before.design) banners.setDesign(before.design)
    if (banners.hanging !== before.hanging) banners.setHanging(before.hanging)
    window.removeEventListener('keydown', onKey, true)
    root.remove()
    root = null
    drawn = null
    past = []
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true })
    options.onClose?.()
  }

  return {
    get isOpen() { return root !== null },
    open() {
      if (root) return
      pickerCss()
      before = now()
      past = []
      note = ''
      seed = Math.floor(Math.random() * 1e9)
      back = document.activeElement
      if (document.pointerLockElement) document.exitPointerLock()
      root = document.createElement('div')
      root.className = 'ebbc-root'
      root.innerHTML = `<section class="ebbc-panel" role="dialog" aria-modal="true" aria-label="City banner">
        <div class="ebbc-side"><canvas role="img" aria-label="Your banner"></canvas><strong class="ebbc-name"></strong></div>
        <div class="ebbc-main">
          <nav class="ebbc-tabs">${TABS.map(([id, name]) => choice('tab', id, id === tab, name)).join('')}</nav>
          <div class="ebbc-page"></div>
          <p class="ebbc-note" role="status"></p>
        </div>
        <footer class="ebbc-foot">
          <button type="button" data-act="surprise">New idea</button><button type="button" data-act="undo">Undo</button><button type="button" data-act="reset">Reset</button>
          <span></span><button type="button" data-act="cancel">Cancel</button><button type="button" class="ebbc-save" data-act="save">Save</button>
        </footer></section>`
      root.addEventListener('click', (e) => {
        const b = (e.target as Element).closest<HTMLElement>('[data-act]')
        if (b) act(b.dataset.act!, b.dataset.v ?? '')
      })
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'wheel', 'touchstart', 'touchmove', 'touchend', 'contextmenu']) root.addEventListener(type, hold, { passive: true })
      window.addEventListener('keydown', onKey, true)
      ;(options.parent ?? document.body).append(root)
      render()
      $('[data-act="tab"][aria-pressed="true"]').focus({ preventScroll: true })
    },
    close,
    dispose: close,
  }
}
