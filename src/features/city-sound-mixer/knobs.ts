// Writes the game's sound settings. settings.ts lets anybody read them, but only its own panel can write them. So the
// panel is opened and closed again within one call, before anything is painted, and its sliders are kept: off the page
// they still do what they do, which is to save the value and tell the whole game.
import type { Knob } from './rules.ts'

const OVERLAY = 'ebs-settings-overlay'

export class Knobs {
  private readonly panel: ParentNode | null

  constructor(hook: (name: 'openSettings' | 'closeSettings') => unknown) {
    const open = document.getElementById(OVERLAY)
    const focus = document.activeElement
    if (!open) hook('openSettings')
    this.panel = open ?? document.getElementById(OVERLAY)
    if (open) return
    hook('closeSettings')
    if (focus instanceof HTMLElement && focus !== document.body) focus.focus({ preventScroll: true })
  }

  /** False if the panel has no such slider. */
  set(knob: Knob, value: number): boolean {
    const input = this.panel?.querySelector<HTMLInputElement>(`[data-setting="${knob}"] input[type=range]`)
    if (!input) return false
    input.value = String(value)
    input.dispatchEvent(new Event('input'))
    return true
  }
}
