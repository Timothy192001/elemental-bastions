// Pure: the start menu's order (Tim, 12 Dec: "the menu at the start should just let you choose your mode and then
// go from there"). The menu shows the modes first; picking one opens the bastion choice, then the match setup with
// that mode already set. The UI is mode-menu.ts.
import { mapDefById } from './map-defs.ts'
import { MODES, modeOnMap, type ModeId } from './modes.ts'

export type MenuStep = 'mode' | 'bastion' | 'setup'

/** The mode cards, in this order, each with a one-line pitch for a phone-sized card. */
export const MENU_MODES: readonly { id: ModeId; line: string }[] = [
  { id: 'siege', line: 'Four walled cities. Break the other cores, keep yours.' },
  { id: 'conquest', line: 'Hold the command posts. Bleed their tickets dry.' },
  { id: 'stand', line: 'You and four heroes hold the Heartstone, wave after wave.' },
  { id: 'assault', line: 'Lead your war band up the long road to the Hollow Throne.' },
]

/** The mode's name as the rest of the game shows it. */
export function menuModeName(id: ModeId): string {
  return MODES[id].name
}

/** The map a mode starts on: a map made for it (the arena for Last Stand, the citadel for Fortress Siege), else the
 *  one last played if it offers the mode, else the first map that does. The setup panel can still change it. */
export function mapForMode(mode: ModeId, current: string | undefined, maps: readonly string[]): string {
  const made = maps.find((m) => mapDefById(m).modes?.includes(mode))
  if (made) return made
  if (current && maps.includes(current) && modeOnMap(mode, current)) return current
  return maps.find((m) => modeOnMap(mode, m)) ?? current ?? maps[0]
}

/** Where Back goes from each step (null: nowhere, the first step). */
export function menuBack(step: MenuStep): MenuStep | null {
  return step === 'setup' ? 'bastion' : step === 'bastion' ? 'mode' : null
}
