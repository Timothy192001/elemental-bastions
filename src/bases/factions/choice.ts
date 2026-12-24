// The Faction Picker in the game: asked once on a first launch (main.ts, once the menu has loaded), and again whenever
// the player likes from Settings. The answer goes into the Elemental Bases save; no mode reads it yet.
import type { FactionId } from '../core/index.ts'
import { createFactionPicker, type FactionPicker } from './picker/index.ts'
import { chooseFaction, loadBasesSave, needsFactionChoice } from './save/index.ts'

let picker: FactionPicker | null = null

/** Is the picker on the screen? */
export const factionPickerOpen = (): boolean => !!picker?.isOpen

/** Change the faction (Settings); `first` is the first launch, which cannot be closed without choosing. */
export function openFactionPicker(o: { reduceMotion?: boolean; first?: boolean } = {}): void {
  if (factionPickerOpen()) return
  // (made anew each time: Reduce motion may have been changed since)
  picker?.destroy()
  picker = createFactionPicker({ onChoose: (f: FactionId) => void chooseFaction(f), reduceMotion: o.reduceMotion })
  picker.open({ current: loadBasesSave().faction ?? undefined, canCancel: !o.first })
}

/** On a first launch: ask. Whether it did. */
export function askFirstFaction(o: { reduceMotion?: boolean } = {}): boolean {
  if (!needsFactionChoice()) return false
  openFactionPicker({ ...o, first: true })
  return true
}

/** Take it off the screen with nothing chosen (the test hooks; a first launch asks again next time). */
export function closeFactionPicker(): void {
  picker?.close()
}
