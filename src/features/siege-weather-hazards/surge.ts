// The surge: while the player's own weather is over the field, the hero's blows and throws count for a little more. Both fights
// have one door for them, and this stands in it: `Stage3.strike` in the War Gate's sieges, `CityDefense.struck` on the walls.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { Stage3 } from '../../bases/integration/stage3/index.ts'

type Strike = Stage3['strike']
interface Blow { damage: number; readonly source: string }
type Struck = (this: CityDefense, b: Blow) => void

/** `of`: what the hero's blows are multiplied by in this fight now. Undone by what it returns, unless wrapped again since. */
export function surgeInSiege(on: typeof Stage3, of: (s: Stage3) => number): () => void {
  const own = on.prototype.strike
  const mine: Strike = function (this: Stage3, t, damage, knock, x, z, stun) {
    return own.call(this, t, damage * of(this), knock, x, z, stun)
  }
  on.prototype.strike = mine
  return () => {
    if (on.prototype.strike === mine) on.prototype.strike = own
  }
}

/** The same on the city's walls: the hero's throws (not the cannons', nor the garrison's arrows). */
export function surgeInRaid(on: typeof CityDefense, of: (d: CityDefense) => number): () => void {
  const door = on.prototype as unknown as { struck: Struck }
  const own = door.struck
  const mine: Struck = function (b) {
    const k = b.source === 'player' ? of(this) : 1
    if (k === 1) return own.call(this, b)
    // (its own object, given back as it was: nothing new is made for a hit)
    const { damage } = b
    b.damage = damage * k
    try {
      own.call(this, b)
    } finally {
      b.damage = damage
    }
  }
  door.struck = mine
  return () => {
    if (door.struck === mine) door.struck = own
  }
}
