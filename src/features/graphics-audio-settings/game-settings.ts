// Writes the game's own settings. `src/game/settings.ts` lets anybody read them, but only its panel can write them. So the
// panel is opened and closed again within one call, before anything is painted, and its controls are kept: off the page
// they still save the value and tell the whole game. An exported `updateSettings(patch)` there would replace this file.
import type { SharedGameSettings } from '../../bases/city-expansion/graphics-settings-menu/index.ts'

const OVERLAY = 'ebs-settings-overlay'

function change(input: HTMLInputElement | null, type: 'input' | 'change', set: (i: HTMLInputElement) => void): void {
  if (!input) return
  set(input)
  input.dispatchEvent(new Event(type))
}

/** One change on the panel's own control for it. */
export function turn(panel: ParentNode, key: string, value: unknown): void {
  if (key === 'quality') return panel.querySelector<HTMLButtonElement>(`[data-quality="${String(value)}"]`)?.click()
  // (the switch beside a slider goes on by itself when the slider goes up, and nothing here puts one off)
  if (key.endsWith('On')) return
  const input = panel.querySelector<HTMLInputElement>(`[data-setting="${key}"] input`)
  if (typeof value === 'number') change(input, 'input', (i) => (i.value = String(value)))
  else change(input, 'change', (i) => (i.checked = value === true))
}

export class GameSettingsWriter {
  private panel: ParentNode | null = null
  private readonly hook: (name: 'openSettings' | 'closeSettings') => unknown

  constructor(hook: (name: 'openSettings' | 'closeSettings') => unknown) {
    this.hook = hook
  }

  readonly write = (patch: Partial<SharedGameSettings>): void => {
    const panel = (this.panel ??= this.fetch())
    if (panel) for (const [key, value] of Object.entries(patch)) turn(panel, key, value)
  }

  private fetch(): ParentNode | null {
    const open = document.getElementById(OVERLAY)
    if (open) return open
    const focus = document.activeElement
    this.hook('openSettings')
    const panel = document.getElementById(OVERLAY)
    this.hook('closeSettings')
    if (focus instanceof HTMLElement && focus !== document.body) focus.focus({ preventScroll: true })
    return panel
  }
}
