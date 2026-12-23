// Every sound made on the device, by name: the combat pack, the fight music's notes and the elements' beds.
import { bakeSound, isCombatSound, type CombatSound } from './combat-sounds.ts'
import { bakeScore, type BedId, type ScoreNote } from './score-sounds.ts'

export type AnySound = CombatSound | ScoreNote | BedId

export function makeSound(id: AnySound, take: number): Float32Array {
  return isCombatSound(id) ? bakeSound(id, take) : bakeScore(id, take)
}
