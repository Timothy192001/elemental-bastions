// The page behind the Menu drawer's "Graphics & audio" tile. It keeps nothing: every touch goes to the store at once, and
// what the store says is what is shown.
import type { DrawerSettings, QualityPreset, SettingsStore } from '../../bases/city-expansion/graphics-settings-menu/index.ts'

export type PanelStore = Pick<SettingsStore, 'get' | 'set' | 'onChange' | 'kept'>

/** The store calls the game's Low "mobile". */
export const PRESETS: readonly (readonly [QualityPreset, string])[] = [['auto', 'Auto'], ['mobile', 'Low'], ['medium', 'Medium'], ['high', 'High']]
export const SWITCHES = [
  ['shadows', 'Shadows', 'Cast by the sun. Low draws them only in duels.'],
  ['reduceMotion', 'Reduce motion', 'Less camera shake and movement.'],
] as const satisfies readonly (readonly [keyof DrawerSettings, string, string])[]
export const SLIDERS = [['master', 'Master'], ['sfx', 'Effects'], ['music', 'Music']] as const satisfies readonly (readonly [keyof DrawerSettings, string])[]

export const percent = (v: number): string => (v > 0 ? `${Math.max(1, Math.round(v * 100))}%` : 'Off')

/** The one line under it all: what the player would otherwise wonder about. */
export function noteFor(kept: boolean, muted: boolean): string {
  if (!kept) return 'This device is not saving settings. They last until you close the page.'
  if (muted) return 'All sound is muted. Unmute it in Menu, Sound mixer.'
  return 'Quality changes in your base the next time you walk in, in a match at once.'
}

const HTML = `<section class="ebgv-panel" role="dialog" aria-modal="true" aria-label="Graphics and audio">
<header><button type="button" data-ebgv="back">‹ Menu</button><h3>Graphics &amp; audio</h3><button type="button" data-ebgv="close" aria-label="Close">✕</button></header>
<div class="ebgv-body"><div class="ebgv-part"><h4>Graphics</h4>
<div class="ebgv-pick" role="group" aria-label="Quality">${PRESETS.map(([id, name]) => `<button type="button" data-preset="${id}">${name}</button>`).join('')}</div>
${SWITCHES.map(([key, name, line]) => `<label class="ebgv-switch"><span>${name}<small>${line}</small></span><input type="checkbox" role="switch" data-key="${key}" aria-label="${name}"></label>`).join('')}
</div><div class="ebgv-part"><h4>Audio</h4>
${SLIDERS.map(([key, name]) => `<label class="ebgv-slide"><span>${name}</span><input type="range" min="0" max="1" step="0.01" data-key="${key}" aria-label="${name} volume"><output data-out="${key}"></output></label>`).join('')}
</div></div><p class="ebgv-note" role="status"></p></section>`

/** Fires that the walkable base listens for on its page. */
const HANDS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'click', 'wheel', 'contextmenu'] as const

export class SettingsPanel {
  private readonly el = document.createElement('div')
  private readonly store: PanelStore
  private readonly muted: () => boolean
  private readonly off: () => void
  private readonly onClose: (back: boolean) => void

  /** `onClose`: the player is done; `back`: and wants the Menu again. */
  constructor(root: HTMLElement, store: PanelStore, muted: () => boolean, onClose: (back: boolean) => void) {
    this.store = store
    this.muted = muted
    this.onClose = onClose
    const { el } = this
    el.className = 'ebgv-root'
    el.innerHTML = HTML
    el.addEventListener('input', (e) => {
      const i = e.target as HTMLInputElement
      if (i.dataset.key) store.set({ [i.dataset.key]: i.type === 'checkbox' ? i.checked : Number(i.value) })
    })
    el.addEventListener('click', (e) => {
      if (e.target === el) return onClose(false)
      const { preset, ebgv } = (e.target as Element).closest<HTMLElement>('button')?.dataset ?? {}
      if (preset) store.set({ quality: preset as QualityPreset })
      else if (ebgv) onClose(ebgv === 'back')
    })
    // (neither a walk, a look nor a waypoint begins here)
    for (const type of HANDS) el.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
    this.off = store.onChange(() => this.paint())
    this.paint()
    root.append(el)
    el.querySelector<HTMLElement>('[data-ebgv=back]')!.focus({ preventScroll: true })
  }

  private paint(): void {
    const { el, store } = this
    const now = store.get()
    for (const b of el.querySelectorAll<HTMLElement>('[data-preset]')) b.setAttribute('aria-pressed', String(b.dataset.preset === now.quality))
    for (const [key] of SWITCHES) this.input(key).checked = now[key]
    for (const [key] of SLIDERS) {
      const input = this.input(key)
      const text = percent(now[key])
      if (Number(input.value) !== now[key]) input.value = String(now[key])
      input.style.setProperty('--v', `${now[key] * 100}%`)
      input.setAttribute('aria-valuetext', text)
      el.querySelector(`[data-out=${key}]`)!.textContent = text
    }
    const note = el.querySelector('.ebgv-note')!
    const text = noteFor(store.kept, this.muted())
    if (note.textContent !== text) note.textContent = text
  }

  private input(key: string): HTMLInputElement {
    return this.el.querySelector<HTMLInputElement>(`[data-key=${key}]`)!
  }

  /** A key while it is open: the base hears none of them. Key-ups go on, or one held on the way in would stay down. */
  key(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) this.onClose(false)
    } else if (e.key === 'Tab') {
      const all = [...this.el.querySelectorAll<HTMLElement>('button,input')]
      const at = all.indexOf(document.activeElement as HTMLElement)
      if (at >= 0 && at !== (e.shiftKey ? 0 : all.length - 1)) return
      e.preventDefault()
      all[e.shiftKey ? all.length - 1 : 0].focus()
    }
  }

  dispose(): void {
    this.off()
    this.el.remove()
  }
}
