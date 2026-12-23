// Every sound made on the device, by name: the combat pack, the fight music's notes, the elements' beds, the
// lasting sounds and the soundtrack's instruments.
import { bakeSound, isCombatSound, type CombatSound } from './combat-sounds.ts'
import { bakeHeld, isHeldSound, type HeldSound } from './held-sounds.ts'
import { bakeScore, type BedId, type ScoreNote } from './score-sounds.ts'
import { bakeTheme, isThemeNote, type ThemeNote } from './soundtrack-sounds.ts'

export type AnySound = CombatSound | ScoreNote | BedId | HeldSound | ThemeNote

export function makeSound(id: AnySound, take: number): Float32Array {
  return isCombatSound(id) ? bakeSound(id, take) : isHeldSound(id) ? bakeHeld(id, take) : isThemeNote(id) ? bakeTheme(id, take) : bakeScore(id, take)
}
