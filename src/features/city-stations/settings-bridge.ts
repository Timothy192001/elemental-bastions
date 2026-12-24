// The settings drawer and the game's own settings show the same values, so they have to be the same values. The game lets
// anybody read its settings and hear of changes, but has no way in to write them except its panel. Until the host hands
// over an `updateSettings` (register.ts), this writes through that panel: it is put on the page unseen while the drawer
// is open, and a change is made on its own controls. "All settings" then only has to show it.
import type { SharedGameSettings } from '../../bases/city-expansion/graphics-settings-menu/index.ts'

type Patch = Partial<SharedGameSettings>

const OVERLAY = 'ebs-settings-overlay'

function change(input: HTMLInputElement | null, type: 'input' | 'change', set: (i: HTMLInputElement) => void): boolean {
  if (!input) return false
  set(input)
  input.dispatchEvent(new Event(type))
  return true
}

/** Makes one change on the panel's own controls. False if it has no such control. */
export function turnKnob(panel: ParentNode, key: keyof SharedGameSettings, value: unknown): boolean {
  if (key === 'quality') {
    const b = panel.querySelector<HTMLButtonElement>(`[data-quality="${String(value)}"]`)
    b?.click()
    return !!b
  }
  const control = `[data-setting="${key}"] input`
  if (typeof value === 'number') return change(panel.querySelector(control), 'input', (i) => (i.value = String(value)))
  // (the three switches of the sliders go on by themselves when their slider goes up, and the drawer never puts one off)
  if (key === 'masterOn' || key === 'musicOn' || key === 'sfxOn') return true
  return change(panel.querySelector(control), 'change', (i) => (i.checked = value === true))
}

/** The panel's own Done, so that the game forgets its keys too. */
export const closePanel = (): void => document.getElementById(OVERLAY)?.querySelector<HTMLButtonElement>('.ebs-action-primary')?.click()

export class SettingsBridge {
  private readonly overlay: HTMLElement | null

  /** `open`: the game's `openSettings`. */
  constructor(open: () => void) {
    open()
    this.overlay = document.getElementById(OVERLAY)
    if (this.overlay) this.overlay.dataset.ebcs = 'away'
  }

  write(patch: Patch): void {
    if (this.overlay) for (const [k, v] of Object.entries(patch)) turnKnob(this.overlay, k as keyof SharedGameSettings, v)
  }

  /** The panel itself, for the player. */
  reveal(): void {
    if (!this.overlay) return
    delete this.overlay.dataset.ebcs
    this.overlay.querySelector<HTMLElement>('.ebs-action-primary')?.focus({ preventScroll: true })
  }

  dispose(): void {
    if (this.overlay?.isConnected) closePanel()
  }
}
