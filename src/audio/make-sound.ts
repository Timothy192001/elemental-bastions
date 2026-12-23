// Every sound made on the device, by name: the combat pack, the fight music's notes, the elements' beds and the
// lasting sounds.
import { bakeSound, isCombatSound, type CombatSound } from './combat-sounds.ts'
import { bakeHeld, isHeldSound, type HeldSound } from './held-sounds.ts'
import { bakeScore, type BedId, type ScoreNote } from './score-sounds.ts'

export type AnySound = CombatSound | ScoreNote | BedId | HeldSound

export function makeSound(id: AnySound, take: number): Float32Array {
  return isCombatSound(id) ? bakeSound(id, take) : isHeldSound(id) ? bakeHeld(id, take) : bakeScore(id, take)
}
